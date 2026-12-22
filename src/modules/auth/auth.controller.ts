import { CookieOptions, Request, Response } from 'express';
import { env } from '../../config/env';
import { AuthenticatedRequest } from '../../types';
import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as authService from './auth.service';

function getCookieOptions(maxAgeMs: number): CookieOptions {
  const isProd = env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    maxAge: maxAgeMs,
    path: '/',
  };
}

function parseDurationMs(value: string, fallbackMs: number): number {
  const match = /^(\d+)([smhd])$/.exec(value.trim());
  if (!match) return fallbackMs;
  const amount = Number(match[1]);
  const unit = match[2];
  const multipliers: Record<string, number> = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return amount * (multipliers[unit] ?? 1000);
}

function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
  const accessMs = parseDurationMs(env.JWT_ACCESS_EXPIRES_IN, 30 * 60 * 1000);
  const refreshMs = parseDurationMs(env.JWT_REFRESH_EXPIRES_IN, 7 * 24 * 60 * 60 * 1000);
  res.cookie('gb_access_token', accessToken, getCookieOptions(accessMs));
  res.cookie('gb_refresh_token', refreshToken, getCookieOptions(refreshMs));
}

function clearAuthCookies(res: Response): void {
  const isProd = env.NODE_ENV === 'production';
  const opts: CookieOptions = {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
  };
  res.clearCookie('gb_access_token', opts);
  res.clearCookie('gb_refresh_token', opts);
}

export const register = asyncHandler(async (req: Request, res: Response) => {
  const result = await authService.registerUser(req.body);
  sendSuccess(res, result, 'Registration successful. Please log in.', 201);
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const { user, accessToken, refreshToken } = await authService.loginUser(req.body);
  setAuthCookies(res, accessToken, refreshToken);
  sendSuccess(res, { user }, 'Login successful');
});

export const googleLogin = asyncHandler(async (req: Request, res: Response) => {
  const { user, accessToken, refreshToken } = await authService.loginWithGoogle(req.body.idToken);
  setAuthCookies(res, accessToken, refreshToken);
  sendSuccess(res, { user }, 'Google login successful');
});

export const logout = asyncHandler(async (req: Request, res: Response) => {
  await authService.logoutSession(req.cookies?.gb_refresh_token);
  clearAuthCookies(res);
  sendSuccess(res, null, 'Logged out successfully');
});

export const refresh = asyncHandler(async (req: Request, res: Response) => {
  try {
    const { user, accessToken, refreshToken } = await authService.refreshAuthSession(
      req.cookies?.gb_refresh_token
    );
    setAuthCookies(res, accessToken, refreshToken);
    sendSuccess(res, { user }, 'Session refreshed');
  } catch (error) {
    clearAuthCookies(res);
    throw error;
  }
});

export const me = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const user = await authService.getAuthenticatedProfile(req.user!.userId);
  sendSuccess(res, user, 'Session active');
});

export const forgotPassword = asyncHandler(async (req: Request, res: Response) => {
  const result = await authService.requestPasswordReset(req.body.email);
  sendSuccess(
    res,
    result,
    'If an account exists for this email, password reset instructions have been issued.'
  );
});

export const resetPassword = asyncHandler(async (req: Request, res: Response) => {
  await authService.resetPassword(req.body);
  sendSuccess(res, null, 'Password updated successfully. You can now log in.');
});
