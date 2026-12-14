import jwt, { SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';

export interface JwtPayload {
  userId: string;
  email: string;
}

const DURATION_UNITS_MS: Record<string, number> = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
};

/**
 * Parses a JWT_EXPIRES_IN string (e.g. "7d", "12h", "30m", "60s") into milliseconds.
 * Returns null when configured as "never" or "none".
 */
export function parseJwtExpiryMs(expiresIn: string = env.JWT_EXPIRES_IN): number | null {
  const trimmed = expiresIn.trim().toLowerCase();
  if (!trimmed || trimmed === 'never' || trimmed === 'none') {
    return null;
  }

  const match = /^(\d+)\s*([smhd])?$/.exec(trimmed);
  if (!match) {
    return 7 * 24 * 60 * 60 * 1000;
  }

  const value = Number(match[1]);
  const unit = match[2] || 's';
  return value * (DURATION_UNITS_MS[unit] ?? 1000);
}

export function signToken(
  payload: JwtPayload,
  expiresIn: string = env.JWT_EXPIRES_IN
): string {
  const exp = expiresIn.trim().toLowerCase();
  if (!exp || exp === 'never' || exp === 'none') {
    return jwt.sign(payload, env.JWT_SECRET);
  }
  const options: SignOptions = {
    expiresIn: expiresIn as SignOptions['expiresIn'],
  };
  return jwt.sign(payload, env.JWT_SECRET, options);
}

export function verifyToken(token: string): JwtPayload {
  return jwt.verify(token, env.JWT_SECRET) as JwtPayload;
}
