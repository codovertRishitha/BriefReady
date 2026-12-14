import mongoose, { Document, Schema } from 'mongoose';

export const MAX_RECENT_RECIPIENTS_PER_USER = 20;

export interface IUserRecentRecipient extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  email: string;
  name: string;
  lastUsedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Strictly user-scoped recent email recipients.
 * Never shared across workspace or project members, and NEVER stores email subjects or bodies.
 */
const userRecentRecipientSchema = new Schema<IUserRecentRecipient>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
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
    name: {
      type: String,
      default: '',
      trim: true,
      maxlength: 120,
    },
    lastUsedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        delete ret.userId;
        return ret;
      },
    },
  }
);

userRecentRecipientSchema.index({ userId: 1, email: 1 }, { unique: true });
userRecentRecipientSchema.index({ userId: 1, lastUsedAt: -1 });

export const UserRecentRecipient = mongoose.model<IUserRecentRecipient>(
  'UserRecentRecipient',
  userRecentRecipientSchema
);
