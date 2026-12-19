import { Response, Router } from 'express';
import { ObjectId } from 'mongodb';
import { getDb } from '../../config/db';
import { authenticate, authorize } from '../../middlewares/auth';
import { AuthenticatedRequest } from '../../types';
import { AppError } from '../../utils/AppError';
import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';

const router = Router();
router.use(authenticate);

/**
 * Customer dashboard overview via MongoDB aggregation pipeline.
 */
router.get(
  '/customer',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const customerId = new ObjectId(req.user!.userId);

    const [statsAgg, recentOrders] = await Promise.all([
      db
        .collection('orders')
        .aggregate<{
          totalOrders: number;
          pendingOrders: number;
          completedOrders: number;
          cancelledOrders: number;
        }>([
          { $match: { customerId } },
          {
            $group: {
              _id: null,
              totalOrders: { $sum: 1 },
              pendingOrders: {
                $sum: {
                  $cond: [
                    {
                      $in: [
                        '$orderStatus',
                        [
                          'PENDING',
                          'CONFIRMED',
                          'PROCESSING',
                          'READY_FOR_DELIVERY',
                          'OUT_FOR_DELIVERY',
                        ],
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
              completedOrders: {
                $sum: { $cond: [{ $eq: ['$orderStatus', 'DELIVERED'] }, 1, 0] },
              },
              cancelledOrders: {
                $sum: { $cond: [{ $eq: ['$orderStatus', 'CANCELLED'] }, 1, 0] },
              },
            },
          },
        ])
        .toArray(),
      db
        .collection('orders')
        .find({ customerId })
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
    ]);

    const summary = statsAgg[0] ?? {
      totalOrders: 0,
      pendingOrders: 0,
      completedOrders: 0,
      cancelledOrders: 0,
    };

    sendSuccess(res, {
      ...summary,
      recentOrders: recentOrders.map((o) => ({
        ...o,
        _id: o._id.toHexString(),
        customerId: o.customerId.toHexString(),
        storeId: o.storeId.toHexString(),
      })),
    });
  })
);

/**
 * Store Manager dashboard overview via MongoDB aggregation pipelines.
 */
router.get(
  '/manager',
  authorize('MANAGER'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const storeIdStr = req.user?.storeId;
    if (!storeIdStr || !ObjectId.isValid(storeIdStr)) {
      throw new AppError('No store assigned to this manager account', 403);
    }
    const storeId = new ObjectId(storeIdStr);
    const db = getDb();

    const [productStats, orderStats, dailySales] = await Promise.all([
      db
        .collection('products')
        .aggregate<{
          totalProducts: number;
          availableProducts: number;
          lowStockProducts: number;
          outOfStockProducts: number;
        }>([
          { $match: { storeId } },
          {
            $group: {
              _id: null,
              totalProducts: { $sum: 1 },
              availableProducts: {
                $sum: { $cond: [{ $gt: ['$stockQty', 0] }, 1, 0] },
              },
              lowStockProducts: {
                $sum: {
                  $cond: [
                    { $and: [{ $gt: ['$stockQty', 0] }, { $lte: ['$stockQty', 5] }] },
                    1,
                    0,
                  ],
                },
              },
              outOfStockProducts: {
                $sum: { $cond: [{ $lte: ['$stockQty', 0] }, 1, 0] },
              },
            },
          },
        ])
        .toArray(),
      db
        .collection('orders')
        .aggregate<{
          totalOrders: number;
          pendingOrders: number;
          completedOrders: number;
          totalSales: number;
        }>([
          { $match: { storeId } },
          {
            $group: {
              _id: null,
              totalOrders: { $sum: 1 },
              pendingOrders: {
                $sum: {
                  $cond: [
                    {
                      $in: [
                        '$orderStatus',
                        [
                          'PENDING',
                          'CONFIRMED',
                          'PROCESSING',
                          'READY_FOR_DELIVERY',
                          'OUT_FOR_DELIVERY',
                        ],
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
              completedOrders: {
                $sum: { $cond: [{ $eq: ['$orderStatus', 'DELIVERED'] }, 1, 0] },
              },
              totalSales: {
                $sum: {
                  $cond: [
                    { $ne: ['$orderStatus', 'CANCELLED'] },
                    '$totalAmount',
                    0,
                  ],
                },
              },
            },
          },
        ])
        .toArray(),
      db
        .collection('orders')
        .aggregate<{ date: string; sales: number; orders: number }>([
          { $match: { storeId, orderStatus: { $ne: 'CANCELLED' } } },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
              sales: { $sum: '$totalAmount' },
              orders: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
          { $limit: 14 },
          { $project: { _id: 0, date: '$_id', sales: { $round: ['$sales', 2] }, orders: 1 } },
        ])
        .toArray(),
    ]);

    const p = productStats[0] ?? {
      totalProducts: 0,
      availableProducts: 0,
      lowStockProducts: 0,
      outOfStockProducts: 0,
    };
    const o = orderStats[0] ?? {
      totalOrders: 0,
      pendingOrders: 0,
      completedOrders: 0,
      totalSales: 0,
    };

    sendSuccess(res, {
      ...p,
      ...o,
      totalSales: Number(o.totalSales.toFixed(2)),
      salesSeries: dailySales,
    });
  })
);

/**
 * Admin platform overview via MongoDB aggregation pipelines.
 */
router.get(
  '/admin',
  authorize('ADMIN'),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const db = getDb();

    const [userCounts, totalStores, totalProducts, orderStats, revenueStats, storeLeaderboard, revenueSeries] =
      await Promise.all([
        db
          .collection('users')
          .aggregate<{ _id: string; count: number }>([
            { $group: { _id: '$role', count: { $sum: 1 } } },
          ])
          .toArray(),
        db.collection('stores').countDocuments({}),
        db.collection('products').countDocuments({}),
        db
          .collection('orders')
          .aggregate<{
            totalOrders: number;
            pendingOrders: number;
            deliveredOrders: number;
          }>([
            {
              $group: {
                _id: null,
                totalOrders: { $sum: 1 },
                pendingOrders: {
                  $sum: {
                    $cond: [
                      {
                        $in: [
                          '$orderStatus',
                          [
                            'PENDING',
                            'CONFIRMED',
                            'PROCESSING',
                            'READY_FOR_DELIVERY',
                            'OUT_FOR_DELIVERY',
                          ],
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                deliveredOrders: {
                  $sum: { $cond: [{ $eq: ['$orderStatus', 'DELIVERED'] }, 1, 0] },
                },
              },
            },
          ])
          .toArray(),
        db
          .collection('transactions')
          .aggregate<{ totalRevenue: number }>([
            { $match: { status: 'PAID' } },
            { $group: { _id: null, totalRevenue: { $sum: '$amount' } } },
          ])
          .toArray(),
        db
          .collection('orders')
          .aggregate<{ storeName: string; gmv: number; orderCount: number }>([
            { $match: { orderStatus: { $ne: 'CANCELLED' } } },
            {
              $group: {
                _id: '$storeId',
                storeName: { $first: '$storeName' },
                gmv: { $sum: '$totalAmount' },
                orderCount: { $sum: 1 },
              },
            },
            { $sort: { gmv: -1 } },
            { $limit: 5 },
            { $project: { _id: 0, storeName: 1, gmv: { $round: ['$gmv', 2] }, orderCount: 1 } },
          ])
          .toArray(),
        db
          .collection('transactions')
          .aggregate<{ date: string; revenue: number }>([
            { $match: { status: 'PAID' } },
            {
              $group: {
                _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
                revenue: { $sum: '$amount' },
              },
            },
            { $sort: { _id: 1 } },
            { $limit: 14 },
            { $project: { _id: 0, date: '$_id', revenue: { $round: ['$revenue', 2] } } },
          ])
          .toArray(),
      ]);

    const roleMap = new Map(userCounts.map((r) => [r._id, r.count]));
    const ordersSummary = orderStats[0] ?? {
      totalOrders: 0,
      pendingOrders: 0,
      deliveredOrders: 0,
    };

    sendSuccess(res, {
      totalCustomers: roleMap.get('CUSTOMER') ?? 0,
      totalStoreManagers: roleMap.get('MANAGER') ?? 0,
      totalStores,
      totalProducts,
      totalOrders: ordersSummary.totalOrders,
      pendingOrders: ordersSummary.pendingOrders,
      deliveredOrders: ordersSummary.deliveredOrders,
      totalRevenue: Number((revenueStats[0]?.totalRevenue ?? 0).toFixed(2)),
      storeLeaderboard,
      revenueSeries,
    });
  })
);

export const analyticsRoutes = router;
