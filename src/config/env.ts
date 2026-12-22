import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const INSECURE_SECRET_PATTERNS = [
  /^dev_/i,
  /^replace_with_/i,
  /^your_/i,
  /^example/i,
  /^changeme/i,
  /^secret/i,
];

function isInsecurePlaceholder(value: string): boolean {
  return INSECURE_SECRET_PATTERNS.some((pattern) => pattern.test(value.trim()));
}

function isLocalhostUrl(value: string): boolean {
  return /:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:|\/|$)/i.test(value.trim());
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    CLIENT_URL: z.string().default('http://localhost:3000'),

    MONGODB_URI: z.string().default('mongodb://localhost:27017'),
    MONGODB_DB_NAME: z.string().default('greenbasket'),

    JWT_ACCESS_SECRET: z.string().min(16).default('dev_access_secret_change_in_production_32'),
    JWT_REFRESH_SECRET: z.string().min(16).default('dev_refresh_secret_change_in_production_32'),
    JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
    JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),

    GOOGLE_CLIENT_ID: z.string().optional().default(''),

    SSLCOMMERZ_STORE_ID: z.string().optional().default(''),
    SSLCOMMERZ_STORE_PASSWD: z.string().optional().default(''),
    SSLCOMMERZ_IS_LIVE: z
      .string()
      .optional()
      .default('false')
      .transform((v) => v === 'true'),
    SERVER_PUBLIC_URL: z.string().default('http://localhost:4000'),

    CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
    CLOUDINARY_API_KEY: z.string().optional().default(''),
    CLOUDINARY_API_SECRET: z.string().optional().default(''),

    GEMINI_API_KEY: z.string().optional().default(''),
    GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV !== 'production') {
      return;
    }

    const requiredRawKeys = [
      'MONGODB_URI',
      'CLIENT_URL',
      'SERVER_PUBLIC_URL',
      'JWT_ACCESS_SECRET',
      'JWT_REFRESH_SECRET',
      'GOOGLE_CLIENT_ID',
      'SSLCOMMERZ_STORE_ID',
      'SSLCOMMERZ_STORE_PASSWD',
      'CLOUDINARY_CLOUD_NAME',
      'CLOUDINARY_API_KEY',
      'CLOUDINARY_API_SECRET',
      'GEMINI_API_KEY',
    ] as const;

    for (const key of requiredRawKeys) {
      const raw = process.env[key]?.trim();
      if (!raw || isInsecurePlaceholder(raw)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `${key} is required in production and must not use a placeholder value`,
        });
      }
    }

    if (data.JWT_ACCESS_SECRET.length < 32 || isInsecurePlaceholder(data.JWT_ACCESS_SECRET)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_ACCESS_SECRET'],
        message: 'JWT_ACCESS_SECRET must be at least 32 characters and non-default in production',
      });
    }

    if (data.JWT_REFRESH_SECRET.length < 32 || isInsecurePlaceholder(data.JWT_REFRESH_SECRET)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_REFRESH_SECRET'],
        message: 'JWT_REFRESH_SECRET must be at least 32 characters and non-default in production',
      });
    }

    if (data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_REFRESH_SECRET'],
        message: 'JWT_REFRESH_SECRET must differ from JWT_ACCESS_SECRET in production',
      });
    }

    if (isLocalhostUrl(data.MONGODB_URI)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MONGODB_URI'],
        message: 'MONGODB_URI must not point to localhost in production',
      });
    }

    const clientOrigins = data.CLIENT_URL.split(',').map((o) => o.trim());
    if (clientOrigins.some((origin) => isLocalhostUrl(origin))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CLIENT_URL'],
        message: 'CLIENT_URL must not point to localhost in production',
      });
    }

    if (isLocalhostUrl(data.SERVER_PUBLIC_URL)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SERVER_PUBLIC_URL'],
        message: 'SERVER_PUBLIC_URL must not point to localhost in production',
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment variables');
}

export const env = parsed.data;
