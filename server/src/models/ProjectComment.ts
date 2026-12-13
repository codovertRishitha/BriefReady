import mongoose, { Document, Schema } from 'mongoose';

export type CommentTargetType = 'GENERAL' | 'REQUIREMENT' | 'QUESTION' | 'SCOPE';

export interface IProjectComment extends Document {
  _id: mongoose.Types.ObjectId;
  analysisId: mongoose.Types.ObjectId;
  authorId: mongoose.Types.ObjectId;
  targetType: CommentTargetType;
  targetId: string;
  body: string;
  editedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const projectCommentSchema = new Schema<IProjectComment>(
  {
    analysisId: {
      type: Schema.Types.ObjectId,
      ref: 'Analysis',
      required: true,
      index: true,
    },
    authorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    targetType: {
      type: String,
      enum: ['GENERAL', 'REQUIREMENT', 'QUESTION', 'SCOPE'],
      default: 'GENERAL',
    },
    targetId: {
      type: String,
      default: '',
      trim: true,
      maxlength: 120,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 2000,
    },
    editedAt: {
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

export const ProjectComment = mongoose.model<IProjectComment>(
  'ProjectComment',
  projectCommentSchema
);
