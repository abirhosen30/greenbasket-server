import { Response } from 'express';
import { AuthenticatedRequest } from '../../types';
import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as ordersService from './orders.service';

export const checkout = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const result = await ordersService.checkoutCart(req.user!.userId, req.body);
  sendSuccess(res, result, 'Order placed successfully', 201);
});

export const getMyOrders = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const orders = await ordersService.getCustomerOrders(req.user!.userId);
  sendSuccess(res, orders, 'Orders fetched');
});

export const getOrder = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const order = await ordersService.getOrderById(
    String(req.params.id),
    req.user!.userId,
    req.user!.role,
    req.user!.storeId
  );
  sendSuccess(res, order, 'Order details fetched');
});

export const cancelOrder = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const order = await ordersService.cancelCustomerOrder(
    String(req.params.id),
    req.user!.userId
  );
  sendSuccess(res, order, 'Order cancelled');
});

export const getManagerOrders = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const orders = await ordersService.getManagerOrders(req.user?.storeId);
    sendSuccess(res, orders, 'Store orders fetched');
  }
);

export const updateManagerOrderStatus = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const order = await ordersService.updateManagerOrderStatus(
      String(req.params.id),
      req.user?.storeId,
      req.body.orderStatus
    );
    sendSuccess(res, order, 'Order status updated');
  }
);
