import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { User } from '../models/User';
import { ThemePreference, UserSettings } from '../models/UserSettings';
import { AiModelId, DEFAULT_AI_MODEL } from '../services/ai/modelRegistry';
import { NotFoundError } from '../utils/errors';

export async function getSettings(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await User.findById(req.user!.id);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    let settings = await UserSettings.findOne({ userId: user._id });
    if (!settings) {
      settings = await UserSettings.create({
        userId: user._id,
        theme: 'system',
        defaultAiModel: DEFAULT_AI_MODEL,
      });
    }

    res.json({
      success: true,
      data: {
        user: user.toJSON(),
        settings: settings.toJSON(),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateSettings(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { theme, name, defaultAiModel } = req.body as {
      theme?: ThemePreference;
      name?: string;
      defaultAiModel?: AiModelId;
    };

    const user = await User.findById(req.user!.id);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    if (name !== undefined) {
      user.name = name;
      await user.save();
    }

    let settings = await UserSettings.findOne({ userId: user._id });
    if (!settings) {
      settings = await UserSettings.create({
        userId: user._id,
        theme: theme ?? 'system',
        defaultAiModel: defaultAiModel ?? DEFAULT_AI_MODEL,
      });
    } else {
      let dirty = false;
      if (theme !== undefined) {
        settings.theme = theme;
        dirty = true;
      }
      if (defaultAiModel !== undefined) {
        settings.defaultAiModel = defaultAiModel;
        dirty = true;
      }
      if (dirty) {
        await settings.save();
      }
    }

    res.json({
      success: true,
      data: {
        user: user.toJSON(),
        settings: settings.toJSON(),
      },
    });
  } catch (err) {
    next(err);
  }
}
