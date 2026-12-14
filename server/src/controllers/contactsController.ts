import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { AuthenticatedRequest } from '../middleware/auth';
import { ProjectContact } from '../models/ProjectContact';
import {
  MAX_RECENT_RECIPIENTS_PER_USER,
  UserRecentRecipient,
} from '../models/UserRecentRecipient';
import { WorkspaceMember } from '../models/WorkspaceMember';
import { resolveAnalysisAccess } from '../services/collaborationAuthService';
import { ConflictError, ForbiddenError, NotFoundError } from '../utils/errors';

export const createProjectContactSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  email: z.string().trim().email('Please provide a valid email address').max(254).toLowerCase(),
  organization: z.string().trim().max(120).optional().default(''),
});

export const updateProjectContactSchema = z
  .object({
    name: z.string().trim().min(1, 'Name cannot be empty').max(120).optional(),
    email: z.string().trim().email('Please provide a valid email address').max(254).toLowerCase().optional(),
    organization: z.string().trim().max(120).optional(),
  })
  .refine(
    (d) => d.name !== undefined || d.email !== undefined || d.organization !== undefined,
    { message: 'Provide at least one field to update' }
  );

export const recordRecentRecipientsSchema = z.object({
  recipients: z
    .array(
      z.object({
        email: z.string().trim().email('Invalid email address').max(254).toLowerCase(),
        name: z.string().trim().max(120).optional().default(''),
      })
    )
    .min(1)
    .max(50),
});

function isDuplicateKeyError(err: unknown): boolean {
  return Boolean(
    err && typeof err === 'object' && 'code' in err && (err as { code?: number }).code === 11000
  );
}

export async function listProjectContacts(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);

    const [projectContacts, workspaceMembers] = await Promise.all([
      ProjectContact.find({ analysisId: access.analysis._id }).sort({ name: 1, email: 1 }),
      access.analysis.workspaceId
        ? WorkspaceMember.find({ workspaceId: access.analysis.workspaceId })
            .populate('userId', 'name email')
            .sort({ createdAt: 1 })
        : Promise.resolve([]),
    ]);

    const mappedWsMembers = workspaceMembers
      .map((wm) => {
        const u = wm.userId as unknown as {
          _id?: mongoose.Types.ObjectId;
          name?: string;
          email?: string;
        };
        if (!u?.email) return null;
        return {
          userId: u._id ? String(u._id) : String(wm.userId),
          name: u.name || u.email,
          email: u.email,
          workspaceRole: wm.role,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    res.json({
      success: true,
      data: {
        projectContacts: projectContacts.map((c) => c.toJSON()),
        workspaceMembers: mappedWsMembers,
        canManageContacts: access.canEditRequirements,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function createProjectContact(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);
    if (!access.canEditRequirements) {
      throw new ForbiddenError('Only the project owner or editors can manage saved contacts');
    }

    const { name, email, organization = '' } = req.body as z.infer<
      typeof createProjectContactSchema
    >;

    const contact = await ProjectContact.create({
      analysisId: access.analysis._id,
      name,
      email,
      organization,
      createdBy: new mongoose.Types.ObjectId(req.user!.id),
    });

    res.status(201).json({ success: true, data: contact.toJSON() });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      next(new ConflictError('A contact with this email already exists in this project'));
      return;
    }
    next(err);
  }
}

export async function updateProjectContact(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const contactId = String(req.params.contactId);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);
    if (!access.canEditRequirements) {
      throw new ForbiddenError('Only the project owner or editors can manage saved contacts');
    }
    if (!mongoose.Types.ObjectId.isValid(contactId)) {
      throw new NotFoundError('Contact not found');
    }

    const updates = req.body as z.infer<typeof updateProjectContactSchema>;
    const contact = await ProjectContact.findOneAndUpdate(
      { _id: contactId, analysisId: access.analysis._id },
      { $set: updates },
      { new: true }
    );
    if (!contact) {
      throw new NotFoundError('Contact not found');
    }

    res.json({ success: true, data: contact.toJSON() });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      next(new ConflictError('A contact with this email already exists in this project'));
      return;
    }
    next(err);
  }
}

export async function deleteProjectContact(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysisId = String(req.params.id);
    const contactId = String(req.params.contactId);
    const access = await resolveAnalysisAccess(analysisId, req.user!.id);
    if (!access.canEditRequirements) {
      throw new ForbiddenError('Only the project owner or editors can manage saved contacts');
    }
    if (!mongoose.Types.ObjectId.isValid(contactId)) {
      throw new NotFoundError('Contact not found');
    }

    const deleted = await ProjectContact.findOneAndDelete({
      _id: contactId,
      analysisId: access.analysis._id,
    });
    if (!deleted) {
      throw new NotFoundError('Contact not found');
    }

    res.json({ success: true, data: { deletedContactId: contactId } });
  } catch (err) {
    next(err);
  }
}

export async function listRecentRecipients(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = new mongoose.Types.ObjectId(req.user!.id);
    const items = await UserRecentRecipient.find({ userId })
      .sort({ lastUsedAt: -1 })
      .limit(MAX_RECENT_RECIPIENTS_PER_USER);

    res.json({
      success: true,
      data: items.map((item) => item.toJSON()),
    });
  } catch (err) {
    next(err);
  }
}

export async function recordRecentRecipients(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = new mongoose.Types.ObjectId(req.user!.id);
    const { recipients } = req.body as z.infer<typeof recordRecentRecipientsSchema>;

    // Deduplicate within the incoming payload
    const unique = new Map<string, string>();
    for (const r of recipients) {
      if (!unique.has(r.email)) {
        unique.set(r.email, r.name || '');
      }
    }

    const now = new Date();
    await Promise.all(
      Array.from(unique.entries()).map(([email, name]) =>
        UserRecentRecipient.findOneAndUpdate(
          { userId, email },
          {
            $set: {
              lastUsedAt: now,
              ...(name ? { name } : {}),
            },
            $setOnInsert: { userId, email },
          },
          { upsert: true, new: true }
        )
      )
    );

    // Keep list bounded to MAX_RECENT_RECIPIENTS_PER_USER
    const overflow = await UserRecentRecipient.find({ userId })
      .sort({ lastUsedAt: -1 })
      .skip(MAX_RECENT_RECIPIENTS_PER_USER)
      .select('_id')
      .lean();
    if (overflow.length > 0) {
      await UserRecentRecipient.deleteMany({
        _id: { $in: overflow.map((d) => d._id) },
      });
    }

    const latest = await UserRecentRecipient.find({ userId })
      .sort({ lastUsedAt: -1 })
      .limit(MAX_RECENT_RECIPIENTS_PER_USER);

    res.json({
      success: true,
      data: latest.map((item) => item.toJSON()),
    });
  } catch (err) {
    next(err);
  }
}
