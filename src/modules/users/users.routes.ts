import { Response, Router } from 'express';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { getDb } from '../../config/db';
import { authenticate } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import { AuthenticatedRequest, StoreDocument, UserDocument } from '../../types';
import { AppError } from '../../utils/AppError';
import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  photoUrl: z
    .string()
    .trim()
    .transform((val) => (val === '' ? undefined : val))
    .pipe(z.string().url('Photo URL must be valid').optional())
    .optional(),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(300).optional(),
});

const router = Router();

router.get(
  '/profile',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const user = await db
      .collection<UserDocument>('users')
      .findOne({ _id: new ObjectId(req.user!.userId) }, { projection: { passwordHash: 0 } });

    if (!user) throw new AppError('User not found', 404);

    const store = user.storeId
      ? await db.collection<StoreDocument>('stores').findOne({ _id: user.storeId })
      : null;

    sendSuccess(res, {
      ...user,
      _id: user._id!.toHexString(),
      storeId: user.storeId?.toHexString(),
      storeName: store?.name,
    });
  })
);

router.patch(
  '/profile',
  authenticate,
  validate({ body: updateProfileSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { photoUrl, ...rest } = req.body as {
      name?: string;
      photoUrl?: string;
      phone?: string;
      address?: string;
    };
    const updates = {
      ...rest,
      ...(photoUrl ? { photoUrl } : {}),
      updatedAt: new Date(),
    };

    const result = await getDb()
      .collection<UserDocument>('users')
      .findOneAndUpdate(
        { _id: new ObjectId(req.user!.userId) },
        { $set: updates },
        { returnDocument: 'after', projection: { passwordHash: 0 } }
      );

    if (!result) throw new AppError('User not found', 404);

    sendSuccess(
      res,
      {
        ...result,
        _id: result._id!.toHexString(),
        storeId: result.storeId?.toHexString(),
      },
      'Profile updated successfully'
    );
  })
);

export const userRoutes = router;
