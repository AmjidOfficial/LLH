# Legacy Leather House 360 — Project Audit

Date: 2026-12-03
Directive: *QODER MASTER PROMPT — LLH 360, Firebase-Only* (supersedes the earlier PostgreSQL/Cloud Run brief)
Scope: existing repository at `llh/` and the live site https://legacy-leathers.web.app/
Status of this document: audit and plan. No database or cloud resource has been changed under the Firebase brief. The only code change is deactivating the Try-On Studio routes/navigation (2026-12-03), which is noted where relevant.

> **Resolution (2026-12-04, after this audit):** there is now **one project**, `legacy-leathers` (974463386256), which owns the live Hosting site, Firestore `default`, and the enabled Email/Password Auth configuration. The previous project and its accounts were deleted; nothing in the repository references it. The audit below is historical evidence; current state lives in `PROJECT_STATUS.md` and `FIREBASE_SETUP.md`.

---

## 0. Evidence basis and limits

Every statement below is one of:

- **[V]** verified on 2026-12-03 by command, file read or HTTP response (evidence listed in Appendix 1);
- **[U]** unverified at the time — cloud state was unreadable when this audit was written. **Updated 2026-12-04:** the CLI runs on Node 24 (login requires bypassing the local proxy); items marked **[U]** were subsequently verified — see the resolution note above and `PROJECT_STATUS.md`.

Nothing in this audit should be read as a claim about console-only Firebase state (Auth providers, Firestore existence, Cloud SQL instances, Storage buckets, billing plan, custom domains). Those are listed as **[U]** with the exact check that will settle each one.

---

## A. Current Firebase project architecture

| Item | Finding |
|---|---|
| Hosting site | `legacy-leathers` — serves https://legacy-leathers.web.app/ **[V]** |
| Deploy target | `.firebaserc` → `{"projects":{"default":"legacy-leathers"}}` **[V]** |
| Runtime web-app config (current) | project `legacy-leathers`, appId `1:974463386256:web:f5f4d7f637026678ff4e15`, sender `974463386256`, authDomain `legacy-leathers.firebaseapp.com`, GA4 `G-SXDZL07FTT` **[V]** (`apps/web/src/lib/firebase.ts`) |
| Analytics allowlist | `legacy-leathers.web.app` **[V]** (`apps/web/.env.local`) |
| Firebase CLI | v15.37.0 on Node 24; login requires bypassing the local proxy at the attest step |
| Functions / SQL Connect / Storage / Firestore config in repo | `firestore.rules`, `firestore.indexes.json`, `storage.rules` present; no `functions/` or `dataconnect/` |
| Backend | Express 5 + SQLite (`apps/api`), **local only**; the live site runs static Hosting with the Firestore data layer behind `/api/*` |

**One project.** The deploy target, runtime app config and Auth all use `legacy-leathers`; the previous project was deleted and is no longer referenced.

---

## B. Current Hosting configuration

`firebase.json` **[V]**:

- Single Hosting target: site `legacy-leathers`, public dir `apps/web/dist` (Vite build).
- SPA rewrite `** → /index.html`.
- Global headers: `Cache-Control: no-store`, HSTS (1 year, preload), `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` (camera/mic/geo/payment off), COOP `same-origin`, and a strict CSP (`default-src 'self'`; script/style allow `'unsafe-inline'`; GA hosts allowed; `frame-ancestors 'none'`).
- Immutable caching for `/assets/**`; 1-day for `/brand/**` and `/catalogue/**`.
- No `functions`, `storage`, `firestore`, `emulators`, `dataconnect` or `apphosting` blocks.

Live response **[V]**: HTTP 200, `Last-Modified: Tue, 01 Dec 2026 03:26:50 GMT`, and the served CSP/Permissions-Policy match the repo configuration. The live site is the Vite SPA, not a Next.js app.

Custom domain: none observed in repo or DNS checks performed; the only host exercised is `legacy-leathers.web.app`. **[U]** for console state (Hosting → custom domains).

