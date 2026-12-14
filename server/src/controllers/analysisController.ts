import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth';
import { Analysis } from '../models/Analysis';
import { ClarificationQuestion } from '../models/ClarificationQuestion';
import { normalizeProjectRole, ProjectMember } from '../models/ProjectMember';
import { ScopeItem } from '../models/ScopeItem';
import { ShareLink } from '../models/ShareLink';
import { resolveAnalysisAccess } from '../services/collaborationAuthService';
import {
  analyzeDependencies,
  analyzeRequirements,
  generateQuestionsAndScope,
  verifyEvidenceQuote,
} from '../services/ai';
import { getActiveAiProvider } from '../services/ai/geminiClient';
import {
  AiModelId,
  getUserDefaultAiModel,
  resolveAnalysisEffectiveModel,
  resolveModelSpec,
} from '../services/ai/modelRegistry';
import {
  ConfirmedRequirement,
  MissingInformationItem,
  PriorityLevel,
  UnclearRequirement,
} from '../services/ai/types';
import {
  computeBriefSourceHash,
  trySyncBriefAfterMutation,
} from '../services/briefSyncService';
import {
  extractTextFromUploadedDocument,
  SupportedDocumentFormat,
} from '../services/documentParserService';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors';

const inFlightAnalyses = new Set<string>();

async function getOwnedAnalysisOrThrow(analysisId: string, userId: string) {
  if (!mongoose.Types.ObjectId.isValid(analysisId)) {
    throw new NotFoundError('Analysis not found');
  }
  const analysis = await Analysis.findById(analysisId);
  if (!analysis) {
    throw new NotFoundError('Analysis not found');
  }
  if (String(analysis.userId) !== userId) {
    throw new ForbiddenError('You do not have access to this analysis');
  }
  return analysis;
}

async function runAndPersistAnalysis(params: {
  userId: string;
  projectTitle?: string;
  originalRequest: string;
  inputSourceType: 'TEXT' | SupportedDocumentFormat;
  inputFileName?: string;
  requestedModel?: AiModelId;
}) {
  const {
    userId,
    projectTitle,
    originalRequest,
    inputSourceType,
    inputFileName = '',
    requestedModel,
  } = params;
  const resolvedModelId: AiModelId = requestedModel
    ? resolveModelSpec(requestedModel).id
    : await getUserDefaultAiModel(userId);
  const resolvedModelSpec = resolveModelSpec(resolvedModelId);
  const t0 = Date.now();
  console.log('[createAnalysis] 1. Request received', {
    userId,
    requestLength: originalRequest.length,
    hasCustomTitle: Boolean(projectTitle),
    inputSourceType,
    aiModel: resolvedModelId,
  });

  console.log('[createAnalysis] 2. Calling analyzeRequirements...');
  const requirementResult = await analyzeRequirements(
    originalRequest,
    projectTitle,
    resolvedModelId
  );
  console.log(`[createAnalysis] 3. analyzeRequirements completed in ${Date.now() - t0}ms`);

  const tDep = Date.now();
  const dependencyAnalysis = await analyzeDependencies(originalRequest, requirementResult);
  console.log(`[createAnalysis] 4. analyzeDependencies completed in ${Date.now() - tDep}ms`);

  const tQ = Date.now();
  console.log('[createAnalysis] 5. Calling generateQuestionsAndScope...');
  const {
    questions: generatedQuestions,
    scopeItems: generatedScope,
    finalBrief,
  } = await generateQuestionsAndScope(
    originalRequest,
    requirementResult,
    dependencyAnalysis,
    resolvedModelId
  );
  console.log(`[createAnalysis] 6. generateQuestionsAndScope completed in ${Date.now() - tQ}ms`);

  const activeProvider = getActiveAiProvider();
  const persistedProvider =
    activeProvider === 'mock' ? 'mock' : resolvedModelSpec.provider;

  const tDb = Date.now();
  console.log('[createAnalysis] 7. Saving to MongoDB...');
  const analysis = await Analysis.create({
    userId,
    projectTitle: requirementResult.projectTitle,
    originalRequest,
    status: 'DRAFT',
    confirmedRequirements: requirementResult.confirmedRequirements,
    unclearRequirements: requirementResult.unclearRequirements,
    missingInformation: requirementResult.missingInformation,
    ambiguityAnalysis: requirementResult.ambiguityAnalysis,
    assumptionAnalysis: requirementResult.assumptionAnalysis,
    dependencyAnalysis,
    finalBrief,
    aiProvider: persistedProvider,
    aiModel: resolvedModelId,
    inputSourceType,
    inputFileName,
  });

  const questions = await ClarificationQuestion.insertMany(
    generatedQuestions.map((q) => ({
      ...q,
      analysisId: analysis._id,
    }))
  );

  const scopeItems = await ScopeItem.insertMany(
    generatedScope.map((s) => ({
      ...s,
      analysisId: analysis._id,
    }))
  );

  const initialHash = computeBriefSourceHash({
    analysis,
    questions,
    scopeItems,
  });
  analysis.briefSourceVersion = 1;
  analysis.briefSyncedVersion = 1;
  analysis.briefSourceHash = initialHash;
  analysis.briefManualOverride = false;
  analysis.briefLastSyncedAt = new Date();
  analysis.briefSyncStatus = 'SYNCED';
  analysis.briefLastError = '';
  await analysis.save();
  console.log(
    `[createAnalysis] 8. MongoDB saves completed in ${Date.now() - tDb}ms (total ${Date.now() - t0}ms)`
  );

  return {
    analysis: analysis.toJSON(),
    questions: questions.map((q) => q.toJSON()),
    scopeItems: scopeItems.map((s) => s.toJSON()),
  };
}

