import mongoose, { Document, Schema } from 'mongoose';

export type ShareScope = 'FULL' | 'ANALYSIS' | 'QUESTIONS' | 'SCOPE';

export interface IShareLink extends Document {
  _id: mongoose.Types.ObjectId;
  analysisId: mongoose.Types.ObjectId;
  token: string;
  scope: ShareScope;
  expiresAt?: Date | null;
  createdAt: Date;
}

const shareLinkSchema = new Schema<IShareLink>(
  {
    analysisId: {
      type: Schema.Types.ObjectId,
      ref: 'Analysis',
      required: true,
      index: true,
    },
    token: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    scope: {
      type: String,
      enum: ['FULL', 'ANALYSIS', 'QUESTIONS', 'SCOPE'],
      default: 'FULL',
    },
    expiresAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        ret.id = String(ret._id);
        ret.analysisId = String(ret.analysisId);
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const ShareLink = mongoose.model<IShareLink>('ShareLink', shareLinkSchema);
