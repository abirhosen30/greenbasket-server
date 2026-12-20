import dotenv from 'dotenv';
import { ObjectId } from 'mongodb';
import { closeDatabase, connectToDatabase } from '../config/db';
import {
  CartDocument,
  CategoryDocument,
  OrderDocument,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ProductDocument,
  StoreDocument,
  TransactionDocument,
  UserDocument,
} from '../types';
import { hashPassword } from '../utils/password';
import { slugify } from '../utils/slugify';

dotenv.config();

const DEMO_CUSTOMERS = [
  { name: 'Nadia Rahman', email: 'nadia.rahman@example.test', phone: '+8801711000101', address: 'House 14, Road 6, Dhanmondi, Dhaka' },
  { name: 'Tariq Hasan', email: 'tariq.hasan@example.test', phone: '+8801711000102', address: 'Flat 4B, Road 11, Banani, Dhaka' },
  { name: 'Farah Kabir', email: 'farah.kabir@example.test', phone: '+8801711000103', address: 'House 22, Sector 7, Uttara, Dhaka' },
  { name: 'Rafi Ahmed', email: 'rafi.ahmed@example.test', phone: '+8801711000104', address: 'Road 3, Block C, Bashundhara R/A, Dhaka' },
  { name: 'Meher Afroz', email: 'meher.afroz@example.test', phone: '+8801711000105', address: 'House 9, Gulshan 1, Dhaka' },
  { name: 'Tanvir Islam', email: 'tanvir.islam@example.test', phone: '+8801711000106', address: 'Lane 2, Mirpur DOHS, Dhaka' },
  { name: 'Sadia Karim', email: 'sadia.karim@example.test', phone: '+8801711000107', address: 'House 31, Lalmatia, Dhaka' },
  { name: 'Imran Hossain', email: 'imran.hossain@example.test', phone: '+8801711000108', address: 'Road 8, Mohammadpur, Dhaka' },
];

const CATEGORIES = [
  'Fruits',
  'Vegetables',
  'Dairy',
  'Meat & Fish',
  'Bakery',
  'Beverages',
  'Snacks',
  'Household Essentials',
];

