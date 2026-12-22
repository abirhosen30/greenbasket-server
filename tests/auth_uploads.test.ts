import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app';
import { closeDatabase, connectToDatabase, getDb } from '../src/config/db';
import { env } from '../src/config/env';

function extractCookieHeader(res: Response): string {
  const cookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  return cookies.map((c) => c.split(';')[0]).join('; ');
}

function getCookieValue(cookieHeader: string, name: string): string | undefined {
  const part = cookieHeader
    .split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(`${name}=`));
  return part ? part.slice(name.length + 1) : undefined;
}

test('POST /api/v1/uploads/image enforces MANAGER/ADMIN role guard and blocks CUSTOMER with 403', async () => {
  await connectToDatabase();
  const app = createApp();
  const server = app.listen(0);

  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Unexpected address');
    const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

    const unauthRes = await fetch(`${baseUrl}/uploads/image`, { method: 'POST' });
    assert.equal(unauthRes.status, 401);

    const custLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'nadia.rahman@example.test',
        password: 'CustomerDemo123',
      }),
    });
    assert.equal(custLogin.status, 200);
    const custCookie = extractCookieHeader(custLogin);

    const custUpload = await fetch(`${baseUrl}/uploads/image`, {
      method: 'POST',
      headers: { Cookie: custCookie },
    });
    assert.equal(custUpload.status, 403);

    const mgrLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: process.env.SEED_MANAGER_EMAIL,
        password: process.env.SEED_MANAGER_PASSWORD,
      }),
    });
    assert.equal(mgrLogin.status, 200);
    const mgrCookie = extractCookieHeader(mgrLogin);

    const mgrNoFile = await fetch(`${baseUrl}/uploads/image`, {
      method: 'POST',
      headers: { Cookie: mgrCookie },
    });
    assert.equal(mgrNoFile.status, 400);

    await fetch(`${baseUrl}/auth/logout`, { method: 'POST', headers: { Cookie: custCookie } });
    await fetch(`${baseUrl}/auth/logout`, { method: 'POST', headers: { Cookie: mgrCookie } });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('POST /api/v1/auth/refresh rotates refresh tokens, rejects invalid/expired tokens, and respects logout revocation', async () => {
  const db = await connectToDatabase();
  const app = createApp();
  const server = app.listen(0);

  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Unexpected address');
    const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

    // 1. Missing refresh cookie -> 401
    const missingRes = await fetch(`${baseUrl}/auth/refresh`, { method: 'POST' });
    assert.equal(missingRes.status, 401);

    // 2. Invalid/tampered refresh cookie -> 401
    const invalidRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: 'gb_refresh_token=invalid.jwt.token' },
    });
    assert.equal(invalidRes.status, 401);

    // 3. Expired refresh cookie -> 401
    const expiredToken = jwt.sign(
      { userId: '000000000000000000000001', jti: crypto.randomUUID() },
      env.JWT_REFRESH_SECRET,
      { expiresIn: -10 }
    );
    const expiredRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: `gb_refresh_token=${expiredToken}` },
    });
    assert.equal(expiredRes.status, 401);

    // 4. Successful login + refresh rotation
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'nadia.rahman@example.test',
        password: 'CustomerDemo123',
      }),
    });
    assert.equal(loginRes.status, 200);
    const initialCookies = extractCookieHeader(loginRes);
    const initialRefresh = getCookieValue(initialCookies, 'gb_refresh_token');
    assert.ok(initialRefresh);

    const refreshRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: `gb_refresh_token=${initialRefresh}` },
    });
    assert.equal(refreshRes.status, 200);
    const refreshJson = (await refreshRes.json()) as {
      success: boolean;
      data: { user: { email: string } };
    };
    assert.equal(refreshJson.success, true);
    assert.equal(refreshJson.data.user.email, 'nadia.rahman@example.test');

    const rotatedCookies = extractCookieHeader(refreshRes);
    const rotatedAccess = getCookieValue(rotatedCookies, 'gb_access_token');
    const rotatedRefresh = getCookieValue(rotatedCookies, 'gb_refresh_token');
    assert.ok(rotatedAccess);
    assert.ok(rotatedRefresh);
    assert.notEqual(rotatedRefresh, initialRefresh);

    // 5. Reusing already-rotated refresh token -> 401
    const reuseRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: `gb_refresh_token=${initialRefresh}` },
    });
    assert.equal(reuseRes.status, 401);

    // 6. Verify rotated access token works on /auth/me
    const meRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Cookie: `gb_access_token=${rotatedAccess}` },
    });
    assert.equal(meRes.status, 200);

    // 7. Logout revokes session -> refresh must fail with 401
    const logoutRes = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: { Cookie: `gb_refresh_token=${rotatedRefresh}` },
    });
    assert.equal(logoutRes.status, 200);

    const afterLogoutRefresh = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: `gb_refresh_token=${rotatedRefresh}` },
    });
    assert.equal(afterLogoutRefresh.status, 401);

    // Cleanup any leftover test session for the rotated hash
    const rotatedHash = crypto.createHash('sha256').update(rotatedRefresh).digest('hex');
    await getDb().collection('sessions').deleteOne({ tokenHash: rotatedHash });
    void db;
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeDatabase();
  }
});
