import { z } from 'zod';

export const createProductSchema = z
  .object({
    name: z.string().trim().min(2, 'Product name is required').max(120),
    description: z.string().trim().min(5, 'Description is required').max(2000),
    imageUrl: z.string().trim().url('Valid product image URL is required'),
    categoryId: z.string().trim().min(1, 'Category is required'),
    regularPrice: z.coerce.number().positive('Regular price must be greater than 0'),
    discountedPrice: z.coerce.number().positive().nullable().optional(),
    unit: z.string().trim().min(1, 'Unit is required').max(40),
    stockQty: z.coerce.number().int().min(0, 'Stock quantity cannot be negative'),
    isFeatured: z.boolean().optional().default(false),
  })
  .refine(
    (data) =>
      data.discountedPrice == null || data.discountedPrice < data.regularPrice,
    {
      message: 'Discounted price must be less than regular price',
      path: ['discountedPrice'],
    }
  );

export const updateProductSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().min(5).max(2000).optional(),
    imageUrl: z.string().trim().url().optional(),
    categoryId: z.string().trim().min(1).optional(),
    regularPrice: z.coerce.number().positive().optional(),
    discountedPrice: z.coerce.number().positive().nullable().optional(),
    unit: z.string().trim().min(1).max(40).optional(),
    stockQty: z.coerce.number().int().min(0).optional(),
    isFeatured: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.discountedPrice == null ||
      data.regularPrice == null ||
      data.discountedPrice < data.regularPrice,
    {
      message: 'Discounted price must be less than regular price',
      path: ['discountedPrice'],
    }
  );

export const listProductsQuerySchema = z.object({
  q: z.string().trim().optional(),
  category: z.string().trim().optional(),
  storeId: z.string().trim().optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  inStock: z.enum(['true', 'false']).optional(),
  featured: z.enum(['true', 'false']).optional(),
  onSale: z.enum(['true', 'false']).optional(),
  sort: z
    .enum(['featured', 'price_asc', 'price_desc', 'newest'])
    .optional()
    .default('featured'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(8),
});