export async function createAnalysis(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const userId = req.user!.id;
  if (inFlightAnalyses.has(userId)) {
    next(
      new ConflictError(
        'An analysis is already in progress for your account. Please wait for it to finish.'
      )
    );
    return;
  }
  inFlightAnalyses.add(userId);

  try {
    const { projectTitle, originalRequest, aiModel } = req.body as {
      projectTitle?: string;
      originalRequest: string;
      aiModel?: AiModelId;
    };

    const data = await runAndPersistAnalysis({
      userId,
      projectTitle,
      originalRequest,
      inputSourceType: 'TEXT',
      requestedModel: aiModel,
    });

    res.status(201).json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  } finally {
    inFlightAnalyses.delete(userId);
  }
}

export async function createAnalysisFromUpload(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const userId = req.user!.id;
  if (inFlightAnalyses.has(userId)) {
    next(
      new ConflictError(
        'An analysis is already in progress for your account. Please wait for it to finish.'
      )
    );
    return;
  }
  inFlightAnalyses.add(userId);

  try {
    if (!req.file) {
      throw new BadRequestError('Please attach a PDF, DOCX, or TXT document.');
    }

    const extracted = await extractTextFromUploadedDocument(req.file);
    const rawTitle =
      typeof req.body?.projectTitle === 'string' ? req.body.projectTitle.trim().slice(0, 200) : '';
    const rawModel =
      typeof req.body?.aiModel === 'string' && req.body.aiModel.trim()
        ? resolveModelSpec(req.body.aiModel.trim()).id
        : undefined;

    const data = await runAndPersistAnalysis({
      userId,
      projectTitle: rawTitle || undefined,
      originalRequest: extracted.text,
      inputSourceType: extracted.format,
      inputFileName: extracted.fileName,
      requestedModel: rawModel,
    });

    res.status(201).json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  } finally {
    inFlightAnalyses.delete(userId);
  }
}

