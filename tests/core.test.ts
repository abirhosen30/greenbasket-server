import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { mapGeminiError } from '../src/modules/ai/ai.routes';
import { registerSchema } from '../src/modules/auth/auth.validator';
import { checkoutSchema } from '../src/modules/orders/orders.validator';
import { createProductSchema } from '../src/modules/products/products.validator';
import { updateProfileSchema } from '../src/modules/users/users.routes';
import {
  comparePassword,
  hashPassword,
  PASSWORD_POLICY_REGEX,
} from '../src/utils/password';
import { slugify } from '../src/utils/slugify';

test('Password policy enforces >=6 chars, 1 uppercase, 1 lowercase', () => {
  assert.equal(PASSWORD_POLICY_REGEX.test('abc123'), false);
  assert.equal(PASSWORD_POLICY_REGEX.test('ABC123'), false);
  assert.equal(PASSWORD_POLICY_REGEX.test('Ab1'), false);
  assert.equal(PASSWORD_POLICY_REGEX.test('Green1'), true);
});

test('Password hashing and comparison work securely', async () => {
  const hash = await hashPassword('GreenBasket1');
  assert.notEqual(hash, 'GreenBasket1');
  assert.equal(await comparePassword('GreenBasket1', hash), true);
  assert.equal(await comparePassword('WrongPass1', hash), false);
});

test('slugify normalizes store and category names', () => {
  assert.equal(slugify('Fresh Produce & Greens!'), 'fresh-produce-greens');
  assert.equal(slugify('  Meadowbrook Market '), 'meadowbrook-market');
});

test('registerSchema rejects ADMIN role and weak passwords', () => {
  const adminAttempt = registerSchema.safeParse({
    name: 'Test User',
    email: 'admin@test.com',
    password: 'Password1',
    role: 'ADMIN',
  });
  assert.equal(adminAttempt.success, false);

  const weakPass = registerSchema.safeParse({
    name: 'Test User',
    email: 'user@test.com',
    password: 'password',
    role: 'CUSTOMER',
  });
  assert.equal(weakPass.success, false);

  const validCustomer = registerSchema.safeParse({
    name: 'Nadia Rahman',
    email: 'nadia@test.com',
    photoUrl: 'https://example.com/photo.jpg',
    password: 'Password1',
    role: 'CUSTOMER',
  });
  assert.equal(validCustomer.success, true);
});

test('createProductSchema rejects discountedPrice >= regularPrice', () => {
  const invalid = createProductSchema.safeParse({
    name: 'Avocados',
    description: 'Fresh organic avocados',
    imageUrl: 'https://example.com/avo.jpg',
    categoryId: '507f1f77bcf86cd799439011',
    regularPrice: 5,
    discountedPrice: 6,
    unit: '500g',
    stockQty: 10,
  });
  assert.equal(invalid.success, false);

  const valid = createProductSchema.safeParse({
    name: 'Avocados',
    description: 'Fresh organic avocados',
    imageUrl: 'https://example.com/avo.jpg',
    categoryId: '507f1f77bcf86cd799439011',
    regularPrice: 6,
    discountedPrice: 4.5,
    unit: '500g',
    stockQty: 10,
  });
  assert.equal(valid.success, true);
});

test('checkoutSchema validates delivery fields', () => {
  const invalid = checkoutSchema.safeParse({
    customerName: 'A',
    contactNumber: '123',
    deliveryAddress: 'short',
    paymentMethod: 'COD',
  });
  assert.equal(invalid.success, false);

  const valid = checkoutSchema.safeParse({
    customerName: 'Nadia Rahman',
    contactNumber: '+8801711000000',
    deliveryAddress: 'House 12, Road 4, Dhanmondi, Dhaka',
    paymentMethod: 'SSLCOMMERZ',
  });
  assert.equal(valid.success, true);
});

