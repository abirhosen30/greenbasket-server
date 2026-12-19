import { Request, Response, Router } from 'express';
import { ObjectId } from 'mongodb';
import { getDb } from '../../config/db';
import { StoreDocument } from '../../types';
import { AppError } from '../../utils/AppError';
import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';

const router = Router();

router.get(
  '/',
  asyncHandler(async (_req: Request, res: Response) => {
    const stores = await getDb()
      .collection<StoreDocument>('stores')
      .find({ isActive: true })
      .sort({ name: 1 })
      .toArray();

    sendSuccess(
      res,
      stores.map((s) => ({
        ...s,
        _id: s._id!.toHexString(),
        ownerId: s.ownerId.toHexString(),
      }))
    );
  })
);

router.get(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!ObjectId.isValid(id)) {
      throw new AppError('Invalid store ID', 400);
    }

    const store = await getDb()
      .collection<StoreDocument>('stores')
      .findOne({ _id: new ObjectId(id), isActive: true });

    if (!store) throw new AppError('Store not found', 404);

    sendSuccess(res, {
      ...store,
      _id: store._id!.toHexString(),
      ownerId: store.ownerId.toHexString(),
    });
  })
);

export const storeRoutes = router;
