import dotenv from 'dotenv';
import { ObjectId } from 'mongodb';
import { closeDatabase, connectToDatabase } from '../config/db';
import { CategoryDocument, ProductDocument, StoreDocument, UserDocument } from '../types';
import { hashPassword } from '../utils/password';
import { slugify } from '../utils/slugify';

dotenv.config();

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

    await usersCol.insertOne({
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
    });
  } else {
    storeId = manager.storeId!;
  }

  // 3. Seed Categories matching Figma aisles
  const categoryNames = [
    'Fresh Produce',
    'Dairy & Eggs',
    'Artisan Bakery',
    'Pantry Staples',
    'Beverages',
    'Organic Snacks',
  ];

  const categoryMap = new Map<string, CategoryDocument>();
  for (const name of categoryNames) {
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

  // 4. Seed Sample Products if empty
  const existingProductCount = await productsCol.countDocuments({});
  if (existingProductCount === 0) {
    const sampleProducts: Array<{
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
        category: 'Fresh Produce',
        description:
          'Creamy, hand-picked Hass avocados grown without synthetic pesticides. Ideal for toast, salads, and guacamole.',
        imageUrl: 'https://images.unsplash.com/photo-1523049673857-eb18f1d7b578?auto=format&fit=crop&w=800&q=80',
        regularPrice: 6.0,
        discountedPrice: 4.5,
        unit: '4 pcs (approx 600g)',
        stockQty: 42,
        isFeatured: true,
      },
      {
        name: 'Heirloom Vine Tomatoes',
        category: 'Fresh Produce',
        description: 'Sun-ripened heirloom tomatoes harvested daily on the vine.',
        imageUrl: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=800&q=80',
        regularPrice: 4.2,
        discountedPrice: null,
        unit: '500g',
        stockQty: 30,
        isFeatured: true,
      },
      {
        name: 'Pasture-Raised Brown Eggs',
        category: 'Dairy & Eggs',
        description: 'Rich golden-yolk eggs from free-foraging pasture hens.',
        imageUrl: 'https://images.unsplash.com/photo-1582722872445-44dc5f7e3c8f?auto=format&fit=crop&w=800&q=80',
        regularPrice: 5.5,
        discountedPrice: 4.75,
        unit: '12 pcs',
        stockQty: 26,
        isFeatured: true,
      },
      {
        name: 'Country Sourdough Boule',
        category: 'Artisan Bakery',
        description: 'Slow-fermented 24-hour sourdough loaf with a crisp blistered crust.',
        imageUrl: 'https://images.unsplash.com/photo-1585478259715-876acc5be8eb?auto=format&fit=crop&w=800&q=80',
        regularPrice: 5.0,
        discountedPrice: null,
        unit: '700g loaf',
        stockQty: 14,
        isFeatured: true,
      },
      {
        name: 'Extra Virgin Olive Oil',
        category: 'Pantry Staples',
        description: 'Cold-pressed single-origin olive oil with peppery botanical notes.',
        imageUrl: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?auto=format&fit=crop&w=800&q=80',
        regularPrice: 14.0,
        discountedPrice: 11.2,
        unit: '500ml bottle',
        stockQty: 18,
        isFeatured: false,
      },
      {
        name: 'Cold-Pressed Valencia Orange Juice',
        category: 'Beverages',
        description: '100% pure squeezed oranges with no added sugar or preservatives.',
        imageUrl: 'https://images.unsplash.com/photo-1621506289937-a8e4df240d0b?auto=format&fit=crop&w=800&q=80',
        regularPrice: 4.8,
        discountedPrice: 3.9,
        unit: '1 Liter',
        stockQty: 20,
        isFeatured: false,
      },
      {
        name: 'Fresh Baby Spinach',
        category: 'Fresh Produce',
        description: 'Triple-washed tender baby spinach leaves ready for salads or sautéing.',
        imageUrl: 'https://images.unsplash.com/photo-1576045057995-568f588f82fb?auto=format&fit=crop&w=800&q=80',
        regularPrice: 3.2,
        discountedPrice: null,
        unit: '250g bag',
        stockQty: 4,
        isFeatured: false,
      },
      {
        name: 'Raw Wildflower Honey',
        category: 'Pantry Staples',
        description: 'Unfiltered raw honey harvested from local meadow apiaries.',
        imageUrl: 'https://images.unsplash.com/photo-1587049352846-4a222e784d38?auto=format&fit=crop&w=800&q=80',
        regularPrice: 9.5,
        discountedPrice: 7.99,
        unit: '350g jar',
        stockQty: 16,
        isFeatured: true,
      },
    ];

    const docs: ProductDocument[] = sampleProducts.map((item) => {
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
  }

  console.log('Seed completed successfully.');
  await closeDatabase();
}

seed().catch(async (err) => {
  console.error('Seed failed:', err);
  await closeDatabase();
  process.exit(1);
});
