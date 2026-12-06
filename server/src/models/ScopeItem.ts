import mongoose, { Document, Schema } from 'mongoose';
import { PriorityLevel } from '../services/ai/types';

export interface IScopeItem extends Document {
  _id: mongoose.Types.ObjectId;
  analysisId: mongoose.Types.ObjectId;
  title: string;
  description: string;
  whySuggested: string;
  potentialBenefit: string;
  relatedRequirement: string;
  category: string;
  selected: boolean;
  isOptionalRecommendation: boolean;
  priority: PriorityLevel;
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

const scopeItemSchema = new Schema<IScopeItem>(
  {
    analysisId: {
      type: Schema.Types.ObjectId,
      ref: 'Analysis',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    whySuggested: {
      type: String,
      default: '',
      trim: true,
    },
    potentialBenefit: {
      type: String,
      default: '',
      trim: true,
    },
    relatedRequirement: {
      type: String,
      default: '',
      trim: true,
    },
    category: {
      type: String,
      default: 'Core',
      trim: true,
    },
    selected: {
      type: Boolean,
      default: true,
    },
    isOptionalRecommendation: {
      type: Boolean,
      default: false,
    },
    priority: {
      type: String,
      enum: ['HIGH', 'MEDIUM', 'LOW'],
      default: 'MEDIUM',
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

scopeItemSchema.index({ analysisId: 1, isOptionalRecommendation: 1, order: 1 });

export const ScopeItem = mongoose.model<IScopeItem>('ScopeItem', scopeItemSchema);
