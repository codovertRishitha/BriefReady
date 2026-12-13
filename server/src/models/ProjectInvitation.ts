import mongoose, { Document, Schema } from 'mongoose';

export type NormalizedInviteRole = 'EDITOR' | 'CLIENT_REVIEWER' | 'VIEWER';
export type LegacyInviteRole = 'TEAM_MEMBER' | 'CLIENT';
export type InviteRole = NormalizedInviteRole | LegacyInviteRole;

export function normalizeInviteRole(role: string): NormalizedInviteRole | null {
  switch (role) {
    case 'TEAM_MEMBER':
    case 'EDITOR':
      return 'EDITOR';
    case 'CLIENT':
    case 'CLIENT_REVIEWER':
      return 'CLIENT_REVIEWER';
    case 'VIEWER':
      return 'VIEWER';
    default:
      return null;
  }
}

export interface IProjectInvitation extends Document {
  _id: mongoose.Types.ObjectId;
  analysisId: mongoose.Types.ObjectId;
  tokenHash: string;
  role: InviteRole;
  createdBy: mongoose.Types.ObjectId;
  expiresAt: Date;
  revokedAt?: Date | null;
  acceptedBy?: mongoose.Types.ObjectId | null;
  acceptedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const projectInvitationSchema = new Schema<IProjectInvitation>(
  {
    analysisId: {
      type: Schema.Types.ObjectId,
      ref: 'Analysis',
      required: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    role: {
      type: String,
      enum: ['EDITOR', 'CLIENT_REVIEWER', 'VIEWER', 'TEAM_MEMBER', 'CLIENT'],
      required: true,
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
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        ret.id = String(ret._id);
        ret.role = normalizeInviteRole(String(ret.role)) ?? ret.role;
        delete ret._id;
        delete ret.__v;
        delete ret.tokenHash;
        return ret;
      },
    },
  }
);

export const ProjectInvitation = mongoose.model<IProjectInvitation>(
  'ProjectInvitation',
  projectInvitationSchema
);
