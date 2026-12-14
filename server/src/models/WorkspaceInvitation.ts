import mongoose, { Document, Schema } from 'mongoose';

export type WorkspaceInviteRole = 'WORKSPACE_ADMIN' | 'WORKSPACE_MEMBER';

export interface IWorkspaceInvitation extends Document {
  _id: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  email: string;
  role: WorkspaceInviteRole;
  tokenHash: string;
  createdBy: mongoose.Types.ObjectId;
  expiresAt: Date;
  revokedAt?: Date | null;
  acceptedBy?: mongoose.Types.ObjectId | null;
  acceptedAt?: Date | null;
  resendCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const workspaceInvitationSchema = new Schema<IWorkspaceInvitation>(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    role: {
      type: String,
      enum: ['WORKSPACE_ADMIN', 'WORKSPACE_MEMBER'],
      required: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    acceptedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    acceptedAt: {
      type: Date,
      default: null,
    },
    resendCount: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        ret.id = String(ret._id);
        ret.workspaceId = String(ret.workspaceId);
        delete ret._id;
        delete ret.__v;
        delete ret.tokenHash;
        return ret;
      },
    },
  }
);

workspaceInvitationSchema.index(
  { workspaceId: 1, email: 1 },
  {
    unique: true,
    partialFilterExpression: { acceptedAt: null, revokedAt: null },
  }
);

export const WorkspaceInvitation = mongoose.model<IWorkspaceInvitation>(
  'WorkspaceInvitation',
  workspaceInvitationSchema
);
