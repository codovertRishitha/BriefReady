import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth';
import { Analysis } from '../models/Analysis';
import { ClarificationQuestion } from '../models/ClarificationQuestion';
import { ScopeItem } from '../models/ScopeItem';
import { ShareLink, ShareScope } from '../models/ShareLink';
import { ForbiddenError, NotFoundError } from '../utils/errors';

export async function createShareLink(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(analysisId)) {
      throw new NotFoundError('Analysis not found');
    }

    const analysis = await Analysis.findById(analysisId).select('userId');
    if (!analysis) {
      throw new NotFoundError('Analysis not found');
    }
    if (String(analysis.userId) !== req.user!.id) {
      throw new ForbiddenError('You do not have permission to share this analysis');
    }

    const { scope, expiresInDays } = req.body as {
      scope: ShareScope;
      expiresInDays?: number;
    };

    const token = crypto.randomBytes(24).toString('base64url');
    const expiresAt = expiresInDays
      ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000)
      : null;

    const shareLink = await ShareLink.create({
      analysisId: analysis._id,
      token,
      scope,
      expiresAt,
    });

    res.status(201).json({
      success: true,
      data: shareLink.toJSON(),
    });
  } catch (err) {
    next(err);
  }
}

export async function revokeShareLink(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const shareId = String(req.params.shareId);

    if (!mongoose.Types.ObjectId.isValid(analysisId) || !mongoose.Types.ObjectId.isValid(shareId)) {
      throw new NotFoundError('Share link not found');
    }

    const analysis = await Analysis.findById(analysisId).select('userId');
    if (!analysis) {
      throw new NotFoundError('Analysis not found');
    }
    if (String(analysis.userId) !== req.user!.id) {
      throw new ForbiddenError('You do not have permission to revoke this share link');
    }

    const deleted = await ShareLink.findOneAndDelete({ _id: shareId, analysisId: analysis._id });
    if (!deleted) {
      throw new NotFoundError('Share link not found');
    }

    res.json({
      success: true,
      data: { message: 'Share link revoked' },
    });
  } catch (err) {
    next(err);
  }
}

export async function getSharedAnalysis(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { token } = req.params;
    const shareLink = await ShareLink.findOne({ token });

    if (!shareLink) {
      throw new NotFoundError('Shared brief not found or link has been revoked');
    }

    if (shareLink.expiresAt && shareLink.expiresAt.getTime() < Date.now()) {
      throw new NotFoundError('This share link has expired');
    }

    const analysis = await Analysis.findById(shareLink.analysisId);
    if (!analysis) {
      throw new NotFoundError('Analysis no longer exists');
    }

    const [questions, scopeItems] = await Promise.all([
      shareLink.scope === 'FULL' || shareLink.scope === 'QUESTIONS'
        ? ClarificationQuestion.find({ analysisId: analysis._id, deletedAt: null }).sort({
            order: 1,
          })
        : Promise.resolve([]),
      shareLink.scope === 'FULL' || shareLink.scope === 'SCOPE'
        ? ScopeItem.find({ analysisId: analysis._id }).sort({ order: 1 })
        : Promise.resolve([]),
    ]);

    // Explicitly sanitize: never expose userId or private account fields
    res.json({
      success: true,
      data: {
        scope: shareLink.scope,
        createdAt: shareLink.createdAt,
        expiresAt: shareLink.expiresAt,
        analysis: {
          id: String(analysis._id),
          projectTitle: analysis.projectTitle,
          originalRequest: analysis.originalRequest,
          status: analysis.status,
          confirmedRequirements:
            shareLink.scope === 'FULL' || shareLink.scope === 'ANALYSIS'
              ? analysis.confirmedRequirements
              : [],
          unclearRequirements:
            shareLink.scope === 'FULL' || shareLink.scope === 'ANALYSIS'
              ? analysis.unclearRequirements
              : [],
          missingInformation:
            shareLink.scope === 'FULL' || shareLink.scope === 'ANALYSIS'
              ? analysis.missingInformation
              : [],
          ambiguityAnalysis:
            shareLink.scope === 'FULL' || shareLink.scope === 'ANALYSIS'
              ? analysis.ambiguityAnalysis
              : [],
          assumptionAnalysis:
            shareLink.scope === 'FULL' || shareLink.scope === 'ANALYSIS'
              ? analysis.assumptionAnalysis
              : [],
          dependencyAnalysis:
            shareLink.scope === 'FULL' || shareLink.scope === 'ANALYSIS'
              ? analysis.dependencyAnalysis
              : [],
          finalBrief: shareLink.scope === 'FULL' ? analysis.finalBrief || '' : '',
          updatedAt: analysis.updatedAt,
        },
        questions: questions.map((q) => q.toJSON()),
        scopeItems: scopeItems.map((s) => s.toJSON()),
      },
    });
  } catch (err) {
    next(err);
  }
}
