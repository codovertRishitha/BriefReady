import mongoose, { Document, Schema } from 'mongoose';
import { NormalizedProjectRole } from './ProjectMember';

export type ProjectAccessRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface IProjectAccessRequest extends Document {
  _id: mongoose.Types.ObjectId;
  analysisId: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  status: ProjectAccessRequestStatus;
  assignedRole?: Exclude<NormalizedProjectRole, 'PROJECT_OWNER'> | null;
  message: string;
  reviewedBy?: mongoose.Types.ObjectId | null;
  reviewedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const projectAccessRequestSchema = new Schema<IProjectAccessRequest>(
  {
    analysisId: {
      type: Schema.Types.ObjectId,
      ref: 'Analysis',
      required: true,
      index: true,
    },
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED'],
      default: 'PENDING',
      index: true,
    },
    assignedRole: {
      type: String,
      enum: ['EDITOR', 'CLIENT_REVIEWER', 'VIEWER', null],
      default: null,
    },
    message: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

projectAccessRequestSchema.index(
  { analysisId: 1, userId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'PENDING' },
  }
);

export const ProjectAccessRequest = mongoose.model<IProjectAccessRequest>(
  'ProjectAccessRequest',
  projectAccessRequestSchema
);
