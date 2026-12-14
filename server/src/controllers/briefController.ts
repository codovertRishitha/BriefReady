import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { synchronizeBriefForAnalysis } from '../services/briefSyncService';
import { resolveAnalysisAccess } from '../services/collaborationAuthService';
import { AppError, ForbiddenError } from '../utils/errors';

export async function syncBrief(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);
    if (!access.canTriggerAi) {
      throw new ForbiddenError('Only the project owner or editors can synchronize this brief');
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
