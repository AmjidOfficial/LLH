# Legacy Leather House — implementation roadmap

Status as of 27 November 2026. Each phase lists a hard exit gate; nothing advances on
"it looks fine".

## Phase 0 — audit and decisions (done)

- Read the production audit pack; agreed build decisions: new local full-stack app,
  React + TypeScript + Node API, real pluggable try-on pipeline, the printed catalogue
  photographed and cropped into 12 real product images, no Hatchable writes.
- Exit gate: written confirmation captured; live database untouched. ✅

## Phase 1 — workspace, database, seed (done)

- npm workspaces (`apps/api`, `apps/web`), env schema (zod), SQLite with WAL + foreign
  keys, 19-table schema, 22 indexes, migrations, honest seed (12 photographed styles, 60 variants,
  6 categories, 3 zones, settings, owner).
- Exit gate: fresh clone → `npm run db:seed` → API health 200. ✅

## Phase 2 — API (done)

- Auth (scrypt, hashed session tokens), catalogue, reviews, bespoke, checkout
  (server-side pricing, stock reservation, idempotency), account/wishlist, try-on jobs,
  signed media, admin (catalogue, orders, bespoke, content, reviews, try-on, users,
  customers, audit, settings), RBAC, rate limiting, audit log.
- Exit gate: all routes exercised by automated tests with real responses. ✅ (46 tests)

## Phase 3 — storefront UI (done)

- 20 pages, brand tokens and typography, responsive layouts, honest price/availability
  states, cart, checkout, tracking, account, bespoke, studio, policies.
- Exit gate: production build passes; key pages render with live API data in a browser. ✅

## Phase 4 — admin console (done)

- 12 sections, permission-aware navigation, catalogue editor with variants/images/stock,
  order pipeline, bespoke quoting, content editor, review moderation, try-on console,
  team management, settings, audit, photo assistant (honest unavailable until a vision
  model is connected; suggests catalogue fields, never price or stock).
- Exit gate: role matrix enforced server-side and mirrored in UI; browser walkthrough. ✅

## Phase 5 — try-on worker (code complete; runtime unverified)

- FastAPI service, bearer auth, streamed size limits, image validation, adapter contract,
  commercial-licence gate, stateless privacy model, Dockerfile, pytest suite, README.
- Exit gate (open): run pytest and build the image on a machine with Python/Docker, then
  benchmark a licensed model on the rented GPU. ⏳

## Phase 6 — automated verification (done)

- Vitest + supertest suite against a disposable database; covers RBAC, catalogue
  lifecycle, checkout math/idempotency/oversell, order pipeline and revenue, review
  moderation, bespoke quoting, try-on unavailability, photo assistant unavailability and
  RBAC, settings, audit.
- Exit gate: 46/46 green, plus typecheck and production build. ✅
- Caveat: worker tests not executed here; no frontend/E2E automation yet.

## Phase 7 — documentation (in progress)

- README, project audit, feature inventory, technical debt, this roadmap. ✅
- Exit gate: every claim in the docs traceable to code or a test.

## Phase 8 — production readiness (next)

**Blockers, in order:**

1. **Postgres port** — repository layer, migrations, indexes, run the full suite against a
   real Postgres; add concurrency tests (two simultaneous checkouts on the last unit).
2. **Object storage** — S3-compatible bucket for catalogue and try-on media; keep HMAC
   links, add lifecycle rules equal to retention.
3. **Payments** — gateway with webhook verification; keep COD; only then expose
   "paid" transitions from provider events.
4. **Worker verification** — CI-run pytest + Docker build; pick and licence a model;
   GPU benchmark (latency, VRAM, failure modes); expose model/version in health.
5. **CI/CD** — GitHub Actions for typecheck, tests, builds; preview environment with a
   seeded database; migrations run on deploy with a backup step.
6. **Observability** — structured logs, error tracking, uptime checks, DB/media backup
   schedule and a restore drill.

**Exit gate:** staging deployment with real photography, a completed test order, a real
try-on job processed by the GPU worker, backups verified, and an approved migration plan
for Hatchable data.

## Phase 9 — launch and data migration (pending approval)

- Rehearse Hatchable export → mapping → import on a copy; reconcile counts and spot-check
  records; get written sign-off; schedule a maintenance window; keep a rollback snapshot.
- Post-launch: monitor errors, order flow, try-on queue, and payment reconciliation daily
  for the first fortnight; review audit logs for privilege changes.

## Suggested 30 / 60 / 90 days

- **30 days:** Postgres port complete and green; object storage; CI pipeline; Playwright
  smoke tests for checkout + admin login.
- **60 days:** payment gateway live in sandbox; real catalogue photography (which unlocks
  try-on); worker benchmarked and licensed; email notifications.
- **90 days:** staging → production launch gate; Hatchable migration rehearsal; backups,
  monitoring and on-call runbook in place.

## Deployment checklist (when the blockers above close)

- [ ] `MEDIA_SIGNING_SECRET`, `ADMIN_PASSWORD`, `TRYON_WORKER_TOKEN` rotated and stored in
      the host's secret manager; `NODE_ENV=production` (startup refuses dev-only secrets).
- [ ] Postgres reachable with TLS; migrations applied with a pre-deploy backup.
- [ ] Object storage credentials scoped to one bucket; lifecycle retention = try-on policy.
- [ ] Web build served over HTTPS with the API on a subdomain; `WEB_ORIGIN` set exactly.
- [ ] Worker reachable only from the API (private network + bearer token); no public port.
- [ ] `TRUST_PROXY` set correctly behind the platform load balancer.
- [ ] Smoke test: browse → bespoke request → staff quote → order (COD) → status pipeline →
      review moderation → try-on job with a licenced model → deletion and retention expiry.