export async function listAnalyses(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const sortParam = typeof req.query.sort === 'string' ? req.query.sort : 'updated';

    const memberships = await ProjectMember.find({ userId: req.user!.id })
      .select('analysisId role')
      .lean();
    const memberRoleMap = new Map(
      memberships.map((m) => [String(m.analysisId), normalizeProjectRole(m.role)])
    );
    const memberAnalysisIds = memberships.map((m) => m.analysisId);

    const accessClauses: Record<string, unknown>[] = [{ userId: req.user!.id }];
    if (memberAnalysisIds.length > 0) {
      accessClauses.push({ _id: { $in: memberAnalysisIds } });
    }

    const andClauses: Record<string, unknown>[] = [{ $or: accessClauses }];
    if (status && ['DRAFT', 'IN_REVIEW', 'READY'].includes(status)) {
      andClauses.push({ status });
    }
    if (search) {
      andClauses.push({
        $or: [
          { projectTitle: { $regex: search, $options: 'i' } },
          { originalRequest: { $regex: search, $options: 'i' } },
        ],
      });
    }
    const filter: Record<string, unknown> =
      andClauses.length === 1 ? andClauses[0] : { $and: andClauses };

    const sortQuery: Record<string, 1 | -1> =
      sortParam === 'oldest'
        ? { createdAt: 1 }
        : sortParam === 'newest'
        ? { createdAt: -1 }
        : { updatedAt: -1 };

    const analyses = await Analysis.find(filter).sort(sortQuery).lean();

    const analysisIds = analyses.map((a) => a._id);
    const [questionCounts, scopeCounts] = await Promise.all([
      ClarificationQuestion.aggregate([
        { $match: { analysisId: { $in: analysisIds }, deletedAt: null } },
        { $group: { _id: '$analysisId', count: { $sum: 1 } } },
      ]),
      ScopeItem.aggregate([
        { $match: { analysisId: { $in: analysisIds } } },
        {
          $group: {
            _id: '$analysisId',
            total: { $sum: 1 },
            selected: { $sum: { $cond: ['$selected', 1, 0] } },
          },
        },
      ]),
    ]);

    const qCountMap = new Map(questionCounts.map((q) => [String(q._id), q.count]));
    const sCountMap = new Map(
      scopeCounts.map((s) => [String(s._id), { total: s.total, selected: s.selected }])
    );

    const items = analyses.map((a) => {
      const id = String(a._id);
      const scopeStat = sCountMap.get(id) ?? { total: 0, selected: 0 };
      return {
        id,
        projectTitle: a.projectTitle,
        originalRequest: a.originalRequest,
        requestPreview:
          a.originalRequest.length > 160
            ? `${a.originalRequest.slice(0, 160)}...`
            : a.originalRequest,
        status: a.status,
        workspaceId: a.workspaceId ? String(a.workspaceId) : null,
        memberRole:
          String(a.userId) === req.user!.id
            ? 'PROJECT_OWNER'
            : memberRoleMap.get(id) ?? 'VIEWER',
        counts: {
          confirmed: Array.isArray(a.confirmedRequirements) ? a.confirmedRequirements.length : 0,
          unclear: Array.isArray(a.unclearRequirements) ? a.unclearRequirements.length : 0,
          missing: Array.isArray(a.missingInformation) ? a.missingInformation.length : 0,
          questions: qCountMap.get(id) ?? 0,
          scopeTotal: scopeStat.total,
          scopeSelected: scopeStat.selected,
        },
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
      };
    });

    res.json({
      success: true,
      data: items,
    });
  } catch (err) {
    next(err);
  }
}

