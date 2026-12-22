import crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import jwt, { SignOptions } from 'jsonwebtoken';
import { ObjectId } from 'mongodb';
import { getDb } from '../../config/db';
import { env } from '../../config/env';
import { SessionDocument, StoreDocument, UserDocument, UserRole } from '../../types';
import { AppError } from '../../utils/AppError';
import { comparePassword, hashPassword } from '../../utils/password';
import { slugify } from '../../utils/slugify';

const googleClient = new OAuth2Client(env.GOOGLE_CLIENT_ID || undefined);

export interface PublicUser {
  _id: string;
  name: string;
  email: string;
  photoUrl: string;
  role: UserRole;
  isActive: boolean;
  storeId?: string;
  storeName?: string;
  phone?: string;
  address?: string;
  createdAt: Date;
}

function toPublicUser(user: UserDocument, storeName?: string): PublicUser {
  return {
    _id: user._id!.toHexString(),
    name: user.name,
    email: user.email,
    photoUrl: user.photoUrl,
    role: user.role,
    isActive: user.isActive,
    storeId: user.storeId?.toHexString(),
    storeName,
    phone: user.phone,
    address: user.address,
    createdAt: user.createdAt,
  };
}

function signAccessToken(user: UserDocument): string {
  const payload = {
    userId: user._id!.toHexString(),
    email: user.email,
    role: user.role,
    storeId: user.storeId?.toHexString(),
  };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

function signRefreshToken(userId: string): string {
  return jwt.sign({ userId, jti: crypto.randomUUID() }, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

async function createSession(userId: ObjectId, refreshToken: string): Promise<void> {
  const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  await getDb().collection<SessionDocument>('sessions').insertOne({
    userId,
    tokenHash,
    expiresAt,
    createdAt: now,
  });
}

export async function registerUser(input: {
  name: string;
  email: string;
  photoUrl?: string;
  password: string;
  role: 'CUSTOMER' | 'MANAGER';
  storeName?: string;
  phone?: string;
}): Promise<{ user: PublicUser }> {
  const db = getDb();
  const users = db.collection<UserDocument>('users');
  const existing = await users.findOne({ email: input.email });

  if (existing) {
    throw new AppError('An account with this email already exists', 409);
  }

  const now = new Date();
  const passwordHash = await hashPassword(input.password);
  const userId = new ObjectId();
  let storeId: ObjectId | undefined;
  let resolvedStoreName: string | undefined;

  if (input.role === 'MANAGER') {
    resolvedStoreName = input.storeName?.trim() || `${input.name}'s Fresh Market`;
    const baseSlug = slugify(resolvedStoreName) || 'greenbasket-store';
    const uniqueSlug = `${baseSlug}-${userId.toHexString().slice(-6)}`;
    storeId = new ObjectId();

    await db.collection<StoreDocument>('stores').insertOne({
      _id: storeId,
      name: resolvedStoreName,
      slug: uniqueSlug,
      ownerId: userId,
      description: `Partner grocery store managed by ${input.name}`,
      isActive: true,
      rating: 4.8,
      createdAt: now,
      updatedAt: now,
    });
  }

  const newUser: UserDocument = {
    _id: userId,
    name: input.name,
    email: input.email,
    passwordHash,
    photoUrl:
      input.photoUrl ||
      `https://ui-avatars.com/api/?name=${encodeURIComponent(input.name)}&background=0B3B24&color=fff`,
    role: input.role,
    isActive: true,
    storeId,
    authProvider: 'local',
    phone: input.phone,
    createdAt: now,
    updatedAt: now,
  };

  await users.insertOne(newUser);
  return { user: toPublicUser(newUser, resolvedStoreName) };
}

export async function loginUser(input: {
  email: string;
  password: string;
}): Promise<{ user: PublicUser; accessToken: string; refreshToken: string }> {
  const db = getDb();
  const user = await db.collection<UserDocument>('users').findOne({ email: input.email });

  if (!user || !user.passwordHash) {
    throw new AppError('Invalid email or password', 401);
  }

  const isMatch = await comparePassword(input.password, user.passwordHash);
  if (!isMatch) {
    throw new AppError('Invalid email or password', 401);
  }

  if (!user.isActive) {
    throw new AppError('Your account has been deactivated. Contact administrator.', 403);
  }

  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user._id!.toHexString());
  await createSession(user._id!, refreshToken);

  const store = user.storeId
    ? await db.collection<StoreDocument>('stores').findOne({ _id: user.storeId })
    : null;

  return {
    user: toPublicUser(user, store?.name),
    accessToken,
    refreshToken,
  };
}

export async function loginWithGoogle(idToken: string): Promise<{
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
}> {
  if (!env.GOOGLE_CLIENT_ID) {
    throw new AppError('Google OAuth is not configured on the server', 503);
  }

  const ticket = await googleClient.verifyIdToken({
    idToken,
    audience: env.GOOGLE_CLIENT_ID,
  });
  const payload = ticket.getPayload();

  if (!payload?.email) {
    throw new AppError('Unable to verify Google account email', 401);
  }

  const db = getDb();
  const users = db.collection<UserDocument>('users');
  const normalizedEmail = payload.email.toLowerCase();
  const existingUser = await users.findOne({ email: normalizedEmail });
  let user: UserDocument & { _id: ObjectId };

  if (!existingUser) {
    const now = new Date();
    const newUser: UserDocument & { _id: ObjectId } = {
      _id: new ObjectId(),
      name: payload.name || normalizedEmail.split('@')[0],
      email: normalizedEmail,
      photoUrl:
        payload.picture ||
        `https://ui-avatars.com/api/?name=${encodeURIComponent(payload.name || 'User')}&background=0B3B24&color=fff`,
      role: 'CUSTOMER',
      isActive: true,
      authProvider: 'google',
      createdAt: now,
      updatedAt: now,
    };
    await users.insertOne(newUser);
    user = newUser;
  } else {
    if (!existingUser.isActive) {
      throw new AppError('Your account has been deactivated. Contact administrator.', 403);
    }
    user = existingUser;
  }

  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user._id!.toHexString());
  await createSession(user._id!, refreshToken);

  const store = user.storeId
    ? await db.collection<StoreDocument>('stores').findOne({ _id: user.storeId })
    : null;

  return {
    user: toPublicUser(user, store?.name),
    accessToken,
    refreshToken,
  };
}

export async function logoutSession(refreshToken?: string): Promise<void> {
  if (!refreshToken) return;
  const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
  await getDb().collection<SessionDocument>('sessions').deleteOne({ tokenHash });
}

export async function refreshAuthSession(refreshToken?: string): Promise<{
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
}> {
  if (!refreshToken) {
    throw new AppError('Refresh token is required', 401);
  }

  const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
  const db = getDb();
  const sessionsCol = db.collection<SessionDocument>('sessions');

  let decoded: { userId?: string };
  try {
    decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as { userId?: string };
  } catch {
    await sessionsCol.deleteOne({ tokenHash });
    throw new AppError('Invalid or expired refresh token', 401);
  }

  if (!decoded.userId || !ObjectId.isValid(decoded.userId)) {
    throw new AppError('Invalid refresh token payload', 401);
  }

  const userObjId = new ObjectId(decoded.userId);
  const existingSession = await sessionsCol.findOneAndDelete({
    tokenHash,
    userId: userObjId,
  });

  if (!existingSession) {
    throw new AppError('Session has been revoked or already rotated', 401);
  }

  if (existingSession.expiresAt <= new Date()) {
    throw new AppError('Refresh session expired', 401);
  }

  const user = await db.collection<UserDocument>('users').findOne({ _id: userObjId });
  if (!user) {
    throw new AppError('User account no longer exists', 401);
  }
  if (!user.isActive) {
    throw new AppError('Your account has been deactivated. Contact administrator.', 403);
  }

  const newAccessToken = signAccessToken(user);
  const newRefreshToken = signRefreshToken(user._id!.toHexString());
  await createSession(user._id!, newRefreshToken);

  const store = user.storeId
    ? await db.collection<StoreDocument>('stores').findOne({ _id: user.storeId })
    : null;

  return {
    user: toPublicUser(user, store?.name),
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
  };
}

export async function getAuthenticatedProfile(userId: string): Promise<PublicUser> {
  const db = getDb();
  const user = await db
    .collection<UserDocument>('users')
    .findOne({ _id: new ObjectId(userId) });

  if (!user) {
    throw new AppError('User not found', 404);
  }

  const store = user.storeId
    ? await db.collection<StoreDocument>('stores').findOne({ _id: user.storeId })
    : null;

  return toPublicUser(user, store?.name);
}

export async function requestPasswordReset(email: string): Promise<{ devResetToken?: string }> {
  const users = getDb().collection<UserDocument>('users');
  const user = await users.findOne({ email });

  if (!user) {
    return {};
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

  await users.updateOne(
    { _id: user._id },
    {
      $set: {
        resetPasswordTokenHash: tokenHash,
        resetPasswordExpiresAt: expiresAt,
        updatedAt: new Date(),
      },
    }
  );

  return env.NODE_ENV === 'production' ? {} : { devResetToken: rawToken };
}

export async function resetPassword(input: {
  email: string;
  token: string;
  newPassword: string;
}): Promise<void> {
  const users = getDb().collection<UserDocument>('users');
  const tokenHash = crypto.createHash('sha256').update(input.token).digest('hex');

  const user = await users.findOne({
    email: input.email,
    resetPasswordTokenHash: tokenHash,
    resetPasswordExpiresAt: { $gt: new Date() },
  });

  if (!user) {
    throw new AppError('Invalid or expired password reset token', 400);
  }

  const passwordHash = await hashPassword(input.newPassword);

  await users.updateOne(
    { _id: user._id },
    {
      $set: {
        passwordHash,
        updatedAt: new Date(),
      },
      $unset: {
        resetPasswordTokenHash: '',
        resetPasswordExpiresAt: '',
      },
    }
  );
}
