import mongoose, { Document, Schema } from 'mongoose';

export interface IWorkspace extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  description: string;
  ownerId: mongoose.Types.ObjectId;
  inviteLinkTokenHash?: string | null;
  inviteLinkExpiresAt?: Date | null;
  inviteLinkRevokedAt?: Date | null;
  inviteLinkEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const workspaceSchema = new Schema<IWorkspace>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    inviteLinkTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    inviteLinkExpiresAt: {
      type: Date,
      default: null,
    },
    inviteLinkRevokedAt: {
      type: Date,
      default: null,
    },
    inviteLinkEnabled: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        ret.id = String(ret._id);
        ret.ownerId = String(ret.ownerId);
        delete ret._id;
        delete ret.__v;
        delete ret.inviteLinkTokenHash;
        return ret;
      },
    },
  }
);

workspaceSchema.index(
  { inviteLinkTokenHash: 1 },
  {
    unique: true,
    partialFilterExpression: { inviteLinkTokenHash: { $type: 'string' } },
  }
);

export const Workspace = mongoose.model<IWorkspace>('Workspace', workspaceSchema);