const PRODUCTS_DATA: Array<{
  name: string;
  category: string;
  description: string;
  imageUrl: string;
  regularPrice: number;
  discountedPrice: number | null;
  unit: string;
  stockQty: number;
  isFeatured: boolean;
}> = [
  {
    name: 'Organic Hass Avocados',
    category: 'Fruits',
    description: 'Creamy, hand-picked Hass avocados grown without synthetic pesticides. Ideal for toast and salads.',
    imageUrl: 'https://images.unsplash.com/photo-1523049673857-eb18f1d7b578?auto=format&fit=crop&w=800&q=80',
    regularPrice: 320,
    discountedPrice: 260,
    unit: '4 pcs (600g)',
    stockQty: 42,
    isFeatured: true,
  },
  {
    name: 'Sweet Fuji Apples',
    category: 'Fruits',
    description: 'Crisp, juicy Fuji apples harvested fresh and packed for daily snacking.',
    imageUrl: 'https://images.unsplash.com/photo-1560806887-1e4cd0b6cbd6?auto=format&fit=crop&w=800&q=80',
    regularPrice: 280,
    discountedPrice: null,
    unit: '1 kg',
    stockQty: 35,
    isFeatured: false,
  },
  {
    name: 'Ripe Cavendish Bananas',
    category: 'Fruits',
    description: 'Naturally ripened sweet bananas rich in potassium for smoothies and breakfast.',
    imageUrl: 'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?auto=format&fit=crop&w=800&q=80',
    regularPrice: 120,
    discountedPrice: 95,
    unit: '1 dozen',
    stockQty: 50,
    isFeatured: false,
  },
  {
    name: 'Heirloom Vine Tomatoes',
    category: 'Vegetables',
    description: 'Sun-ripened heirloom tomatoes harvested daily on the vine for rich flavor.',
    imageUrl: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=800&q=80',
    regularPrice: 110,
    discountedPrice: null,
    unit: '500g',
    stockQty: 30,
    isFeatured: true,
  },
  {
    name: 'Fresh Baby Spinach',
    category: 'Vegetables',
    description: 'Triple-washed tender baby spinach leaves ready for salads, smoothies, or sautéing.',
    imageUrl: 'https://images.unsplash.com/photo-1576045057995-568f588f82fb?auto=format&fit=crop&w=800&q=80',
    regularPrice: 90,
    discountedPrice: null,
    unit: '250g bag',
    stockQty: 4,
    isFeatured: false,
  },
  {
    name: 'Organic Broccoli Florets',
    category: 'Vegetables',
    description: 'Crisp green broccoli heads trimmed and chilled for stir-fry and steaming.',
    imageUrl: 'https://images.unsplash.com/photo-1459411621453-7b03977f4bfc?auto=format&fit=crop&w=800&q=80',
    regularPrice: 140,
    discountedPrice: 115,
    unit: '400g',
    stockQty: 22,
    isFeatured: false,
  },
  {
    name: 'Pasture-Raised Brown Eggs',
    category: 'Dairy',
    description: 'Rich golden-yolk eggs from free-foraging pasture hens.',
    imageUrl: 'https://images.unsplash.com/photo-1582722872445-44dc5f7e3c8f?auto=format&fit=crop&w=800&q=80',
    regularPrice: 190,
    discountedPrice: 165,
    unit: '12 pcs',
    stockQty: 28,
    isFeatured: true,
  },
  {
    name: 'Farm-Fresh Whole Milk',
    category: 'Dairy',
    description: 'Pasteurized, non-homogenized whole dairy milk bottled daily.',
    imageUrl: 'https://images.unsplash.com/photo-1563636619-e9143da7973b?auto=format&fit=crop&w=800&q=80',
    regularPrice: 110,
    discountedPrice: null,
    unit: '1 Liter',
    stockQty: 36,
    isFeatured: false,
  },
  {
    name: 'Greek Strained Yogurt',
    category: 'Dairy',
    description: 'Thick, high-protein plain Greek yogurt with live active cultures.',
    imageUrl: 'https://images.unsplash.com/photo-1488477181946-6428a0291777?auto=format&fit=crop&w=800&q=80',
    regularPrice: 240,
    discountedPrice: null,
    unit: '400g tub',
    stockQty: 3,
    isFeatured: false,
  },
  {
    name: 'Fresh Chicken Breast Fillet',
    category: 'Meat & Fish',
    description: 'Boneless, skinless farm chicken breast fillets, chilled and hygienically packed.',
    imageUrl: 'https://images.unsplash.com/photo-1604503468506-a8da13d82791?auto=format&fit=crop&w=800&q=80',
    regularPrice: 380,
    discountedPrice: 340,
    unit: '500g pack',
    stockQty: 20,
    isFeatured: false,
  },
  {
    name: 'Atlantic Salmon Portions',
    category: 'Meat & Fish',
    description: 'Wild-harvested salmon fillets rich in omega-3, ready for pan-searing or baking.',
    imageUrl: 'https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?auto=format&fit=crop&w=800&q=80',
    regularPrice: 950,
    discountedPrice: 820,
    unit: '400g',
    stockQty: 12,
    isFeatured: false,
  },
  {
    name: 'Country Sourdough Boule',
    category: 'Bakery',
    description: 'Slow-fermented 24-hour sourdough loaf with a crisp blistered crust.',
    imageUrl: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=800&q=80',
    regularPrice: 220,
    discountedPrice: null,
    unit: '700g loaf',
    stockQty: 14,
    isFeatured: true,
  },
  {
    name: 'Butter Croissants (4-Pack)',
    category: 'Bakery',
    description: 'Flaky, golden-baked French butter croissants made fresh each morning.',
    imageUrl: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=800&q=80',
    regularPrice: 260,
    discountedPrice: 225,
    unit: '4 pcs',
    stockQty: 18,
    isFeatured: false,
  },
  {
    name: 'Cold-Pressed Valencia Orange Juice',
    category: 'Beverages',
    description: '100% pure squeezed oranges with no added sugar or preservatives.',
    imageUrl: 'https://images.unsplash.com/photo-1621506289937-a8e4df240d0b?auto=format&fit=crop&w=800&q=80',
    regularPrice: 250,
    discountedPrice: 210,
    unit: '1 Liter',
    stockQty: 24,
    isFeatured: false,
  },
  {
    name: 'Single-Origin Arabica Coffee Beans',
    category: 'Beverages',
    description: 'Medium-roast whole Arabica coffee beans with notes of cocoa and citrus.',
    imageUrl: 'https://images.unsplash.com/photo-1559056199-641a0ac8b55e?auto=format&fit=crop&w=800&q=80',
    regularPrice: 540,
    discountedPrice: null,
    unit: '250g bag',
    stockQty: 16,
    isFeatured: false,
  },
  {
    name: 'Organic Green Tea Bags',
    category: 'Beverages',
    description: 'Antioxidant-rich whole leaf green tea bags for calm daily hydration.',
    imageUrl: 'https://images.unsplash.com/photo-1564890369478-c89ca6d9cde9?auto=format&fit=crop&w=800&q=80',
    regularPrice: 180,
    discountedPrice: null,
    unit: '25 tea bags',
    stockQty: 40,
    isFeatured: false,
  },
  {
    name: 'Roasted Sea Salt Almonds',
    category: 'Snacks',
    description: 'Crunchy California almonds lightly dry-roasted with natural sea salt.',
    imageUrl: 'https://images.unsplash.com/photo-1508061253366-f7da158b6d46?auto=format&fit=crop&w=800&q=80',
    regularPrice: 360,
    discountedPrice: 310,
    unit: '200g pouch',
    stockQty: 25,
    isFeatured: false,
  },
  {
    name: '70% Dark Chocolate Bar',
    category: 'Snacks',
    description: 'Rich artisan dark chocolate crafted from ethically sourced cacao beans.',
    imageUrl: 'https://images.unsplash.com/photo-1511381939415-e44015466834?auto=format&fit=crop&w=800&q=80',
    regularPrice: 210,
    discountedPrice: null,
    unit: '100g bar',
    stockQty: 5,
    isFeatured: false,
  },
  {
    name: 'Plant-Based Dishwashing Liquid',
    category: 'Household Essentials',
    description: 'Gentle lemon-scented biodegradable dish soap tough on grease, kind on hands.',
    imageUrl: 'https://images.unsplash.com/photo-1585421514738-01798e348b17?auto=format&fit=crop&w=800&q=80',
    regularPrice: 230,
    discountedPrice: 195,
    unit: '500ml bottle',
    stockQty: 32,
    isFeatured: false,
  },
  {
    name: 'Bamboo Kitchen Paper Towels',
    category: 'Household Essentials',
    description: 'Strong, absorbent 2-ply unbleached bamboo paper towel rolls.',
    imageUrl: 'https://images.unsplash.com/photo-1583947215259-38e31be8751f?auto=format&fit=crop&w=800&q=80',
    regularPrice: 175,
    discountedPrice: null,
    unit: '2 rolls',
    stockQty: 45,
    isFeatured: false,
  },
];

