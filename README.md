# GreenBasket — Server (Backend API)

**Project Name:** GreenBasket — Smart Grocery Marketplace & Delivery System  
**Live API URL:** _Add your deployed Render/Railway URL here after deployment_  
**Client GitHub Repository:** _Add `greenbasket-client` GitHub URL_  
**Server GitHub Repository:** _Add `greenbasket-server` GitHub URL_

## Purpose & Architecture
RESTful Express.js + TypeScript + MongoDB Native Driver backend powering authentication, role-based access control (`ADMIN`, `MANAGER`, `CUSTOMER`), store-scoped inventory management, multi-store order splitting, SSLCommerz Sandbox payment verification, MongoDB aggregation analytics, Cloudinary image uploads, and Google Gemini AI grocery assistance.

```text
src/
├── config/       # Zod-validated env config & MongoDB Native Driver singleton + indexes
├── middlewares/  # JWT authenticate, RBAC authorize, rate limiters, Zod validate, errorHandler
├── modules/      # auth, users, stores, categories, products, uploads, cart, orders, payments, admin, analytics, ai
├── scripts/      # Idempotent database seed script (npm run seed)
├── types/        # Shared TypeScript interfaces & MongoDB document types
└── utils/        # AppError, asyncHandler, apiResponse, password policy, slugify
```

## Requirements
- **Node.js:** `18+` (verified on `v24.20.0`)
- **npm:** `9+`
- **Database:** MongoDB Atlas cluster (or local MongoDB instance)

## Key npm Packages Used
- `express`, `mongodb`, `typescript`, `dotenv`, `zod`
- `jsonwebtoken`, `bcryptjs`, `google-auth-library`, `cookie-parser`
- `helmet`, `cors`, `express-rate-limit`
- `cloudinary`, `multer`, `@google/genai`

## Installation
```bash
npm install
```

## Environment Variable Setup
Copy `.env.example` to `.env` and fill in your credentials (never commit `.env`):
```bash
cp .env.example .env
```

- **Server & CORS:** `NODE_ENV=development`, `PORT=4000`, `CLIENT_URL=http://localhost:3000`, `SERVER_PUBLIC_URL=http://localhost:4000`
- **MongoDB:** `MONGODB_URI`, `MONGODB_DB_NAME=greenbasket`
- **JWT:** `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (distinct 32+ char random secrets), `JWT_ACCESS_EXPIRES_IN=30m`, `JWT_REFRESH_EXPIRES_IN=7d`
- **Google OAuth:** `GOOGLE_CLIENT_ID` (must match client `NEXT_PUBLIC_GOOGLE_CLIENT_ID`)
- **SSLCommerz Sandbox:** `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWD`, `SSLCOMMERZ_IS_LIVE=false`
- **Cloudinary:** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- **Gemini AI:** `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`
- **Seed Credentials:** `SEED_ADMIN_*`, `SEED_MANAGER_*`, `SEED_STORE_NAME`

## SSLCommerz Sandbox Configuration
- `SSLCOMMERZ_IS_LIVE=false` enforces Sandbox mode (`https://sandbox.sslcommerz.com`).
- Callbacks (`/api/v1/payments/ssl/success`, `/fail`, `/cancel`) verify transactions server-side (via `validationserverAPI.php` or Sandbox `verify_sign` using `crypto.timingSafeEqual`), update MongoDB atomically, and issue `303` redirects to `CLIENT_URL/payment/success`, `/payment/fail`, or `/payment/cancel`.

## Development, Testing, Seeding & Production Commands
```bash
# Development server (http://localhost:4000)
npm run dev

# TypeScript check
npm run typecheck

# Unit & integration tests (node:test)
npm test

# Idempotent database seed
npm run seed

# Production build & start
npm run build
npm start
```

## API Base URL & Endpoints (`/api/v1`)
Local base URL: `http://localhost:4000/api/v1`

- **Health:** `GET /health`
- **Auth:** `POST /auth/register`, `POST /auth/login`, `POST /auth/google`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/forgot-password`, `POST /auth/reset-password`
- **Users:** `GET /users/profile`, `PATCH /users/profile`
- **Stores & Categories:** `GET /stores`, `GET /stores/:id`, `GET /categories`, `POST /categories` (Admin)
- **Products:** `GET /products` (search, category, price, inStock, featured, onSale, sort, pagination), `GET /products/:id`, `GET /products/manager/mine`, `POST /products`, `PATCH /products/:id`, `DELETE /products/:id`
- **Uploads:** `POST /uploads/image`
- **Cart:** `GET /cart`, `POST /cart/items`, `PATCH /cart/items/:productId`, `DELETE /cart/items/:productId`, `DELETE /cart`
- **Orders:** `POST /orders/checkout`, `GET /orders/my`, `GET /orders/:id`, `PATCH /orders/:id/cancel`, `GET /orders/manager/mine`, `PATCH /orders/manager/:id/status`
- **Payments:** `POST /payments/init`, `POST|GET /payments/ssl/success`, `/fail`, `/cancel`, `POST /payments/ssl/ipn`, `GET /payments/verify/:tranId`
- **Admin:** `GET /admin/managers`, `PATCH /admin/managers/:id/status`, `GET /admin/transactions`
- **Analytics:** `GET /analytics/customer`, `GET /analytics/manager`, `GET /analytics/admin`
- **AI Assistant:** `POST /ai/chat`

## Production Deployment (Render / Railway + MongoDB Atlas)
1. Provision a **MongoDB Atlas** cluster and set `MONGODB_URI`.
2. Deploy `greenbasket-server` to **Render** (using `render.yaml`) or **Railway**.
3. Set `CLIENT_URL` to your deployed Vercel URL and `SERVER_PUBLIC_URL` to your deployed backend URL.
4. Set `NODE_ENV=production` so `HttpOnly`, `Secure`, `SameSite=None` cookies work across Vercel and Render/Railway.
5. Run `npm run seed` once against production MongoDB Atlas to create the initial Admin, Manager, Store, Categories, and Products.
