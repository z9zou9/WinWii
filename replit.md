# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Project: EarnWave - CPA Rewards Platform

A full-featured CPA rewards platform (similar to Freecash.com) where users complete offers (apps, games, surveys) to earn money. Users can withdraw earnings via PayPal or Crypto (USDT TRC20/BEP20).

### Key Features
- Landing page with hero, features, and CTA
- User dashboard with balance overview and recent activity
- Offerwall with categories (games, surveys, apps, finance) and click tracking
- Activity history (clicks + conversions)
- Withdrawals (PayPal, Crypto USDT) with $5 minimum
- Notifications system
- User profile management
- Admin panel: analytics charts, offer CRUD, withdrawal approvals, fraud monitoring
- CPA postback support: `GET /api/track/postback?click_id=<id>&status=completed`
- Anti-fraud: device fingerprint collision detection, private IP detection, risk scoring

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (ESM bundle)
- **Frontend**: React + Vite + Tailwind CSS + shadcn/ui
- **Auth**: Replit OIDC (via `@workspace/replit-auth-web`)
- **Charts**: Recharts
- **Routing**: Wouter

## Structure

```text
artifacts-monorepo/
├── artifacts/              # Deployable applications
│   ├── api-server/         # Express API server
│   └── cpa-platform/       # React frontend (EarnWave)
├── lib/                    # Shared libraries
│   ├── api-spec/           # OpenAPI spec + Orval codegen config
│   ├── api-client-react/   # Generated React Query hooks
│   ├── api-zod/            # Generated Zod schemas from OpenAPI
│   ├── db/                 # Drizzle ORM schema + DB connection
│   └── replit-auth-web/    # useAuth hook for Replit OIDC
├── scripts/                # Utility scripts
├── pnpm-workspace.yaml     # pnpm workspace config
├── tsconfig.base.json      # Shared TS options
├── tsconfig.json           # Root TS project references
└── package.json            # Root package with hoisted devDeps
```

## TypeScript & Composite Projects

Every package extends `tsconfig.base.json` which sets `composite: true`. The root `tsconfig.json` lists all packages as project references. This means:

- **Always typecheck from the root** — run `pnpm run typecheck` (which runs `tsc --build --emitDeclarationOnly`). This builds the full dependency graph so that cross-package imports resolve correctly. Running `tsc` inside a single package will fail if its dependencies haven't been built yet.
- **`emitDeclarationOnly`** — we only emit `.d.ts` files during typecheck; actual JS bundling is handled by esbuild/tsx/vite...etc, not `tsc`.
- **Project references** — when package A depends on package B, A's `tsconfig.json` must list B in its `references` array. `tsc --build` uses this to determine build order and skip up-to-date packages.

## Root Scripts

- `pnpm run build` — runs `typecheck` first, then recursively runs `build` in all packages that define it
- `pnpm run typecheck` — runs `tsc --build --emitDeclarationOnly` using project references

## Packages

### `artifacts/api-server` (`@workspace/api-server`)

Express 5 API server. Routes live in `src/routes/` and use `@workspace/api-zod` for request and response validation and `@workspace/db` for persistence.

- Entry: `src/index.ts` — reads `PORT`, starts Express
- App setup: `src/app.ts` — mounts CORS, JSON/urlencoded parsing, cookieParser, authMiddleware, routes at `/api`
- Auth: `src/lib/auth.ts` + `src/middlewares/authMiddleware.ts` — Replit OIDC session management (Redis-style in-memory sessions)
- Routes:
  - `GET /api/auth/user` — current user session
  - `GET /api/login` — start OIDC login flow
  - `GET /api/callback` — OIDC callback
  - `GET /api/logout` — end session
  - `GET /api/offers` — list active offers (public)
  - `POST /api/offers/:id/click` — track click, returns tracking URL (auth required)
  - `GET /api/track/postback` — CPA postback, awards balance (public)
  - `GET /api/users/me/balance` — user balance (auth required)
  - `GET /api/users/me/activity` — user activity history (auth required)
  - `GET /api/users/me/profile` — user profile (auth required)
  - `PUT /api/users/me/profile` — update profile (auth required)
  - `GET /api/withdrawals` — list user withdrawals (auth required)
  - `POST /api/withdrawals` — create withdrawal request (auth required, min $5)
  - `GET /api/notifications` — list user notifications (auth required)
  - `POST /api/notifications/:id/read` — mark notification read (auth required)
  - `POST /api/notifications/read-all` — mark all read (auth required)
  - `GET /api/admin/stats` — platform stats (admin required)
  - `GET /api/admin/analytics` — revenue/user analytics chart data (admin required)
  - `GET /api/admin/offers` — list all offers for admin (admin required)
  - `POST /api/admin/offers` — create offer (admin required)
  - `DELETE /api/admin/offers/:id` — delete offer (admin required)
  - `GET /api/admin/withdrawals` — list all withdrawals (admin required)
  - `PUT /api/admin/withdrawals/:id` — update withdrawal status (admin required)
  - `GET /api/admin/fraud` — list fraud events (admin required)

