import { Request } from 'express';
import { ObjectId } from 'mongodb';

export type UserRole = 'ADMIN' | 'MANAGER' | 'CUSTOMER';

export type OrderStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'PROCESSING'
  | 'READY_FOR_DELIVERY'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export type PaymentStatus = 'UNPAID' | 'PAID' | 'FAILED' | 'CANCELLED';
export type PaymentMethod = 'COD' | 'SSLCOMMERZ';

export interface UserDocument {
  _id?: ObjectId;
  name: string;
  email: string;
  passwordHash?: string;
  photoUrl: string;
  role: UserRole;
  isActive: boolean;
  storeId?: ObjectId;
  authProvider: 'local' | 'google';
  phone?: string;
  address?: string;
  resetPasswordTokenHash?: string;
  resetPasswordExpiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface SessionDocument {
  _id?: ObjectId;
  userId: ObjectId;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
}

export interface StoreDocument {
  _id?: ObjectId;
  name: string;
  slug: string;
  ownerId: ObjectId;
  description?: string;
  logoUrl?: string;
  isActive: boolean;
  rating?: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface CategoryDocument {
  _id?: ObjectId;
  name: string;
  slug: string;
  imageUrl?: string;
  createdAt: Date;
}

export interface ProductDocument {
  _id?: ObjectId;
  storeId: ObjectId;
  storeName: string;
  categoryId: ObjectId;
  categoryName: string;
  name: string;
  description: string;
  imageUrl: string;
  regularPrice: number;
  discountedPrice?: number | null;
  unit: string;
  stockQty: number;
  isFeatured: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CartItem {
  productId: ObjectId;
  storeId: ObjectId;
  quantity: number;
}

export interface CartDocument {
  _id?: ObjectId;
  userId: ObjectId;
  items: CartItem[];
  updatedAt: Date;
}

export interface OrderItemSnapshot {
  productId: ObjectId;
  name: string;
  imageUrl: string;
  unit: string;
  regularPrice: number;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface DeliveryInfo {
  customerName: string;
  contactNumber: string;
  deliveryAddress: string;
}

export interface OrderDocument {
  _id?: ObjectId;
  orderNumber: string;
  groupId: string;
  customerId: ObjectId;
  storeId: ObjectId;
  storeName: string;
  items: OrderItemSnapshot[];
  deliveryInfo: DeliveryInfo;
  subtotal: number;
  discount: number;
  deliveryCharge: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  transactionId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface TransactionDocument {
  _id?: ObjectId;
  tranId: string;
  groupId: string;
  orderIds: ObjectId[];
  customerId: ObjectId;
  amount: number;
  currency: string;
  gateway: PaymentMethod;
  status: 'INITIATED' | PaymentStatus;
  valId?: string;
  gatewayResponse?: Record<string, unknown>;
  paidAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthUserContext {
  userId: string;
  email: string;
  role: UserRole;
  storeId?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUserContext;
}