async function seed() {
  const db = await connectToDatabase();
  const now = new Date();

  const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@greenbasket.example').toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'AdminPass123';
  const adminName = process.env.SEED_ADMIN_NAME || 'Arif Karim (Admin)';

  const managerEmail = (process.env.SEED_MANAGER_EMAIL || 'manager@greenbasket.example').toLowerCase();
  const managerPassword = process.env.SEED_MANAGER_PASSWORD || 'ManagerPass123';
  const managerName = process.env.SEED_MANAGER_NAME || 'Samir Patel';
  const storeName = process.env.SEED_STORE_NAME || 'Meadowbrook Market';

  const usersCol = db.collection<UserDocument>('users');
  const storesCol = db.collection<StoreDocument>('stores');
  const categoriesCol = db.collection<CategoryDocument>('categories');
  const productsCol = db.collection<ProductDocument>('products');
  const cartsCol = db.collection<CartDocument>('carts');
  const ordersCol = db.collection<OrderDocument>('orders');
  const transactionsCol = db.collection<TransactionDocument>('transactions');

  // 1. Seed Admin (idempotent)
  const existingAdmin = await usersCol.findOne({ email: adminEmail });
  if (!existingAdmin) {
    await usersCol.insertOne({
      _id: new ObjectId(),
      name: adminName,
      email: adminEmail,
      passwordHash: await hashPassword(adminPassword),
      photoUrl: `https://ui-avatars.com/api/?name=${encodeURIComponent(adminName)}&background=0B3B24&color=fff`,
      role: 'ADMIN',
      isActive: true,
      authProvider: 'local',
      createdAt: now,
      updatedAt: now,
    });
  }

  // 2. Seed Manager + Store (idempotent)
  let manager = await usersCol.findOne({ email: managerEmail });
  let storeId: ObjectId;
  if (!manager) {
    const managerId = new ObjectId();
    storeId = new ObjectId();
    await storesCol.insertOne({
      _id: storeId,
      name: storeName,
      slug: slugify(storeName),
      ownerId: managerId,
      description: 'Certified organic produce, artisan bakery, and farm-direct dairy.',
      isActive: true,
      rating: 4.8,
      createdAt: now,
      updatedAt: now,
    });

    const managerDoc: UserDocument & { _id: ObjectId } = {
      _id: managerId,
      name: managerName,
      email: managerEmail,
      passwordHash: await hashPassword(managerPassword),
      photoUrl: `https://ui-avatars.com/api/?name=${encodeURIComponent(managerName)}&background=0B3B24&color=fff`,
      role: 'MANAGER',
      isActive: true,
      storeId,
      authProvider: 'local',
      createdAt: now,
      updatedAt: now,
    };
    await usersCol.insertOne(managerDoc);
    manager = managerDoc;
  } else {
    storeId = manager.storeId!;
  }

  // 3. Seed 8 Customer Accounts (idempotent)
  const customerPassHash = await hashPassword('CustomerDemo123');
  const seededCustomers: Array<UserDocument & { _id: ObjectId }> = [];
  for (const cust of DEMO_CUSTOMERS) {
    let existing = await usersCol.findOne({ email: cust.email });
    if (!existing) {
      const doc: UserDocument & { _id: ObjectId } = {
        _id: new ObjectId(),
        name: cust.name,
        email: cust.email,
        passwordHash: customerPassHash,
        photoUrl: `https://ui-avatars.com/api/?name=${encodeURIComponent(cust.name)}&background=0B3B24&color=fff`,
        role: 'CUSTOMER',
        isActive: true,
        authProvider: 'local',
        phone: cust.phone,
        address: cust.address,
        createdAt: now,
        updatedAt: now,
      };
      await usersCol.insertOne(doc);
      existing = doc;
    }
    seededCustomers.push(existing as UserDocument & { _id: ObjectId });
  }

  // 4. Seed 8 Categories (idempotent)
  const categoryMap = new Map<string, CategoryDocument>();
  for (const name of CATEGORIES) {
    const slug = slugify(name);
    let cat = await categoriesCol.findOne({ slug });
    if (!cat) {
      cat = {
        _id: new ObjectId(),
        name,
        slug,
        createdAt: now,
      };
      await categoriesCol.insertOne(cat);
    }
    categoryMap.set(name, cat);
  }

  // 5. Seed 20 Products if catalog is empty (idempotent)
  let seededProducts = await productsCol.find({ storeId }).toArray();
  if (seededProducts.length === 0) {
    const docs: Array<ProductDocument & { _id: ObjectId }> = PRODUCTS_DATA.map((item) => {
      const cat = categoryMap.get(item.category)!;
      return {
        _id: new ObjectId(),
        storeId,
        storeName,
        categoryId: cat._id!,
        categoryName: cat.name,
        name: item.name,
        description: item.description,
        imageUrl: item.imageUrl,
        regularPrice: item.regularPrice,
        discountedPrice: item.discountedPrice,
        unit: item.unit,
        stockQty: item.stockQty,
        isFeatured: item.isFeatured,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
    });
    await productsCol.insertMany(docs);
    seededProducts = docs;
  }

  // 6. Seed Sample Carts for 3 customers if carts collection is empty
  const existingCartCount = await cartsCol.countDocuments({});
  if (existingCartCount === 0 && seededProducts.length >= 6) {
    await cartsCol.insertMany([
      {
        userId: seededCustomers[0]._id,
        items: [
          { productId: seededProducts[0]._id, storeId, quantity: 2 },
          { productId: seededProducts[6]._id, storeId, quantity: 1 },
        ],
        updatedAt: now,
      },
      {
        userId: seededCustomers[1]._id,
        items: [
          { productId: seededProducts[11]._id, storeId, quantity: 1 },
          { productId: seededProducts[13]._id, storeId, quantity: 2 },
        ],
        updatedAt: now,
      },
      {
        userId: seededCustomers[2]._id,
        items: [{ productId: seededProducts[3]._id, storeId, quantity: 3 }],
        updatedAt: now,
      },
    ]);
  }

  // 7. Seed Sample Orders & Transactions if orders collection is empty
  const existingOrderCount = await ordersCol.countDocuments({});
  if (existingOrderCount === 0 && seededProducts.length >= 12) {
    const orderConfigs: Array<{
      customerIdx: number;
      productIdx: number;
      qty: number;
      orderStatus: OrderStatus;
      paymentMethod: PaymentMethod;
      paymentStatus: PaymentStatus;
      daysAgo: number;
    }> = [
      { customerIdx: 0, productIdx: 0, qty: 2, orderStatus: 'DELIVERED', paymentMethod: 'SSLCOMMERZ', paymentStatus: 'PAID', daysAgo: 4 },
      { customerIdx: 0, productIdx: 11, qty: 1, orderStatus: 'OUT_FOR_DELIVERY', paymentMethod: 'SSLCOMMERZ', paymentStatus: 'PAID', daysAgo: 1 },
      { customerIdx: 1, productIdx: 6, qty: 2, orderStatus: 'DELIVERED', paymentMethod: 'COD', paymentStatus: 'PAID', daysAgo: 3 },
      { customerIdx: 2, productIdx: 9, qty: 1, orderStatus: 'PROCESSING', paymentMethod: 'SSLCOMMERZ', paymentStatus: 'PAID', daysAgo: 1 },
      { customerIdx: 3, productIdx: 13, qty: 2, orderStatus: 'PENDING', paymentMethod: 'COD', paymentStatus: 'UNPAID', daysAgo: 0 },
      { customerIdx: 4, productIdx: 10, qty: 1, orderStatus: 'CANCELLED', paymentMethod: 'COD', paymentStatus: 'CANCELLED', daysAgo: 2 },
    ];

    const orderDocs: Array<OrderDocument & { _id: ObjectId }> = [];
    const txDocs: Array<TransactionDocument & { _id: ObjectId }> = [];

    orderConfigs.forEach((cfg, idx) => {
      const customer = seededCustomers[cfg.customerIdx];
      const product = seededProducts[cfg.productIdx];
      const unitPrice =
        product.discountedPrice && product.discountedPrice > 0
          ? product.discountedPrice
          : product.regularPrice;
      const regularSub = Number((product.regularPrice * cfg.qty).toFixed(2));
      const discountedSub = Number((unitPrice * cfg.qty).toFixed(2));
      const discount = Number(Math.max(0, regularSub - discountedSub).toFixed(2));
      const deliveryCharge = discountedSub >= 35 ? 0 : 2.5;
      const totalAmount = Number((discountedSub + deliveryCharge).toFixed(2));
      const createdAt = new Date(now.getTime() - cfg.daysAgo * 24 * 60 * 60 * 1000);

      const orderId = new ObjectId();
      const groupId = `GRP-SEED-${100 + idx}`;
      const tranId = `TXN-SEED-${1000 + idx}`;

      orderDocs.push({
        _id: orderId,
        orderNumber: `GB-SEED-${1001 + idx}`,
        groupId,
        customerId: customer._id,
        storeId,
        storeName,
        items: [
          {
            productId: product._id,
            name: product.name,
            imageUrl: product.imageUrl,
            unit: product.unit,
            regularPrice: product.regularPrice,
            unitPrice,
            quantity: cfg.qty,
            lineTotal: discountedSub,
          },
        ],
        deliveryInfo: {
          customerName: customer.name,
          contactNumber: customer.phone || '+8801711000100',
          deliveryAddress: customer.address || 'Dhaka',
        },
        subtotal: regularSub,
        discount,
        deliveryCharge,
        totalAmount,
        paymentMethod: cfg.paymentMethod,
        paymentStatus: cfg.paymentStatus,
        orderStatus: cfg.orderStatus,
        transactionId: tranId,
        createdAt,
        updatedAt: createdAt,
      });

      txDocs.push({
        _id: new ObjectId(),
        tranId,
        groupId,
        orderIds: [orderId],
        customerId: customer._id,
        amount: totalAmount,
        currency: 'BDT',
        gateway: cfg.paymentMethod,
        status: cfg.paymentStatus,
        paidAt: cfg.paymentStatus === 'PAID' ? createdAt : undefined,
        createdAt,
        updatedAt: createdAt,
      });
    });

    await ordersCol.insertMany(orderDocs);
    await transactionsCol.insertMany(txDocs);
  }

  console.log('Seed completed successfully.');
  await closeDatabase();
}

seed().catch(async (err) => {
  console.error('Seed failed:', err);
  await closeDatabase();
  process.exit(1);
});
