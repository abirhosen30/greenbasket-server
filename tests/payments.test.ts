import assert from 'node:assert/strict';
import test from 'node:test';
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
