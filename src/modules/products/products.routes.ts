import { Router } from 'express';
import { authenticate, authorize } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import * as productsController from './products.controller';
import {
  createProductSchema,
  listProductsQuerySchema,
  updateProductSchema,
} from './products.validator';

const router = Router();

router.get('/', validate({ query: listProductsQuerySchema }), productsController.listProducts);
router.get(
  '/manager/mine',
  authenticate,
  authorize('MANAGER'),
  productsController.listManagerProducts
);
router.get('/:id', productsController.getProduct);
router.post(
  '/',
  authenticate,
  authorize('MANAGER'),
  validate({ body: createProductSchema }),
  productsController.createProduct
);
router.patch(
  '/:id',
  authenticate,
  authorize('MANAGER'),
  validate({ body: updateProductSchema }),
  productsController.updateManagerProduct
);
router.delete(
  '/:id',
  authenticate,
  authorize('MANAGER'),
  productsController.deleteManagerProduct
);

export const productRoutes = router;