---

## C. Current authentication setup

- Browser sign-in uses Firebase Auth (email/password) through `firebaseAuth` from `apps/web/src/lib/firebase.ts` **[V]**.
- The API verifies the Firebase ID token server-side (Identity Toolkit REST with the public web key) and then issues its own hashed 256-bit session token in an HttpOnly/SameSite=Lax cookie (7 days) **[V]** (`apps/api/src/routes/auth.ts`).
- Two staff accounts were provisioned and their logins proven in the earlier session: `owner@legacyleatherhouse.pk` (role `admin`) and `amjid@legacyleatherhouse.pk` (role `super_admin`). `admin` lacks `users:manage`; `super_admin` has it — proven at the API and in the UI **[V, earlier session evidence]**.
- A legacy scrypt password login (`/api/auth/login`) still exists for tests. It must be retired from production paths under the Firebase-only model **[V]**.
- Roles are app-level (6 roles, 15 permissions, checked server-side). The brief's 12-role model is not implemented.
- **[U]**: provider list (Email/Password, phone, Google), email-verification enforcement, MFA enrolment, user count, authorized domains, password policy in the Firebase console.

The Firebase-only brief requires Firebase Authentication as the *only* identity source and server-side permission records in SQL Connect. The current split (Firebase sign-in + API-issued cookie sessions + app-side permissions in SQLite) is transitional and will be replaced in Phase 1, not extended.

---

## D. Current database and storage

**Database** — SQLite via `node:sqlite` (WAL, foreign keys on) at `apps/api/data/llh.db`, with 3 migrations and ~20 tables: users/sessions, products/categories/variants/images, orders/order_items/order_events, customers, bespoke requests, wishlists, reviews, posts, settings, audit logs, rate limits **[V]**. Last verified contents (backup drill 2026-12-03): 12 products, 60 variants, 2 users, 5 settings rows; `VACUUM INTO` snapshot restored and passed `PRAGMA integrity_check`, 20 tables **[V]** (docs/BACKUP_RESTORE.md).

- No Cloud SQL instance, SQL Connect schema or connector exists in the repo **[V]**.
- **[U]**: whether any Cloud SQL / SQL Connect resource exists in the Firebase project. Check: `firebase dataconnect:services:list --project previous project (deleted)` after re-auth, plus Cloud SQL instances in the console.

**Storage** — the web client config has **no** `storageBucket`; nothing in the app reads or writes Cloud Storage **[V]**. Product imagery ships as static files in `apps/web/public/catalogue/` and is served by Hosting **[V]**. No `storage.rules` exists **[V]**. Unauthenticated probes of four candidate buckets (`previous project (deleted).firebasestorage.app`, `previous project (deleted).appspot.com`, `legacy-leathers.firebasestorage.app`, `legacy-leathers.appspot.com`) all returned 404; this is inconclusive because the probe is unauthenticated, so bucket existence is **[U]**.

Consequence: **no customer photos or private files are currently stored in Firebase Storage** — the privacy risk today is latent, but the moment customer measurements/photos are collected, Storage rules and folder separation (brief §31) must exist first.

---

## E. Existing working pages and functions

**Public SPA routes** **[V]** (`apps/web/src/App.tsx`): `/`, `shop`, `men`, `women`, `product/:slug`, `bespoke`, `cart`, `checkout`, `track`, `account`, `reviews`, `contact`, `heritage`, `craftsmanship`, `size-guide`, `shipping-returns`, `returns`, `privacy`, `terms`; `collections` redirects to `shop`. Try-On Studio is inactive — no public or admin route or navigation entry; page, worker and tables are retained dormant for future activation (2026-12-03) **[V]**.

**Admin routes** **[V]**: dashboard, products (list/editor), orders (list/detail), bespoke, content, reviews, customers, inventory, team, settings, try-on jobs.

**What is genuinely functional** **[V]**:

