import mongoose from 'mongoose';
import { IWorkspace, Workspace } from '../models/Workspace';
import { IWorkspaceMember, WorkspaceMember, WorkspaceRole } from '../models/WorkspaceMember';
import { ForbiddenError, NotFoundError } from '../utils/errors';

export interface WorkspaceAccessResult {
  workspace: IWorkspace;
  membership: IWorkspaceMember;
  role: WorkspaceRole;
  isOwner: boolean;
  isAdmin: boolean;
  canInvite: boolean;
  canManageMembers: boolean;
  canManageSettings: boolean;
  canTransferOwnership: boolean;
  canDeleteWorkspace: boolean;
}

export async function resolveWorkspaceAccess(
  workspaceId: string,
  userId: string
): Promise<WorkspaceAccessResult> {
  if (!mongoose.Types.ObjectId.isValid(workspaceId)) {
    throw new NotFoundError('Workspace not found');
  }

  const workspace = await Workspace.findById(workspaceId);
  if (!workspace) {
    throw new NotFoundError('Workspace not found');
  }

  const membership = await WorkspaceMember.findOne({
    workspaceId: workspace._id,
    userId: new mongoose.Types.ObjectId(userId),
  });

  if (!membership) {
    throw new ForbiddenError('You do not have access to this workspace');
  }

  const role: WorkspaceRole =
    String(workspace.ownerId) === userId ? 'WORKSPACE_OWNER' : membership.role;
  const isOwner = role === 'WORKSPACE_OWNER';
  const isAdmin = role === 'WORKSPACE_ADMIN';

  return {
    workspace,
    membership,
    role,
    isOwner,
    isAdmin,
    canInvite: isOwner || isAdmin,
    canManageMembers: isOwner || isAdmin,
    canManageSettings: isOwner || isAdmin,
    canTransferOwnership: isOwner,
    canDeleteWorkspace: isOwner,
  };
}
