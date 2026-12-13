import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth';
import { ClarificationQuestion } from '../models/ClarificationQuestion';
import {
  composeClarificationDraft,
  ComposerChannel,
} from '../services/ai/composerService';
import { resolveAnalysisEffectiveModel } from '../services/ai/modelRegistry';
import { resolveAnalysisAccess } from '../services/collaborationAuthService';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors';

export async function composeClarification(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);
    if (!access.canTriggerAi) {
      throw new ForbiddenError(
        'Only the project owner or editors can trigger AI clarification drafting'
      );
    }
    const analysis = access.analysis;

    const { channel, questionIds } = req.body as {
      channel: ComposerChannel;
      questionIds: string[];
    };

    const uniqueIds = Array.from(new Set(questionIds));
    for (const qId of uniqueIds) {
      if (!mongoose.Types.ObjectId.isValid(qId)) {
        throw new BadRequestError('One or more question IDs are invalid');
      }
    }

    const questions = await ClarificationQuestion.find({
      _id: { $in: uniqueIds },
      analysisId: analysis._id,
      deletedAt: null,
      resolved: false,
    }).sort({ order: 1, createdAt: 1 });

    if (questions.length !== uniqueIds.length) {
      throw new BadRequestError(
        'One or more selected questions were not found, deleted, or already resolved'
      );
    }

    const effectiveModel = resolveAnalysisEffectiveModel(analysis);
    const draft = await composeClarificationDraft({
      projectTitle: analysis.projectTitle,
      channel,
      model: effectiveModel,
      questions: questions.map((q) => ({
        question: q.question,
        category: q.category,
        whyItMatters: q.whyItMatters,
        priority: q.priority,
      })),
    });

    res.json({
      success: true,
      data: draft,
    });
  } catch (err) {
    next(err);
  }
}
