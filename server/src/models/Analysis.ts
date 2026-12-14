import mongoose, { Document, Schema } from 'mongoose';
import {
  AI_MODEL_IDS,
  AiModelId,
  resolveAnalysisEffectiveModel,
} from '../services/ai/modelRegistry';
import {
  AmbiguityItem,
  ConfirmedRequirement,
  DependencyImpactItem,
  MissingInformationItem,
  UnclearRequirement,
} from '../services/ai/types';

export type AnalysisStatus = 'DRAFT' | 'IN_REVIEW' | 'READY';
export type BriefSyncStatus = 'SYNCED' | 'OUT_OF_DATE' | 'MANUAL_OVERRIDE' | 'FAILED';

export interface IAnalysis extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  workspaceId?: mongoose.Types.ObjectId | null;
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
  aiProvider?: 'asi1' | 'gemini' | 'mock';
  aiModel?: AiModelId;
  inputSourceType?: 'TEXT' | 'PDF' | 'DOCX' | 'TXT' | 'IMAGE';
  inputFileName?: string;
  briefSourceVersion?: number;
  briefSyncedVersion?: number;
  briefSourceHash?: string;
  briefManualOverride?: boolean;
  briefLastSyncedAt?: Date | null;
  briefSyncStatus?: BriefSyncStatus;
  briefLastError?: string;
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
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: 'Workspace',
      default: null,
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
    aiProvider: {
      type: String,
      enum: ['asi1', 'gemini', 'mock'],
      default: 'asi1',
    },
    aiModel: {
      type: String,
      enum: AI_MODEL_IDS,
      default: undefined,
    },
    inputSourceType: {
      type: String,
      enum: ['TEXT', 'PDF', 'DOCX', 'TXT', 'IMAGE'],
      default: 'TEXT',
    },
    inputFileName: {
      type: String,
      default: '',
    },
    briefSourceVersion: {
      type: Number,
      default: 0,
    },
    briefSyncedVersion: {
      type: Number,
      default: 0,
    },
    briefSourceHash: {
      type: String,
      default: '',
    },
    briefManualOverride: {
      type: Boolean,
      default: false,
    },
    briefLastSyncedAt: {
      type: Date,
      default: null,
    },
    briefSyncStatus: {
      type: String,
      enum: ['SYNCED', 'OUT_OF_DATE', 'MANUAL_OVERRIDE', 'FAILED'],
      default: 'SYNCED',
    },
    briefLastError: {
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
        ret.workspaceId = ret.workspaceId ? String(ret.workspaceId) : null;
        ret.aiModel = resolveAnalysisEffectiveModel({
          aiModel: typeof ret.aiModel === 'string' ? ret.aiModel : undefined,
          aiProvider: typeof ret.aiProvider === 'string' ? ret.aiProvider : undefined,
        });
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

analysisSchema.index({ userId: 1, updatedAt: -1 });
analysisSchema.index({ workspaceId: 1, updatedAt: -1 });

export const Analysis = mongoose.model<IAnalysis>('Analysis', analysisSchema);