export async function getAnalysis(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const access = await resolveAnalysisAccess(String(req.params.id), req.user!.id);
    const analysis = access.analysis;

    const [questions, deletedQuestions, scopeItems, shareLinks] = await Promise.all([
      ClarificationQuestion.find({ analysisId: analysis._id, deletedAt: null })
        .populate('clientRespondedBy', 'name email')
        .sort({
          order: 1,
          createdAt: 1,
        }),
      ClarificationQuestion.find({
        analysisId: analysis._id,
        deletedAt: { $ne: null },
      }).sort({ deletedAt: -1 }),
      ScopeItem.find({ analysisId: analysis._id }).sort({ order: 1, createdAt: 1 }),
      access.isOwner
        ? ShareLink.find({ analysisId: analysis._id }).sort({ createdAt: -1 })
        : Promise.resolve([]),
    ]);

    res.json({
      success: true,
      data: {
        analysis: analysis.toJSON(),
        questions: questions.map((q) => q.toJSON()),
        deletedQuestions: deletedQuestions.map((q) => q.toJSON()),
        scopeItems: scopeItems.map((s) => s.toJSON()),
        shareLinks: shareLinks.map((l) => l.toJSON()),
        access: {
          role: access.role,
          permissions: {
            canManageMembers: access.canManageMembers,
            canEditRequirements: access.canEditRequirements,
            canTriggerAi: access.canTriggerAi,
            canAnswerQuestions: access.canAnswerQuestions,
            canApproveScope: access.canApproveScope,
            canComment: access.canComment,
            canDeleteProject: access.canDeleteProject,
            canChangeModel: access.canChangeModel,
          },
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateAnalysis(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const access = await resolveAnalysisAccess(String(req.params.id), req.user!.id);
    if (!access.canEditRequirements) {
      throw new ForbiddenError('Only the project owner or editors can update this analysis');
    }
    const analysis = access.analysis;

    const allowedFields = [
      'projectTitle',
      'originalRequest',
      'status',
      'summaryNotes',
      'finalBrief',
      'confirmedRequirements',
      'unclearRequirements',
      'missingInformation',
      'ambiguityAnalysis',
      'assumptionAnalysis',
      'dependencyAnalysis',
    ] as const;

    const sourceFields = [
      'projectTitle',
      'originalRequest',
      'confirmedRequirements',
      'unclearRequirements',
      'missingInformation',
      'ambiguityAnalysis',
      'assumptionAnalysis',
      'dependencyAnalysis',
    ] as const;

    let sourceChanged = false;
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        (analysis as unknown as Record<string, unknown>)[field] = req.body[field];
        if ((sourceFields as readonly string[]).includes(field)) {
          sourceChanged = true;
        }
      }
    }

    if (req.body.finalBrief !== undefined) {
      const manualOverride =
        typeof req.body.briefManualOverride === 'boolean'
          ? req.body.briefManualOverride
          : true;
      analysis.briefManualOverride = manualOverride;
      analysis.briefSyncStatus = manualOverride ? 'MANUAL_OVERRIDE' : 'SYNCED';
      analysis.briefLastError = '';
      if (!manualOverride) {
        analysis.briefLastSyncedAt = new Date();
      }
    }

    await analysis.save();

    if (sourceChanged && req.body.finalBrief === undefined) {
      const syncResult = await trySyncBriefAfterMutation(String(analysis._id));
      if (syncResult.analysis) {
        res.json({
          success: true,
          data: syncResult.analysis,
        });
        return;
      }
    }

    res.json({
      success: true,
      data: analysis.toJSON(),
    });
  } catch (err) {
    next(err);
  }
}

type RequirementClassification = 'CONFIRMED' | 'UNCLEAR' | 'MISSING';

export async function updateRequirement(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const access = await resolveAnalysisAccess(String(req.params.id), req.user!.id);
    if (!access.canEditRequirements) {
      throw new ForbiddenError('Only the project owner or editors can edit requirements');
    }
    const analysis = access.analysis;
    const reqId = String(req.params.reqId).trim();
    if (!reqId) {
      throw new NotFoundError('Requirement not found');
    }

    const {
      currentClassification,
      targetClassification,
      title,
      description,
      category,
      priority,
    } = req.body as {
      currentClassification: RequirementClassification;
      targetClassification?: RequirementClassification;
      title?: string;
      description?: string;
      category?: string;
      priority?: PriorityLevel;
    };

    const nextClassification = targetClassification ?? currentClassification;

    const confirmed = Array.isArray(analysis.confirmedRequirements)
      ? [...analysis.confirmedRequirements]
      : [];
    const unclear = Array.isArray(analysis.unclearRequirements)
      ? [...analysis.unclearRequirements]
      : [];
    const missing = Array.isArray(analysis.missingInformation)
      ? [...analysis.missingInformation]
      : [];

    let extracted: {
      id: string;
      title: string;
      description: string;
      quote: string;
      evidenceVerified?: boolean;
      category: string;
      priority: PriorityLevel;
      unresolvedDetails: string[];
      potentialAssumptions: string[];
      potentialImpact: string;
      raw: Record<string, unknown>;
    } | null = null;

    if (currentClassification === 'CONFIRMED') {
      const idx = confirmed.findIndex((item) => item.id === reqId);
      if (idx === -1) throw new NotFoundError('Requirement not found');
      const item = confirmed[idx];
      extracted = {
        id: item.id,
        title: title ?? item.title,
        description: description ?? item.description,
        quote: item.evidence || '',
        evidenceVerified: item.evidenceVerified,
        category: category ?? item.category ?? 'General',
        priority: priority ?? 'MEDIUM',
        unresolvedDetails: [],
        potentialAssumptions: [],
        potentialImpact: 'May affect architecture or timeline.',
        raw: item as unknown as Record<string, unknown>,
      };
      if (nextClassification === 'CONFIRMED') {
        confirmed[idx] = {
          ...item,
          title: extracted.title,
          description: extracted.description,
          category: extracted.category,
          status: 'CONFIRMED',
        };
      } else {
        confirmed.splice(idx, 1);
      }
    } else if (currentClassification === 'UNCLEAR') {
      const idx = unclear.findIndex((item) => item.id === reqId);
      if (idx === -1) throw new NotFoundError('Requirement not found');
      const item = unclear[idx];
      extracted = {
        id: item.id,
        title: title ?? item.title,
        description: description ?? item.whyUnclear,
        quote: item.originalWording || '',
        evidenceVerified: item.evidenceVerified,
        category: category ?? item.ambiguityCategory ?? 'General Ambiguity',
        priority: priority ?? 'MEDIUM',
        unresolvedDetails: Array.isArray(item.unresolvedDetails) ? item.unresolvedDetails : [],
        potentialAssumptions: Array.isArray(item.potentialAssumptions)
          ? item.potentialAssumptions
          : [],
        potentialImpact: 'Requires clarification before implementation.',
        raw: item as unknown as Record<string, unknown>,
      };
      if (nextClassification === 'UNCLEAR') {
        unclear[idx] = {
          ...item,
          title: extracted.title,
          whyUnclear: extracted.description,
          ambiguityCategory: extracted.category,
        };
      } else {
        unclear.splice(idx, 1);
      }
    } else {
      const idx = missing.findIndex((item) => item.id === reqId);
      if (idx === -1) throw new NotFoundError('Requirement not found');
      const item = missing[idx];
      extracted = {
        id: item.id,
        title: title ?? item.decision,
        description: description ?? item.whyItMatters,
        quote: '',
        evidenceVerified: undefined,
        category: category ?? item.relevantContext ?? 'Project Scope',
        priority: priority ?? item.priority ?? 'MEDIUM',
        unresolvedDetails: [],
        potentialAssumptions: [],
        potentialImpact: item.potentialImpact || 'May affect architecture or timeline.',
        raw: item as unknown as Record<string, unknown>,
      };
      if (nextClassification === 'MISSING') {
        missing[idx] = {
          ...item,
          decision: extracted.title,
          whyItMatters: extracted.description,
          relevantContext: extracted.category,
          priority: extracted.priority,
        };
      } else {
        missing.splice(idx, 1);
      }
    }

    if (nextClassification !== currentClassification) {
      const verified = extracted.quote
        ? verifyEvidenceQuote(extracted.quote, analysis.originalRequest)
        : extracted.evidenceVerified;

      if (nextClassification === 'CONFIRMED') {
        const nextItem: ConfirmedRequirement = {
          id: extracted.id,
          title: extracted.title,
          description: extracted.description,
          evidence: extracted.quote || 'Reclassified by user',
          evidenceVerified: extracted.quote ? Boolean(verified) : false,
          category: extracted.category,
          status: 'CONFIRMED',
        };
        confirmed.push(nextItem);
      } else if (nextClassification === 'UNCLEAR') {
        const nextItem: UnclearRequirement = {
          id: extracted.id,
          title: extracted.title,
          originalWording: extracted.quote || 'Reclassified by user',
          evidenceVerified: extracted.quote ? Boolean(verified) : false,
          whyUnclear: extracted.description,
          ambiguityCategory: extracted.category,
          unresolvedDetails: extracted.unresolvedDetails,
          potentialAssumptions: extracted.potentialAssumptions,
        };
        unclear.push(nextItem);
      } else {
        const nextItem: MissingInformationItem = {
          id: extracted.id,
          decision: extracted.title,
          whyItMatters: extracted.description,
          potentialImpact: extracted.potentialImpact,
          relevantContext: extracted.category,
          priority: extracted.priority,
        };
        missing.push(nextItem);
      }
    }

    analysis.confirmedRequirements = confirmed;
    analysis.unclearRequirements = unclear;
    analysis.missingInformation = missing;
    analysis.markModified('confirmedRequirements');
    analysis.markModified('unclearRequirements');
    analysis.markModified('missingInformation');
    await analysis.save();

    const syncResult = await trySyncBriefAfterMutation(String(analysis._id));
    res.json({
      success: true,
      data: syncResult.analysis ?? analysis.toJSON(),
    });
  } catch (err) {
    next(err);
  }
}

export async function duplicateAnalysis(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const original = await getOwnedAnalysisOrThrow(String(req.params.id), req.user!.id);

    const [origQuestions, origScope] = await Promise.all([
      ClarificationQuestion.find({ analysisId: original._id, deletedAt: null })
        .sort({ order: 1 })
        .lean(),
      ScopeItem.find({ analysisId: original._id }).sort({ order: 1 }).lean(),
    ]);

    const copy = await Analysis.create({
      userId: req.user!.id,
      projectTitle: `${original.projectTitle} (Copy)`,
      originalRequest: original.originalRequest,
      status: 'DRAFT',
      confirmedRequirements: original.confirmedRequirements,
      unclearRequirements: original.unclearRequirements,
      missingInformation: original.missingInformation,
      ambiguityAnalysis: original.ambiguityAnalysis,
      assumptionAnalysis: original.assumptionAnalysis,
      dependencyAnalysis: original.dependencyAnalysis,
      summaryNotes: original.summaryNotes,
      finalBrief: original.finalBrief,
    });

    if (origQuestions.length > 0) {
      await ClarificationQuestion.insertMany(
        origQuestions.map((q) => ({
          analysisId: copy._id,
          question: q.question,
          category: q.category,
          relatedRequirement: q.relatedRequirement,
          whyItMatters: q.whyItMatters,
          priority: q.priority,
          resolved: Boolean(q.resolved),
          order: q.order,
        }))
      );
    }

    if (origScope.length > 0) {
      await ScopeItem.insertMany(
        origScope.map((s) => ({
          analysisId: copy._id,
          title: s.title,
          description: s.description,
          whySuggested: s.whySuggested,
          potentialBenefit: s.potentialBenefit,
          relatedRequirement: s.relatedRequirement,
          category: s.category,
          selected: s.selected,
          isOptionalRecommendation: s.isOptionalRecommendation,
          priority: s.priority,
          order: s.order,
        }))
      );
    }

    res.status(201).json({
      success: true,
      data: copy.toJSON(),
    });
  } catch (err) {
    next(err);
  }
}

