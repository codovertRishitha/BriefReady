import mongoose, { Document, Schema } from 'mongoose';

export type ThemePreference = 'light' | 'dark' | 'system';
export type UserDefaultAiModel = 'asi1-mini' | 'asi1' | 'asi1-ultra' | 'gemini-3.5-flash-lite';

export interface IUserSettings extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  theme: ThemePreference;
  defaultAiModel: UserDefaultAiModel;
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

export const UserSettings = mongoose.model<IUserSettings>('UserSettings', userSettingsSchema);