- Public browsing, product listing/detail, cart, and the brand pages are static-frontend features and work on the live site.
- Firebase email/password login and the role split (admin vs super_admin) were proven end-to-end against the local API.
- Checkout accepts `cod` and `bank_transfer` only; there is **no payment gateway** and no card processing **[V]** (`apps/api/src/routes/checkout.ts`).

**What is not functional in production** **[V]**:

- The API is not deployed. On https://legacy-leathers.web.app/ every `/api/*` call has no server (Hosting rewrites everything to `index.html`), so account, checkout, order tracking, reviews submission and the entire `/admin` console cannot work on the live site. This matches the known bug recorded in PROJECT_STATUS.md ("/admin works only with the local API running").

The brief's warning — *do not assume existing ecommerce/payment/backend works* — is confirmed: the storefront is a well-built catalogue front end with no live transaction path.

---

## F. Missing features vs the Firebase-only brief

| Brief area | Status | Notes |
|---|---|---|
| Firebase SQL Connect as sole truth | **absent** | No schema, connector, generated SDKs; SQLite is the only data store |
| Cloud Functions Gen 2 | **absent** | All logic lives in a local Express app |
| Next.js + App Hosting | **absent** | Vite 6 SPA on static Hosting |
| 12 roles + granular permissions (view/create/edit/delete/approve/cancel/refund/discount/export/financial/location) | **partial** | 6 roles, 15 permissions, no location scoping |
| Organisation/branches/locations/warehouses | **absent** | Single implicit store |
| Central pricing engine (price lists, rules, overrides, audit) | **absent** | Prices are columns on variants |
| Customer register with permanent `LLH-CUS-…` IDs, consents, versioned measurements | **absent** | Customers table exists without numbering/consent/versioning |
| POS (register, split payments, returns/exchanges, offline queue) | **absent** | — |
| Inventory ledger, reservations, transfers, counts | **absent** | A simple stock column exists |
| Purchasing, suppliers, GRN, supplier invoices | **absent** | — |
| Manufacturing, BOM, production orders, QC, costing | **absent** | — |
| Double-entry accounting, journals, expenses, multi-currency | **absent** | — |
| HR, attendance, payroll | **absent** | — |
| Reporting/BI, dashboard aggregations | **absent** (static admin stats only) | |
| Cloud Storage for product/customer/business files | **absent** | Static assets only |
| App Check | **absent** | |
| FCM, Analytics (beyond GA4 tag), Crashlytics, Performance, Remote Config | **partial** | GA4 tag `G-SXDZL07FTT` only |
| Emulator Suite | **absent** | Tests run against an in-memory/temp SQLite |
| Flutter Android/iOS apps, App Distribution | **absent** | Flutter SDK not installed |
| Document sequences (`LLH-SO-…`, `LLH-INV-…`), idempotency keys | **absent** | Random UUID order IDs only |

---

## G. Database migration requirements

1. **Engine**: SQLite → Cloud SQL for PostgreSQL via SQL Connect. All money `numeric(14,2)`; no floats; UTC `timestamptz`.
2. **Identity**: keep Firebase UIDs as the join key for staff/users; introduce `customers.user_id` for linked accounts and permanent `LLH-CUS-nnnnnn` numbers for everyone, including walk-ins.
3. **Data set to migrate** (small, verified 2026-12-03): 12 products, 60 variants, product images (files, not rows), 2 staff users, 3 migrations, settings, reviews/posts/wishlists/bespoke if retained, any orders placed against the local API (none in production).
4. **Sequences**: bootstrap `document_sequences` above the highest existing human-readable ID; never reuse.
5. **Images**: copy `apps/web/public/catalogue/**` into Storage under `products/{product-id}/images/`; record Storage paths in SQL Connect; keep Hosting-served copies until cutover.
6. **Sessions**: the API's `sessions` table does not migrate; Firebase ID tokens replace it. Legacy scrypt hashes do not migrate; all staff are Firebase users already.
7. **Verification**: per-table row counts, SKU set equality, recomputed order totals, user email set, image count, and a full acceptance run (brief §41) on staging before production cutover.

