import mongoose, { Document, Schema } from 'mongoose';

export type ThemePreference = 'light' | 'dark' | 'system';
export type UserDefaultAiModel = 'asi1-mini' | 'asi1' | 'asi1-ultra' | 'gemini-3.5-flash-lite';
export type ProductTourStatus =
  | 'not_started'
  | 'in_progress'
  | 'paused'
  | 'completed'
  | 'skipped'
  | 'exited';

export interface ProductTourState {
  hasSeen: boolean;
  status: ProductTourStatus;
  currentChapter: number;
  currentStep: number;
  completedChapters: number[];
  updatedAt?: Date;
}

export const DEFAULT_PRODUCT_TOUR_STATE: ProductTourState = {
  hasSeen: false,
  status: 'not_started',
  currentChapter: 1,
  currentStep: 1,
  completedChapters: [],
};

export interface IUserSettings extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  theme: ThemePreference;
  defaultAiModel: UserDefaultAiModel;
  productTour?: ProductTourState;
  createdAt: Date;
  updatedAt: Date;
}

const userSettingsSchema = new Schema<IUserSettings>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    theme: {
      type: String,
      enum: ['light', 'dark', 'system'],
      default: 'system',
    },
    defaultAiModel: {
      type: String,
      enum: ['asi1-mini', 'asi1', 'asi1-ultra', 'gemini-3.5-flash-lite'],
      default: 'asi1-mini',
    },
    productTour: {
      type: {
        hasSeen: { type: Boolean, default: false },
        status: {
          type: String,
          enum: ['not_started', 'in_progress', 'paused', 'completed', 'skipped', 'exited'],
          default: 'not_started',
        },
        currentChapter: { type: Number, min: 1, max: 4, default: 1 },
        currentStep: { type: Number, min: 1, max: 12, default: 1 },
        completedChapters: { type: [Number], default: [] },
        updatedAt: { type: Date, default: Date.now },
      },
      default: () => ({ ...DEFAULT_PRODUCT_TOUR_STATE }),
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

export const UserSettings =
  (mongoose.models.UserSettings as mongoose.Model<IUserSettings> | undefined) ||
  mongoose.model<IUserSettings>('UserSettings', userSettingsSchema);
