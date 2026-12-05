# Legacy Leather House — project audit (local build)

Date: 27 November 2026
Scope: the new local full-stack build in this repository (`llh/`). The live Hatchable
database, live storefront and live data were **not** touched, migrated or queried for
writes at any point.

## 1. What was commissioned

A premium leather storefront (20 pages), an RBAC admin console, real catalogue/inventory
management, moderated reviews, an independent self-hosted AI Virtual Try-On pipeline
(no third-party paid AI API), bespoke commissions with a status pipeline, and honest
handling of price, stock and AI results — all backed by a tested API.

## 2. Non-negotiable rules and how this build honours them

| Rule | Implementation evidence |
| --- | --- |
| No fake inventory | Seed data is `quotation_required` / `availability_to_confirm`; checkout only accepts verified prices and stock; stock is decremented atomically in a transaction (`routes/checkout.ts`), and overselling returns `409` (test: "refuses to oversell the remaining variant stock"). |
| No fake AI results | `TRYON_PROVIDER=unavailable` by default; `POST /api/tryon/jobs` returns `503` with a reason; the studio and admin console display that state (tests: "try-on engine honesty guarantees"). |
| No demo functionality presented as production | Every admin page calls the real API; empty states are explicit; no placeholder analytics (tests assert live overview numbers after real orders). |
| No third-party AI API for the core engine | The engine is a self-hosted FastAPI worker (`services/tryon-worker`); the API talks to it over an authenticated HTTP contract. |
| No exposed API keys | Keys/tokens are server env vars only; worker token compared in constant time; no secrets in frontend code. |
| No destruction of customer data | Local database only; archive/restore instead of hard delete for catalogue records; review delete is an explicit moderator action. |
| No unapproved production DB changes | No connection to Hatchable; all data lives in `apps/api/data/llh.db`. |
| No unverified product availability | Storefront shows "price on request" and "availability to confirm" for catalogue artwork; cart refuses unpriced pieces. |
| No false AI-generated product claims | Catalogue imagery is marked as illustrated style reference (`details.catalogueStyle=true`, alt text says so). |
| No broken permissions | Permission matrix in `lib/rbac.ts`; route guards; 8 RBAC tests assert 401/403/200 per role. |
| No unfinished buttons | Studio, reports, console actions all hit real endpoints; forms validate server-side with zod. |
| No fake payment success | No payment gateway is integrated; orders record `payment_status=pending` and only staff can mark `paid`. Checkout never claims success. |
| No placeholder analytics | Overview computes orders, revenue, low stock, reviews and try-on queue from SQL. |
| No unlicensed commercial models | Worker refuses to load weights without `MODEL_LICENSE_CONFIRMED=true`; no weights are shipped. |
| Passwords/security | scrypt-based hashing (`lib/password.ts`), hashed session tokens, HttpOnly cookies, helmet, origin checks on writes, rate limits, zod validation, parameterised SQL, audit log. |
| Photos private + 24h retention | Multer memory storage → `storage/tryon` (outside web root), signed `/media` URLs, `expires_at` default 24h, owner/admin deletion; stateless worker writes no files. |

## 3. Architecture

- **Web** (`apps/web`): React 19, React Router 7, hand-written CSS with brand tokens
  (espresso / dark chocolate / antique gold / warm ivory; Cormorant Garamond + DM Sans).
  Storefront routes: home, shop, men, women, product, studio, bespoke, cart, checkout,
  track, account, reviews, contact, heritage, craftsmanship, size guide, shipping &
  returns, returns, privacy, terms, 404. Console: overview, catalogue + editor, orders,
  order detail, bespoke, content, reviews, try-on, customers, team, settings, audit.
- **API** (`apps/api`): Express 5 on Node 24, `node:sqlite` (WAL, foreign keys), 19 tables,
  22 indexes, SQL migrations, seed. 68 route handlers grouped under auth, catalog,
  reviews, bespoke, checkout, account, try-on and admin.
- **Database**: `users`, `sessions`, `categories`, `products`, `product_images`,
  `product_variants`, `inventory_movements`, `shipping_zones`, `orders`, `order_items`,
  `order_events`, `wishlists`, `reviews`, `posts`, `bespoke_orders`, `tryon_jobs`,
  `settings`, `rate_limits`, `audit_logs`.
- **Worker** (`services/tryon-worker`): FastAPI 0.115, adapter contract, licence gate,
  image validation, stateless processing, non-root Docker image.

## 4. Key flows and their guarantees

1. **Checkout** — server re-reads price, stock and variant; rejects price-on-request and
   unconfirmed availability (`409` with per-item reasons); reserves stock inside a
   transaction with a conditional `UPDATE ... WHERE stock_quantity >= ?`; supports
   `Idempotency-Key` replay; totals computed server-side (PKR, zone shipping, free-over
   threshold).
2. **Order operations** — enforced status pipeline
   (placed → confirmed → production → QC → dispatched → delivered, with cancellation);
   cancellation restocks variants/products and writes inventory movements; all changes
   audited.
3. **Bespoke** — request with measurements and optional design image; tracked by
   reference + phone; staff progress it through requested → review → quotation →
   approved → production → QC → dispatched → delivered.
4. **Reviews** — submitted as `pending`; only `approved` reviews appear on the product
   page; consent required; moderation and deletion audited.
5. **Try-on** — availability check → consent → rate limit → product must have a real
   photographed garment → portrait validation → private storage → queued job → worker
   processes → signed result URL → automatic expiry. Any missing stage fails honestly.

## 5. Verification performed

- `npm test` (API, throwaway DB): **41/41 passing** — storefront stats, auth and origin
  guard, RBAC per role, product lifecycle (create, price, stock, archive/restore),
  checkout pricing/reservation/idempotency/oversell, tracking, order pipeline, revenue,
  review moderation, bespoke commission and quoting, try-on unavailable state, settings
  validation/persistence, audit trail, staff listing.
- `npm run build` — API and web type-check and build cleanly (web ~484 kB JS before gzip).
- Browser session against the running app: home, men, product detail, studio, bespoke,
  cart, contact and the whole admin console (login gate, overview, catalogue, editor,
  orders, content editor, reviews, try-on, team, settings incl. the real WhatsApp number,
  audit). No console errors observed. Screenshots were unavailable because the in-app
  browser had no visible surface; verification was DOM/structural.

## 6. Known deviations from the brief

- **Database**: SQLite rather than Postgres. The schema is relational and migration-based,
  but the SQL is SQLite-flavoured; a Postgres port is outstanding (see TECHNICAL_DEBT).
- **Payments**: no gateway integration (COD + bank-transfer placeholders only, bank
  transfer disabled by default). No payment is ever simulated as successful.
- **Try-on**: pipeline is complete but ships no model; the worker's own pytest suite and
  Docker build were **not executed** on this machine (no Python or Docker available).
  This is stated rather than claimed as verified.
- **Deployment**: no CI pipeline or production deployment was created. Vercel is suitable
  for the static web build; the API requires a persistent runtime/disk or the Postgres
  port first. No Hatchable changes were proposed or applied.

## 7. Data safety statement

All development data is local and reproducible via `npm run db:seed`. The production
Hatchable database remains untouched. Any future migration must be rehearsed against a
copy, reviewed, and approved before it runs against live data.
