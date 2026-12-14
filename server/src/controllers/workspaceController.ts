import crypto from 'crypto';
import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth';
import { ProjectComment } from '../models/ProjectComment';
import { ProjectDecision } from '../models/ProjectDecision';
import { InviteRole, ProjectInvitation } from '../models/ProjectInvitation';
import { ProjectMember } from '../models/ProjectMember';
import { ScopeItem } from '../models/ScopeItem';
import { User } from '../models/User';
import { resolveAnalysisAccess } from '../services/collaborationAuthService';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors';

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

    const [members, invitations, comments, decisions, owner] = await Promise.all([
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
    ]);

    res.json({
      success: true,
      data: {
        role: access.role,
        permissions: {
          canManageMembers: access.canManageMembers,
          canEditRequirements: access.canEditRequirements,
          canApproveScope: access.canApproveScope,
          canComment: access.canComment,
        },
        owner: owner ? owner.toJSON() : null,
        members: members.map((m) => ({
          id: String(m._id),
          role: m.role,
          joinedAt: m.joinedAt,
          user: m.userId,
        })),
        invitations: invitations.map((inv) => inv.toJSON()),
        comments: comments.map((c) => ({
          id: String(c._id),
          targetType: c.targetType,
          targetId: c.targetId,
          body: c.body,
          createdAt: c.createdAt,
          author: c.authorId,
        })),
        decisions: decisions.map((d) => ({
          id: String(d._id),
          scopeItemId: d.scopeItemId ? String(d.scopeItemId) : null,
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
      role?: InviteRole;
      expiresInHours?: number;
    };
    if (role !== 'TEAM_MEMBER' && role !== 'CLIENT') {
      throw new BadRequestError('Invitation role must be TEAM_MEMBER or CLIENT');
    }
    const safeHours = Math.min(Math.max(Number(expiresInHours) || 72, 1), 24 * 30);

    const rawToken = crypto.randomBytes(24).toString('hex');
    const invitation = await ProjectInvitation.create({
      analysisId: access.analysis._id,
      tokenHash: hashInviteToken(rawToken),
      role,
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

    const existingMember = await ProjectMember.findOne({
      analysisId: invite.analysisId,
      userId: new mongoose.Types.ObjectId(req.user!.id),
    });

    if (!existingMember) {
      await ProjectMember.create({
        analysisId: invite.analysisId,
        userId: new mongoose.Types.ObjectId(req.user!.id),
        role: invite.role,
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
        role: existingMember ? existingMember.role : invite.role,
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
        createdAt: comment.createdAt,
        author: comment.authorId,
      },
    });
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

    const { decisionType, summary, scopeItemId } = req.body as {
      decisionType?: 'SCOPE_APPROVAL' | 'SCOPE_REJECTION' | 'DECISION_NOTE';
      summary?: string;
      scopeItemId?: string;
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
      throw new ForbiddenError('Only the project owner or client can approve or reject scope');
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

    const decision = await ProjectDecision.create({
      analysisId: access.analysis._id,
      scopeItemId: validScopeId,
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
