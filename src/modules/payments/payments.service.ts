import { ObjectId } from 'mongodb';
import { getDb } from '../../config/db';
import { env } from '../../config/env';
import { OrderDocument, TransactionDocument, UserDocument } from '../../types';
import { AppError } from '../../utils/AppError';
import { clearCart } from '../cart/cart.service';

function getSslBaseUrl(): string {
  return env.SSLCOMMERZ_IS_LIVE
    ? 'https://securepay.sslcommerz.com'
    : 'https://sandbox.sslcommerz.com';
}

export async function initSslCommerzPayment(tranId: string, userId: string) {
  if (!env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWD) {
    throw new AppError('SSLCommerz gateway credentials are not configured', 503);
  }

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

  const response = await fetch(`${getSslBaseUrl()}/gwprocess/v4/api.php`, {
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

async function verifyWithSslValidationApi(valId: string, expectedAmount: number): Promise<boolean> {
  if (!valId || !env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWD) {
    return false;
  }

  const url = new URL(`${getSslBaseUrl()}/validator/api/validationserverAPI.php`);
  url.searchParams.set('val_id', valId);
  url.searchParams.set('store_id', env.SSLCOMMERZ_STORE_ID);
  url.searchParams.set('store_passwd', env.SSLCOMMERZ_STORE_PASSWD);
  url.searchParams.set('format', 'json');

  const response = await fetch(url.toString());
  if (!response.ok) return false;

  const data = (await response.json()) as { status?: string; amount?: string };
  const validStatus = data.status === 'VALID' || data.status === 'VALIDATED';
  const paidAmount = Number(data.amount ?? 0);
  return validStatus && Math.abs(paidAmount - expectedAmount) < 0.05;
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

  const isVerified = await verifyWithSslValidationApi(valId, tx.amount);
  if (!isVerified) {
    await txCol.updateOne(
      { _id: tx._id },
      { $set: { status: 'FAILED', gatewayResponse: payload, updatedAt: new Date() } }
    );
    return { tranId, status: 'FAILED' as const };
  }

  const now = new Date();
  await txCol.updateOne(
    { _id: tx._id },
    {
      $set: {
        status: 'PAID',
        valId,
        gatewayResponse: payload,
        paidAt: now,
        updatedAt: now,
      },
    }
  );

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
  const tx = await db.collection<TransactionDocument>('transactions').findOne({ tranId });
  if (!tx || tx.status === 'PAID') return;

  const now = new Date();
  await db.collection<TransactionDocument>('transactions').updateOne(
    { _id: tx._id },
    { $set: { status: outcome, gatewayResponse: payload, updatedAt: now } }
  );

  await db.collection<OrderDocument>('orders').updateMany(
    { _id: { $in: tx.orderIds } },
    { $set: { paymentStatus: outcome, updatedAt: now } }
  );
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