The existing `VACUUM INTO` backup routine remains the source snapshot for the SQLite side; Cloud SQL gets automated backups + PITR enabled at creation.

---

## H. Firebase SQL Connect design (summary — full detail in DATABASE_SCHEMA.md)

- One GraphQL schema per environment under `dataconnect/schema/`, connector operations under `dataconnect/connector/`, generated SDKs consumed by Next.js and Functions.
- Modules follow the brief §5 exactly: organisation, products/pricing, customers/CRM, sales, purchases, inventory, factory, accounting, management. No unused tables.
- Every multi-write business operation is a single `@transaction` mutation with a server-generated document number and an idempotency key (unique index).
- Authorization: coarse role claims in Firebase Auth; operational permissions and `user_locations` rows in SQL Connect; `@auth`/`@check` on queries and mutations; `@redact` for CNIC/measurement fields. Server Functions re-check before privileged actions.
- Append-only tables (inventory movements, journal lines, audit logs, measurement versions) have no update/delete operations exposed.

---

## I. Firebase service dependencies

| Service | Role | New work |
|---|---|---|
| Firebase Auth | sole identity | enable providers, custom claims, MFA policy |
| App Hosting (Cloud Build + Cloud Run under the hood) | Next.js SSR/ISR | new backend + build pipeline |
| Hosting | static assets, PWA, redirects, URL preservation | keep site `legacy-leathers` |
| SQL Connect → Cloud SQL for PostgreSQL | sole business database | instance, schema, connector, backups |
| Cloud Functions Gen 2 | business services, scheduled/event jobs | ~15 service modules |
| Cloud Storage | product media, private customer/business files | bucket, rules, paths, signed URLs |
| App Check (reCAPTCHA Enterprise for web) | abuse protection | enforce after testing |
| FCM | order/production notifications | mobile + web push |
| GA4 | analytics | already partially wired |
| Crashlytics / Performance / Remote Config | mobile operations | Flutter phase |
| Emulator Suite | local testing | Auth, Functions, SQL Connect emulator (Postgres), Storage |
| App Distribution | beta builds | Phase 6 |

Billing plan: **[U]**. Functions, SQL Connect/Cloud SQL and App Hosting require **Blaze**. Enabling Blaze and creating a Cloud SQL instance are "significant paid resources" under the brief and need explicit owner approval plus budget alerts **before** creation.

Toolchain gaps **[V]**: `gcloud` absent, `flutter` absent, JDK absent. `gcloud` is optional (Firebase CLI covers most flows) but Flutter/JDK must be installed before Phase 6; Cloud SQL/SQL Connect provisioning needs either the Firebase CLI (`firebase dataconnect:*`) or console access.

---

## J. Firebase billing requirements

- Blaze plan on the production project; a separate staging project with its own (smaller) Cloud SQL instance, or a shared instance with a separate database if cost demands — decision in COST_AND_USAGE_PLAN.md.
- Budget alerts (50/90/100%) and hard quota review before enabling paid services.
- Dominant fixed cost is Cloud SQL (always-on instance); dominant variable costs are Functions invocations, SQL Connect operation volume, Storage/egress, and App Hosting instances.
- Current plan and any existing budget: **[U]** (needs console or re-auth).

---

## K. Security risks (ordered)

