import { Request, Response, Router } from 'express';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { getDb } from '../../config/db';
import { authenticate, authorize } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import { CategoryDocument } from '../../types';
import { AppError } from '../../utils/AppError';
import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { slugify } from '../../utils/slugify';

const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(60),
  imageUrl: z.string().trim().url().optional(),
});

const router = Router();

router.get(
  '/',
  asyncHandler(async (_req: Request, res: Response) => {
    const categories = await getDb()
      .collection<CategoryDocument>('categories')
      .find({})
      .sort({ name: 1 })
      .toArray();

    sendSuccess(
      res,
      categories.map((c) => ({
        ...c,
        _id: c._id!.toHexString(),
      }))
    );
  })
);

router.post(
  '/',
  authenticate,
  authorize('ADMIN'),
  validate({ body: createCategorySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const slug = slugify(req.body.name);
    const collection = getDb().collection<CategoryDocument>('categories');
    const existing = await collection.findOne({ slug });
    if (existing) {
      throw new AppError('Category already exists', 409);
    }

    const doc: CategoryDocument = {
      _id: new ObjectId(),
      name: req.body.name,
      slug,
      imageUrl: req.body.imageUrl,
      createdAt: new Date(),
    };

    await collection.insertOne(doc);
    sendSuccess(res, { ...doc, _id: doc._id!.toHexString() }, 'Category created', 201);
  })
);

export const categoryRoutes = router;
