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

function extractCallbackPayload(req: Request): Record<string, string> {
  const source = Object.keys(req.body ?? {}).length > 0 ? req.body : req.query;
  const payload: Record<string, string> = {};
  for (const [key, value] of Object.entries(source ?? {})) {
    if (value !== undefined && value !== null) {
      payload[key] = String(value);
    }
  }
  return payload;
}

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

const handleSslSuccess = async (req: Request, res: Response): Promise<void> => {
  const payload = extractCallbackPayload(req);
  const fallbackTranId = payload.tran_id || '';
  try {
    const result = await paymentsService.processPaymentSuccess(payload);
    const targetPath = result.status === 'PAID' ? '/payment/success' : '/payment/fail';
    res.redirect(303, `${env.CLIENT_URL}${targetPath}?tranId=${encodeURIComponent(result.tranId)}`);
  } catch {
    res.redirect(
      303,
      `${env.CLIENT_URL}/payment/fail?tranId=${encodeURIComponent(fallbackTranId)}`
    );
  }
};

const handleSslFail = async (req: Request, res: Response): Promise<void> => {
  const payload = extractCallbackPayload(req);
  const tranId = payload.tran_id || '';
  try {
    await paymentsService.processPaymentFailureOrCancel(tranId, 'FAILED', payload);
  } catch {
    // Always return customer to frontend fail page even if callback lookup fails
  }
  res.redirect(303, `${env.CLIENT_URL}/payment/fail?tranId=${encodeURIComponent(tranId)}`);
};

const handleSslCancel = async (req: Request, res: Response): Promise<void> => {
  const payload = extractCallbackPayload(req);
  const tranId = payload.tran_id || '';
  try {
    await paymentsService.processPaymentFailureOrCancel(tranId, 'CANCELLED', payload);
  } catch {
    // Always return customer to frontend cancel page even if callback lookup fails
  }
  res.redirect(303, `${env.CLIENT_URL}/payment/cancel?tranId=${encodeURIComponent(tranId)}`);
};

router.post('/ssl/success', handleSslSuccess);
router.get('/ssl/success', handleSslSuccess);

router.post('/ssl/fail', handleSslFail);
router.get('/ssl/fail', handleSslFail);

router.post('/ssl/cancel', handleSslCancel);
router.get('/ssl/cancel', handleSslCancel);

router.post(
  '/ssl/ipn',
  asyncHandler(async (req: Request, res: Response) => {
    const result = await paymentsService.processPaymentSuccess(extractCallbackPayload(req));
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
