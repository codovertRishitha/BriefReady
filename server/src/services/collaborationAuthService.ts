import mongoose from 'mongoose';
import { Analysis, IAnalysis } from '../models/Analysis';
import {
  NormalizedProjectRole,
  normalizeProjectRole,
  ProjectMember,
} from '../models/ProjectMember';
import { ForbiddenError, NotFoundError } from '../utils/errors';

export interface AnalysisAccessResult {
  analysis: IAnalysis;
  role: NormalizedProjectRole;
  isOwner: boolean;
  canManageMembers: boolean;
  canEditRequirements: boolean;
  canTriggerAi: boolean;
  canAnswerQuestions: boolean;
  canApproveScope: boolean;
  canComment: boolean;
  canDeleteProject: boolean;
  canChangeModel: boolean;
}

/**
 * Resolves project-level authorization strictly from project ownership or an explicit
 * ProjectMember record. Workspace membership (including WORKSPACE_OWNER / WORKSPACE_ADMIN)
 * MUST NEVER grant access to a project.
 */
export async function resolveAnalysisAccess(
  analysisId: string,
  userId: string
): Promise<AnalysisAccessResult> {
  if (!mongoose.Types.ObjectId.isValid(analysisId)) {
    throw new NotFoundError('Analysis not found');
  }

  const analysis = await Analysis.findById(analysisId);
  if (!analysis) {
    throw new NotFoundError('Analysis not found');
  }

  if (String(analysis.userId) === userId) {
    return buildAccessResult(analysis, 'PROJECT_OWNER');
  }

  const membership = await ProjectMember.findOne({
    analysisId: analysis._id,
    userId: new mongoose.Types.ObjectId(userId),
  });

  if (!membership) {
    throw new ForbiddenError('You do not have access to this project');
  }

  return buildAccessResult(analysis, normalizeProjectRole(membership.role));
}

function buildAccessResult(
  analysis: IAnalysis,
  role: NormalizedProjectRole
): AnalysisAccessResult {
  const isOwner = role === 'PROJECT_OWNER';
  const isEditor = role === 'EDITOR';
  const isClientReviewer = role === 'CLIENT_REVIEWER';
  const isPrivate = !analysis.workspaceId;

  return {
    analysis,
    role,
    isOwner,
    canManageMembers: isOwner,
    canEditRequirements: isOwner || isEditor,
    canTriggerAi: isOwner || isEditor,
    canAnswerQuestions: isOwner || isEditor || isClientReviewer,
    canApproveScope: isOwner || isEditor || isClientReviewer,
    canComment: isOwner || isEditor || isClientReviewer,
    canDeleteProject: isOwner,
    // Private analyses: all authorized members can change model.
    // Workspace analyses: PROJECT_OWNER only.
    canChangeModel: isPrivate ? true : isOwner,
  };
}
