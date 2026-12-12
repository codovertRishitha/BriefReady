import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth';
import { Analysis } from '../models/Analysis';
import { ClarificationQuestion } from '../models/ClarificationQuestion';
import { ScopeItem } from '../models/ScopeItem';
import { ShareLink } from '../models/ShareLink';
import {
  analyzeDependencies,
  analyzeRequirements,
  generateQuestionsAndScope,
} from '../services/ai';
import {
  computeBriefSourceHash,
  trySyncBriefAfterMutation,
} from '../services/briefSyncService';
import { ConflictError, ForbiddenError, NotFoundError } from '../utils/errors';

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
    const { projectTitle, originalRequest } = req.body as {
      projectTitle?: string;
      originalRequest: string;
    };

    const t0 = Date.now();
    console.log('[createAnalysis] 1. Request received', {
      userId: req.user?.id,
      requestLength: originalRequest?.length ?? 0,
      hasCustomTitle: Boolean(projectTitle),
    });

    console.log('[createAnalysis] 2. Calling analyzeRequirements...');
    const requirementResult = await analyzeRequirements(originalRequest, projectTitle);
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
    } = await generateQuestionsAndScope(originalRequest, requirementResult, dependencyAnalysis);
    console.log(`[createAnalysis] 6. generateQuestionsAndScope completed in ${Date.now() - tQ}ms`);

    const tDb = Date.now();
    console.log('[createAnalysis] 7. Saving to MongoDB...');
    const analysis = await Analysis.create({
      userId: req.user!.id,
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

    res.status(201).json({
      success: true,
      data: {
        analysis: analysis.toJSON(),
        questions: questions.map((q) => q.toJSON()),
        scopeItems: scopeItems.map((s) => s.toJSON()),
      },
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

    const filter: Record<string, unknown> = { userId: req.user!.id };
    if (status && ['DRAFT', 'IN_REVIEW', 'READY'].includes(status)) {
      filter.status = status;
    }
    if (search) {
      filter.$or = [
        { projectTitle: { $regex: search, $options: 'i' } },
        { originalRequest: { $regex: search, $options: 'i' } },
      ];
    }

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
    const analysis = await getOwnedAnalysisOrThrow(String(req.params.id), req.user!.id);

    const [questions, deletedQuestions, scopeItems, shareLinks] = await Promise.all([
      ClarificationQuestion.find({ analysisId: analysis._id, deletedAt: null }).sort({
        order: 1,
        createdAt: 1,
      }),
      ClarificationQuestion.find({
        analysisId: analysis._id,
        deletedAt: { $ne: null },
      }).sort({ deletedAt: -1 }),
      ScopeItem.find({ analysisId: analysis._id }).sort({ order: 1, createdAt: 1 }),
      ShareLink.find({ analysisId: analysis._id }).sort({ createdAt: -1 }),
    ]);

    res.json({
      success: true,
      data: {
        analysis: analysis.toJSON(),
        questions: questions.map((q) => q.toJSON()),
        deletedQuestions: deletedQuestions.map((q) => q.toJSON()),
        scopeItems: scopeItems.map((s) => s.toJSON()),
        shareLinks: shareLinks.map((l) => l.toJSON()),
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
    const analysis = await getOwnedAnalysisOrThrow(String(req.params.id), req.user!.id);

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

export async function deleteAnalysis(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysis = await getOwnedAnalysisOrThrow(String(req.params.id), req.user!.id);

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
