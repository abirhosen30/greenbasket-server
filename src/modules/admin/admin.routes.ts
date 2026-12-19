import { Request, Response, Router } from 'express';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { getDb } from '../../config/db';
import { authenticate, authorize } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import { OrderDocument, StoreDocument, TransactionDocument, UserDocument } from '../../types';
import { AppError } from '../../utils/AppError';
import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';

const updateStatusSchema = z.object({
  isActive: z.boolean(),
});

const router = Router();
router.use(authenticate, authorize('ADMIN'));

router.get(
  '/managers',
  asyncHandler(async (_req: Request, res: Response) => {
    const db = getDb();
    const managers = await db
      .collection<UserDocument>('users')
      .find({ role: 'MANAGER' }, { projection: { passwordHash: 0 } })
      .sort({ createdAt: -1 })
      .toArray();

    const stores = await db.collection<StoreDocument>('stores').find({}).toArray();
    const storeMap = new Map(stores.map((s) => [s._id!.toHexString(), s]));

    sendSuccess(
      res,
      managers.map((m) => {
        const store = m.storeId ? storeMap.get(m.storeId.toHexString()) : undefined;
        return {
          _id: m._id!.toHexString(),
          name: m.name,
          email: m.email,
          photoUrl: m.photoUrl,
          phone: m.phone,
          isActive: m.isActive,
          storeId: m.storeId?.toHexString(),
          storeName: store?.name ?? null,
          storeActive: store?.isActive ?? false,
          createdAt: m.createdAt,
        };
      }),
      'Store managers fetched'
    );
  })
);

router.patch(
  '/managers/:id/status',
  validate({ body: updateStatusSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!ObjectId.isValid(id)) throw new AppError('Invalid manager ID', 400);

    const db = getDb();
    const updated = await db
      .collection<UserDocument>('users')
      .findOneAndUpdate(
        { _id: new ObjectId(id), role: 'MANAGER' },
        { $set: { isActive: req.body.isActive, updatedAt: new Date() } },
        { returnDocument: 'after', projection: { passwordHash: 0 } }
      );

    if (!updated) throw new AppError('Store manager not found', 404);

    if (updated.storeId) {
      await db
        .collection<StoreDocument>('stores')
        .updateOne(
          { _id: updated.storeId },
          { $set: { isActive: req.body.isActive, updatedAt: new Date() } }
        );
    }

    sendSuccess(
      res,
      {
        _id: updated._id!.toHexString(),
        isActive: updated.isActive,
      },
      `Manager account ${req.body.isActive ? 'activated' : 'deactivated'}`
    );
  })
);

router.get(
  '/transactions',
  asyncHandler(async (req: Request, res: Response) => {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : '';
    const db = getDb();

    const query: Record<string, unknown> = {};
    if (statusFilter && statusFilter !== 'ALL') {
      query.status = statusFilter;
    }

    const transactions = await db
      .collection<TransactionDocument>('transactions')
      .find(query)
      .sort({ createdAt: -1 })
      .toArray();

    const customerIds = [...new Set(transactions.map((t) => t.customerId.toHexString()))].map(
      (id) => new ObjectId(id)
    );
    const orderIds = transactions.flatMap((t) => t.orderIds);

    const [customers, orders] = await Promise.all([
      db
        .collection<UserDocument>('users')
        .find({ _id: { $in: customerIds } }, { projection: { name: 1, email: 1 } })
        .toArray(),
      db
        .collection<OrderDocument>('orders')
        .find({ _id: { $in: orderIds } }, { projection: { orderNumber: 1, storeName: 1 } })
        .toArray(),
    ]);

    const customerMap = new Map(customers.map((c) => [c._id!.toHexString(), c]));
    const orderMap = new Map(orders.map((o) => [o._id!.toHexString(), o]));

    sendSuccess(
      res,
      transactions.map((tx) => {
        const customer = customerMap.get(tx.customerId.toHexString());
        const orderNumbers = tx.orderIds
          .map((oid) => orderMap.get(oid.toHexString())?.orderNumber)
          .filter(Boolean);

        return {
          _id: tx._id!.toHexString(),
          tranId: tx.tranId,
          orderNumbers,
          customerName: customer?.name ?? 'Unknown',
          customerEmail: customer?.email ?? '',
          amount: tx.amount,
          currency: tx.currency,
          gateway: tx.gateway,
          paymentStatus: tx.status,
          paidAt: tx.paidAt ?? null,
          createdAt: tx.createdAt,
        };
      }),
      'Transactions fetched'
    );
  })
);

export const adminRoutes = router;
