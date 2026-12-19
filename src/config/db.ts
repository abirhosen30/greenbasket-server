import { Db, MongoClient } from 'mongodb';
import { env } from './env';

let client: MongoClient | null = null;
let db: Db | null = null;

/**
 * Establishes and caches a singleton MongoDB Native Driver connection.
 */
export async function connectToDatabase(): Promise<Db> {
  if (db) return db;

  client = new MongoClient(env.MONGODB_URI, {
    maxPoolSize: 20,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 8000,
  });

  await client.connect();
  db = client.db(env.MONGODB_DB_NAME);

  await ensureIndexes(db);
  return db;
}

/**
 * Returns the active Db instance or throws if not yet connected.
 */
export function getDb(): Db {
  if (!db) {
    throw new Error('Database not initialized. Call connectToDatabase() first.');
  }
  return db;
}

/**
 * Closes the MongoDB client connection gracefully.
 */
export async function closeDatabase(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    db = null;
  }
}

/**
 * Creates idempotent MongoDB indexes for all GreenBasket collections.
 */
async function ensureIndexes(database: Db): Promise<void> {
  await Promise.all([
    database.collection('users').createIndex({ email: 1 }, { unique: true }),
    database.collection('users').createIndex({ role: 1, isActive: 1 }),

    database.collection('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    database.collection('sessions').createIndex({ tokenHash: 1 }),
    database.collection('sessions').createIndex({ userId: 1 }),

    database.collection('stores').createIndex({ slug: 1 }, { unique: true }),
    database.collection('stores').createIndex({ ownerId: 1 }, { unique: true }),

    database.collection('categories').createIndex({ slug: 1 }, { unique: true }),

    database.collection('products').createIndex({ name: 'text', description: 'text' }),
    database.collection('products').createIndex({ categoryId: 1, isActive: 1 }),
    database.collection('products').createIndex({ storeId: 1, isActive: 1 }),
    database.collection('products').createIndex({ regularPrice: 1 }),
    database.collection('products').createIndex({ discountedPrice: 1 }),

    database.collection('carts').createIndex({ userId: 1 }, { unique: true }),

    database.collection('orders').createIndex({ orderNumber: 1 }, { unique: true }),
    database.collection('orders').createIndex({ customerId: 1, createdAt: -1 }),
    database.collection('orders').createIndex({ storeId: 1, orderStatus: 1 }),
    database.collection('orders').createIndex({ groupId: 1 }),

    database.collection('transactions').createIndex({ tranId: 1 }, { unique: true }),
    database.collection('transactions').createIndex({ status: 1, createdAt: -1 }),
    database.collection('transactions').createIndex({ customerId: 1 }),
  ]);
}