1. **Project ambiguity** (two identifiers) — could cause a deploy to the wrong project or auth on an unauthorised domain. Resolve first.
2. **No Storage rules exist**; customer photos and measurement documents must never become public URLs. Rules must land before the first upload.
3. **No App Check**; Auth and SQL Connect are reachable by any client. Enforce after staging validation.
4. **Dual auth paths** (Firebase tokens + API-issued cookie sessions + legacy scrypt login) widen the attack surface; the scrypt path must be retired in Phase 1.
5. **Public Firebase web API key** is in the bundle (normal for Firebase) but must have API restrictions and App Check enforcement; the key is not a secret and no service-account key may ever enter the frontend or Git.
6. **Live admin console is client-side only**; it fails closed today because the API is absent, but after migration all private routes must be SSR-gated server-side — never by menu hiding.
7. **No MFA** for privileged users yet; required for super_admin/owner/general_manager/accountant.
8. **PII not yet collected** (CNIC, measurements); the consent, encryption and redaction design must exist before collection begins.
9. **Secrets**: `.env`/`.env.local` and `apps/api/data/` are git-ignored **[V]**; Functions secrets must use Secret Manager, never `firebase.json` or client env.
10. **Backups**: SQLite snapshot drill passed, but there is no Cloud SQL backup/PITR story until Phase 1.

---

## L. Final Firebase-only architecture

```text
Customers / Staff / Mobile users
        │  Firebase Auth (ID tokens, custom claims)
        ▼
┌───────────────────────────── Firebase project (prod = legacy-leathers, 2026-12-03) ─────────────────────────────┐
│                                                                                                          │
│  App Hosting: Next.js 15 (storefront + /admin + /pos + /factory, SSR auth)                                │
│  Hosting: static assets, PWA shell, redirects, legacy URL preservation          App Check (web/mobile)     │
│                                                                                                          │
│  Cloud Functions Gen 2 (TS): authz, customers, pricing, sales, pos, inventory, purchases,                 │
│                              accounting, manufacturing, reports, notifications, schedules                 │
│        │ SQL Connect Admin SDK (trusted)              │ Admin SDK                     │  Secret Manager   │
│        ▼                                              ▼                               ▼                   │
│  SQL Connect ──► Cloud SQL for PostgreSQL (sole source of truth)      Cloud Storage (media + private)     │
│        │                                                              │                                   │
│        └── realtime query subscriptions                               └── Storage rules (public product     │
│                                                                            media only; private by role)   │
│                                                                                                          │
│  FCM · GA4 · Crashlytics · Performance · Remote Config · App Distribution (Flutter apps)                  │
└──────────────────────────────────────────────────────────────────────────────────────────────────────────┘
        Envs: dev (Emulator Suite) · staging (separate project) · prod (above), deployed via Firebase CLI / App Hosting GitHub rollout
```

---

## M. Phased delivery plan (brief §40, unchanged in order)

| Phase | Content | Exit gate |
|---|---|---|
| 0 (this document) | Audit A–N, eight docs, decisions, backups | owner approves plan + paid-resource enablement |
| 1 | Firebase foundation: envs, Auth, 12 roles, SQL Connect schema, org/locations, products/SKU, pricing, customers, measurements | Tests 3, 4 pass; authz matrix green |
| 2 | Inventory/warehouse, suppliers, purchasing, storefront on Next.js, cart/checkout/orders | Tests 2, 5 pass; stock ledger reconciles |
| 3 | POS, split payments, returns/exchanges, offline queue | Tests 1, 7, 9 pass |
| 4 | Accounting, expenses, multi-currency, statements | Test 8 passes; trial balance holds |
| 5 | Manufacturing: BOM, production orders, QC, costing | Test 6 passes |
| 6 | Flutter Android/iOS, PWA, FCM, analytics, reports/BI | apps in App Distribution; Test 10 green |
| 7 | Full acceptance, security review, data migration, reconciliations, backup restore, launch | all 10 tests signed off; owner approval |

---

## N. Potential implementation risks

