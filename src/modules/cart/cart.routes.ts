import { Response, Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import { AuthenticatedRequest } from '../../types';
import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as cartService from './cart.service';

const addItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.coerce.number().int().min(1).max(99).default(1),
});

const updateItemSchema = z.object({
  quantity: z.coerce.number().int().min(0).max(99),
});

const router = Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const cart = await cartService.getHydratedCart(req.user!.userId);
    sendSuccess(res, cart);
  })
);

router.post(
  '/items',
  validate({ body: addItemSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const cart = await cartService.addCartItem(
      req.user!.userId,
      req.body.productId,
      req.body.quantity
    );
    sendSuccess(res, cart, 'Item added to basket');
  })
);

router.patch(
  '/items/:productId',
  validate({ body: updateItemSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const cart = await cartService.updateCartItemQuantity(
      req.user!.userId,
      String(req.params.productId),
      req.body.quantity
    );
    sendSuccess(res, cart, 'Cart updated');
  })
);

router.delete(
  '/items/:productId',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const cart = await cartService.removeCartItem(
      req.user!.userId,
      String(req.params.productId)
    );
    sendSuccess(res, cart, 'Item removed from basket');
  })
);

router.delete(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await cartService.clearCart(req.user!.userId);
    sendSuccess(res, null, 'Cart cleared');
  })
);

export const cartRoutes = router;
