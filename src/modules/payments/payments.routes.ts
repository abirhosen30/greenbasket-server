import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env';
import { authenticate } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import { AuthenticatedRequest } from '../../types';
import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as paymentsService from './payments.service';

const initPaymentSchema = z.object({
  tranId: z.string().min(1),
});

const router = Router();

router.post(
  '/init',
  authenticate,
  validate({ body: initPaymentSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await paymentsService.initSslCommerzPayment(
      req.body.tranId,
      req.user!.userId
    );
    sendSuccess(res, result, 'Payment session initialized');
  })
);

router.post(
  '/ssl/success',
  asyncHandler(async (req: Request, res: Response) => {
    const result = await paymentsService.processPaymentSuccess(req.body ?? {});
    const targetPath = result.status === 'PAID' ? '/success' : '/fail';
    res.redirect(`${env.CLIENT_URL}${targetPath}?tranId=${encodeURIComponent(result.tranId)}`);
  })
);

router.post(
  '/ssl/fail',
  asyncHandler(async (req: Request, res: Response) => {
    const tranId = String(req.body?.tran_id || '');
    await paymentsService.processPaymentFailureOrCancel(tranId, 'FAILED', req.body ?? {});
    res.redirect(`${env.CLIENT_URL}/fail?tranId=${encodeURIComponent(tranId)}`);
  })
);

router.post(
  '/ssl/cancel',
  asyncHandler(async (req: Request, res: Response) => {
    const tranId = String(req.body?.tran_id || '');
    await paymentsService.processPaymentFailureOrCancel(tranId, 'CANCELLED', req.body ?? {});
    res.redirect(`${env.CLIENT_URL}/cancel?tranId=${encodeURIComponent(tranId)}`);
  })
);

router.post(
  '/ssl/ipn',
  asyncHandler(async (req: Request, res: Response) => {
    const result = await paymentsService.processPaymentSuccess(req.body ?? {});
    sendSuccess(res, result, 'IPN processed');
  })
);

router.get(
  '/verify/:tranId',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const verification = await paymentsService.getTransactionVerification(
      String(req.params.tranId),
      req.user!.userId,
      req.user!.role
    );
    sendSuccess(res, verification, 'Transaction verified');
  })
);

export const paymentRoutes = router;
