import { ObjectId } from 'mongodb';
import { getDb } from '../../config/db';
import { CartDocument, ProductDocument } from '../../types';
import { AppError } from '../../utils/AppError';

export async function getHydratedCart(userId: string) {
  const db = getDb();
  const userObjId = new ObjectId(userId);
  const cart = await db.collection<CartDocument>('carts').findOne({ userId: userObjId });

  if (!cart || cart.items.length === 0) {
    return {
      items: [],
      summary: {
        totalQuantity: 0,
        subtotal: 0,
        discount: 0,
        totalPrice: 0,
      },
    };
  }

  const productIds = cart.items.map((item) => item.productId);
  const products = await db
    .collection<ProductDocument>('products')
    .find({ _id: { $in: productIds }, isActive: true })
    .toArray();

  const productMap = new Map(products.map((p) => [p._id!.toHexString(), p]));

  let totalQuantity = 0;
  let subtotal = 0;
  let discount = 0;

  const hydratedItems = cart.items
    .map((item) => {
      const product = productMap.get(item.productId.toHexString());
      if (!product) return null;

      const unitPrice =
        product.discountedPrice && product.discountedPrice > 0
          ? product.discountedPrice
          : product.regularPrice;

      const effectiveQty = Math.min(item.quantity, Math.max(product.stockQty, 0));
      const lineRegular = product.regularPrice * effectiveQty;
      const lineTotal = unitPrice * effectiveQty;

      totalQuantity += effectiveQty;
      subtotal += lineRegular;
      discount += Math.max(0, lineRegular - lineTotal);

      return {
        productId: product._id!.toHexString(),
        storeId: product.storeId.toHexString(),
        storeName: product.storeName,
        name: product.name,
        imageUrl: product.imageUrl,
        unit: product.unit,
        regularPrice: product.regularPrice,
        discountedPrice: product.discountedPrice ?? null,
        unitPrice,
        quantity: effectiveQty,
        stockQty: product.stockQty,
        lineTotal: Number(lineTotal.toFixed(2)),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null && item.quantity > 0);

  const totalPrice = Math.max(0, subtotal - discount);

  return {
    items: hydratedItems,
    summary: {
      totalQuantity,
      subtotal: Number(subtotal.toFixed(2)),
      discount: Number(discount.toFixed(2)),
      totalPrice: Number(totalPrice.toFixed(2)),
    },
  };
}

export async function addCartItem(userId: string, productId: string, quantity: number) {
  if (!ObjectId.isValid(productId)) {
    throw new AppError('Invalid product ID', 400);
  }

  const db = getDb();
  const product = await db
    .collection<ProductDocument>('products')
    .findOne({ _id: new ObjectId(productId), isActive: true });

  if (!product) throw new AppError('Product not found', 404);
  if (product.stockQty <= 0) throw new AppError('This product is currently out of stock', 400);

  const userObjId = new ObjectId(userId);
  const carts = db.collection<CartDocument>('carts');
  const existingCart = await carts.findOne({ userId: userObjId });
  const now = new Date();

  if (!existingCart) {
    const qty = Math.min(quantity, product.stockQty);
    await carts.insertOne({
      userId: userObjId,
      items: [{ productId: product._id!, storeId: product.storeId, quantity: qty }],
      updatedAt: now,
    });
    return getHydratedCart(userId);
  }

  const existingItem = existingCart.items.find(
    (item) => item.productId.toHexString() === productId
  );
  const nextQty = (existingItem?.quantity ?? 0) + quantity;
  if (nextQty > product.stockQty) {
    throw new AppError(`Only ${product.stockQty} units available in stock`, 400);
  }

  const nextItems = existingItem
    ? existingCart.items.map((item) =>
        item.productId.toHexString() === productId ? { ...item, quantity: nextQty } : item
      )
    : [
        ...existingCart.items,
        { productId: product._id!, storeId: product.storeId, quantity },
      ];

  await carts.updateOne(
    { userId: userObjId },
    { $set: { items: nextItems, updatedAt: now } }
  );

  return getHydratedCart(userId);
}

export async function updateCartItemQuantity(
  userId: string,
  productId: string,
  quantity: number
) {
  if (!ObjectId.isValid(productId)) {
    throw new AppError('Invalid product ID', 400);
  }

  if (quantity <= 0) {
    return removeCartItem(userId, productId);
  }

  const db = getDb();
  const product = await db
    .collection<ProductDocument>('products')
    .findOne({ _id: new ObjectId(productId), isActive: true });

  if (!product) throw new AppError('Product not found', 404);
  if (quantity > product.stockQty) {
    throw new AppError(`Only ${product.stockQty} units available in stock`, 400);
  }

  await db.collection<CartDocument>('carts').updateOne(
    { userId: new ObjectId(userId), 'items.productId': new ObjectId(productId) },
    { $set: { 'items.$.quantity': quantity, updatedAt: new Date() } }
  );

  return getHydratedCart(userId);
}

export async function removeCartItem(userId: string, productId: string) {
  if (!ObjectId.isValid(productId)) {
    throw new AppError('Invalid product ID', 400);
  }

  await getDb()
    .collection<CartDocument>('carts')
    .updateOne(
      { userId: new ObjectId(userId) },
      {
        $pull: { items: { productId: new ObjectId(productId) } },
        $set: { updatedAt: new Date() },
      }
    );

  return getHydratedCart(userId);
}

export async function clearCart(userId: string): Promise<void> {
  await getDb()
    .collection<CartDocument>('carts')
    .updateOne(
      { userId: new ObjectId(userId) },
      { $set: { items: [], updatedAt: new Date() } }
    );
}
