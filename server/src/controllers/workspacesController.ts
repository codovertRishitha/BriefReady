import crypto from 'crypto';
import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth';
import { Analysis } from '../models/Analysis';
import { ProjectAccessRequest } from '../models/ProjectAccessRequest';
import { normalizeProjectRole, ProjectMember } from '../models/ProjectMember';
import { User } from '../models/User';
import { Workspace } from '../models/Workspace';
import { WorkspaceInviteRole, WorkspaceInvitation } from '../models/WorkspaceInvitation';
import { WorkspaceJoinRequest } from '../models/WorkspaceJoinRequest';
import { WorkspaceMember, WorkspaceRole } from '../models/WorkspaceMember';
import { resolveWorkspaceAccess } from '../services/workspaceAuthService';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors';

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function isDuplicateKeyError(err: unknown): boolean {
  return Boolean(
    err && typeof err === 'object' && 'code' in err && (err as { code?: number }).code === 11000
  );
}

export async function listWorkspaces(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = new mongoose.Types.ObjectId(req.user!.id);
    const memberships = await WorkspaceMember.find({ userId }).sort({ createdAt: -1 }).lean();

    if (memberships.length === 0) {
      res.json({ success: true, data: [] });
      return;
    }

    const workspaceIds = memberships.map((m) => m.workspaceId);
    const [workspaces, memberCounts, memberProjectLinks, ownedProjects] = await Promise.all([
      Workspace.find({ _id: { $in: workspaceIds } }).lean(),
      WorkspaceMember.aggregate([
        { $match: { workspaceId: { $in: workspaceIds } } },
        { $group: { _id: '$workspaceId', count: { $sum: 1 } } },
      ]),
      ProjectMember.find({ userId }).select('analysisId').lean(),
      Analysis.find({ userId, workspaceId: { $in: workspaceIds } })
        .select('_id workspaceId')
        .lean(),
    ]);

    const sharedIds = memberProjectLinks.map((p) => p.analysisId);
    const sharedWorkspaceProjects =
      sharedIds.length > 0
        ? await Analysis.find({
            _id: { $in: sharedIds },
            workspaceId: { $in: workspaceIds },
          })
            .select('_id workspaceId')
            .lean()
        : [];

    const memberCountMap = new Map(memberCounts.map((c) => [String(c._id), c.count as number]));
    const accessibleMap = new Map<string, Set<string>>();
    for (const p of [...ownedProjects, ...sharedWorkspaceProjects]) {
      const wsKey = String(p.workspaceId);
      if (!accessibleMap.has(wsKey)) accessibleMap.set(wsKey, new Set());
      accessibleMap.get(wsKey)!.add(String(p._id));
    }

    const roleMap = new Map(memberships.map((m) => [String(m.workspaceId), m.role]));
    const items = workspaces.map((ws) => {
      const id = String(ws._id);
      const role: WorkspaceRole =
        String(ws.ownerId) === req.user!.id ? 'WORKSPACE_OWNER' : roleMap.get(id) ?? 'WORKSPACE_MEMBER';
      return {
        id,
        name: ws.name,
        description: ws.description,
        ownerId: String(ws.ownerId),
        role,
        memberCount: memberCountMap.get(id) ?? 1,
        accessibleProjectCount: accessibleMap.get(id)?.size ?? 0,
        createdAt: ws.createdAt,
        updatedAt: ws.updatedAt,
      };
    });

    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
}

