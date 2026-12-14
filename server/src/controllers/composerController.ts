import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth';
import { Analysis } from '../models/Analysis';
import { ClarificationQuestion } from '../models/ClarificationQuestion';
import {
  composeClarificationDraft,
  ComposerChannel,
} from '../services/ai/composerService';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors';

export async function composeClarification(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(analysisId)) {
      throw new NotFoundError('Analysis not found');
    }

    const analysis = await Analysis.findById(analysisId).select('userId projectTitle');
    if (!analysis) {
      throw new NotFoundError('Analysis not found');
    }
    if (String(analysis.userId) !== req.user!.id) {
      throw new ForbiddenError('You do not have permission to compose messages for this analysis');
    }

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

    const draft = await composeClarificationDraft({
      projectTitle: analysis.projectTitle,
      channel,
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
