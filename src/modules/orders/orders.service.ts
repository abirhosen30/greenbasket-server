import crypto from 'crypto';
import { ObjectId } from 'mongodb';
import { getDb } from '../../config/db';
import {
  CartDocument,
  DeliveryInfo,
  OrderDocument,
  OrderItemSnapshot,
  OrderStatus,
  PaymentMethod,
  ProductDocument,
  TransactionDocument,
} from '../../types';
import { AppError } from '../../utils/AppError';
import { clearCart } from '../cart/cart.service';

const DELIVERY_FEE_PER_STORE = 2.5;
const FREE_DELIVERY_THRESHOLD = 35;

function generateOrderNumber(): string {
  const rand = crypto.randomInt(1000, 9999);
  const ts = Date.now().toString().slice(-4);
  return `GB-${ts}${rand}`;
}

function serializeOrder(order: OrderDocument) {
  return {
    ...order,
    _id: order._id!.toHexString(),
    customerId: order.customerId.toHexString(),
    storeId: order.storeId.toHexString(),
    items: order.items.map((item) => ({
      ...item,
      productId: item.productId.toHexString(),
    })),
  };
}

/**
 * Splits a multi-store cart into store-specific orders, computes all pricing on the backend,
 * and atomically decrements product stock with compensating rollback on failure.
 */
export async function checkoutCart(
  userId: string,
  input: DeliveryInfo & { paymentMethod: PaymentMethod }
) {
  const db = getDb();
  const userObjId = new ObjectId(userId);
  const cart = await db.collection<CartDocument>('carts').findOne({ userId: userObjId });

  if (!cart || cart.items.length === 0) {
    throw new AppError('Your shopping basket is empty', 400);
  }

  const productsCol = db.collection<ProductDocument>('products');
  const productIds = cart.items.map((i) => i.productId);
  const products = await productsCol
    .find({ _id: { $in: productIds }, isActive: true })
    .toArray();
  const productMap = new Map(products.map((p) => [p._id!.toHexString(), p]));

  // Validate stock availability upfront
  for (const cartItem of cart.items) {
    const product = productMap.get(cartItem.productId.toHexString());
    if (!product) {
      throw new AppError('One or more items in your cart are no longer available', 400);
    }
    if (product.stockQty < cartItem.quantity) {
      throw new AppError(
        `Insufficient stock for ${product.name} (${product.stockQty} left)`,
        400
      );
    }
  }

  // Atomically decrement stock with compensating rollback if any update fails
  const decremented: Array<{ productId: ObjectId; quantity: number }> = [];
  try {
    for (const cartItem of cart.items) {
      const updated = await productsCol.findOneAndUpdate(
        {
          _id: cartItem.productId,
          isActive: true,
          stockQty: { $gte: cartItem.quantity },
        },
        { $inc: { stockQty: -cartItem.quantity }, $set: { updatedAt: new Date() } }
      );
      if (!updated) {
        const p = productMap.get(cartItem.productId.toHexString());
        throw new AppError(`Insufficient stock for ${p?.name ?? 'product'}`, 409);
      }
      decremented.push({ productId: cartItem.productId, quantity: cartItem.quantity });
    }
  } catch (error) {
    await Promise.all(
      decremented.map((entry) =>
        productsCol.updateOne(
          { _id: entry.productId },
          { $inc: { stockQty: entry.quantity } }
        )
      )
    );
    throw error;
  }

  // Group items by storeId
  const storeGroups = new Map<string, { storeId: ObjectId; storeName: string; items: OrderItemSnapshot[] }>();

  for (const cartItem of cart.items) {
    const product = productMap.get(cartItem.productId.toHexString())!;
    const storeKey = product.storeId.toHexString();
    const unitPrice =
      product.discountedPrice && product.discountedPrice > 0
        ? product.discountedPrice
        : product.regularPrice;

    const snapshot: OrderItemSnapshot = {
      productId: product._id!,
      name: product.name,
      imageUrl: product.imageUrl,
      unit: product.unit,
      regularPrice: product.regularPrice,
      unitPrice,
      quantity: cartItem.quantity,
      lineTotal: Number((unitPrice * cartItem.quantity).toFixed(2)),
    };

    const existingGroup = storeGroups.get(storeKey);
    if (existingGroup) {
      existingGroup.items.push(snapshot);
    } else {
      storeGroups.set(storeKey, {
        storeId: product.storeId,
        storeName: product.storeName,
        items: [snapshot],
      });
    }
  }

  const now = new Date();
  const groupId = `GRP-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  const tranId = `TXN-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const orderDocs: OrderDocument[] = [];
  let grandTotal = 0;

  for (const group of storeGroups.values()) {
    const regularSubtotal = group.items.reduce(
      (sum, item) => sum + item.regularPrice * item.quantity,
      0
    );
    const discountedSubtotal = group.items.reduce((sum, item) => sum + item.lineTotal, 0);
    const discount = Math.max(0, regularSubtotal - discountedSubtotal);
    const deliveryCharge =
      discountedSubtotal >= FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE_PER_STORE;
    const totalAmount = Number((discountedSubtotal + deliveryCharge).toFixed(2));
    grandTotal += totalAmount;

    orderDocs.push({
      _id: new ObjectId(),
      orderNumber: generateOrderNumber(),
      groupId,
      customerId: userObjId,
      storeId: group.storeId,
      storeName: group.storeName,
      items: group.items,
      deliveryInfo: {
        customerName: input.customerName,
        contactNumber: input.contactNumber,
        deliveryAddress: input.deliveryAddress,
      },
      subtotal: Number(regularSubtotal.toFixed(2)),
      discount: Number(discount.toFixed(2)),
      deliveryCharge,
      totalAmount,
      paymentMethod: input.paymentMethod,
      paymentStatus: 'UNPAID',
      orderStatus: 'PENDING',
      transactionId: tranId,
      createdAt: now,
      updatedAt: now,
    });
  }

  await db.collection<OrderDocument>('orders').insertMany(orderDocs);

  const transactionDoc: TransactionDocument = {
    _id: new ObjectId(),
    tranId,
    groupId,
    orderIds: orderDocs.map((o) => o._id!),
    customerId: userObjId,
    amount: Number(grandTotal.toFixed(2)),
    currency: 'BDT',
    gateway: input.paymentMethod,
    status: input.paymentMethod === 'COD' ? 'UNPAID' : 'INITIATED',
    createdAt: now,
    updatedAt: now,
  };

  await db.collection<TransactionDocument>('transactions').insertOne(transactionDoc);

  if (input.paymentMethod === 'COD') {
    await clearCart(userId);
  }

  return {
    groupId,
    tranId,
    totalAmount: transactionDoc.amount,
    paymentMethod: input.paymentMethod,
    orders: orderDocs.map(serializeOrder),
  };
}

