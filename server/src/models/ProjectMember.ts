import mongoose, { Document, Schema } from 'mongoose';

export type NormalizedProjectRole = 'PROJECT_OWNER' | 'EDITOR' | 'CLIENT_REVIEWER' | 'VIEWER';
export type LegacyProjectRole = 'OWNER' | 'TEAM_MEMBER' | 'CLIENT';
export type ProjectRole = NormalizedProjectRole | LegacyProjectRole;

export const NEW_PROJECT_ROLES: readonly NormalizedProjectRole[] = [
  'PROJECT_OWNER',
  'EDITOR',
  'CLIENT_REVIEWER',
  'VIEWER',
];

export const ASSIGNABLE_PROJECT_ROLES: readonly Exclude<NormalizedProjectRole, 'PROJECT_OWNER'>[] =
  ['EDITOR', 'CLIENT_REVIEWER', 'VIEWER'];

export function normalizeProjectRole(role: string): NormalizedProjectRole {
  switch (role) {
    case 'OWNER':
    case 'PROJECT_OWNER':
      return 'PROJECT_OWNER';
    case 'TEAM_MEMBER':
    case 'EDITOR':
      return 'EDITOR';
    case 'CLIENT':
    case 'CLIENT_REVIEWER':
      return 'CLIENT_REVIEWER';
    case 'VIEWER':
      return 'VIEWER';
    default:
      return 'VIEWER';
  }
}

export interface IProjectMember extends Document {
  _id: mongoose.Types.ObjectId;
  analysisId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  role: ProjectRole;
  invitedBy: mongoose.Types.ObjectId;
  joinedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const projectMemberSchema = new Schema<IProjectMember>(
  {
    analysisId: {
      type: Schema.Types.ObjectId,
      ref: 'Analysis',
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: [
        'PROJECT_OWNER',
        'EDITOR',
        'CLIENT_REVIEWER',
        'VIEWER',
        'OWNER',
        'TEAM_MEMBER',
        'CLIENT',
      ],
      required: true,
    },
    invitedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        ret.id = String(ret._id);
        ret.role = normalizeProjectRole(String(ret.role));
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

projectMemberSchema.index({ analysisId: 1, userId: 1 }, { unique: true });

export const ProjectMember = mongoose.model<IProjectMember>('ProjectMember', projectMemberSchema);
