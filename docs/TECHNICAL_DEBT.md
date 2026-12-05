# Legacy Leather House — technical debt and open risks

Ordered by what would hurt most in production. Nothing here is hidden behind a
placeholder in the UI — the app either does the thing, refuses honestly, or the gap is
listed below.

## P0 — must be resolved before any public launch

### 1. SQLite is the only persistence layer
- **Where:** `apps/api/src/db/index.ts`, `apps/api/migrations/*.sql`.
- **Impact:** single-node only; no managed backups, failover or horizontal scaling.
  `node:sqlite` is still young in Node; the SQL (e.g. `COLLATE NOCASE`, `ON CONFLICT`
  usage, TEXT timestamps) is SQLite-flavoured, so a Postgres port is real work, not a
  connection-string swap.
- **Remediation:** introduce a repository layer or Drizzle/Kysely schema, author Postgres
  migrations, run the full 41-test suite plus concurrency tests against Postgres, rehearse
  any Hatchable data import on a copy, get written approval before touching live data.

### 2. No payment gateway; manual payment status
- **Where:** `apps/api/src/routes/checkout.ts`, admin `orders/:id/payment`.
- **Impact:** COD/bank-transfer orders depend on staff marking payments. No reconciliation,
  receipts, refunds or fraud controls. Bank transfer is disabled by default (honest, but
  it means one usable method).
- **Remediation:** integrate a Pakistan-capable gateway (e.g. PayFast/Stripe) with webhook
  verification and idempotent settlement; add receipts and a payment audit trail; keep
  COD reconciliation reports.

### 3. Media on local disk
- **Where:** `apps/api/src/lib/storage.ts`, `lib/media.ts` (HMAC-signed `/media` URLs).
- **Impact:** photos break when the API moves hosts or scales horizontally; no CDN; large
  originals served as uploaded; signed links expire (10–30 min) and pages must refetch.
- **Remediation:** S3-compatible object storage with server-side encryption, signed URLs
  issued per request, lifecycle rules that mirror try-on retention, image resizing on
  upload.

### 4. Try-on worker is unverified on this machine
- **Where:** `services/tryon-worker/`.
- **Impact:** its pytest suite and Docker build were written but **not executed** here
  (no Python or Docker available). No model is selected, so real latency, VRAM needs and
  output quality are unknown. The API queue is a 5-second poller with a 180 s timeout and
  no GPU concurrency control.
- **Remediation:** run the worker tests and image build in CI; benchmark 2–3 commercially
  licensed models on the rented GPU; add a proper job runner (concurrency 1 per GPU, hard
  timeouts, cancellation), warm-up, and a model/version field on jobs.

## P1 — important for operations

### 5. No CI, no frontend tests
- API tests exist and pass (41), but there is no pipeline that runs them on push, and the
  React app has no unit/component/E2E tests. The suite is a single sequential file
  (`singleFork`) because all tests share one SQLite file.
- **Remediation:** GitHub Actions: typecheck, API tests, web build; add Playwright smoke
  tests for storefront checkout and admin RBAC using a seeded database.

### 6. Notifications are absent
- No transactional email/SMS for order confirmation, status changes, review decisions or
  bespoke quotes. Customers must poll `/track`.
- **Remediation:** email provider with templated, retryable outbox; optional WhatsApp
  Business API later. Never log PII into third parties without consent.

### 7. Web bundle ships as one chunk
- `apps/web` builds to ~484 kB JS (pre-gzip) in one file; fonts and CSS are separate.
- **Remediation:** route-level `React.lazy` for admin and content pages, visual regression
  snapshots, font subsetting.

### 8. Idempotency keys are global
- `orders.idempotency_key` is unique across all customers; a collision between customers
  would replay someone else's order payload (currently returned only to the holder of the
  key, but still worth scoping).
- **Remediation:** scope keys by session/customer or hash with the request fingerprint;
  expire old keys.

### 9. Optimistic concurrency is missing in admin forms
- Two staff editing the same product/order last-write-wins. Stock numbers are protected by
  transactions, but descriptive fields are not.
- **Remediation:** include `updated_at` in PATCH requests and reject stale writes with 409.

### 10. Search, pagination and reporting are basic
- Storefront search is `LIKE` over title/description/SKU; admin lists cap at 200 rows; no
  exports, date filters or sales reports beyond the overview.
- **Remediation:** SQLite FTS5 (or Postgres `tsvector`), cursor pagination, CSV exports,
  revenue by period and by style.

## P2 — hardening and polish

- **Sessions:** fixed 7-day TTL, no rotation, no device list, no "sign out everywhere";
  CSRF relies on SameSite=Lax plus the origin allow-list rather than tokens.
- **Audit log:** stores JSON in TEXT, no tamper-evidence/retention policy, UI shows raw
  JSON without export.
- **Uploads:** format/size validation only (no dimensions policy for catalogue images), no
  AV scan, no EXIF stripping (privacy).
- **Rate limiting:** DB-backed and correct per node, but the sweep runs opportunistically
  every 10 minutes; no per-account (only per-IP/email) quotas for reviews beyond 5/day.
- **Accessibility:** no formal WCAG audit; focus states and contrast exist but need a pass
  with a screen reader and keyboard-only testing.
- **Localisation:** copy is English-only; currency is PKR integers; settings expose a
  currency label without multi-currency conversion.
- **Seeded catalogue:** all imagery is illustrated style reference. Try-on stays disabled
  for these pieces until real garment photos are uploaded — intentional, but it means the
  studio has no usable garments until photography exists.
- **Deployment:** no `vercel.json`, API Dockerfile or IaC. The API needs a persistent
  runtime/disk; Vercel is only appropriate for the static web build until the Postgres and
  object-storage work lands.
- **Backups/DR:** none defined for SQLite or media; no documented restore drill.
- **Monitoring:** only console logs; no structured logging, metrics, error tracker or
  uptime checks.

## Explicit non-goals for this build

- No third-party AI API was added to the core try-on path, and no model weights are
  shipped, so "AI quality" cannot be claimed yet.
- No production payment success is ever simulated.
- No live Hatchable data was read for writes or migrated.
