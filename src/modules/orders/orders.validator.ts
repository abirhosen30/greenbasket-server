import { z } from 'zod';

export const checkoutSchema = z.object({
  customerName: z.string().trim().min(2, 'Customer name is required').max(80),
  contactNumber: z.string().trim().min(6, 'Valid contact number is required').max(30),
  deliveryAddress: z.string().trim().min(8, 'Detailed delivery address is required').max(300),
  paymentMethod: z.enum(['COD', 'SSLCOMMERZ']).default('COD'),
});

export const updateOrderStatusSchema = z.object({
  orderStatus: z.enum([
    'PENDING',
    'CONFIRMED',
    'PROCESSING',
    'READY_FOR_DELIVERY',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'CANCELLED',
  ]),
});
