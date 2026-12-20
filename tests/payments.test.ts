import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { isValidSslValidationResponse } from '../src/modules/payments/payments.service';

test('isValidSslValidationResponse accepts VALID/VALIDATED with matching tran_id, amount, currency', () => {
  assert.equal(
    isValidSslValidationResponse(
      { status: 'VALID', amount: '15.90', tran_id: 'TXN-100', currency: 'BDT' },
      { tranId: 'TXN-100', amount: 15.9, currency: 'BDT' }
    ),
    true
  );

  assert.equal(
    isValidSslValidationResponse(
      { status: 'VALIDATED', amount: '15.92', tran_id: 'TXN-100', currency: 'bdt' },
      { tranId: 'TXN-100', amount: 15.9, currency: 'BDT' }
    ),
    true
  );
});

test('isValidSslValidationResponse rejects mismatched amount, tran_id, currency, or status', () => {
  assert.equal(
    isValidSslValidationResponse(
      { status: 'FAILED', amount: '15.90', tran_id: 'TXN-100', currency: 'BDT' },
      { tranId: 'TXN-100', amount: 15.9, currency: 'BDT' }
    ),
    false
  );

  assert.equal(
    isValidSslValidationResponse(
      { status: 'VALID', amount: '10.00', tran_id: 'TXN-100', currency: 'BDT' },
      { tranId: 'TXN-100', amount: 15.9, currency: 'BDT' }
    ),
    false
  );

  assert.equal(
    isValidSslValidationResponse(
      { status: 'VALID', amount: '15.90', tran_id: 'TXN-OTHER', currency: 'BDT' },
      { tranId: 'TXN-100', amount: 15.9, currency: 'BDT' }
    ),
    false
  );

  assert.equal(
    isValidSslValidationResponse(
      { status: 'VALID', amount: '15.90', tran_id: 'TXN-100', currency: 'USD' },
      { tranId: 'TXN-100', amount: 15.9, currency: 'BDT' }
    ),
    false
  );
});

test('SSLCommerz callback routes return 303 redirects to /payment/* frontend pages', async () => {
  const app = createApp();
  const server = app.listen(0);

  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Unexpected server address');
    }
    const baseUrl = `http://127.0.0.1:${address.port}/api/v1/payments`;

    const failRes = await fetch(`${baseUrl}/ssl/fail`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ tran_id: 'TXN-TEST-FAIL' }).toString(),
      redirect: 'manual',
    });
    assert.equal(failRes.status, 303);
    assert.equal(
      failRes.headers.get('location'),
      `${env.CLIENT_URL}/payment/fail?tranId=TXN-TEST-FAIL`
    );

    const cancelRes = await fetch(`${baseUrl}/ssl/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ tran_id: 'TXN-TEST-CANCEL' }).toString(),
      redirect: 'manual',
    });
    assert.equal(cancelRes.status, 303);
    assert.equal(
      cancelRes.headers.get('location'),
      `${env.CLIENT_URL}/payment/cancel?tranId=TXN-TEST-CANCEL`
    );

    const invalidSuccessRes = await fetch(`${baseUrl}/ssl/success`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ tran_id: '' }).toString(),
      redirect: 'manual',
    });
    assert.equal(invalidSuccessRes.status, 303);
    assert.equal(
      invalidSuccessRes.headers.get('location'),
      `${env.CLIENT_URL}/payment/fail?tranId=`
    );

    const verifyUnauth = await fetch(`${baseUrl}/verify/TXN-TEST-1`, { redirect: 'manual' });
    assert.equal(verifyUnauth.status, 401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
