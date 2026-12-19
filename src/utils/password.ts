import bcrypt from 'bcryptjs';

const SALT_ROUNDS = 10;

export const PASSWORD_POLICY_REGEX = /^(?=.*[a-z])(?=.*[A-Z]).{6,}$/;

export const PASSWORD_POLICY_MESSAGE =
  'Password must be at least 6 characters and contain at least one uppercase and one lowercase letter.';

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, SALT_ROUNDS);
}

export async function comparePassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}
