# GreenBasket — Server (Backend API)

**Project Name:** GreenBasket — Smart Grocery Marketplace & Delivery System  
**Live API URL:** _Pending Phase 9 Render/Railway Deployment_  
**Frontend Repository:** `../client`

## Purpose
RESTful Express.js + TypeScript + MongoDB Native Driver backend powering authentication, role-based access control, store-scoped inventory management, multi-store order splitting, SSLCommerz payment verification, MongoDB aggregation analytics, Cloudinary image uploads, and Google Gemini AI grocery assistance.

## Key Features
- `/api/v1` modular REST API with Zod request validation and centralized error handling.
- Custom JWT (HttpOnly cookies) + Google OAuth + Role-Based Authorization (`ADMIN`, `MANAGER`, `CUSTOMER`).
- Strict store ownership enforcement for Store Managers.
- Multi-store cart checkout with atomic/compensating stock validation.
- Server-verified SSLCommerz payment callbacks (`/success`, `/fail`, `/cancel`, `/ipn`) + Cash on Delivery.
- MongoDB aggregation pipelines for Customer, Manager, and Admin dashboard analytics.
- Server-side Google Gemini API integration grounded in live MongoDB product catalog.

## Key npm Packages Used
- `express`, `mongodb`, `typescript`, `dotenv`, `zod`
- `jsonwebtoken`, `bcryptjs`, `google-auth-library`, `cookie-parser`
- `helmet`, `cors`, `express-rate-limit`
- `cloudinary`, `multer`, `@google/genai`

## Environment Variables (`.env`)
Copy `.env.example` to `.env` and configure all MongoDB, JWT, Google OAuth, SSLCommerz, Cloudinary, Gemini, and seed variables. Never commit `.env`.

## Development Commands
```bash
npm install
npm run dev
npm run typecheck
npm run build
```