export async function createWorkspace(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { name, description = '', initialProjectIds = [] } = req.body as {
      name?: string;
      description?: string;
      initialProjectIds?: string[];
    };
    const trimmedName = typeof name === 'string' ? name.trim() : '';
    if (trimmedName.length < 2 || trimmedName.length > 120) {
      throw new BadRequestError('Workspace name must be between 2 and 120 characters');
    }
    const trimmedDesc = typeof description === 'string' ? description.trim().slice(0, 500) : '';
    const userId = new mongoose.Types.ObjectId(req.user!.id);

    const workspace = await Workspace.create({
      name: trimmedName,
      description: trimmedDesc,
      ownerId: userId,
    });

    await WorkspaceMember.create({
      workspaceId: workspace._id,
      userId,
      role: 'WORKSPACE_OWNER',
      invitedBy: userId,
    });

    // Attach only eligible PRIVATE projects owned by the creator — never silently transfer.
    let attachedCount = 0;
    if (Array.isArray(initialProjectIds) && initialProjectIds.length > 0) {
      const validIds = initialProjectIds
        .filter((pid): pid is string => typeof pid === 'string' && mongoose.Types.ObjectId.isValid(pid))
        .map((pid) => new mongoose.Types.ObjectId(pid));
      if (validIds.length > 0) {
        const resUpdate = await Analysis.updateMany(
          {
            _id: { $in: validIds },
            userId,
            $or: [{ workspaceId: null }, { workspaceId: { $exists: false } }],
          },
          { $set: { workspaceId: workspace._id } }
        );
        attachedCount = resUpdate.modifiedCount;
      }
    }

    res.status(201).json({
      success: true,
      data: {
        ...workspace.toJSON(),
        role: 'WORKSPACE_OWNER' as WorkspaceRole,
        memberCount: 1,
        accessibleProjectCount: attachedCount,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getWorkspaceDetail(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workspaceId = String(req.params.workspaceId);
    const userId = new mongoose.Types.ObjectId(req.user!.id);
    const access = await resolveWorkspaceAccess(workspaceId, req.user!.id);

    const [
      members,
      invitations,
      joinRequests,
      workspaceProjects,
      userProjectMemberships,
      userAccessRequests,
    ] = await Promise.all([
      WorkspaceMember.find({ workspaceId: access.workspace._id })
        .populate('userId', 'name email')
        .sort({ createdAt: 1 }),
      access.canInvite
        ? WorkspaceInvitation.find({
            workspaceId: access.workspace._id,
            revokedAt: null,
            acceptedAt: null,
          }).sort({ createdAt: -1 })
        : Promise.resolve([]),
      access.canManageMembers
        ? WorkspaceJoinRequest.find({ workspaceId: access.workspace._id })
            .populate('userId', 'name email')
            .populate('reviewedBy', 'name email')
            .sort({ createdAt: -1 })
        : Promise.resolve([]),
      Analysis.find({ workspaceId: access.workspace._id })
        .select('projectTitle status userId updatedAt createdAt')
        .populate('userId', 'name email')
        .sort({ updatedAt: -1 })
        .lean(),
      ProjectMember.find({ userId }).select('analysisId role').lean(),
      ProjectAccessRequest.find({
        workspaceId: access.workspace._id,
        userId,
      })
        .select('analysisId status createdAt')
        .lean(),
    ]);

    const projectRoleMap = new Map(
      userProjectMemberships.map((m) => [String(m.analysisId), normalizeProjectRole(m.role)])
    );
    const requestStatusMap = new Map(
      userAccessRequests.map((r) => [String(r.analysisId), r.status])
    );

    const accessibleProjects: Array<Record<string, unknown>> = [];
    const discoverableProjects: Array<Record<string, unknown>> = [];

    for (const p of workspaceProjects) {
      const id = String(p._id);
      const ownerDoc = p.userId as unknown as { _id?: mongoose.Types.ObjectId; name?: string; email?: string };
      const ownerId = ownerDoc?._id ? String(ownerDoc._id) : String(p.userId);
      const isProjectOwner = ownerId === req.user!.id;
      const explicitRole = projectRoleMap.get(id);

      if (isProjectOwner || explicitRole) {
        accessibleProjects.push({
          id,
          projectTitle: p.projectTitle,
          status: p.status,
          projectRole: isProjectOwner ? 'PROJECT_OWNER' : explicitRole,
          owner: ownerDoc?.name
            ? { id: ownerId, name: ownerDoc.name, email: ownerDoc.email }
            : { id: ownerId, name: 'Unknown', email: '' },
          updatedAt: p.updatedAt,
          createdAt: p.createdAt,
        });
      } else {
        // Metadata-only entry for requesting access — NEVER includes requirements/questions/scope/brief
        discoverableProjects.push({
          id,
          projectTitle: p.projectTitle,
          ownerName: ownerDoc?.name || 'Workspace Member',
          accessRequestStatus: requestStatusMap.get(id) ?? null,
          updatedAt: p.updatedAt,
        });
      }
    }

    const inviteLinkActive = Boolean(
      access.workspace.inviteLinkEnabled &&
        !access.workspace.inviteLinkRevokedAt &&
        (!access.workspace.inviteLinkExpiresAt ||
          access.workspace.inviteLinkExpiresAt.getTime() > Date.now())
    );

    res.json({
      success: true,
      data: {
        workspace: {
          ...access.workspace.toJSON(),
          inviteLinkActive,
        },
        role: access.role,
        permissions: {
          canInvite: access.canInvite,
          canManageMembers: access.canManageMembers,
          canManageSettings: access.canManageSettings,
          canTransferOwnership: access.canTransferOwnership,
          canDeleteWorkspace: access.canDeleteWorkspace,
        },
        members: members.map((m) => ({
          id: String(m._id),
          role:
            String(access.workspace.ownerId) ===
            String((m.userId as unknown as { _id?: mongoose.Types.ObjectId })?._id ?? m.userId)
              ? 'WORKSPACE_OWNER'
              : m.role,
          joinedAt: m.joinedAt,
          user: m.userId,
        })),
        invitations: invitations.map((inv) => inv.toJSON()),
        joinRequests: joinRequests.map((jr) => ({
          id: String(jr._id),
          status: jr.status,
          assignedRole: jr.assignedRole ?? null,
          message: jr.message,
          user: jr.userId,
          reviewedBy: jr.reviewedBy,
          reviewedAt: jr.reviewedAt,
          createdAt: jr.createdAt,
        })),
        accessibleProjects,
        discoverableProjects,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateWorkspace(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workspaceId = String(req.params.workspaceId);
    const access = await resolveWorkspaceAccess(workspaceId, req.user!.id);
    if (!access.canManageSettings) {
      throw new ForbiddenError('Only workspace owners and admins can update workspace settings');
    }

    const { name, description } = req.body as { name?: string; description?: string };
    if (name !== undefined) {
      const trimmed = typeof name === 'string' ? name.trim() : '';
      if (trimmed.length < 2 || trimmed.length > 120) {
        throw new BadRequestError('Workspace name must be between 2 and 120 characters');
      }
      access.workspace.name = trimmed;
    }
    if (description !== undefined) {
      access.workspace.description =
        typeof description === 'string' ? description.trim().slice(0, 500) : '';
    }
    await access.workspace.save();

    res.json({ success: true, data: { workspace: access.workspace.toJSON() } });
  } catch (err) {
    next(err);
  }
}

export async function deleteWorkspace(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workspaceId = String(req.params.workspaceId);
    const access = await resolveWorkspaceAccess(workspaceId, req.user!.id);
    if (!access.canDeleteWorkspace) {
      throw new ForbiddenError('Only the workspace owner can delete the workspace');
    }

    // Safe preservation: convert all workspace projects back to private (never delete project data).
    await Promise.all([
      Analysis.updateMany({ workspaceId: access.workspace._id }, { $set: { workspaceId: null } }),
      ProjectAccessRequest.deleteMany({ workspaceId: access.workspace._id }),
      WorkspaceInvitation.deleteMany({ workspaceId: access.workspace._id }),
      WorkspaceJoinRequest.deleteMany({ workspaceId: access.workspace._id }),
      WorkspaceMember.deleteMany({ workspaceId: access.workspace._id }),
      Workspace.deleteOne({ _id: access.workspace._id }),
    ]);

    res.json({
      success: true,
      data: { message: 'Workspace deleted. All projects have been preserved as private projects.' },
    });
  } catch (err) {
    next(err);
  }
}

export async function transferWorkspaceOwnership(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workspaceId = String(req.params.workspaceId);
    const access = await resolveWorkspaceAccess(workspaceId, req.user!.id);
    if (!access.canTransferOwnership) {
      throw new ForbiddenError('Only the workspace owner can transfer ownership');
    }

    const { targetUserId } = req.body as { targetUserId?: string };
    if (!targetUserId || !mongoose.Types.ObjectId.isValid(targetUserId)) {
      throw new BadRequestError('Valid targetUserId is required');
    }
    if (targetUserId === req.user!.id) {
      throw new BadRequestError('You already own this workspace');
    }

    const targetMember = await WorkspaceMember.findOne({
      workspaceId: access.workspace._id,
      userId: new mongoose.Types.ObjectId(targetUserId),
    });
    if (!targetMember) {
      throw new NotFoundError('Target user is not a member of this workspace');
    }

    access.workspace.ownerId = new mongoose.Types.ObjectId(targetUserId);
    targetMember.role = 'WORKSPACE_OWNER';
    access.membership.role = 'WORKSPACE_ADMIN';

    await Promise.all([access.workspace.save(), targetMember.save(), access.membership.save()]);

    res.json({
      success: true,
      data: {
        workspace: access.workspace.toJSON(),
        newOwnerId: targetUserId,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateWorkspaceMemberRole(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workspaceId = String(req.params.workspaceId);
    const memberId = String(req.params.memberId);
    const access = await resolveWorkspaceAccess(workspaceId, req.user!.id);
    if (!access.isOwner) {
      throw new ForbiddenError('Only the workspace owner can change workspace roles');
    }
    if (!mongoose.Types.ObjectId.isValid(memberId)) {
      throw new NotFoundError('Workspace member not found');
    }

    const { role } = req.body as { role?: string };
    if (role !== 'WORKSPACE_ADMIN' && role !== 'WORKSPACE_MEMBER') {
      throw new BadRequestError(
        'Role must be WORKSPACE_ADMIN or WORKSPACE_MEMBER. Use ownership transfer to change owner.'
      );
    }

    const member = await WorkspaceMember.findOne({
      _id: memberId,
      workspaceId: access.workspace._id,
    });
    if (!member) {
      throw new NotFoundError('Workspace member not found');
    }
    if (String(member.userId) === String(access.workspace.ownerId)) {
      throw new BadRequestError('Cannot demote the workspace owner');
    }

    member.role = role;
    await member.save();

    res.json({
      success: true,
      data: {
        id: String(member._id),
        role: member.role,
        userId: String(member.userId),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function removeWorkspaceMember(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workspaceId = String(req.params.workspaceId);
    const memberId = String(req.params.memberId);
    const access = await resolveWorkspaceAccess(workspaceId, req.user!.id);
    if (!mongoose.Types.ObjectId.isValid(memberId)) {
      throw new NotFoundError('Workspace member not found');
    }

    const target = await WorkspaceMember.findOne({
      _id: memberId,
      workspaceId: access.workspace._id,
    });
    if (!target) {
      throw new NotFoundError('Workspace member not found');
    }

    const targetUserId = String(target.userId);
    const isSelf = targetUserId === req.user!.id;

    if (targetUserId === String(access.workspace.ownerId)) {
      throw new BadRequestError(
        'Workspace owner cannot be removed. Transfer ownership or delete the workspace instead.'
      );
    }

    if (!isSelf) {
      if (access.isOwner) {
        // Owner can remove admins and ordinary members
      } else if (access.isAdmin) {
        if (target.role !== 'WORKSPACE_MEMBER') {
          throw new ForbiddenError('Workspace admins can only remove ordinary members');
        }
      } else {
        throw new ForbiddenError('You do not have permission to remove workspace members');
      }
    }

    // Revoke project access dependent on this workspace membership, and safely convert
    // any projects owned by the departing member in this workspace back to private.
    const workspaceAnalyses = await Analysis.find({ workspaceId: access.workspace._id })
      .select('_id userId')
      .lean();
    const otherAnalysisIds = workspaceAnalyses
      .filter((a) => String(a.userId) !== targetUserId)
      .map((a) => a._id);
    const ownedAnalysisIds = workspaceAnalyses
      .filter((a) => String(a.userId) === targetUserId)
      .map((a) => a._id);

    await Promise.all([
      WorkspaceMember.deleteOne({ _id: target._id }),
      otherAnalysisIds.length > 0
        ? ProjectMember.deleteMany({
            analysisId: { $in: otherAnalysisIds },
            userId: target.userId,
          })
        : Promise.resolve(),
      ownedAnalysisIds.length > 0
        ? Analysis.updateMany(
            { _id: { $in: ownedAnalysisIds } },
            { $set: { workspaceId: null } }
          )
        : Promise.resolve(),
      ProjectAccessRequest.deleteMany({
        workspaceId: access.workspace._id,
        userId: target.userId,
        status: 'PENDING',
      }),
    ]);

    res.json({ success: true, data: { removedMemberId: memberId } });
  } catch (err) {
    next(err);
  }
}

export async function createWorkspaceInvitation(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workspaceId = String(req.params.workspaceId);
    const access = await resolveWorkspaceAccess(workspaceId, req.user!.id);
    if (!access.canInvite) {
      throw new ForbiddenError('Only workspace owners and admins can invite members');
    }

    const { email, role = 'WORKSPACE_MEMBER', expiresInHours = 72 } = req.body as {
      email?: string;
      role?: WorkspaceInviteRole;
      expiresInHours?: number;
    };

    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      throw new BadRequestError('A valid email address is required');
    }
    if (role !== 'WORKSPACE_ADMIN' && role !== 'WORKSPACE_MEMBER') {
      throw new BadRequestError('Invitation role must be WORKSPACE_ADMIN or WORKSPACE_MEMBER');
    }

    // Prevent duplicate membership
    const existingUser = await User.findOne({ email: normalizedEmail }).select('_id');
    if (existingUser) {
      const existingMember = await WorkspaceMember.findOne({
        workspaceId: access.workspace._id,
        userId: existingUser._id,
      });
      if (existingMember) {
        throw new ConflictError('This user is already a member of the workspace');
      }
    }

    const safeHours = Math.min(Math.max(Number(expiresInHours) || 72, 1), 24 * 30);
    const rawToken = crypto.randomBytes(24).toString('hex');

    const invitation = await WorkspaceInvitation.create({
      workspaceId: access.workspace._id,
      email: normalizedEmail,
      role,
      tokenHash: hashToken(rawToken),
      createdBy: new mongoose.Types.ObjectId(req.user!.id),
      expiresAt: new Date(Date.now() + safeHours * 60 * 60 * 1000),
    });

    res.status(201).json({
      success: true,
      data: {
        invitation: invitation.toJSON(),
        inviteToken: rawToken,
        invitePath: `/workspaces/invite/${rawToken}`,
      },
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      next(new ConflictError('An active invitation already exists for this email address'));
      return;
    }
    next(err);
  }
}

export async function resendWorkspaceInvitation(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workspaceId = String(req.params.workspaceId);
    const inviteId = String(req.params.inviteId);
    const access = await resolveWorkspaceAccess(workspaceId, req.user!.id);
    if (!access.canInvite) {
      throw new ForbiddenError('Only workspace owners and admins can resend invitations');
    }
    if (!mongoose.Types.ObjectId.isValid(inviteId)) {
      throw new NotFoundError('Invitation not found');
    }

    const invite = await WorkspaceInvitation.findOne({
      _id: inviteId,
      workspaceId: access.workspace._id,
      revokedAt: null,
      acceptedAt: null,
    });
    if (!invite) {
      throw new NotFoundError('Active invitation not found');
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    invite.tokenHash = hashToken(rawToken);
    invite.expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
    invite.resendCount += 1;
    await invite.save();

    res.json({
      success: true,
      data: {
        invitation: invite.toJSON(),
        inviteToken: rawToken,
        invitePath: `/workspaces/invite/${rawToken}`,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function revokeWorkspaceInvitation(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workspaceId = String(req.params.workspaceId);
    const inviteId = String(req.params.inviteId);
    const access = await resolveWorkspaceAccess(workspaceId, req.user!.id);
    if (!access.canInvite) {
      throw new ForbiddenError('Only workspace owners and admins can revoke invitations');
    }
    if (!mongoose.Types.ObjectId.isValid(inviteId)) {
      throw new NotFoundError('Invitation not found');
    }

    const invite = await WorkspaceInvitation.findOneAndUpdate(
      { _id: inviteId, workspaceId: access.workspace._id },
      { $set: { revokedAt: new Date() } },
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

export async function acceptWorkspaceInvitation(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { token } = req.body as { token?: string };
    if (!token || typeof token !== 'string' || token.trim().length < 16) {
      throw new BadRequestError('Valid invitation token is required');
    }

    const invite = await WorkspaceInvitation.findOne({ tokenHash: hashToken(token.trim()) });
    if (!invite) {
      throw new NotFoundError('Invitation not found or invalid');
    }
    if (invite.revokedAt) {
      throw new ForbiddenError('This invitation has been revoked');
    }
    if (invite.acceptedAt) {
      throw new ForbiddenError('This invitation has already been accepted');
    }
    if (invite.expiresAt.getTime() < Date.now()) {
      throw new ForbiddenError('This invitation has expired');
    }

    if (invite.email !== req.user!.email.toLowerCase()) {
      throw new ForbiddenError('This invitation was issued for a different email address');
    }

    const userId = new mongoose.Types.ObjectId(req.user!.id);
    const existing = await WorkspaceMember.findOne({ workspaceId: invite.workspaceId, userId });
    if (!existing) {
      await WorkspaceMember.create({
        workspaceId: invite.workspaceId,
        userId,
        role: invite.role,
        invitedBy: invite.createdBy,
      });
    }

    invite.acceptedBy = userId;
    invite.acceptedAt = new Date();
    await invite.save();

    res.json({
      success: true,
      data: {
        workspaceId: String(invite.workspaceId),
        role: existing ? existing.role : invite.role,
      },
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      next(new ConflictError('You are already a member of this workspace'));
      return;
    }
    next(err);
  }
}

export async function generateWorkspaceInviteLink(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workspaceId = String(req.params.workspaceId);
    const access = await resolveWorkspaceAccess(workspaceId, req.user!.id);
    if (!access.canInvite) {
      throw new ForbiddenError('Only workspace owners and admins can manage invitation links');
    }

    const { expiresInHours = 168 } = req.body as { expiresInHours?: number };
    const safeHours = Math.min(Math.max(Number(expiresInHours) || 168, 1), 24 * 30);
    const rawToken = crypto.randomBytes(24).toString('hex');

    access.workspace.inviteLinkTokenHash = hashToken(rawToken);
    access.workspace.inviteLinkExpiresAt = new Date(Date.now() + safeHours * 60 * 60 * 1000);
    access.workspace.inviteLinkRevokedAt = null;
    access.workspace.inviteLinkEnabled = true;
    await access.workspace.save();

    res.status(201).json({
      success: true,
      data: {
        joinToken: rawToken,
        joinPath: `/workspaces/join/${rawToken}`,
        expiresAt: access.workspace.inviteLinkExpiresAt,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function revokeWorkspaceInviteLink(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workspaceId = String(req.params.workspaceId);
    const access = await resolveWorkspaceAccess(workspaceId, req.user!.id);
    if (!access.canInvite) {
      throw new ForbiddenError('Only workspace owners and admins can revoke invitation links');
    }

    access.workspace.inviteLinkEnabled = false;
    access.workspace.inviteLinkRevokedAt = new Date();
    access.workspace.inviteLinkTokenHash = null;
    await access.workspace.save();

    res.json({ success: true, data: { revoked: true } });
  } catch (err) {
    next(err);
  }
}

async function resolveWorkspaceByJoinToken(token: string) {
  if (!token || token.trim().length < 16) {
    throw new BadRequestError('Valid workspace invite link token is required');
  }
  const workspace = await Workspace.findOne({
    inviteLinkTokenHash: hashToken(token.trim()),
  }).select('+inviteLinkTokenHash');
  if (!workspace || !workspace.inviteLinkEnabled || workspace.inviteLinkRevokedAt) {
    throw new ForbiddenError('This workspace invitation link is invalid or has been revoked');
  }
  if (workspace.inviteLinkExpiresAt && workspace.inviteLinkExpiresAt.getTime() < Date.now()) {
    throw new ForbiddenError('This workspace invitation link has expired');
  }
  return workspace;
}

export async function previewWorkspaceJoinLink(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workspace = await resolveWorkspaceByJoinToken(String(req.params.token));
    const userId = new mongoose.Types.ObjectId(req.user!.id);
    const [existingMember, existingRequest] = await Promise.all([
      WorkspaceMember.findOne({ workspaceId: workspace._id, userId }).select('role'),
      WorkspaceJoinRequest.findOne({
        workspaceId: workspace._id,
        userId,
        status: 'PENDING',
      }).select('status createdAt'),
    ]);

    res.json({
      success: true,
      data: {
        workspace: {
          id: String(workspace._id),
          name: workspace.name,
          description: workspace.description,
        },
        alreadyMember: Boolean(existingMember),
        role: existingMember?.role ?? null,
        pendingRequest: Boolean(existingRequest),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function submitWorkspaceJoinRequest(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workspace = await resolveWorkspaceByJoinToken(String(req.params.token));
    const userId = new mongoose.Types.ObjectId(req.user!.id);
    const existingMember = await WorkspaceMember.findOne({ workspaceId: workspace._id, userId });
    if (existingMember) {
      throw new ConflictError('You are already a member of this workspace');
    }

    const { message = '' } = req.body as { message?: string };
    const trimmed = typeof message === 'string' ? message.trim().slice(0, 500) : '';

    const joinRequest = await WorkspaceJoinRequest.create({
      workspaceId: workspace._id,
      userId,
      status: 'PENDING',
      message: trimmed,
    });

    res.status(201).json({
      success: true,
      data: {
        joinRequest: joinRequest.toJSON(),
        workspaceName: workspace.name,
      },
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      next(new ConflictError('You already have a pending join request for this workspace'));
      return;
    }
    next(err);
  }
}

export async function reviewWorkspaceJoinRequest(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workspaceId = String(req.params.workspaceId);
    const requestId = String(req.params.requestId);
    const access = await resolveWorkspaceAccess(workspaceId, req.user!.id);
    if (!access.canManageMembers) {
      throw new ForbiddenError('Only workspace owners and admins can review join requests');
    }
    if (!mongoose.Types.ObjectId.isValid(requestId)) {
      throw new NotFoundError('Join request not found');
    }

    const { action, role = 'WORKSPACE_MEMBER' } = req.body as {
      action?: 'APPROVE' | 'REJECT';
      role?: WorkspaceInviteRole;
    };
    if (action !== 'APPROVE' && action !== 'REJECT') {
      throw new BadRequestError('action must be APPROVE or REJECT');
    }
    if (action === 'APPROVE' && role !== 'WORKSPACE_ADMIN' && role !== 'WORKSPACE_MEMBER') {
      throw new BadRequestError('Assigned role must be WORKSPACE_ADMIN or WORKSPACE_MEMBER');
    }

    const joinRequest = await WorkspaceJoinRequest.findOne({
      _id: requestId,
      workspaceId: access.workspace._id,
    });
    if (!joinRequest) {
      throw new NotFoundError('Join request not found');
    }
    if (joinRequest.status !== 'PENDING') {
      throw new ConflictError('This join request has already been reviewed');
    }

    joinRequest.status = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    joinRequest.assignedRole = action === 'APPROVE' ? role : null;
    joinRequest.reviewedBy = new mongoose.Types.ObjectId(req.user!.id);
    joinRequest.reviewedAt = new Date();
    await joinRequest.save();

    if (action === 'APPROVE') {
      const existingMember = await WorkspaceMember.findOne({
        workspaceId: access.workspace._id,
        userId: joinRequest.userId,
      });
      if (!existingMember) {
        await WorkspaceMember.create({
          workspaceId: access.workspace._id,
          userId: joinRequest.userId,
          role,
          invitedBy: new mongoose.Types.ObjectId(req.user!.id),
        });
      }
    }

    res.json({ success: true, data: { joinRequest: joinRequest.toJSON() } });
  } catch (err) {
    next(err);
  }
}

export async function requestProjectAccess(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workspaceId = String(req.params.workspaceId);
    const analysisId = String(req.params.analysisId);
    const access = await resolveWorkspaceAccess(workspaceId, req.user!.id);

    if (!mongoose.Types.ObjectId.isValid(analysisId)) {
      throw new NotFoundError('Project not found');
    }
    const analysis = await Analysis.findOne({
      _id: analysisId,
      workspaceId: access.workspace._id,
    }).select('_id userId workspaceId');
    if (!analysis) {
      throw new NotFoundError('Project not found in this workspace');
    }

    const userId = new mongoose.Types.ObjectId(req.user!.id);
    if (String(analysis.userId) === req.user!.id) {
      throw new ConflictError('You already own this project');
    }
    const existingMember = await ProjectMember.findOne({ analysisId: analysis._id, userId });
    if (existingMember) {
      throw new ConflictError('You already have access to this project');
    }

    const { message = '' } = req.body as { message?: string };
    const trimmed = typeof message === 'string' ? message.trim().slice(0, 500) : '';

    const accessRequest = await ProjectAccessRequest.create({
      analysisId: analysis._id,
      workspaceId: access.workspace._id,
      userId,
      status: 'PENDING',
      message: trimmed,
    });

    res.status(201).json({ success: true, data: { accessRequest: accessRequest.toJSON() } });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      next(new ConflictError('You already have a pending access request for this project'));
      return;
    }
    next(err);
  }
}
