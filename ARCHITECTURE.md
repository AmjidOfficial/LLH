# Legacy Leather House 360 — Architecture

Date: 2026-12-03
Status: **SUPERSEDED by `FIREBASE_ARCHITECTURE.md`** (Firebase-only directive, 2026-12-03). Retained for history only; the Cloud Run/Cloud SQL topology below is no longer the target. Where this file and `FIREBASE_ARCHITECTURE.md` disagree, the Firebase document wins.
Companion documents: `PROJECT_AUDIT.md`, `FIREBASE_ARCHITECTURE.md`, `DATABASE_SCHEMA.md`,
`IMPLEMENTATION_PLAN.md`, `SECURITY_PLAN.md`, `MIGRATION_PLAN.md`.

---

## 1. Principles

1. **One source of truth.** Products, SKUs, variants, stock, prices, customers, orders, payments,
   purchases, production and accounting live in one PostgreSQL database. No module keeps its own copy.
2. **Server-side truth.** Prices, stock, permissions, totals and workflow transitions are computed and
   enforced by the API; the UI never decides business outcomes.
3. **Immutable history.** Stock and accounting ledgers are append-only. Corrections are reversals,
   never edits. Invoices keep their original prices, currency and FX rate.
4. **Honesty.** No fake payments, no placeholder stock, no simulated success, no hidden fallbacks.
5. **Phase gates.** A module ships only with migrations, server enforcement, automated tests and its
   acceptance workflow proven end to end.

---

## 2. System topology (target)

```
                          ┌────────────────────────────────────────────┐
                          │            PostgreSQL 16 (primary)         │
                          │  org · catalogue · pricing · stock ledgers │
                          │  sales · purchases · mfg · accounting      │
                          └──────────────▲─────────────────────────────┘
                                         │ pg (pooled, TLS)
        ┌────────────────────────────────┴────────────────────────────────┐
        │                     LLH API (Node/Express, versioned)            │
        │  auth · RBAC · catalogue · pricing · inventory · POS · orders    │
        │  purchases · manufacturing · accounting · reports · notifications│
        └───▲──────────────▲──────────────▲─────────────▲──────────────────┘
            │              │              │             │
   ┌────────┴───┐  ┌───────┴────┐  ┌──────┴─────┐  ┌────┴─────────┐
   │ Storefront │  │ Admin/ERP  │  │  POS app   │  │ Mobile apps  │
   │ React (PWA)│  │ React      │  │ (PWA/tablet│  │ Android/iOS  │
   │ Firebase   │  │ Firebase   │  │ Firebase)  │  │ (shared API) │
   └────────────┘  └────────────┘  └────────────┘  └──────────────┘
            │
   ┌────────┴───────────────────────────────────────────────┐
   │ Object storage (product media, private photos, export) │
   │ + signed URLs · retention policies                     │
   └────────────────────────────────────────────────────────┘
```

### Runtime choices

| Concern | Current | Target |
|---|---|---|
| Web | Firebase Hosting (static) | Firebase Hosting (static) for storefront; admin/POS same SPA |
| API | Local Express (`tsx watch`) | Same code on Cloud Run (Node 22) or Docker VPS behind TLS |
| DB | SQLite file | Managed PostgreSQL 16 (Cloud SQL / managed VPS) |
| Files | Local `storage/` | Object storage (GCS/S3-compatible) with signed URLs |
| Auth | Firebase (email/password) + legacy scrypt path | Firebase (email/password + TOTP MFA); single path |
| Sessions | Hashed DB tokens, HttpOnly cookie | Same, with rotation, per-account throttling |
| Jobs | In-process timers (queue sweep, expiry) | Same initially; external worker/queue when POS sync lands |

> Decision pending: Cloud Run + Cloud SQL vs single Docker VPS. The API code is identical either way;
> only deployment manifests differ (`Dockerfile.api` exists).

---

## 3. Monorepo layout (target)

```
llh/
  apps/
    api/                 Express + pg; migrations; tests
      src/
        routes/          thin HTTP layer (v1)
        services/        business logic (pricing, stock, sales, accounting, mfg)
        db/              pg helpers, migrations runner
        lib/             auth, rbac, audit, ids, errors
      migrations/        numbered SQL, forward-only
    web/                 React SPA (storefront + admin + POS routes)
  services/
    tryon-worker/        hidden; not part of Phase 1–7 delivery
  packages/              (optional) shared TS types once POS lands
  docs/
```

Business logic moves from route handlers into `services/` modules so POS, storefront and mobile share
exactly the same code paths. Route handlers remain thin: validate → authorise → call service → respond.

---

## 4. API design

### Versioning

- Public surface moves to `/api/v1/...`. Existing `/api/...` remains during migration, then redirects.
- Admin surface: `/api/v1/admin/...`, same RBAC middleware.
- Breaking changes require a new version; additive changes are free.

### Request/response rules

- JSON only, zod-validated input, uniform error envelope `{ error: { code, message, details } }`.
- Pagination: `?cursor=` for ledgers/feeds, `?page=&pageSize=` for tables; hard caps.
- Idempotency: `Idempotency-Key` header required for sales, payments, receiving, production outputs.
  The key is stored with a request fingerprint; replays return the original result.
