import { Router } from 'express';
import { authenticate, authorize } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import * as ordersController from './orders.controller';
import { checkoutSchema, updateOrderStatusSchema } from './orders.validator';

const router = Router();
router.use(authenticate);

router.post('/checkout', validate({ body: checkoutSchema }), ordersController.checkout);
router.get('/my', ordersController.getMyOrders);
router.get('/manager/mine', authorize('MANAGER'), ordersController.getManagerOrders);
router.patch(
  '/manager/:id/status',
  authorize('MANAGER'),
  validate({ body: updateOrderStatusSchema }),
  ordersController.updateManagerOrderStatus
);
router.get('/:id', ordersController.getOrder);
router.patch('/:id/cancel', ordersController.cancelOrder);

export const orderRoutes = router;
