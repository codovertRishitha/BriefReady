import mongoose, { Document, Schema } from 'mongoose';

export interface IProjectContact extends Document {
  _id: mongoose.Types.ObjectId;
  analysisId: mongoose.Types.ObjectId;
  name: string;
  email: string;
  organization: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const projectContactSchema = new Schema<IProjectContact>(
  {
    analysisId: {
      type: Schema.Types.ObjectId,
      ref: 'Analysis',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 120,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    organization: {
      type: String,
      default: '',
      trim: true,
      maxlength: 120,
    },
    createdBy: {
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
        ret.analysisId = String(ret.analysisId);
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

projectContactSchema.index({ analysisId: 1, email: 1 }, { unique: true });

export const ProjectContact = mongoose.model<IProjectContact>(
  'ProjectContact',
  projectContactSchema
);
