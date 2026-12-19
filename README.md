# GreenBasket — Server (Backend API)

**Project Name:** GreenBasket — Smart Grocery Marketplace & Delivery System  
**Live API URL:** _Add your deployed Render/Railway URL here after deployment_  
**Client GitHub Repository:** _Add Client GitHub URL_  
**Server GitHub Repository:** _Add Server GitHub URL_

## Purpose
RESTful Express.js + TypeScript + MongoDB Native Driver backend powering authentication, role-based access control (`ADMIN`, `MANAGER`, `CUSTOMER`), store-scoped inventory management, multi-store order splitting, SSLCommerz payment verification, MongoDB aggregation analytics, Cloudinary image uploads, and Google Gemini AI grocery assistance.

## Key Features
- `/api/v1` modular REST API with Zod request validation and centralized error handling.
- Custom JWT (`HttpOnly` cookies) + Google OAuth + Role-Based Authorization.
- Strict store ownership enforcement for Store Managers.
- Multi-store cart checkout with atomic stock validation and compensating rollback.
- Server-verified SSLCommerz payment callbacks (`/success`, `/fail`, `/cancel`, `/ipn`) + Cash on Delivery.
- MongoDB aggregation pipelines for Customer, Manager, and Admin dashboard analytics.
- Server-side Google Gemini API integration grounded in live MongoDB product catalog.

## Key npm Packages Used
- `express`, `mongodb`, `typescript`, `dotenv`, `zod`
- `jsonwebtoken`, `bcryptjs`, `google-auth-library`, `cookie-parser`
- `helmet`, `cors`, `express-rate-limit`
- `cloudinary`, `multer`, `@google/genai`

## API Endpoints (`/api/v1`)
- **Health:** `GET /health`
- **Auth:** `POST /auth/register`, `POST /auth/login`, `POST /auth/google`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/forgot-password`, `POST /auth/reset-password`
- **Users:** `GET /users/profile`, `PATCH /users/profile`
- **Stores & Categories:** `GET /stores`, `GET /stores/:id`, `GET /categories`, `POST /categories` (Admin)
- **Products:** `GET /products` (search, category, price, inStock, featured, onSale, sort, pagination), `GET /products/:id`, `GET /products/manager/mine`, `POST /products`, `PATCH /products/:id`, `DELETE /products/:id`
- **Uploads:** `POST /uploads/image`
- **Cart:** `GET /cart`, `POST /cart/items`, `PATCH /cart/items/:productId`, `DELETE /cart/items/:productId`, `DELETE /cart`
- **Orders:** `POST /orders/checkout`, `GET /orders/my`, `GET /orders/:id`, `PATCH /orders/:id/cancel`, `GET /orders/manager/mine`, `PATCH /orders/manager/:id/status`
- **Payments:** `POST /payments/init`, `POST /payments/ssl/success`, `/fail`, `/cancel`, `/ipn`, `GET /payments/verify/:tranId`
- **Admin:** `GET /admin/managers`, `PATCH /admin/managers/:id/status`, `GET /admin/transactions`
- **Analytics:** `GET /analytics/customer`, `GET /analytics/manager`, `GET /analytics/admin`
- **AI Assistant:** `POST /ai/chat`

## Installation & Development
```bash
npm install
cp .env.example .env
# Fill in MongoDB Atlas URI, JWT secrets, Google OAuth, SSLCommerz, Cloudinary, Gemini, and Seed credentials
npm run seed
npm run dev
```

## Production Deployment (Render / Railway + MongoDB Atlas)
1. Provision a **MongoDB Atlas** cluster and obtain `MONGODB_URI`.
2. Deploy `server/` to **Render** (using `render.yaml`) or **Railway**.
3. Set `CLIENT_URL` to your deployed Vercel URL (e.g., `https://your-app.vercel.app`) and `SERVER_PUBLIC_URL` to your deployed backend URL.
4. Set `NODE_ENV=production` so `HttpOnly`, `Secure`, `SameSite=None` cookies work across Vercel and Render/Railway.
5. Run `npm run seed` once against production MongoDB Atlas to create the Admin, demo Manager, Store, Categories, and initial Products.
