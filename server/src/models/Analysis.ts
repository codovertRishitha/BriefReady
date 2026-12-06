import mongoose, { Document, Schema } from 'mongoose';
import {
  AmbiguityItem,
  ConfirmedRequirement,
  DependencyImpactItem,
  MissingInformationItem,
  UnclearRequirement,
} from '../services/ai/types';

export type AnalysisStatus = 'DRAFT' | 'IN_REVIEW' | 'READY';

export interface IAnalysis extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  projectTitle: string;
  originalRequest: string;
  status: AnalysisStatus;
  confirmedRequirements: ConfirmedRequirement[];
  unclearRequirements: UnclearRequirement[];
  missingInformation: MissingInformationItem[];
  ambiguityAnalysis: AmbiguityItem[];
  assumptionAnalysis: AmbiguityItem[];
  dependencyAnalysis: DependencyImpactItem[];
  summaryNotes?: string;
  finalBrief?: string;
  createdAt: Date;
  updatedAt: Date;
}

const analysisSchema = new Schema<IAnalysis>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    projectTitle: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    originalRequest: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ['DRAFT', 'IN_REVIEW', 'READY'],
      default: 'DRAFT',
    },
    confirmedRequirements: {
      type: Schema.Types.Mixed,
      default: [],
    },
    unclearRequirements: {
      type: Schema.Types.Mixed,
      default: [],
    },
    missingInformation: {
      type: Schema.Types.Mixed,
      default: [],
    },
    ambiguityAnalysis: {
      type: Schema.Types.Mixed,
      default: [],
    },
    assumptionAnalysis: {
      type: Schema.Types.Mixed,
      default: [],
    },
    dependencyAnalysis: {
      type: Schema.Types.Mixed,
      default: [],
    },
    summaryNotes: {
      type: String,
      default: '',
    },
    finalBrief: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        ret.id = String(ret._id);
        ret.userId = String(ret.userId);
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

analysisSchema.index({ userId: 1, updatedAt: -1 });

export const Analysis = mongoose.model<IAnalysis>('Analysis', analysisSchema);
