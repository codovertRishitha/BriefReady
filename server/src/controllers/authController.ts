import bcrypt from 'bcryptjs';
import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { AuthenticatedRequest } from '../middleware/auth';
import { User } from '../models/User';
import { UserSettings } from '../models/UserSettings';
import { ConflictError, UnauthorizedError } from '../utils/errors';
import { signToken } from '../utils/jwt';

const COOKIE_NAME = 'briefready_token';

function setAuthCookie(res: Response, token: string): void {
  const exp = env.JWT_EXPIRES_IN?.trim().toLowerCase();
  const neverExpires = !exp || exp === 'never' || exp === 'none';
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
    secure: env.NODE_ENV === 'production',
    maxAge: neverExpires ? 10 * 365 * 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { name, email, password } = req.body as {
      name: string;
      email: string;
      password: string;
    };

    const existing = await User.findOne({ email });
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ name, email, passwordHash });
    const settings = await UserSettings.create({ userId: user._id, theme: 'system' });

    const token = signToken({ userId: String(user._id), email: user.email });
    setAuthCookie(res, token);

    res.status(201).json({
      success: true,
      data: {
        user: user.toJSON(),
        settings: settings.toJSON(),
        token,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { email, password } = req.body as { email: string; password: string };

    const user = await User.findOne({ email });
    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    let settings = await UserSettings.findOne({ userId: user._id });
    if (!settings) {
      settings = await UserSettings.create({ userId: user._id, theme: 'system' });
    }

    const token = signToken({ userId: String(user._id), email: user.email });
    setAuthCookie(res, token);

    res.json({
      success: true,
      data: {
        user: user.toJSON(),
        settings: settings.toJSON(),
        token,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(_req: Request, res: Response): Promise<void> {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
  });

  res.json({
    success: true,
    data: { message: 'Logged out successfully' },
  });
}

export async function getMe(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await User.findById(req.user!.id);
    if (!user) {
      throw new UnauthorizedError('User not found');
    }

    let settings = await UserSettings.findOne({ userId: user._id });
    if (!settings) {
      settings = await UserSettings.create({ userId: user._id, theme: 'system' });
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
