# HTOO Property Portal — API (`property-portal-api`)

Backend REST API for the **HTOO Property Portal** (buying, selling, and renting properties in Yangon and Mandalay).

---

## Prerequisites

- **Node.js** 22+
- **npm** 10+

---

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Update `JWT_SECRET` and `ADMIN_PASSWORD` in `.env` before deploying to production.

3. **Set up the database and seed sample data:**
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
   This creates the local SQLite database (`dev.db`), seeds all Yangon (33) and Mandalay (8) townships, creates demo accounts, and generates 30 sample listings with placeholder images in `./uploads`.

4. **Start the server:**
   ```bash
   npm run dev
   ```
   The API will be available at `http://localhost:4000` (health check at `GET /health`, endpoints under `/api/v1`).

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | `file:./dev.db` | SQLite database connection path |
| `JWT_SECRET` | — | Secret key used to sign JWT auth tokens |
| `PORT` | `4000` | HTTP server port |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated list of allowed frontend origins |
| `UPLOAD_DIR` | `./uploads` | Directory where uploaded listing images are stored |
| `ADMIN_EMAIL` | `admin@portal.local` | Seeded admin account email |
| `ADMIN_PASSWORD` | `admin12345` | Seeded admin account password |

---

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start development server with hot reload |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled production server |
| `npm test` | Run the integration test suite |
| `npm run db:migrate` | Apply Prisma database migrations |
| `npm run db:seed` | Seed townships, demo accounts, and sample listings |
| `npm run db:reset` | Reset and re-migrate the database |

---

## Demo Accounts

After running `npm run db:seed`, you can sign in with:

| Role | Email | Password |
|---|---|---|
| **Admin** | `admin@portal.local` | `admin12345` |
| **Verified Agent** | `agent@portal.local` | `password123` |
| **Regular User** | `user@portal.local` | `password123` |

---

## API Overview

Base URL: `http://localhost:4000/api/v1`

- **Auth:** `POST /auth/register`, `POST /auth/login`, `GET /auth/me`
- **Profile & Users:** `PATCH /me`, `POST /me/agent-verification`, `GET /me/listings`, `GET /users/:id`
- **Locations:** `GET /cities`
- **Listings:** `GET /listings`, `GET /listings/:id`, `POST /listings`, `PATCH /listings/:id`, `DELETE /listings/:id`, `POST /listings/:id/status`, `POST /listings/:id/renew`, `POST /listings/:id/report`
- **Listing Images:** `POST /listings/:id/images`, `DELETE /listings/:id/images/:imageId`, `PATCH /listings/:id/images/order`
- **Admin:** `GET /admin/listings`, `POST /admin/listings/:id/approve`, `POST /admin/listings/:id/reject`, `GET /admin/agent-requests`, `POST /admin/agent-requests/:userId/approve`, `POST /admin/agent-requests/:userId/reject`, `GET /admin/reports`, `POST /admin/reports/:id/resolve`, `GET /admin/stats`
- **Static & Health:** `GET /uploads/*`, `GET /health`
