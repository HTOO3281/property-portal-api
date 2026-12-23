# Property Portal API

Backend REST API for the Myanmar Property Portal (Yangon & Mandalay), built with Node.js 22, Express 5, TypeScript, Prisma 7, SQLite, Zod, Sharp, and Vitest.

## Prerequisites

- Node.js 22+
- npm 10+

## Setup

1. Copy environment variables (if `.env` does not exist):
   ```bash
   cp .env.example .env
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run database migrations and seed data:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```

## Scripts

- `npm run dev` — Start development server with hot reload (`tsx watch src/index.ts`)
- `npm run build` — Compile TypeScript to `dist/` (`tsc`)
- `npm start` — Run compiled production server (`node dist/index.js`)
- `npm test` — Run Vitest + Supertest integration tests (`vitest run`)
- `npm run db:migrate` — Run Prisma migrations
- `npm run db:seed` — Seed cities, townships, demo accounts, and 30 sample listings
- `npm run db:reset` — Reset and re-migrate database

## Demo Credentials

- **Admin:** `admin@portal.local` / `admin12345`
- **Verified Agent:** `agent@portal.local` / `password123`
- **Regular User:** `user@portal.local` / `password123`

## Key Endpoints

Base URL: `http://localhost:4000/api/v1`

- `GET /health` — Health check
- `POST /auth/register`, `POST /auth/login`, `GET /auth/me`
- `PATCH /me`, `POST /me/agent-verification`, `GET /me/listings`, `GET /users/:id`
- `GET /cities` — Yangon (33 townships) & Mandalay (8 townships)
- `GET /listings`, `GET /listings/:id`, `POST /listings`, `PATCH /listings/:id`, `DELETE /listings/:id`
- `POST /listings/:id/status`, `POST /listings/:id/renew`, `POST /listings/:id/report`
- `POST /listings/:id/images`, `DELETE /listings/:id/images/:imageId`, `PATCH /listings/:id/images/order`
- `GET /admin/listings`, `POST /admin/listings/:id/approve`, `POST /admin/listings/:id/reject`
- `GET /admin/agent-requests`, `POST /admin/agent-requests/:userId/approve`, `POST /admin/agent-requests/:userId/reject`
- `GET /admin/reports`, `POST /admin/reports/:id/resolve`, `GET /admin/stats`
- `GET /uploads/*` — Static uploaded images