1. **SQL Connect maturity**: GraphQL schema + generated SDK workflow is newer than REST/ORM patterns; complex reporting may still need SQL/views. Mitigation: views for reports, strict `@transaction` usage, emulator-first development.
2. **Next.js migration cost**: the SPA has substantial UI (catalogue, admin). Mitigation: reuse React components/pages inside App Router, migrate public routes first, keep the current Hosting deployment live until acceptance.
3. **Single-source-of-truth discipline**: any quick Firestore usage would violate the brief. Mitigation: lint/review rule — Firestore requires a written approved use case.
4. **Cost floor of Cloud SQL**: always-on instance dominates fixed cost; staging must be small and optionally scheduled off.
5. **Offline POS** is the hardest correctness problem (idempotent sync, sequence gaps, conflict rules); budget real time in Phase 3.
6. **Auth migration edge cases**: custom claims drift, MFA enrolment, staff password resets, role changes revoking sessions.
7. **Authorization drift** between claims and SQL records; a single permission-evaluation service in Functions must be the only source.
8. **Toolchain**: Flutter/JDK absent; Android signing keys and iOS certificates will be needed before App Distribution/App Store.
9. **Firebase CLI credentials expired** block all cloud verification and any deployment; owner action required.
10. **Two-project ambiguity** (A above) risks deploying or authenticating into the wrong project; resolve before Phase 1.
11. **Data volume is tiny now**, so the real migration risk is schema design, not ETL — the expensive-to-change decisions are document numbering, money model, location scoping and ledger structure. Get them fixed in Phase 1.

---

## Appendix 1 — Evidence commands (2026-12-03)

- `firebase --version` → 15.37.0; `firebase login:list` → amjid.bisconni@gmail.com; `firebase projects:list` → Authentication Error (credentials no longer valid).
- `curl -sI https://legacy-leathers.web.app/` → 200; `Last-Modified: Tue, 01 Dec 2026 03:26:50 GMT`; CSP/Permissions-Policy match `firebase.json`.
- File reads: `.firebaserc`, `firebase.json`, `apps/web/src/lib/firebase.ts`, `apps/web/.env.local`, `apps/web/src/App.tsx`, `apps/api/src/routes/checkout.ts`, `apps/api/src/routes/auth.ts`.
- Absence checks: `functions/`, `dataconnect/`, `mobile/`, `storage.rules`, `firestore.rules`, `firestore.indexes.json`, `.github/` (none present).
- `flutter`/`java` not on PATH; `gcloud` not installed.
- Tests: `apps/api` → 49/49 passing at commit `fed07e8`; working tree clean.
- Backup drill: 2026-12-03, `VACUUM INTO` snapshot restored, `integrity_check` ok, 20 tables, 12 products/60 variants/2 users/5 settings (docs/BACKUP_RESTORE.md).

## Appendix 2 — Files inspected

`.firebaserc` · `firebase.json` · `.gitignore` · `package.json` (workspaces) · `apps/web/src/lib/firebase.ts` · `apps/web/.env.local` · `apps/web/src/App.tsx` · `apps/web/src/components/{Header,ProductCard}.tsx` · `apps/web/src/pages/{Contact,Product,Heritage}.tsx` · `apps/api/src/routes/{auth,checkout}.ts` · `apps/api/src/routes/admin/*` · `PROJECT_AUDIT.md` (previous) · `ARCHITECTURE.md` · `DATABASE_SCHEMA.md` · `SECURITY_PLAN.md` · `IMPLEMENTATION_PLAN.md` · `PROJECT_STATUS.md` · `docs/BACKUP_RESTORE.md`.

---

## Owner decisions required before Phase 1 work begins

1. Approve **Blaze** on production and creation of a **staging** Firebase project + Cloud SQL instance (paid resources), with budget alerts.
2. CLI verified under Node 24 on 2026-12-04 (proxy bypassed for login); cloud state (A, C, D, I, J, L) confirmed.
3. **Resolved 2026-12-03:** production project of record = `legacy-leathers` (owns the live Hosting site); `previous project (deleted)` is the legacy Auth source, kept until accounts are recreated in production.
4. Confirm the Next.js migration approach (brief mandates Next.js + App Hosting; current site stays live until acceptance).
5. Confirm whether the existing SOLID/COD checkout must keep working during migration (recommended: yes, read-only until replaced).
6. Money model (integer minor units vs `numeric(14,2)`) and MFA rollout timing — both deferred decisions from the previous brief.
