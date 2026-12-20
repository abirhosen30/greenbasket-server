import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import {
  isValidSslValidationResponse,
  verifySslCommerzSignature,
} from '../src/modules/payments/payments.service';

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

test('verifySslCommerzSignature validates authentic MD5 verify_sign and rejects tampered payloads', () => {
  const crypto = require('node:crypto');
  const storeId = 'test_store';
  const storePass = 'test_passwd';
  const md5Pass = crypto.createHash('md5').update(storePass).digest('hex');

  const basePayload: Record<string, string> = {
    amount: '220.00',
    currency: 'BDT',
    status: 'VALID',
    store_id: storeId,
    tran_id: 'TXN-SIG-1',
    val_id: '',
    verify_key: 'amount,currency,status,store_id,tran_id,val_id',
  };

  const signObj: Record<string, string> = {
    amount: basePayload.amount,
    currency: basePayload.currency,
    status: basePayload.status,
    store_id: storeId,
    store_passwd: md5Pass,
    tran_id: basePayload.tran_id,
    val_id: '',
  };
  const rawStr = Object.keys(signObj)
    .sort()
    .map((k) => `${k}=${signObj[k]}`)
    .join('&');
  basePayload.verify_sign = crypto.createHash('md5').update(rawStr).digest('hex');

  assert.equal(verifySslCommerzSignature(basePayload, storeId, storePass), true);
  assert.equal(
    verifySslCommerzSignature({ ...basePayload, amount: '10.00' }, storeId, storePass),
    false
  );
  assert.equal(verifySslCommerzSignature(basePayload, storeId, 'wrong_pass'), false);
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
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: 'https://sandbox.sslcommerz.com',
      },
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
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: 'https://sandbox.sslcommerz.com',
      },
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
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: 'https://sandbox.sslcommerz.com',
      },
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
