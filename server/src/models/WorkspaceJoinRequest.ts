import mongoose, { Document, Schema } from 'mongoose';
import { WorkspaceInviteRole } from './WorkspaceInvitation';

export type JoinRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface IWorkspaceJoinRequest extends Document {
  _id: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  status: JoinRequestStatus;
  assignedRole?: WorkspaceInviteRole | null;
  message: string;
  reviewedBy?: mongoose.Types.ObjectId | null;
  reviewedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const workspaceJoinRequestSchema = new Schema<IWorkspaceJoinRequest>(
  {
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
      enum: ['WORKSPACE_ADMIN', 'WORKSPACE_MEMBER', null],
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

workspaceJoinRequestSchema.index(
  { workspaceId: 1, userId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'PENDING' },
  }
);

export const WorkspaceJoinRequest = mongoose.model<IWorkspaceJoinRequest>(
  'WorkspaceJoinRequest',
  workspaceJoinRequestSchema
);
