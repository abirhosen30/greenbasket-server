import crypto from 'crypto';
import { getDb } from '../../config/db';
import { env } from '../../config/env';
import { OrderDocument, ProductDocument, TransactionDocument, UserDocument } from '../../types';
import { AppError } from '../../utils/AppError';
import { clearCart } from '../cart/cart.service';

const SSL_SANDBOX_BASE_URL = 'https://sandbox.sslcommerz.com';

function getSslSandboxUrl(): string {
  if (env.SSLCOMMERZ_IS_LIVE) {
    throw new AppError('Live SSLCommerz mode is disabled; Sandbox mode only is enforced.', 400);
  }
  return SSL_SANDBOX_BASE_URL;
}

export function isValidSslValidationResponse(
  data: { status?: string; amount?: string | number; tran_id?: string; currency?: string },
  expected: { tranId: string; amount: number; currency: string }
): boolean {
  const validStatus = data.status === 'VALID' || data.status === 'VALIDATED';
  const paidAmount = Number(data.amount ?? 0);
  const amountMatches = Math.abs(paidAmount - expected.amount) < 0.05;
  const tranMatches = !data.tran_id || data.tran_id === expected.tranId;
  const currencyMatches =
    !data.currency || data.currency.toUpperCase() === expected.currency.toUpperCase();

  return validStatus && amountMatches && tranMatches && currencyMatches;
}

/**
 * Verifies SSLCommerz's official MD5 `verify_sign` payload signature using `MD5(store_passwd)`.
 * Used when Sandbox Mobile Banking simulators omit `val_id` but include a signed `verify_sign`.
 */
export function verifySslCommerzSignature(
  payload: Record<string, string>,
  storeId: string,
  storePasswd: string
): boolean {
  if (!payload.verify_sign || !payload.verify_key || !storeId || !storePasswd) {
    return false;
  }

  if (payload.store_id && payload.store_id !== storeId) {
    return false;
  }

  const keys = payload.verify_key
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);

  if (keys.length === 0) return false;

  const params: Record<string, string> = {};
  for (const key of keys) {
    if (key === 'store_id' && !payload.store_id) {
      params[key] = storeId;
    } else {
      params[key] = payload[key] ?? '';
    }
  }

  params.store_passwd = crypto.createHash('md5').update(storePasswd).digest('hex');

  const hashString = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');

  const computed = crypto.createHash('md5').update(hashString).digest('hex');
  const expectedBuf = Buffer.from(computed, 'utf8');
  const receivedBuf = Buffer.from(String(payload.verify_sign).toLowerCase(), 'utf8');
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

function sanitizeGatewayPayload(payload: Record<string, string>): Record<string, string> {
  const blockedKeys = new Set(['store_id', 'store_passwd', 'verify_sign', 'verify_sign_sha2']);
  const sanitized: Record<string, string> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (!blockedKeys.has(key.toLowerCase())) {
      sanitized[key] = String(value);
    }
  }
  return sanitized;
}

async function restoreOrderInventory(orders: OrderDocument[]): Promise<void> {
  const productsCol = getDb().collection<ProductDocument>('products');
  const updates = orders.flatMap((order) =>
    order.items.map((item) =>
      productsCol.updateOne(
        { _id: item.productId },
        { $inc: { stockQty: item.quantity }, $set: { updatedAt: new Date() } }
      )
    )
  );
  await Promise.all(updates);
}

