import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth';
import { Analysis } from '../models/Analysis';
import { ScopeItem } from '../models/ScopeItem';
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

export async function getScopeItems(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    await verifyAnalysisOwnership(analysisId, req.user!.id);
    const items = await ScopeItem.find({ analysisId }).sort({
      order: 1,
      createdAt: 1,
    });
    res.json({
      success: true,
      data: items.map((s) => s.toJSON()),
    });
  } catch (err) {
    next(err);
  }
}

export async function createScopeItem(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    await verifyAnalysisOwnership(analysisId, req.user!.id);
    const count = await ScopeItem.countDocuments({
      analysisId,
      isOptionalRecommendation: Boolean(req.body.isOptionalRecommendation),
    });

    const item = await ScopeItem.create({
      ...req.body,
      analysisId,
      order: count + 1,
    });

    await Analysis.updateOne({ _id: analysisId }, { $set: { updatedAt: new Date() } });
    await trySyncBriefAfterMutation(analysisId);

    res.status(201).json({
      success: true,
      data: item.toJSON(),
    });
  } catch (err) {
    next(err);
  }
}

export async function updateScopeItem(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    await verifyAnalysisOwnership(analysisId, req.user!.id);
    const { id, ...updates } = req.body as { id: string; [key: string]: unknown };

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new NotFoundError('Scope item not found');
    }

    const item = await ScopeItem.findOneAndUpdate(
      { _id: id, analysisId },
      { $set: updates },
      { new: true }
    );

    if (!item) {
      throw new NotFoundError('Scope item not found');
    }

    await Analysis.updateOne({ _id: analysisId }, { $set: { updatedAt: new Date() } });
    await trySyncBriefAfterMutation(analysisId);

    res.json({
      success: true,
      data: item.toJSON(),
    });
  } catch (err) {
    next(err);
  }
}

export async function bulkUpdateScopeItems(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    await verifyAnalysisOwnership(analysisId, req.user!.id);
    const { action, isOptionalRecommendation } = req.body as {
      action: 'SELECT_ALL' | 'CLEAR_ALL';
      isOptionalRecommendation: boolean;
    };

    await ScopeItem.updateMany(
      { analysisId, isOptionalRecommendation },
      { $set: { selected: action === 'SELECT_ALL' } }
    );

    const items = await ScopeItem.find({ analysisId }).sort({
      order: 1,
      createdAt: 1,
    });

    await Analysis.updateOne({ _id: analysisId }, { $set: { updatedAt: new Date() } });
    await trySyncBriefAfterMutation(analysisId);

    res.json({
      success: true,
      data: items.map((s) => s.toJSON()),
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteScopeItem(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    await verifyAnalysisOwnership(analysisId, req.user!.id);
    const itemId = String(req.params.itemId);

    if (!mongoose.Types.ObjectId.isValid(itemId)) {
      throw new NotFoundError('Scope item not found');
    }

    const deleted = await ScopeItem.findOneAndDelete({
      _id: itemId,
      analysisId,
    });

    if (!deleted) {
      throw new NotFoundError('Scope item not found');
    }

    await Analysis.updateOne({ _id: analysisId }, { $set: { updatedAt: new Date() } });
    await trySyncBriefAfterMutation(analysisId);

    res.json({
      success: true,
      data: { message: 'Scope item deleted' },
    });
  } catch (err) {
    next(err);
  }
}
