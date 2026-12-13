import { NextFunction, Request, Response } from 'express';
import { User } from '../models/User';
import { UnauthorizedError } from '../utils/errors';
import { verifyToken } from '../utils/jwt';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    name: string;
    email: string;
  };
}

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const cookieToken = req.cookies?.briefready_token as string | undefined;
    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : undefined;

    const token = cookieToken || bearerToken;
    if (!token) {
      throw new UnauthorizedError('Authentication required');
    }

    const payload = verifyToken(token);
    const user = await User.findById(payload.userId).select('_id name email isDemo demoExpiresAt');
    if (!user) {
      throw new UnauthorizedError('Invalid or expired session');
    }

    if (user.isDemo && user.demoExpiresAt && user.demoExpiresAt.getTime() < Date.now()) {
      throw new UnauthorizedError('Judge demo session has expired');
    }

    req.user = {
      id: String(user._id),
      name: user.name,
      email: user.email,
    };

    next();
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      next(err);
      return;
    }
    next(new UnauthorizedError('Invalid or expired authentication token'));
  }
}