export async function initSslCommerzPayment(tranId: string, userId: string) {
  if (!env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWD) {
    throw new AppError('SSLCommerz gateway credentials are not configured', 503);
  }

  const baseUrl = getSslSandboxUrl();
  const db = getDb();
  const tx = await db.collection<TransactionDocument>('transactions').findOne({ tranId });
  if (!tx) throw new AppError('Transaction not found', 404);
  if (tx.customerId.toHexString() !== userId) {
    throw new AppError('Unauthorized payment initialization attempt', 403);
  }
  if (tx.status === 'PAID') {
    throw new AppError('This transaction is already paid', 400);
  }

  const [customer, firstOrder] = await Promise.all([
    db.collection<UserDocument>('users').findOne({ _id: tx.customerId }),
    db.collection<OrderDocument>('orders').findOne({ _id: tx.orderIds[0] }),
  ]);

  const form = new URLSearchParams({
    store_id: env.SSLCOMMERZ_STORE_ID,
    store_passwd: env.SSLCOMMERZ_STORE_PASSWD,
    total_amount: tx.amount.toFixed(2),
    currency: tx.currency,
    tran_id: tx.tranId,
    success_url: `${env.SERVER_PUBLIC_URL}/api/v1/payments/ssl/success`,
    fail_url: `${env.SERVER_PUBLIC_URL}/api/v1/payments/ssl/fail`,
    cancel_url: `${env.SERVER_PUBLIC_URL}/api/v1/payments/ssl/cancel`,
    ipn_url: `${env.SERVER_PUBLIC_URL}/api/v1/payments/ssl/ipn`,
    shipping_method: 'Home Delivery',
    product_name: 'GreenBasket Grocery Order',
    product_category: 'Groceries',
    product_profile: 'general',
    cus_name: firstOrder?.deliveryInfo.customerName || customer?.name || 'Customer',
    cus_email: customer?.email || 'customer@greenbasket.local',
    cus_add1: firstOrder?.deliveryInfo.deliveryAddress || 'Dhaka',
    cus_city: 'Dhaka',
    cus_postcode: '1200',
    cus_country: 'Bangladesh',
    cus_phone: firstOrder?.deliveryInfo.contactNumber || customer?.phone || '01700000000',
    ship_name: firstOrder?.deliveryInfo.customerName || 'Customer',
    ship_add1: firstOrder?.deliveryInfo.deliveryAddress || 'Dhaka',
    ship_city: 'Dhaka',
    ship_postcode: '1200',
    ship_country: 'Bangladesh',
  });

  const response = await fetch(`${baseUrl}/gwprocess/v4/api.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });

  const data = (await response.json()) as {
    status?: string;
    GatewayPageURL?: string;
    failedreason?: string;
  };

  if (data.status !== 'SUCCESS' || !data.GatewayPageURL) {
    throw new AppError(data.failedreason || 'Failed to initialize SSLCommerz payment', 502);
  }

  return { gatewayPageUrl: data.GatewayPageURL, tranId: tx.tranId };
}

async function verifyWithSslValidationApi(
  valId: string,
  expected: { tranId: string; amount: number; currency: string }
): Promise<boolean> {
  if (!valId || !env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWD) {
    return false;
  }

  const baseUrl = getSslSandboxUrl();
  const url = new URL(`${baseUrl}/validator/api/validationserverAPI.php`);
  url.searchParams.set('val_id', valId);
  url.searchParams.set('store_id', env.SSLCOMMERZ_STORE_ID);
  url.searchParams.set('store_passwd', env.SSLCOMMERZ_STORE_PASSWD);
  url.searchParams.set('format', 'json');

  const response = await fetch(url.toString());
  if (!response.ok) return false;

  const data = (await response.json()) as {
    status?: string;
    amount?: string;
    tran_id?: string;
    currency?: string;
  };

  return isValidSslValidationResponse(data, expected);
}

export async function processPaymentSuccess(payload: Record<string, string>) {
  const tranId = payload.tran_id;
  const valId = payload.val_id;
  if (!tranId) throw new AppError('Missing transaction reference', 400);

  const db = getDb();
  const txCol = db.collection<TransactionDocument>('transactions');
  const tx = await txCol.findOne({ tranId });
  if (!tx) throw new AppError('Transaction not found', 404);

  // Idempotent guard
  if (tx.status === 'PAID') {
    return { tranId, status: 'PAID' as const };
  }

  const sanitizedPayload = sanitizeGatewayPayload(payload);
  let isVerified = false;

  if (valId) {
    isVerified = await verifyWithSslValidationApi(valId, {
      tranId: tx.tranId,
      amount: tx.amount,
      currency: tx.currency,
    });
  } else if (!env.SSLCOMMERZ_IS_LIVE) {
    // SSLCommerz Sandbox Mobile Banking simulator omits val_id and signs payload via verify_sign
    const sigValid = verifySslCommerzSignature(
      payload,
      env.SSLCOMMERZ_STORE_ID,
      env.SSLCOMMERZ_STORE_PASSWD
    );
    isVerified =
      sigValid &&
      isValidSslValidationResponse(
        {
          status: payload.status,
          amount: payload.amount,
          tran_id: payload.tran_id,
          currency: payload.currency_type || payload.currency,
        },
        { tranId: tx.tranId, amount: tx.amount, currency: tx.currency }
      );
  }

  if (!isVerified) {
    await processPaymentFailureOrCancel(tranId, 'FAILED', sanitizedPayload);
    return { tranId, status: 'FAILED' as const };
  }

  const now = new Date();
  const updatedTx = await txCol.findOneAndUpdate(
    { _id: tx._id, status: { $ne: 'PAID' } },
    {
      $set: {
        status: 'PAID',
        valId,
        gatewayResponse: sanitizedPayload,
        paidAt: now,
        updatedAt: now,
      },
    },
    { returnDocument: 'after' }
  );

  if (!updatedTx) {
    return { tranId, status: 'PAID' as const };
  }

  await db.collection<OrderDocument>('orders').updateMany(
    { _id: { $in: tx.orderIds } },
    { $set: { paymentStatus: 'PAID', orderStatus: 'CONFIRMED', updatedAt: now } }
  );

  await clearCart(tx.customerId.toHexString());
  return { tranId, status: 'PAID' as const };
}

export async function processPaymentFailureOrCancel(
  tranId: string | undefined,
  outcome: 'FAILED' | 'CANCELLED',
  payload: Record<string, string>
) {
  if (!tranId) return;
  const db = getDb();
  const txCol = db.collection<TransactionDocument>('transactions');
  const now = new Date();

  // Atomic & idempotent transition: only restore inventory when transitioning from INITIATED
  const transitionedTx = await txCol.findOneAndUpdate(
    { tranId, status: 'INITIATED' },
    {
      $set: {
        status: outcome,
        gatewayResponse: sanitizeGatewayPayload(payload),
        updatedAt: now,
      },
    },
    { returnDocument: 'before' }
  );

  if (!transitionedTx) return;

  const ordersCol = db.collection<OrderDocument>('orders');
  const orders = await ordersCol
    .find({ _id: { $in: transitionedTx.orderIds } })
    .toArray();

  await ordersCol.updateMany(
    { _id: { $in: transitionedTx.orderIds } },
    { $set: { paymentStatus: outcome, orderStatus: 'CANCELLED', updatedAt: now } }
  );

  await restoreOrderInventory(orders);
}

export async function getTransactionVerification(tranId: string, userId: string, role: string) {
  const db = getDb();
  const tx = await db.collection<TransactionDocument>('transactions').findOne({ tranId });
  if (!tx) throw new AppError('Transaction not found', 404);
  if (role !== 'ADMIN' && tx.customerId.toHexString() !== userId) {
    throw new AppError('Unauthorized transaction access', 403);
  }

  const orders = await db
    .collection<OrderDocument>('orders')
    .find({ _id: { $in: tx.orderIds } })
    .toArray();

  return {
    tranId: tx.tranId,
    status: tx.status,
    amount: tx.amount,
    currency: tx.currency,
    gateway: tx.gateway,
    paidAt: tx.paidAt ?? null,
    orders: orders.map((o) => ({
      _id: o._id!.toHexString(),
      orderNumber: o.orderNumber,
      storeName: o.storeName,
      totalAmount: o.totalAmount,
      paymentStatus: o.paymentStatus,
      orderStatus: o.orderStatus,
    })),
  };
}
