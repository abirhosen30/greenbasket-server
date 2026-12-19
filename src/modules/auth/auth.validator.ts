import { z } from 'zod';
import { PASSWORD_POLICY_MESSAGE, PASSWORD_POLICY_REGEX } from '../../utils/password';

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  photoUrl: z
    .string()
    .trim()
    .url('Photo URL must be a valid URL')
    .or(z.literal(''))
    .optional()
    .default(''),
  password: z.string().regex(PASSWORD_POLICY_REGEX, PASSWORD_POLICY_MESSAGE),
  role: z.enum(['CUSTOMER', 'MANAGER']).default('CUSTOMER'),
  storeName: z.string().trim().min(2).max(80).optional(),
  phone: z.string().trim().max(30).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export const googleAuthSchema = z.object({
  idToken: z.string().min(10, 'Google ID token is required'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  token: z.string().min(10),
  newPassword: z.string().regex(PASSWORD_POLICY_REGEX, PASSWORD_POLICY_MESSAGE),
});
