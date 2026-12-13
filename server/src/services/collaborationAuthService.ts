import mongoose from 'mongoose';
import { Analysis, IAnalysis } from '../models/Analysis';
import { ProjectMember, ProjectRole } from '../models/ProjectMember';
import { ForbiddenError, NotFoundError } from '../utils/errors';

export interface AnalysisAccessResult {
  analysis: IAnalysis;
  role: ProjectRole;
  isOwner: boolean;
  canManageMembers: boolean;
  canEditRequirements: boolean;
  canApproveScope: boolean;
  canComment: boolean;
}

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
    return {
      analysis,
      role: 'OWNER',
      isOwner: true,
      canManageMembers: true,
      canEditRequirements: true,
      canApproveScope: true,
      canComment: true,
    };
  }

  const membership = await ProjectMember.findOne({
    analysisId: analysis._id,
    userId: new mongoose.Types.ObjectId(userId),
  });

  if (!membership) {
    throw new ForbiddenError('You do not have access to this project workspace');
  }

  const role = membership.role;
  return {
    analysis,
    role,
    isOwner: role === 'OWNER',
    canManageMembers: role === 'OWNER',
    canEditRequirements: role === 'OWNER' || role === 'TEAM_MEMBER',
    canApproveScope: role === 'OWNER' || role === 'CLIENT',
    canComment: true,
  };
}
