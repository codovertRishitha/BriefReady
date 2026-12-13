import mongoose, { Document, Schema } from 'mongoose';
import { PriorityLevel } from '../services/ai/types';

export interface IClarificationQuestion extends Document {
  _id: mongoose.Types.ObjectId;
  analysisId: mongoose.Types.ObjectId;
  question: string;
  category: string;
  relatedRequirement: string;
  whyItMatters: string;
  priority: PriorityLevel;
  resolved: boolean;
  clientResponse?: string;
  clientRespondedBy?: mongoose.Types.ObjectId | null;
  clientRespondedAt?: Date | null;
  deletedAt?: Date | null;
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

const clarificationQuestionSchema = new Schema<IClarificationQuestion>(
  {
    analysisId: {
      type: Schema.Types.ObjectId,
      ref: 'Analysis',
      required: true,
      index: true,
    },
    question: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      default: 'General',
      trim: true,
    },
    relatedRequirement: {
      type: String,
      default: '',
      trim: true,
    },
    whyItMatters: {
      type: String,
      default: '',
      trim: true,
    },
    priority: {
      type: String,
      enum: ['HIGH', 'MEDIUM', 'LOW'],
      default: 'MEDIUM',
    },
    resolved: {
      type: Boolean,
      default: false,
    },
    clientResponse: {
      type: String,
      default: '',
      trim: true,
      maxlength: 3000,
    },
    clientRespondedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    clientRespondedAt: {
      type: Date,
      default: null,
    },
    deletedAt: {
      type: Date,
      default: null,
      index: true,
    },
    order: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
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

clarificationQuestionSchema.index({ analysisId: 1, order: 1 });

export const ClarificationQuestion = mongoose.model<IClarificationQuestion>(
  'ClarificationQuestion',
  clarificationQuestionSchema
);
