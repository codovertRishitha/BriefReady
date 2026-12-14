import mongoose, { Document, Schema } from 'mongoose';

export type DecisionType = 'SCOPE_APPROVAL' | 'SCOPE_REJECTION' | 'DECISION_NOTE';

export interface IProjectDecision extends Document {
  _id: mongoose.Types.ObjectId;
  analysisId: mongoose.Types.ObjectId;
  scopeItemId?: mongoose.Types.ObjectId | null;
  supersedesId?: mongoose.Types.ObjectId | null;
  decisionType: DecisionType;
  summary: string;
  decidedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const projectDecisionSchema = new Schema<IProjectDecision>(
  {
    analysisId: {
      type: Schema.Types.ObjectId,
      ref: 'Analysis',
      required: true,
      index: true,
    },
    scopeItemId: {
      type: Schema.Types.ObjectId,
      ref: 'ScopeItem',
      default: null,
    },
    supersedesId: {
      type: Schema.Types.ObjectId,
      ref: 'ProjectDecision',
      default: null,
    },
    decisionType: {
      type: String,
      enum: ['SCOPE_APPROVAL', 'SCOPE_REJECTION', 'DECISION_NOTE'],
      required: true,
    },
    summary: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 1000,
    },
    decidedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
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

export const ProjectDecision = mongoose.model<IProjectDecision>(
  'ProjectDecision',
  projectDecisionSchema
);