- All monetary amounts serialised as strings (`"12500.00"`) with currency code — never JS floats.

### Service boundaries

| Service | Owns |
|---|---|
| `pricing` | price resolution by product/variant/customer tier/channel/location/currency/promo/tax; override approval |
| `inventory` | stock movements, balances, reservations, transfers, counts; oversell guards |
| `sales` | quotations, orders, invoices, payments allocation, returns, refunds |
| `purchases` | suppliers, POs, GRNs, supplier invoices, payments |
| `manufacturing` | BOMs, production orders, material issue/consumption, stages, costing |
| `accounting` | chart of accounts, journals, posting rules, periods, reconciliation |
| `customers` | LLH-CUS sequence, dedupe, addresses, measurements, consents |
| `reports` | read-only SQL views over posted transactions |

### Transaction boundaries

Every sale, receiving, transfer, production completion and posting runs in a single database
transaction with `SERIALIZABLE`-compatible patterns: row locks on stock balances, balanced journal
check before commit, idempotency insert as the first statement.

---

## 5. Identity, roles and permissions

- **Identity**: Firebase Authentication. API verifies ID tokens and links `firebase_uid`.
- **Sessions**: opaque random token, SHA-256 at rest, HttpOnly/SameSite cookie, idle + absolute expiry,
  rotation on privilege change, revoke-all on password reset.
- **Roles** (brief §5): `super_admin`, `owner`, `general_manager`, `store_manager`, `cashier`,
  `accountant`, `inventory_manager`, `warehouse_manager`, `factory_manager`, `sales_staff`,
  `production_staff`, `customer`.
- **Permission engine**: permissions are rows (`resource.action`), assigned to roles via
  `role_permissions`, with action scope (view/create/edit/delete/approve/cancel/refund/discount/
  export/financial/location). Server checks on **every** route; UI mirrors for ergonomics only.
- **Location scope**: `user_locations` restricts store managers/cashiers to authorised branches;
  every transactional row carries `location_id`.
- **MFA**: TOTP enforced for super_admin/owner/general_manager/accountant.

---

## 6. Storefront

- Same SPA, prescriptive brand system (obsidian, espresso, warm gold, Cormorant Garamond + DM Sans).
- Data via `/api/v1` only; no price or stock literals in components.
- Availability derived from real balances: available = on-hand − reserved − damaged; "quotation
  required" where price unverified.
- Multi-currency display using the customer's selected currency; checkout stores both original and
  base-currency amounts.
- Guest browsing always; guest checkout configurable.
- PWA for installability; native apps consume the same API in Phase 7.

---

## 7. Admin / ERP console

- Permission-driven sidebar (31 sections in brief §22); sections appear only when permitted.
- Consistent table pattern: filters, date ranges, search, bulk actions, exports, status chips.
- Detail pages for orders/purchases/production with status history, payments, documents and audit.
- Every action produces an audit entry with actor, before/after where sensitive.

---

## 8. POS architecture

- Dedicated full-screen route (`/pos`) optimised for touch: barcode/SKU search, variant picker,
  cart, split payments, hold/resume, shift open/close.
- Cashier shift binds staff + location + opening cash; closing reconciles counted vs expected.
- **Offline mode (Phase 3 of plan)**: service worker + IndexedDB cache of product/pricing snapshots;
  transactions carry device-issued UUID + idempotency key; queued sync replays in order; conflicts
  surface explicitly and never overwrite newer stock or financial records silently.
- Receipts: print + digital + WhatsApp link; never claim payment success before recorded receipt of
  funds or manual verification.

---

## 9. Reporting

- Reports are SQL views/functions over posted data, never recalculated from caches.
- Unified dashboard: sales today/month, purchases, gross/net profit, expenses, cash/bank, AR/AP,
  stock valuation, low stock, pending orders, production status.
- Date/location filters; CSV/PDF export; permission-aware (financial reports need financial access).

---

## 10. Notifications and integrations

- Transactional email (order paid, shipped, quote ready) and WhatsApp deep links.
- Payment provider layer: interface with adapters; COD/bank/manual verification first; gateways added
  only with verified callbacks and signature checks.
- Webhooks (future) signed and idempotent.

---

## 11. Deployment and operations

- Environments: local dev → staging (non-production data) → production.
- CI (once Git remote chosen): typecheck, lint, API tests, build, migration dry-run.
- Migrations: forward-only, numbered, reviewed; no destructive drops without archive + approval.
- Backups: nightly full + WAL archiving (or managed equivalent), 30-day retention, monthly restore
  drill recorded in `PROJECT_STATUS.md`.
- Observability: structured request logs, error tracking, slow-query log, uptime check on `/health`.

---

## 12. Try-On Studio policy

Per brief §3: hidden **and inactive** from public and admin navigation. No routes exist; `/studio`
renders 404. Worker code and data tables remain for future activation. Nothing is deleted.

---

## 13. What does NOT change

The brand system, storefront UX, existing catalogue imagery, Firebase project, hosting project, the
test harness, honest catalogue states, and the principle that only verified data is shown to customers.
