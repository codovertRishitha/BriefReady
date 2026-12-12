import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth';
import { Analysis } from '../models/Analysis';
import { ClarificationQuestion } from '../models/ClarificationQuestion';
import { trySyncBriefAfterMutation } from '../services/briefSyncService';
import { ForbiddenError, NotFoundError } from '../utils/errors';

async function verifyAnalysisOwnership(analysisId: string, userId: string): Promise<void> {
  if (!mongoose.Types.ObjectId.isValid(analysisId)) {
    throw new NotFoundError('Analysis not found');
  }
  const analysis = await Analysis.findById(analysisId).select('userId');
  if (!analysis) {
    throw new NotFoundError('Analysis not found');
  }
  if (String(analysis.userId) !== userId) {
    throw new ForbiddenError('You do not have permission to modify this analysis');
  }
}

export async function getQuestions(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    await verifyAnalysisOwnership(analysisId, req.user!.id);
    const questions = await ClarificationQuestion.find({ analysisId, deletedAt: null }).sort({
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
    await verifyAnalysisOwnership(analysisId, req.user!.id);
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
    await verifyAnalysisOwnership(analysisId, req.user!.id);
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
    await verifyAnalysisOwnership(analysisId, req.user!.id);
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
    await verifyAnalysisOwnership(analysisId, req.user!.id);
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
    await verifyAnalysisOwnership(analysisId, req.user!.id);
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
