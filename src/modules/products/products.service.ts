import { Filter, ObjectId, Sort } from 'mongodb';
import { getDb } from '../../config/db';
import { CategoryDocument, ProductDocument, StoreDocument } from '../../types';
import { AppError } from '../../utils/AppError';

function serializeProduct(doc: ProductDocument) {
  return {
    ...doc,
    _id: doc._id!.toHexString(),
    storeId: doc.storeId.toHexString(),
    categoryId: doc.categoryId.toHexString(),
  };
}

export async function listProducts(query: {
  q?: string;
  category?: string;
  storeId?: string;
  minPrice?: number;
  maxPrice?: number;
  inStock?: 'true' | 'false';
  featured?: 'true' | 'false';
  onSale?: 'true' | 'false';
  sort: 'featured' | 'price_asc' | 'price_desc' | 'newest';
  page: number;
  limit: number;
}) {
  const db = getDb();
  const filter: Filter<ProductDocument> = { isActive: true };

  if (query.q) {
    const escaped = query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { name: { $regex: escaped, $options: 'i' } },
      { description: { $regex: escaped, $options: 'i' } },
      { categoryName: { $regex: escaped, $options: 'i' } },
      { storeName: { $regex: escaped, $options: 'i' } },
    ];
  }

  if (query.category && query.category !== 'all') {
    if (ObjectId.isValid(query.category)) {
      filter.categoryId = new ObjectId(query.category);
    } else {
      const cat = await db
        .collection<CategoryDocument>('categories')
        .findOne({ $or: [{ slug: query.category }, { name: query.category }] });
      if (!cat) {
        return {
          items: [],
          meta: { page: query.page, limit: query.limit, total: 0, totalPages: 0 },
        };
      }
      filter.categoryId = cat._id!;
    }
  }

  if (query.storeId && ObjectId.isValid(query.storeId)) {
    filter.storeId = new ObjectId(query.storeId);
  }

  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    const priceBounds: Record<string, number> = {};
    if (query.minPrice !== undefined) priceBounds.$gte = query.minPrice;
    if (query.maxPrice !== undefined) priceBounds.$lte = query.maxPrice;
    filter.regularPrice = priceBounds;
  }

  if (query.inStock === 'true') {
    filter.stockQty = { $gt: 0 };
  }
  if (query.featured === 'true') {
    filter.isFeatured = true;
  }
  if (query.onSale === 'true') {
    filter.discountedPrice = { $ne: null, $gt: 0 };
  }

  const sortMap: Record<typeof query.sort, Sort> = {
    featured: { isFeatured: -1, createdAt: -1 },
    price_asc: { regularPrice: 1 },
    price_desc: { regularPrice: -1 },
    newest: { createdAt: -1 },
  };

  const collection = db.collection<ProductDocument>('products');
  const skip = (query.page - 1) * query.limit;

  const [items, total] = await Promise.all([
    collection.find(filter).sort(sortMap[query.sort]).skip(skip).limit(query.limit).toArray(),
    collection.countDocuments(filter),
  ]);

  return {
    items: items.map(serializeProduct),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getProductById(productId: string) {
  if (!ObjectId.isValid(productId)) {
    throw new AppError('Invalid product ID', 400);
  }

  const db = getDb();
  const product = await db
    .collection<ProductDocument>('products')
    .findOne({ _id: new ObjectId(productId), isActive: true });

  if (!product) {
    throw new AppError('Product not found', 404);
  }

  const store = await db
    .collection<StoreDocument>('stores')
    .findOne({ _id: product.storeId });

  return {
    ...serializeProduct(product),
    store: store
      ? {
          _id: store._id!.toHexString(),
          name: store.name,
          slug: store.slug,
          rating: store.rating ?? 4.8,
        }
      : null,
  };
}

export async function listManagerProducts(storeId?: string) {
  if (!storeId || !ObjectId.isValid(storeId)) {
    throw new AppError('No store is assigned to this manager account', 403);
  }

  const items = await getDb()
    .collection<ProductDocument>('products')
    .find({ storeId: new ObjectId(storeId) })
    .sort({ createdAt: -1 })
    .toArray();

  return items.map(serializeProduct);
}

export async function createProduct(
  storeId: string | undefined,
  input: {
    name: string;
    description: string;
    imageUrl: string;
    categoryId: string;
    regularPrice: number;
    discountedPrice?: number | null;
    unit: string;
    stockQty: number;
    isFeatured?: boolean;
  }
) {
  if (!storeId || !ObjectId.isValid(storeId)) {
    throw new AppError('No store is assigned to this manager account', 403);
  }
  if (!ObjectId.isValid(input.categoryId)) {
    throw new AppError('Invalid category ID', 400);
  }

  const db = getDb();
  const [store, category] = await Promise.all([
    db.collection<StoreDocument>('stores').findOne({ _id: new ObjectId(storeId) }),
    db.collection<CategoryDocument>('categories').findOne({ _id: new ObjectId(input.categoryId) }),
  ]);

  if (!store || !store.isActive) {
    throw new AppError('Assigned store is missing or inactive', 403);
  }
  if (!category) {
    throw new AppError('Selected category does not exist', 404);
  }

  const now = new Date();
  const doc: ProductDocument = {
    _id: new ObjectId(),
    storeId: store._id!,
    storeName: store.name,
    categoryId: category._id!,
    categoryName: category.name,
    name: input.name,
    description: input.description,
    imageUrl: input.imageUrl,
    regularPrice: input.regularPrice,
    discountedPrice: input.discountedPrice ?? null,
    unit: input.unit,
    stockQty: input.stockQty,
    isFeatured: input.isFeatured ?? false,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };

  await db.collection<ProductDocument>('products').insertOne(doc);
  return serializeProduct(doc);
}

export async function updateManagerProduct(
  productId: string,
  storeId: string | undefined,
  updates: Record<string, unknown>
) {
  if (!ObjectId.isValid(productId)) {
    throw new AppError('Invalid product ID', 400);
  }
  if (!storeId || !ObjectId.isValid(storeId)) {
    throw new AppError('No store is assigned to this manager account', 403);
  }

  const db = getDb();
  const products = db.collection<ProductDocument>('products');
  const existing = await products.findOne({ _id: new ObjectId(productId) });

  if (!existing) {
    throw new AppError('Product not found', 404);
  }
  if (existing.storeId.toHexString() !== storeId) {
    throw new AppError('You can only manage products belonging to your assigned store', 403);
  }

  const nextRegular =
    typeof updates.regularPrice === 'number' ? updates.regularPrice : existing.regularPrice;
  const nextDiscount =
    updates.discountedPrice !== undefined
      ? (updates.discountedPrice as number | null)
      : existing.discountedPrice;

  if (nextDiscount != null && nextDiscount >= nextRegular) {
    throw new AppError('Discounted price must be less than regular price', 400);
  }

  const patch: Record<string, unknown> = {
    ...updates,
    updatedAt: new Date(),
  };

  if (typeof updates.categoryId === 'string') {
    if (!ObjectId.isValid(updates.categoryId)) {
      throw new AppError('Invalid category ID', 400);
    }
    const category = await db
      .collection<CategoryDocument>('categories')
      .findOne({ _id: new ObjectId(updates.categoryId) });
    if (!category) throw new AppError('Category not found', 404);
    patch.categoryId = category._id!;
    patch.categoryName = category.name;
  }

  const updated = await products.findOneAndUpdate(
    { _id: existing._id, storeId: existing.storeId },
    { $set: patch },
    { returnDocument: 'after' }
  );

  if (!updated) throw new AppError('Product update failed', 500);
  return serializeProduct(updated);
}

export async function deleteManagerProduct(productId: string, storeId: string | undefined) {
  if (!ObjectId.isValid(productId)) {
    throw new AppError('Invalid product ID', 400);
  }
  if (!storeId || !ObjectId.isValid(storeId)) {
    throw new AppError('No store is assigned to this manager account', 403);
  }

  const products = getDb().collection<ProductDocument>('products');
  const existing = await products.findOne({ _id: new ObjectId(productId) });

  if (!existing) throw new AppError('Product not found', 404);
  if (existing.storeId.toHexString() !== storeId) {
    throw new AppError('You can only delete products belonging to your assigned store', 403);
  }

  await products.deleteOne({ _id: existing._id, storeId: existing.storeId });
}