export async function updateAnalysisModel(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const access = await resolveAnalysisAccess(String(req.params.id), req.user!.id);
    if (!access.canChangeModel) {
      throw new ForbiddenError(
        'Model selection for workspace analyses is managed by the project owner.'
      );
    }

    const { aiModel } = req.body as { aiModel: AiModelId };
    const spec = resolveModelSpec(aiModel);

    access.analysis.aiModel = spec.id;
    access.analysis.aiProvider = spec.provider;
    await access.analysis.save();

    res.json({
      success: true,
      data: {
        id: String(access.analysis._id),
        aiModel: resolveAnalysisEffectiveModel(access.analysis),
        aiProvider: spec.provider,
        canChangeModel: access.canChangeModel,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteAnalysis(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const access = await resolveAnalysisAccess(String(req.params.id), req.user!.id);
    if (!access.canDeleteProject) {
      throw new ForbiddenError('Only the project owner can delete this project');
    }
    const analysis = access.analysis;

    await Promise.all([
      ClarificationQuestion.deleteMany({ analysisId: analysis._id }),
      ScopeItem.deleteMany({ analysisId: analysis._id }),
      ShareLink.deleteMany({ analysisId: analysis._id }),
      Analysis.deleteOne({ _id: analysis._id }),
    ]);

    res.json({
      success: true,
      data: { message: 'Analysis deleted successfully' },
    });
  } catch (err) {
    next(err);
  }
}
