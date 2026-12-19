import { Request, Response } from 'express';
import { AuthenticatedRequest } from '../../types';
import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as productsService from './products.service';

export const listProducts = asyncHandler(async (req: Request, res: Response) => {
  const result = await productsService.listProducts(
    req.query as unknown as Parameters<typeof productsService.listProducts>[0]
  );
  sendSuccess(res, result.items, 'Products fetched', 200, result.meta);
});

export const getProduct = asyncHandler(async (req: Request, res: Response) => {
  const product = await productsService.getProductById(String(req.params.id));
  sendSuccess(res, product, 'Product fetched');
});

export const listManagerProducts = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const items = await productsService.listManagerProducts(req.user?.storeId);
    sendSuccess(res, items, 'Store inventory fetched');
  }
);

export const createProduct = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const product = await productsService.createProduct(req.user?.storeId, req.body);
  sendSuccess(res, product, 'Product created successfully', 201);
});

export const updateManagerProduct = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const product = await productsService.updateManagerProduct(
      String(req.params.id),
      req.user?.storeId,
      req.body
    );
    sendSuccess(res, product, 'Product updated successfully');
  }
);

export const deleteManagerProduct = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    await productsService.deleteManagerProduct(String(req.params.id), req.user?.storeId);
    sendSuccess(res, null, 'Product deleted successfully');
  }
);
