import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth';
import { Analysis } from '../models/Analysis';
import { synchronizeBriefForAnalysis } from '../services/briefSyncService';
import { AppError, ForbiddenError, NotFoundError } from '../utils/errors';

export async function syncBrief(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(analysisId)) {
      throw new NotFoundError('Analysis not found');
    }

    const existing = await Analysis.findById(analysisId).select('userId');
    if (!existing) {
      throw new NotFoundError('Analysis not found');
    }
    if (String(existing.userId) !== req.user!.id) {
      throw new ForbiddenError('You do not have permission to synchronize this brief');
    }

    const force = Boolean((req.body as { force?: boolean } | undefined)?.force);
    const result = await synchronizeBriefForAnalysis(analysisId, { force });

    if (result.reason === 'FAILED') {
      throw new AppError(
        result.error || 'Failed to synchronize final project brief',
        502,
        'BRIEF_SYNC_FAILED'
      );
    }

    res.json({
      success: true,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}
