import { v2 as cloudinary } from 'cloudinary';
import { Request, Response, Router } from 'express';
import multer from 'multer';
import { env } from '../../config/env';
import { authenticate, authorize } from '../../middlewares/auth';
import { AppError } from '../../utils/AppError';
import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new AppError('Only JPEG, PNG, WEBP, or AVIF images are allowed', 400));
      return;
    }
    cb(null, true);
  },
});

const router = Router();

router.post(
  '/image',
  authenticate,
  authorize('MANAGER', 'ADMIN'),
  upload.single('image'),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) {
      throw new AppError('Image file is required', 400);
    }

    if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
      throw new AppError('Cloudinary image hosting is not configured on the server', 503);
    }

    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
    });

    const dataUri = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
    const result = await cloudinary.uploader.upload(dataUri, {
      folder: 'greenbasket/products',
      resource_type: 'image',
    });

    sendSuccess(
      res,
      { url: result.secure_url, publicId: result.public_id },
      'Image uploaded successfully',
      201
    );
  })
);

export const uploadRoutes = router;
