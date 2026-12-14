import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth';
import { Analysis } from '../models/Analysis';
import { ClarificationQuestion } from '../models/ClarificationQuestion';
import { trySyncBriefAfterMutation } from '../services/briefSyncService';
import { resolveAnalysisAccess } from '../services/collaborationAuthService';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors';

async function requireQuestionEditor(analysisId: string, userId: string): Promise<void> {
  const access = await resolveAnalysisAccess(analysisId, userId);
  if (!access.canEditRequirements) {
    throw new ForbiddenError('Only the project owner or editors can modify clarification questions');
  }
}

export async function getQuestions(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    await resolveAnalysisAccess(analysisId, req.user!.id);
    const questions = await ClarificationQuestion.find({ analysisId, deletedAt: null })
      .populate('clientRespondedBy', 'name email')
      .sort({
        order: 1,
        createdAt: 1,
      });
    res.json({
      success: true,
      data: questions.map((q) => q.toJSON()),
    });
  } catch (err) {
    next(err);
  }
}

export async function createQuestion(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    await requireQuestionEditor(analysisId, req.user!.id);
    const count = await ClarificationQuestion.countDocuments({ analysisId });

    const created = await ClarificationQuestion.create({
      ...req.body,
      analysisId,
      order: count + 1,
    });

    await Analysis.updateOne({ _id: analysisId }, { $set: { updatedAt: new Date() } });
    await trySyncBriefAfterMutation(analysisId);

    res.status(201).json({
      success: true,
      data: created.toJSON(),
    });
  } catch (err) {
    next(err);
  }
}

export async function updateQuestion(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    await requireQuestionEditor(analysisId, req.user!.id);
    const { id, ...updates } = req.body as { id: string; [key: string]: unknown };

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new NotFoundError('Question not found');
    }

    const question = await ClarificationQuestion.findOneAndUpdate(
      { _id: id, analysisId },
      { $set: updates },
      { new: true }
    );

    if (!question) {
      throw new NotFoundError('Question not found');
    }

    await Analysis.updateOne({ _id: analysisId }, { $set: { updatedAt: new Date() } });
    await trySyncBriefAfterMutation(analysisId);

    res.json({
      success: true,
      data: question.toJSON(),
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteQuestion(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    await requireQuestionEditor(analysisId, req.user!.id);
    const questionId = String(req.params.questionId);

    if (!mongoose.Types.ObjectId.isValid(questionId)) {
      throw new NotFoundError('Question not found');
    }

    const deleted = await ClarificationQuestion.findOneAndUpdate(
      { _id: questionId, analysisId, deletedAt: null },
      { $set: { deletedAt: new Date() } },
      { new: true }
    );

    if (!deleted) {
      throw new NotFoundError('Question not found');
    }

    await Analysis.updateOne({ _id: analysisId }, { $set: { updatedAt: new Date() } });
    await trySyncBriefAfterMutation(analysisId);

    res.json({
      success: true,
      data: {
        message: 'Question moved to Deleted tab',
        deletedQuestion: deleted.toJSON(),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function restoreQuestion(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    await requireQuestionEditor(analysisId, req.user!.id);
    const questionId = String(req.params.questionId);

    if (!mongoose.Types.ObjectId.isValid(questionId)) {
      throw new NotFoundError('Question not found');
    }

    const restored = await ClarificationQuestion.findOneAndUpdate(
      { _id: questionId, analysisId },
      { $set: { deletedAt: null } },
      { new: true }
    );

    if (!restored) {
      throw new NotFoundError('Question not found');
    }

    await Analysis.updateOne({ _id: analysisId }, { $set: { updatedAt: new Date() } });
    await trySyncBriefAfterMutation(analysisId);

    res.json({
      success: true,
      data: restored.toJSON(),
    });
  } catch (err) {
    next(err);
  }
}

export async function permanentDeleteQuestion(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    await requireQuestionEditor(analysisId, req.user!.id);
    const questionId = String(req.params.questionId);

    if (!mongoose.Types.ObjectId.isValid(questionId)) {
      throw new NotFoundError('Question not found');
    }

    const deleted = await ClarificationQuestion.findOneAndDelete({
      _id: questionId,
      analysisId,
    });

    if (!deleted) {
      throw new NotFoundError('Question not found');
    }

    await Analysis.updateOne({ _id: analysisId }, { $set: { updatedAt: new Date() } });
    await trySyncBriefAfterMutation(analysisId);

    res.json({
      success: true,
      data: { message: 'Question permanently deleted' },
    });
  } catch (err) {
    next(err);
  }
}

export async function answerQuestion(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const questionId = String(req.params.questionId);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);
    if (!access.canAnswerQuestions) {
      throw new ForbiddenError('Viewers cannot submit responses to clarification questions');
    }
    if (!mongoose.Types.ObjectId.isValid(questionId)) {
      throw new NotFoundError('Question not found');
    }

    const { response } = req.body as { response?: string };
    const trimmed = typeof response === 'string' ? response.trim() : '';
    if (!trimmed || trimmed.length > 3000) {
      throw new BadRequestError('Response must be between 1 and 3000 characters');
    }

    const question = await ClarificationQuestion.findOne({
      _id: questionId,
      analysisId,
      deletedAt: null,
    });
    if (!question) {
      throw new NotFoundError('Question not found');
    }
    if (question.resolved) {
      throw new ForbiddenError('Resolved clarification questions can no longer be edited');
    }

    // CLIENT_REVIEWER may edit their own answer until resolved; cannot overwrite another user's answer
    if (
      access.role === 'CLIENT_REVIEWER' &&
      question.clientRespondedBy &&
      String(question.clientRespondedBy) !== req.user!.id
    ) {
      throw new ForbiddenError('You can only edit your own response');
    }

    question.clientResponse = trimmed;
    question.clientRespondedBy = new mongoose.Types.ObjectId(req.user!.id);
    question.clientRespondedAt = new Date();
    await question.save();
    await question.populate('clientRespondedBy', 'name email');

    await Analysis.updateOne({ _id: analysisId }, { $set: { updatedAt: new Date() } });

    res.json({ success: true, data: question.toJSON() });
  } catch (err) {
    next(err);
  }
}
