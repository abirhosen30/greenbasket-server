import { NextFunction, Response } from 'express';
import jwt from 'jsonwebtoken';
import { ObjectId } from 'mongodb';
import { getDb } from '../config/db';
import { env } from '../config/env';
import { AuthenticatedRequest, AuthUserContext, UserDocument, UserRole } from '../types';
import { AppError } from '../utils/AppError';

interface JwtPayload {
  userId: string;
  email: string;
  role: UserRole;
  storeId?: string;
}

/**
 * Extracts and verifies the JWT access token from HttpOnly cookies or Authorization Bearer header,
 * and checks that the user still exists and is active in MongoDB.
 */
export async function authenticate(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const cookieToken = req.cookies?.gb_access_token as string | undefined;
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
    const token = cookieToken || bearerToken;

    if (!token) {
      throw new AppError('Authentication required', 401);
    }

    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as JwtPayload;
    if (!ObjectId.isValid(decoded.userId)) {
      throw new AppError('Invalid authentication token', 401);
    }

    const user = await getDb()
      .collection<UserDocument>('users')
      .findOne({ _id: new ObjectId(decoded.userId) });

    if (!user) {
      throw new AppError('User account no longer exists', 401);
    }
    if (!user.isActive) {
      throw new AppError('Your account has been deactivated. Contact support.', 403);
    }

    const context: AuthUserContext = {
      userId: user._id!.toHexString(),
      email: user.email,
      role: user.role,
      storeId: user.storeId?.toHexString(),
    };

    req.user = context;
    next();
  } catch (error) {
    if (error instanceof AppError) {
      next(error);
      return;
    }
    next(new AppError('Invalid or expired session', 401));
  }
}

/**
 * Enforces role-based access control on authenticated routes.
 */
export function authorize(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required', 401));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new AppError('You do not have permission to perform this action', 403));
      return;
    }
    next();
  };
}
