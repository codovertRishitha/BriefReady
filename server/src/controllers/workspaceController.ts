import crypto from 'crypto';
import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth';
import { Analysis } from '../models/Analysis';
import { ProjectAccessRequest } from '../models/ProjectAccessRequest';
import { ProjectComment } from '../models/ProjectComment';
import { ProjectDecision } from '../models/ProjectDecision';
import { normalizeInviteRole, ProjectInvitation } from '../models/ProjectInvitation';
import {
  ASSIGNABLE_PROJECT_ROLES,
  normalizeProjectRole,
  ProjectMember,
} from '../models/ProjectMember';
import { ScopeItem } from '../models/ScopeItem';
import { User } from '../models/User';
import { Workspace } from '../models/Workspace';
import { WorkspaceMember } from '../models/WorkspaceMember';
import { resolveAnalysisAccess } from '../services/collaborationAuthService';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors';

function hashInviteToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function getWorkspaceSummary(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);

    const workspaceId = access.analysis.workspaceId ?? null;
    const [
      members,
      invitations,
      comments,
      decisions,
      owner,
      accessRequests,
      workspaceDoc,
      workspaceMembers,
    ] = await Promise.all([
      ProjectMember.find({ analysisId: access.analysis._id })
        .populate('userId', 'name email')
        .sort({ createdAt: 1 }),
      access.canManageMembers
        ? ProjectInvitation.find({
            analysisId: access.analysis._id,
            revokedAt: null,
          }).sort({ createdAt: -1 })
        : Promise.resolve([]),
      ProjectComment.find({ analysisId: access.analysis._id })
        .populate('authorId', 'name email')
        .sort({ createdAt: 1 }),
      ProjectDecision.find({ analysisId: access.analysis._id })
        .populate('decidedBy', 'name email')
        .sort({ createdAt: -1 }),
      User.findById(access.analysis.userId).select('name email'),
      access.canManageMembers
        ? ProjectAccessRequest.find({
            analysisId: access.analysis._id,
            status: 'PENDING',
          })
            .populate('userId', 'name email')
            .sort({ createdAt: -1 })
        : Promise.resolve([]),
      workspaceId ? Workspace.findById(workspaceId).select('name description') : Promise.resolve(null),
      access.canManageMembers && workspaceId
        ? WorkspaceMember.find({ workspaceId }).populate('userId', 'name email').sort({ createdAt: 1 })
        : Promise.resolve([]),
    ]);

    const existingMemberUserIds = new Set<string>([
      String(access.analysis.userId),
      ...members.map((m) =>
        String((m.userId as unknown as { _id?: mongoose.Types.ObjectId })?._id ?? m.userId)
      ),
    ]);

    const grantableWorkspaceMembers = workspaceMembers
      .filter((wm) => {
        const uid = String(
          (wm.userId as unknown as { _id?: mongoose.Types.ObjectId })?._id ?? wm.userId
        );
        return !existingMemberUserIds.has(uid);
      })
      .map((wm) => ({
        userId: String(
          (wm.userId as unknown as { _id?: mongoose.Types.ObjectId })?._id ?? wm.userId
        ),
        workspaceRole: wm.role,
        user: wm.userId,
      }));

    res.json({
      success: true,
      data: {
        role: access.role,
        workspaceId: workspaceId ? String(workspaceId) : null,
        workspace: workspaceDoc
          ? { id: String(workspaceDoc._id), name: workspaceDoc.name }
          : null,
        permissions: {
          canManageMembers: access.canManageMembers,
          canEditRequirements: access.canEditRequirements,
          canTriggerAi: access.canTriggerAi,
          canAnswerQuestions: access.canAnswerQuestions,
          canApproveScope: access.canApproveScope,
          canComment: access.canComment,
          canDeleteProject: access.canDeleteProject,
        },
        owner: owner ? owner.toJSON() : null,
        members: members.map((m) => ({
          id: String(m._id),
          role: normalizeProjectRole(m.role),
          joinedAt: m.joinedAt,
          user: m.userId,
        })),
        grantableWorkspaceMembers,
        accessRequests: accessRequests.map((r) => ({
          id: String(r._id),
          status: r.status,
          message: r.message,
          user: r.userId,
          createdAt: r.createdAt,
        })),
        invitations: invitations.map((inv) => inv.toJSON()),
        comments: comments.map((c) => ({
          id: String(c._id),
          targetType: c.targetType,
          targetId: c.targetId,
          body: c.body,
          editedAt: c.editedAt ?? null,
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
          author: c.authorId,
        })),
        decisions: decisions.map((d) => ({
          id: String(d._id),
          scopeItemId: d.scopeItemId ? String(d.scopeItemId) : null,
          supersedesId: d.supersedesId ? String(d.supersedesId) : null,
          decisionType: d.decisionType,
          summary: d.summary,
          createdAt: d.createdAt,
          decidedBy: d.decidedBy,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateProjectWorkspaceSettings(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);
    if (!access.canManageMembers) {
      throw new ForbiddenError('Only the project owner can change project sharing settings');
    }

    const { workspaceId } = req.body as { workspaceId?: string | null };
    if (workspaceId === null || workspaceId === '') {
      const previousWorkspaceId = access.analysis.workspaceId;
      access.analysis.workspaceId = null;
      await access.analysis.save();
      if (previousWorkspaceId) {
        await ProjectAccessRequest.deleteMany({
          analysisId: access.analysis._id,
          workspaceId: previousWorkspaceId,
          status: 'PENDING',
        });
      }
      res.json({ success: true, data: { workspaceId: null } });
      return;
    }

    if (!workspaceId || !mongoose.Types.ObjectId.isValid(workspaceId)) {
      throw new BadRequestError('Valid workspaceId or null is required');
    }

    // Owner must belong to the target workspace. A project belongs to at most ONE workspace.
    const ownerMembership = await WorkspaceMember.findOne({
      workspaceId: new mongoose.Types.ObjectId(workspaceId),
      userId: new mongoose.Types.ObjectId(req.user!.id),
    });
    if (!ownerMembership) {
      throw new ForbiddenError('You can only associate a project with a workspace you belong to');
    }

    const previousWorkspaceId = access.analysis.workspaceId
      ? String(access.analysis.workspaceId)
      : null;

    if (previousWorkspaceId && previousWorkspaceId !== workspaceId) {
      // Remove pending requests from the previous workspace when moving workspaces
      await ProjectAccessRequest.deleteMany({
        analysisId: access.analysis._id,
        workspaceId: new mongoose.Types.ObjectId(previousWorkspaceId),
        status: 'PENDING',
      });
    }

    access.analysis.workspaceId = new mongoose.Types.ObjectId(workspaceId);
    await access.analysis.save();

    res.json({ success: true, data: { workspaceId } });
  } catch (err) {
    next(err);
  }
}

export async function grantWorkspaceMemberAccess(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);
    if (!access.canManageMembers) {
      throw new ForbiddenError('Only the project owner can grant project access');
    }
    if (!access.analysis.workspaceId) {
      throw new BadRequestError('Associate this project with a workspace before granting workspace members');
    }

    const { userId, role } = req.body as { userId?: string; role?: string };
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      throw new BadRequestError('Valid userId is required');
    }
    const normalized = role ? normalizeInviteRole(role) : null;
    if (!normalized) {
      throw new BadRequestError('Project role must be EDITOR, CLIENT_REVIEWER, or VIEWER');
    }
    if (userId === String(access.analysis.userId)) {
      throw new BadRequestError('User is already the project owner');
    }

    // Must be an actual member of the project's single associated workspace
    const wsMember = await WorkspaceMember.findOne({
      workspaceId: access.analysis.workspaceId,
      userId: new mongoose.Types.ObjectId(userId),
    });
    if (!wsMember) {
      throw new ForbiddenError('User must be a member of the project workspace');
    }

    const member = await ProjectMember.findOneAndUpdate(
      { analysisId: access.analysis._id, userId: new mongoose.Types.ObjectId(userId) },
      {
        $set: { role: normalized },
        $setOnInsert: {
          invitedBy: new mongoose.Types.ObjectId(req.user!.id),
          joinedAt: new Date(),
        },
      },
      { new: true, upsert: true }
    ).populate('userId', 'name email');

    res.status(201).json({
      success: true,
      data: {
        id: String(member._id),
        role: normalizeProjectRole(member.role),
        joinedAt: member.joinedAt,
        user: member.userId,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateProjectMemberRole(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const memberId = String(req.params.memberId);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);
    if (!access.canManageMembers) {
      throw new ForbiddenError('Only the project owner can change project member roles');
    }
    if (!mongoose.Types.ObjectId.isValid(memberId)) {
      throw new NotFoundError('Member not found');
    }

    const { role } = req.body as { role?: string };
    const normalized = role ? normalizeInviteRole(role) : null;
    if (!normalized || !ASSIGNABLE_PROJECT_ROLES.includes(normalized)) {
      throw new BadRequestError('Project role must be EDITOR, CLIENT_REVIEWER, or VIEWER');
    }

    const member = await ProjectMember.findOneAndUpdate(
      { _id: memberId, analysisId: access.analysis._id },
      { $set: { role: normalized } },
      { new: true }
    );
    if (!member) {
      throw new NotFoundError('Member not found');
    }

    res.json({
      success: true,
      data: { id: String(member._id), role: normalized },
    });
  } catch (err) {
    next(err);
  }
}

export async function reviewProjectAccessRequest(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const requestId = String(req.params.requestId);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);
    if (!access.canManageMembers) {
      throw new ForbiddenError('Only the project owner can review project access requests');
    }
    if (!mongoose.Types.ObjectId.isValid(requestId)) {
      throw new NotFoundError('Access request not found');
    }

    const { action, role = 'VIEWER' } = req.body as {
      action?: 'APPROVE' | 'REJECT';
      role?: string;
    };
    if (action !== 'APPROVE' && action !== 'REJECT') {
      throw new BadRequestError('action must be APPROVE or REJECT');
    }
    const normalized = action === 'APPROVE' ? normalizeInviteRole(role) : null;
    if (action === 'APPROVE' && !normalized) {
      throw new BadRequestError('Assigned role must be EDITOR, CLIENT_REVIEWER, or VIEWER');
    }

    const accessReq = await ProjectAccessRequest.findOne({
      _id: requestId,
      analysisId: access.analysis._id,
    });
    if (!accessReq) {
      throw new NotFoundError('Access request not found');
    }
    if (accessReq.status !== 'PENDING') {
      throw new ConflictError('This access request has already been reviewed');
    }

    if (action === 'APPROVE' && access.analysis.workspaceId) {
      const stillInWorkspace = await WorkspaceMember.findOne({
        workspaceId: access.analysis.workspaceId,
        userId: accessReq.userId,
      });
      if (!stillInWorkspace) {
        throw new ForbiddenError('Requester is no longer a member of this workspace');
      }
    }

    accessReq.status = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    accessReq.assignedRole = action === 'APPROVE' ? normalized : null;
    accessReq.reviewedBy = new mongoose.Types.ObjectId(req.user!.id);
    accessReq.reviewedAt = new Date();
    await accessReq.save();

    if (action === 'APPROVE' && normalized) {
      await ProjectMember.findOneAndUpdate(
        { analysisId: access.analysis._id, userId: accessReq.userId },
        {
          $set: { role: normalized },
          $setOnInsert: {
            invitedBy: new mongoose.Types.ObjectId(req.user!.id),
            joinedAt: new Date(),
          },
        },
        { upsert: true }
      );
    }

    res.json({ success: true, data: { accessRequest: accessReq.toJSON() } });
  } catch (err) {
    next(err);
  }
}

export async function createInvitation(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);
    if (!access.canManageMembers) {
      throw new ForbiddenError('Only the project owner can create invitations');
    }

    const { role, expiresInHours = 72 } = req.body as {
      role?: string;
      expiresInHours?: number;
    };
    const normalizedRole = role ? normalizeInviteRole(role) : null;
    if (!normalizedRole) {
      throw new BadRequestError('Invitation role must be EDITOR, CLIENT_REVIEWER, or VIEWER');
    }
    const safeHours = Math.min(Math.max(Number(expiresInHours) || 72, 1), 24 * 30);

    const rawToken = crypto.randomBytes(24).toString('hex');
    const invitation = await ProjectInvitation.create({
      analysisId: access.analysis._id,
      tokenHash: hashInviteToken(rawToken),
      role: normalizedRole,
      createdBy: new mongoose.Types.ObjectId(req.user!.id),
      expiresAt: new Date(Date.now() + safeHours * 60 * 60 * 1000),
    });

    res.status(201).json({
      success: true,
      data: {
        invitation: invitation.toJSON(),
        inviteToken: rawToken,
        invitePath: `/invite/${rawToken}`,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function revokeInvitation(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const inviteId = String(req.params.inviteId);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);
    if (!access.canManageMembers) {
      throw new ForbiddenError('Only the project owner can revoke invitations');
    }
    if (!mongoose.Types.ObjectId.isValid(inviteId)) {
      throw new NotFoundError('Invitation not found');
    }

    const invite = await ProjectInvitation.findOneAndUpdate(
      { _id: inviteId, analysisId: access.analysis._id },
      { revokedAt: new Date() },
      { new: true }
    );
    if (!invite) {
      throw new NotFoundError('Invitation not found');
    }

    res.json({ success: true, data: { invitation: invite.toJSON() } });
  } catch (err) {
    next(err);
  }
}

export async function acceptInvitation(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { token } = req.body as { token?: string };
    if (!token || typeof token !== 'string' || token.trim().length < 16) {
      throw new BadRequestError('Valid invitation token is required');
    }

    const invite = await ProjectInvitation.findOne({
      tokenHash: hashInviteToken(token.trim()),
    });
    if (!invite) {
      throw new NotFoundError('Invitation not found or invalid');
    }
    if (invite.revokedAt) {
      throw new ForbiddenError('This invitation has been revoked');
    }
    if (invite.expiresAt.getTime() < Date.now()) {
      throw new ForbiddenError('This invitation has expired');
    }
    if (invite.acceptedBy && String(invite.acceptedBy) !== req.user!.id) {
      throw new ForbiddenError('This invitation has already been used by another account');
    }

    const normalizedRole = normalizeInviteRole(invite.role) ?? 'VIEWER';
    const existingMember = await ProjectMember.findOne({
      analysisId: invite.analysisId,
      userId: new mongoose.Types.ObjectId(req.user!.id),
    });

    if (!existingMember) {
      await ProjectMember.create({
        analysisId: invite.analysisId,
        userId: new mongoose.Types.ObjectId(req.user!.id),
        role: normalizedRole,
        invitedBy: invite.createdBy,
      });
    }

    if (!invite.acceptedAt) {
      invite.acceptedBy = new mongoose.Types.ObjectId(req.user!.id);
      invite.acceptedAt = new Date();
      await invite.save();
    }

    res.json({
      success: true,
      data: {
        analysisId: String(invite.analysisId),
        role: existingMember ? normalizeProjectRole(existingMember.role) : normalizedRole,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function revokeMember(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const memberId = String(req.params.memberId);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);
    if (!access.canManageMembers) {
      throw new ForbiddenError('Only the project owner can remove members');
    }
    if (!mongoose.Types.ObjectId.isValid(memberId)) {
      throw new NotFoundError('Member not found');
    }

    const deleted = await ProjectMember.findOneAndDelete({
      _id: memberId,
      analysisId: access.analysis._id,
    });
    if (!deleted) {
      throw new NotFoundError('Member not found');
    }

    res.json({ success: true, data: { removedMemberId: memberId } });
  } catch (err) {
    next(err);
  }
}

export async function addComment(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);
    if (!access.canComment) {
      throw new ForbiddenError('Viewers have read-only access and cannot post comments');
    }

    const { targetType = 'GENERAL', targetId = '', body } = req.body as {
      targetType?: 'GENERAL' | 'REQUIREMENT' | 'QUESTION' | 'SCOPE';
      targetId?: string;
      body?: string;
    };
    const trimmed = typeof body === 'string' ? body.trim() : '';
    if (!trimmed || trimmed.length > 2000) {
      throw new BadRequestError('Comment body must be between 1 and 2000 characters');
    }

    const comment = await ProjectComment.create({
      analysisId: access.analysis._id,
      authorId: new mongoose.Types.ObjectId(req.user!.id),
      targetType,
      targetId: String(targetId || '').slice(0, 120),
      body: trimmed,
    });
    await comment.populate('authorId', 'name email');

    res.status(201).json({
      success: true,
      data: {
        id: String(comment._id),
        targetType: comment.targetType,
        targetId: comment.targetId,
        body: comment.body,
        editedAt: comment.editedAt ?? null,
        createdAt: comment.createdAt,
        updatedAt: comment.updatedAt,
        author: comment.authorId,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function editComment(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const commentId = String(req.params.commentId);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);
    if (!access.canComment) {
      throw new ForbiddenError('Viewers have read-only access and cannot edit comments');
    }
    if (!mongoose.Types.ObjectId.isValid(commentId)) {
      throw new NotFoundError('Comment not found');
    }

    const { body } = req.body as { body?: string };
    const trimmed = typeof body === 'string' ? body.trim() : '';
    if (!trimmed || trimmed.length > 2000) {
      throw new BadRequestError('Comment body must be between 1 and 2000 characters');
    }

    const comment = await ProjectComment.findOne({
      _id: commentId,
      analysisId: access.analysis._id,
    });
    if (!comment) {
      throw new NotFoundError('Comment not found');
    }
    if (String(comment.authorId) !== req.user!.id) {
      throw new ForbiddenError('You can only edit your own comments');
    }

    comment.body = trimmed;
    comment.editedAt = new Date();
    await comment.save();
    await comment.populate('authorId', 'name email');

    res.json({
      success: true,
      data: {
        id: String(comment._id),
        targetType: comment.targetType,
        targetId: comment.targetId,
        body: comment.body,
        editedAt: comment.editedAt,
        createdAt: comment.createdAt,
        updatedAt: comment.updatedAt,
        author: comment.authorId,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteComment(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const commentId = String(req.params.commentId);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);
    if (!access.canComment) {
      throw new ForbiddenError('Viewers have read-only access and cannot delete comments');
    }
    if (!mongoose.Types.ObjectId.isValid(commentId)) {
      throw new NotFoundError('Comment not found');
    }

    const comment = await ProjectComment.findOne({
      _id: commentId,
      analysisId: access.analysis._id,
    });
    if (!comment) {
      throw new NotFoundError('Comment not found');
    }
    if (String(comment.authorId) !== req.user!.id && !access.isOwner) {
      throw new ForbiddenError('You can only delete your own comments');
    }

    await ProjectComment.deleteOne({ _id: comment._id });
    res.json({ success: true, data: { deletedCommentId: commentId } });
  } catch (err) {
    next(err);
  }
}

export async function recordDecision(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);
    if (!access.canComment) {
      throw new ForbiddenError('Viewers have read-only access and cannot record decisions');
    }

    const { decisionType, summary, scopeItemId, supersedesId } = req.body as {
      decisionType?: 'SCOPE_APPROVAL' | 'SCOPE_REJECTION' | 'DECISION_NOTE';
      summary?: string;
      scopeItemId?: string;
      supersedesId?: string;
    };

    if (
      decisionType !== 'SCOPE_APPROVAL' &&
      decisionType !== 'SCOPE_REJECTION' &&
      decisionType !== 'DECISION_NOTE'
    ) {
      throw new BadRequestError('Invalid decisionType');
    }

    if (
      (decisionType === 'SCOPE_APPROVAL' || decisionType === 'SCOPE_REJECTION') &&
      !access.canApproveScope
    ) {
      throw new ForbiddenError(
        'Only the project owner or client reviewer can approve or reject scope'
      );
    }

    const trimmedSummary = typeof summary === 'string' ? summary.trim() : '';
    if (!trimmedSummary || trimmedSummary.length > 1000) {
      throw new BadRequestError('Decision summary must be between 1 and 1000 characters');
    }

    let validScopeId: mongoose.Types.ObjectId | null = null;
    if (scopeItemId) {
      if (!mongoose.Types.ObjectId.isValid(scopeItemId)) {
        throw new BadRequestError('Invalid scopeItemId');
      }
      const item = await ScopeItem.findOne({
        _id: scopeItemId,
        analysisId: access.analysis._id,
      });
      if (!item) {
        throw new NotFoundError('Scope item not found in this analysis');
      }
      validScopeId = item._id;
      if (decisionType === 'SCOPE_APPROVAL') {
        item.selected = true;
        await item.save();
      } else if (decisionType === 'SCOPE_REJECTION') {
        item.selected = false;
        await item.save();
      }
    }

    let validSupersedesId: mongoose.Types.ObjectId | null = null;
    if (supersedesId) {
      if (!mongoose.Types.ObjectId.isValid(supersedesId)) {
        throw new BadRequestError('Invalid supersedesId');
      }
      const prior = await ProjectDecision.findOne({
        _id: supersedesId,
        analysisId: access.analysis._id,
      }).select('_id');
      if (!prior) {
        throw new NotFoundError('Prior decision not found in this project');
      }
      validSupersedesId = prior._id;
    }

    const decision = await ProjectDecision.create({
      analysisId: access.analysis._id,
      scopeItemId: validScopeId,
      supersedesId: validSupersedesId,
      decisionType,
      summary: trimmedSummary,
      decidedBy: new mongoose.Types.ObjectId(req.user!.id),
    });
    await decision.populate('decidedBy', 'name email');

    res.status(201).json({
      success: true,
      data: {
        id: String(decision._id),
        scopeItemId: decision.scopeItemId ? String(decision.scopeItemId) : null,
        supersedesId: decision.supersedesId ? String(decision.supersedesId) : null,
        decisionType: decision.decisionType,
        summary: decision.summary,
        createdAt: decision.createdAt,
        decidedBy: decision.decidedBy,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function ensureAnalysisIsAccessible(analysisId: string, userId: string) {
  return Analysis.findById(analysisId).then(async () => resolveAnalysisAccess(analysisId, userId));
}

export async function getCollaborationHub(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const memberships = await ProjectMember.find({ userId }).select('analysisId role').lean();
    const memberRoleMap = new Map(
      memberships.map((m) => [String(m.analysisId), normalizeProjectRole(m.role)])
    );
    const memberAnalysisIds = memberships.map((m) => m.analysisId);

    const accessClauses: Record<string, unknown>[] = [
      { userId: new mongoose.Types.ObjectId(userId) },
    ];
    if (memberAnalysisIds.length > 0) {
      accessClauses.push({ _id: { $in: memberAnalysisIds } });
    }

    const analyses = await Analysis.find({ $or: accessClauses })
      .select('projectTitle status userId workspaceId createdAt updatedAt')
      .sort({ updatedAt: -1 })
      .lean();

    const analysisIds = analyses.map((a) => a._id);
    const ownedAnalysisIds = analyses
      .filter((a) => String(a.userId) === userId)
      .map((a) => a._id);
    const workspaceIds = Array.from(
      new Set(
        analyses
          .map((a) => (a.workspaceId ? String(a.workspaceId) : null))
          .filter((id): id is string => Boolean(id))
      )
    ).map((id) => new mongoose.Types.ObjectId(id));

    const [workspaces, memberCounts, pendingRequests] = await Promise.all([
      workspaceIds.length > 0
        ? Workspace.find({ _id: { $in: workspaceIds } }).select('name').lean()
        : Promise.resolve([]),
      analysisIds.length > 0
        ? ProjectMember.aggregate([
            { $match: { analysisId: { $in: analysisIds } } },
            { $group: { _id: '$analysisId', count: { $sum: 1 } } },
          ])
        : Promise.resolve([]),
      ownedAnalysisIds.length > 0
        ? ProjectAccessRequest.find({
            analysisId: { $in: ownedAnalysisIds },
            status: 'PENDING',
          })
            .populate('userId', 'name email')
            .sort({ createdAt: -1 })
            .lean()
        : Promise.resolve([]),
    ]);

    const workspaceNameMap = new Map(workspaces.map((w) => [String(w._id), w.name]));
    const memberCountMap = new Map(memberCounts.map((c) => [String(c._id), c.count as number]));

    const pendingCountByAnalysis = new Map<string, number>();
    for (const r of pendingRequests) {
      const aid = String(r.analysisId);
      pendingCountByAnalysis.set(aid, (pendingCountByAnalysis.get(aid) ?? 0) + 1);
    }

    const analysisMap = new Map(analyses.map((a) => [String(a._id), a]));

    const projects = analyses.map((a) => {
      const id = String(a._id);
      const isOwner = String(a.userId) === userId;
      const memberRole = isOwner ? 'PROJECT_OWNER' : memberRoleMap.get(id) ?? 'VIEWER';
      const wsId = a.workspaceId ? String(a.workspaceId) : null;
      return {
        id,
        projectTitle: a.projectTitle,
        status: a.status,
        memberRole,
        isOwner,
        workspaceId: wsId,
        workspaceName: wsId ? workspaceNameMap.get(wsId) ?? null : null,
        memberCount: memberCountMap.get(id) ?? 0,
        pendingRequestCount: isOwner ? pendingCountByAnalysis.get(id) ?? 0 : 0,
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
      };
    });

    const formattedRequests = pendingRequests.map((r) => {
      const aid = String(r.analysisId);
      const proj = analysisMap.get(aid);
      const wsId = r.workspaceId ? String(r.workspaceId) : proj?.workspaceId ? String(proj.workspaceId) : null;
      const reqUser = r.userId as unknown as {
        _id?: mongoose.Types.ObjectId;
        name?: string;
        email?: string;
      } | null;
      return {
        id: String(r._id),
        analysisId: aid,
        projectTitle: proj?.projectTitle ?? 'Project',
        workspaceId: wsId,
        workspaceName: wsId ? workspaceNameMap.get(wsId) ?? null : null,
        message: r.message ?? '',
        createdAt: r.createdAt,
        user: reqUser
          ? {
              id: String(reqUser._id ?? r.userId),
              name: reqUser.name ?? '',
              email: reqUser.email ?? '',
            }
          : { id: String(r.userId), name: '', email: '' },
      };
    });

    res.json({
      success: true,
      data: {
        projects,
        pendingAccessRequests: formattedRequests,
      },
    });
  } catch (err) {
    next(err);
  }
}