### `artifacts/cpa-platform` (`@workspace/cpa-platform`)

React + Vite frontend. Dark premium design with emerald green (#10b981) primary color.

Pages:
- `/` — Landing page (public, redirects to /dashboard if logged in)
- `/dashboard` — User dashboard with balance + recent offers
- `/offers` — Offerwall with category filters
- `/activity` — Click and conversion history
- `/withdrawals` — Withdrawal request form + history
- `/profile` — User profile editor
- `/notifications` — Notification inbox
- `/admin` — Admin dashboard with analytics charts
- `/admin/offers` — Offer CRUD management
- `/admin/withdrawals` — Withdrawal approval queue

Auth is via Replit OIDC. The `AppLayout` component automatically redirects to login if unauthenticated.

### `lib/db` (`@workspace/db`)

Database layer using Drizzle ORM with PostgreSQL. 

Schema tables:
- `users` — auth users (id, email, firstName, lastName, profileImageUrl)
- `sessions` — OIDC sessions (id, data JSON, expiresAt)
- `user_profiles` — balance, pendingBalance, totalEarned, totalWithdrawn, isAdmin, riskScore
- `offers` — CPA offers (title, description, category, payout, offerUrl, difficulty)
- `offer_clicks` — click tracking (clickId, userId, offerId, ipAddress, userAgent)
- `conversions` — completed conversions (clickId, amount, status, postbackData)
- `withdrawals` — withdrawal requests (method: paypal/crypto_usdt_trc20/crypto_usdt_bep20)
- `notifications` — user notifications (title, message, type, isRead)
- `fraud_events` — fraud detection events (type, severity, details, resolved)
- `admin_logs` — admin action audit log

### `lib/api-spec` (`@workspace/api-spec`)

Owns the OpenAPI 3.1 spec (`openapi.yaml`) and the Orval config (`orval.config.ts`). Running codegen produces output into two sibling packages:

1. `lib/api-client-react/src/generated/` — React Query hooks + fetch client
2. `lib/api-zod/src/generated/` — Zod schemas

Run codegen: `pnpm --filter @workspace/api-spec run codegen`

### `lib/api-zod` (`@workspace/api-zod`)

Generated Zod schemas from the OpenAPI spec. Used by `api-server` for response validation.

### `lib/api-client-react` (`@workspace/api-client-react`)

Generated React Query hooks and fetch client from the OpenAPI spec.

### `lib/replit-auth-web` (`@workspace/replit-auth-web`)

React hook for Replit OIDC auth. Exports `useAuth()` which provides `{ user, isLoading, isAuthenticated, login, logout }`. Calls `GET /api/auth/user` internally.

### `scripts` (`@workspace/scripts`)

Utility scripts package.

## Database

Production migrations are handled by Replit when publishing. In development, use:
```
pnpm --filter @workspace/db run push
```

Fallback if push fails:
```
pnpm --filter @workspace/db run push-force
```

## Making an Admin

To make a user an admin, update their `user_profiles` record:
```sql
UPDATE user_profiles SET is_admin = true WHERE user_id = '<user-id>';
```

## CPA Postback URL

The postback URL for CPA network integration:
```
GET /api/track/postback?click_id={CLICK_ID}&status=completed
```
This awards the offer payout to the user's balance and creates a conversion record.