test('Express app enforces auth, validation, and 404 contracts', async () => {
  const app = createApp();
  const server = app.listen(0);

  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Unexpected server address');
    }
    const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { success: boolean };
    assert.equal(healthJson.success, true);

    const meRes = await fetch(`${baseUrl}/auth/me`);
    assert.equal(meRes.status, 401);

    const adminRes = await fetch(`${baseUrl}/admin/managers`);
    assert.equal(adminRes.status, 401);

    const managerOrdersRes = await fetch(`${baseUrl}/orders/manager/mine`);
    assert.equal(managerOrdersRes.status, 401);

    const aiBadRes = await fetch(`${baseUrl}/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '' }),
    });
    assert.equal(aiBadRes.status, 400);

    const notFoundRes = await fetch(`${baseUrl}/does-not-exist`);
    assert.equal(notFoundRes.status, 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('CORS handles allowed origins (including trailing slash normalization) and rejects disallowed origins with 403', async () => {
  const originalClientUrl = env.CLIENT_URL;
  env.CLIENT_URL = 'https://greenbasket-client-ashen.vercel.app/';

  const app = createApp();
  const server = app.listen(0);

  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Unexpected server address');
    }
    const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

    const preflightRes = await fetch(`${baseUrl}/auth/google`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://greenbasket-client-ashen.vercel.app',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type',
      },
    });
    assert.equal(preflightRes.status, 204);
    assert.equal(
      preflightRes.headers.get('access-control-allow-origin'),
      'https://greenbasket-client-ashen.vercel.app',
    );
    assert.equal(preflightRes.headers.get('access-control-allow-credentials'), 'true');

    const healthRes = await fetch(`${baseUrl}/health`, {
      headers: {
        Origin: 'https://greenbasket-client-ashen.vercel.app',
      },
    });
    assert.equal(healthRes.status, 200);
    assert.equal(
      healthRes.headers.get('access-control-allow-origin'),
      'https://greenbasket-client-ashen.vercel.app',
    );

    const blockedRes = await fetch(`${baseUrl}/auth/google`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://evil.example.com',
        'Access-Control-Request-Method': 'POST',
      },
    });
    assert.equal(blockedRes.status, 403);
    const blockedJson = (await blockedRes.json()) as { success: boolean; message: string };
    assert.equal(blockedJson.success, false);
    assert.match(blockedJson.message, /not allowed by CORS/);
  } finally {
    env.CLIENT_URL = originalClientUrl;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('updateProfileSchema treats empty photoUrl as omitted while still validating non-empty URLs', () => {
  const withEmptyPhoto = updateProfileSchema.safeParse({
    name: 'Nadia Rahman',
    photoUrl: '   ',
  });
  assert.equal(withEmptyPhoto.success, true);
  if (withEmptyPhoto.success) {
    assert.equal(withEmptyPhoto.data.photoUrl, undefined);
  }

  const withValidPhoto = updateProfileSchema.safeParse({
    name: 'Nadia Rahman',
    photoUrl: 'https://example.com/avatar.png',
  });
  assert.equal(withValidPhoto.success, true);
  if (withValidPhoto.success) {
    assert.equal(withValidPhoto.data.photoUrl, 'https://example.com/avatar.png');
  }

  const withInvalidPhoto = updateProfileSchema.safeParse({
    name: 'Nadia Rahman',
    photoUrl: 'not-a-valid-url',
  });
  assert.equal(withInvalidPhoto.success, false);
});

test('mapGeminiError classifies transient 503/500 overloads separately from 404 model-not-found errors', () => {
  const overload503 = Object.assign(new Error('The model is overloaded. Please try again later.'), {
    status: 503,
  });
  const mapped503 = mapGeminiError(overload503);
  assert.equal(mapped503.statusCode, 503);
  assert.equal(mapped503.message, 'AI Assistant is temporarily busy. Please try again in a moment.');

  const overload500 = Object.assign(new Error('Internal error: model temporarily overloaded'), {
    status: 500,
  });
  const mapped500 = mapGeminiError(overload500);
  assert.equal(mapped500.statusCode, 503);
  assert.equal(mapped500.message, 'AI Assistant is temporarily busy. Please try again in a moment.');

  const notFound404 = Object.assign(new Error('models/bad-model is not found (NOT_FOUND)'), {
    status: 404,
  });
  const mapped404 = mapGeminiError(notFound404);
  assert.equal(mapped404.statusCode, 502);
  assert.equal(
    mapped404.message,
    'The configured AI model is currently unavailable. Please contact the administrator.',
  );

  const rateLimit429 = Object.assign(new Error('Resource has been exhausted (429)'), {
    status: 429,
  });
  const mapped429 = mapGeminiError(rateLimit429);
  assert.equal(mapped429.statusCode, 429);

  const auth401 = Object.assign(new Error('API_KEY_INVALID'), { status: 401 });
  const mapped401 = mapGeminiError(auth401);
  assert.equal(mapped401.statusCode, 503);
  assert.match(mapped401.message, /authentication failed/i);

  const timeoutErr = new Error('fetch failed: ETIMEDOUT');
  const mappedTimeout = mapGeminiError(timeoutErr);
  assert.equal(mappedTimeout.statusCode, 504);
});