export async function getCustomerOrders(userId: string) {
  const orders = await getDb()
    .collection<OrderDocument>('orders')
    .find({ customerId: new ObjectId(userId) })
    .sort({ createdAt: -1 })
    .toArray();

  return orders.map(serializeOrder);
}

export async function getOrderById(orderId: string, userId: string, role: string, storeId?: string) {
  if (!ObjectId.isValid(orderId)) throw new AppError('Invalid order ID', 400);

  const order = await getDb()
    .collection<OrderDocument>('orders')
    .findOne({ _id: new ObjectId(orderId) });

  if (!order) throw new AppError('Order not found', 404);

  const isOwner = order.customerId.toHexString() === userId;
  const isStoreManager = role === 'MANAGER' && storeId && order.storeId.toHexString() === storeId;
  if (role !== 'ADMIN' && !isOwner && !isStoreManager) {
    throw new AppError('You do not have permission to view this order', 403);
  }

  return serializeOrder(order);
}

export async function cancelCustomerOrder(orderId: string, userId: string) {
  if (!ObjectId.isValid(orderId)) throw new AppError('Invalid order ID', 400);

  const db = getDb();
  const ordersCol = db.collection<OrderDocument>('orders');
  const order = await ordersCol.findOne({ _id: new ObjectId(orderId) });

  if (!order) throw new AppError('Order not found', 404);
  if (order.customerId.toHexString() !== userId) {
    throw new AppError('You can only cancel your own orders', 403);
  }
  if (!['PENDING', 'CONFIRMED'].includes(order.orderStatus)) {
    throw new AppError('This order can no longer be cancelled', 400);
  }

  const updated = await ordersCol.findOneAndUpdate(
    { _id: order._id },
    { $set: { orderStatus: 'CANCELLED', updatedAt: new Date() } },
    { returnDocument: 'after' }
  );

  // Restore stock
  const productsCol = db.collection<ProductDocument>('products');
  await Promise.all(
    order.items.map((item) =>
      productsCol.updateOne(
        { _id: item.productId },
        { $inc: { stockQty: item.quantity } }
      )
    )
  );

  return serializeOrder(updated!);
}

export async function getManagerOrders(storeId?: string) {
  if (!storeId || !ObjectId.isValid(storeId)) {
    throw new AppError('No store assigned to this manager account', 403);
  }

  const orders = await getDb()
    .collection<OrderDocument>('orders')
    .find({ storeId: new ObjectId(storeId) })
    .sort({ createdAt: -1 })
    .toArray();

  return orders.map(serializeOrder);
}

export async function updateManagerOrderStatus(
  orderId: string,
  storeId: string | undefined,
  nextStatus: OrderStatus
) {
  if (!ObjectId.isValid(orderId)) throw new AppError('Invalid order ID', 400);
  if (!storeId || !ObjectId.isValid(storeId)) {
    throw new AppError('No store assigned to this manager account', 403);
  }

  const db = getDb();
  const ordersCol = db.collection<OrderDocument>('orders');
  const order = await ordersCol.findOne({ _id: new ObjectId(orderId) });

  if (!order) throw new AppError('Order not found', 404);
  if (order.storeId.toHexString() !== storeId) {
    throw new AppError('You can only update orders belonging to your assigned store', 403);
  }

  if (order.orderStatus === 'CANCELLED' || order.orderStatus === 'DELIVERED') {
    throw new AppError(`Cannot modify an order that is already ${order.orderStatus}`, 400);
  }

  const updated = await ordersCol.findOneAndUpdate(
    { _id: order._id, storeId: order.storeId },
    { $set: { orderStatus: nextStatus, updatedAt: new Date() } },
    { returnDocument: 'after' }
  );

  if (nextStatus === 'CANCELLED') {
    const productsCol = db.collection<ProductDocument>('products');
    await Promise.all(
      order.items.map((item) =>
        productsCol.updateOne(
          { _id: item.productId },
          { $inc: { stockQty: item.quantity } }
        )
      )
    );
  }

  return serializeOrder(updated!);
}
