# Legacy Leather House 360 — Firebase Architecture

Date: 2026-12-04
Status: **Cloud Firestore is the single business database**, confirmed by the owner against the
749-line brief. Supersedes the Cloud SQL / SQL Connect topology in earlier revisions of this file.
The Vite 6 SPA on Firebase Hosting is kept; the Express API is lifted to **Functions Gen 2** when
Blaze is active.

Companion documents: `PROJECT_AUDIT.md` (historical audit), `DATABASE_SCHEMA.md` (Postgres reference,
superseded), `SECURITY.md`, `SECURITY_PLAN.md`, `MIGRATION_PLAN.md`, `IMPLEMENTATION_PLAN.md`,
`COST_AND_USAGE_PLAN.md`, `PROJECT_STATUS.md`.

Firebase is the permanent platform. No Supabase, Vercel, AWS, Atlas, Neon, PlanetScale or SQL Connect.
No second source of truth.

---

## 1. Platform map

| Layer | Technology | Project resource |
|---|---|---|
| Public + private web | Vite 6 SPA (React 19, TypeScript) — kept | Hosting site `legacy-leathers` (live URL) |
| Business database | **Cloud Firestore Native** | `projects/legacy-leathers/databases/default` (asia-south1) |
| Server logic | Cloud Functions Gen 2, TypeScript, Node 22 | `functions/` (after Blaze) |
| Identity | Firebase Authentication (email/password) | `legacy-leathers` — enabled 2026-12-04; accounts recreated there |
| File storage | Cloud Storage for Firebase | default bucket (after Blaze/Storage enablement) |
| Abuse protection | App Check (reCAPTCHA Enterprise web) | project-level later |
| Push / analytics | FCM, GA4 via Firebase SDK | project-level later |
| Local testing | Emulator Suite (Auth, Firestore, Functions, Storage) | `firebase.json` emulators block (Docker needed) |
| Delivery | Firebase CLI (firebase-tools 15.37 on Node 24) + Hosting releases | `.firebaserc`, `firebase.json` |

---

## 2. Environments and projects

| Env | Project | Database | Purpose |
|---|---|---|---|
| dev | Emulator Suite (no cloud project) | Firestore emulator, seeded | day-to-day development and tests |
| prod | `legacy-leathers` (974463386256) | Firestore `default` | live site `legacy-leathers.web.app` |

Verified 2026-12-04:

- `legacy-leathers` owns Hosting sites `legacy-leathers` (live) and `legacyleathers` (empty, 404),
  Hosting-linked web app `1:974463386256:web:f5f4d7f637026678ff4e15`, Firestore `default`, and an
  enabled Email/Password Auth configuration.
- The previous project and its two staff accounts were deleted; accounts must be recreated in
  `legacy-leathers` (owner email is granted staff rights by client + rules).
- The project is on Spark; Functions and App Hosting remain unavailable.

Rules:

- Separate projects; staging deferred until Phase 1 acceptance.
- Hosting site `legacy-leathers` stays on production throughout.
- Configuration is per-environment environment variables / Functions secrets — no environment branching
  in code.
- firebase-tools 15.37 runs on Node 24. If CLI login fails at `auth.firebase.tools/attest`,
  bypass the local proxy for that command (`env -u HTTPS_PROXY … NODE_USE_ENV_PROXY=0`).

---

## 3. Identity and authorization

1. Firebase Auth is the only identity source (email/password; reset; session persistence).
2. **Custom claims** carry the coarse role (`role: "admin" | "super_admin" | …`). Operational
   permissions `roles`, `permissions`, `user_roles`, `user_locations` live in Firestore and are
   evaluated by Functions and rules.
3. **Production Auth (2026-12-04):** the SPA authenticates against `legacy-leathers` with the
   Hosting-linked web app. Accounts were recreated after the previous project was deleted. The client
   reads claims from the signed token when no API session exists (static Hosting); this is real
   Firebase authentication, not a frontend-only login. Firestore rules remain the data-level guard.
4. **Enforcement layers:** Firestore security rules (default deny), Functions authorization helpers
   (`authorize(userId, permission, resource)`), and server-side validation. Hiding UI is ergonomics,
   never the control.
5. **Session:** when Functions exist, the API verifies the Firebase ID token and issues the existing
   HttpOnly `__session` cookie. Until then the SPA runs on Firebase persistence.
6. **MFA** for super_admin, owner and finance roles before launch.
7. **Bootstrap:** the first super_admin is created by a documented one-time Admin SDK script; no
   hardcoded credentials. Staff accounts are recreated in the console after the previous project's
   deletion; the owner sets their passwords directly and no password is recorded in the repository.

---

## 4. Firestore data model

Collection groups (38, per the brief), snake_case, server timestamps, immutable transaction snapshots:

`users`, `staff`, `roles`, `permissions`, `products`, `categories`, `brands`, `product_variants`,
`customers`, `customer_measurements`, `suppliers`, `purchases`, `purchase_items`, `sales`, `sale_items`,
`payments`, `expenses`, `inventory`, `inventory_movements`, `warehouses`, `locations`, `stock_transfers`,
`orders`, `invoices`, `returns`, `exchanges`, `accounts`, `journal_entries`, `journal_lines`,
`cash_registers`, `cash_shifts`, `manufacturing`, `production_orders`, `raw_materials`,
`bills_of_materials`, `notifications`, `audit_logs`, `system_settings`.

Conventions:

- Document IDs: `LLH-CUS-000001` style for people and documents; Firestore auto-IDs elsewhere; a
  `document_sequences/{name}` document allocated inside a transaction for invoice/order numbers.
- Money stored as integer minor units plus a currency code and an FX snapshot per document. Never
  recompute historical amounts with today's rate.
- Historical financial and stock records are append-only; corrections are reversal entries or
  compensating movements. Stock is derived from `inventory_movements`, with a cached balance updated
  only inside transactions.
- Composite indexes declared in `firestore.indexes.json`; list queries paginated; no unbounded scans.
- `audit_logs` append-only for privileged actions (role change, price override, refund, journal post,
  stock adjustment, consent change).

---

## 5. Access patterns

| Pattern | Mechanism |
|---|---|
| Catalogue reads | Client SDK + rules allowing public reads of published products/categories |
| Private reads | Client SDK, rules check `request.auth.token.role` and ownership; customer data scoped to self or staff with permission |
| Business mutations | Callable Functions Gen 2 (`sales.create`, `inventory.postMovement`, `purchases.receive`, `accounting.postJournal`, …) |
| Financial/inventory truth | Functions only; transactions or batched writes; idempotency key stored with a unique index |
| Document numbers | `document_sequences` inside the same transaction |
| Realtime | OnSnapshot only for the small set in the brief (availability, stock, order status, dashboards) |
| Reporting | Pre-aggregated summary documents written by scheduled Functions; no dashboard scans full collections |

---

## 6. Cloud Functions Gen 2 catalogue

`functions/src/` modules, each a thin callable/trigger wrapper over a service module:

| Module | Responsibilities |
|---|---|
| `auth` | beforeUserCreated (customer role), beforeSignIn (disabled account), claims sync callable |
| `users` | create/deactivate staff, role and permission assignment (super_admin only), audit |
| `customers` | create/update, `LLH-CUS` allocation, consent capture |
| `measurements` | versioned create/approve, redacted reads |
| `pricing` | price resolution callable, override approval + audit |
| `sales` | order placement, confirm/cancel, return/refund |
| `pos` | sale commit, split payments, offline batch replay (idempotent) |
| `inventory` | movement posting, reservations, transfers, count adjustments |
| `purchases` | requisition → PO → GRN → supplier invoice → payment |
| `accounting` | journal posting, period close, FX revaluation, statements |
| `manufacturing` | production order lifecycle, material issue, output, QC, costing |
| `reports` | scheduled summaries and export jobs |
| `notifications` | FCM fan-out, low-stock and approval reminders |
| `maintenance` | integrity assertions (balances = sum of movements), stale reservation cleanup |

Rules: idempotent and retry-safe; secrets from Secret Manager; failures to Cloud Logging and Error
Reporting; no business rule exists only in the browser.

---

## 7. Storage layout

```
products/{productId}/images/…            public read (published only)
products/{productId}/videos/…            public read
collections/{categoryId}/…               public read
customers/{customerId}/private/…         staff with customers:read; owner/customer self
customers/{customerId}/measurements/…    staff with measurements:read; never public
sales/{invoiceId}/…                      finance roles
purchases/{poId}/…                       purchasing roles
factory/{productionOrderId}/…            factory roles
expenses/{expenseId}/…                   finance roles
```

Rules enforce role claims and path ownership; default deny; no list operations on private prefixes.
Uploads validated for type/size client-side and in a callable; signed URLs for private reads.

---

## 8. Observability and quality

- Structured JSON logs to Cloud Logging; request IDs; PII redacted (CNIC masked to last 4).
- Error Reporting for Functions; Crashlytics for Flutter later.
- Budgets: p95 catalogue queries < 400 ms, dashboards < 800 ms; LCP < 2.5 s, CLS < 0.1, INP < 200 ms;
  paginated lists only (max 50).
- Tests: emulator integration (Auth, Firestore, Functions) + the ten acceptance workflows.

---

## 9. Delivery pipeline

1. Feature branch → typecheck, lint, unit tests, emulator integration tests.
2. Preview: `firebase deploy --only hosting --project <preview>`.
3. Production: owner-approved release → `firebase deploy --only hosting,firestore:rules,firestore:indexes`
   (+ `functions` once Blaze is active).
4. Rollback: Hosting releases are versioned (`firebase hosting:rollback`); rules releases are versioned
   in the Rules API; schema changes are additive.

---

## 10. Repository layout

```text
llh/
  apps/web/              Vite SPA (kept)
  apps/api/              Express reference implementation / local fallback (retired at cutover)
  firebase.json          hosting + firestore + (later) functions, storage, emulators
  firestore.rules        default-deny baseline (deployed 2026-12-04)
  firestore.indexes.json composite indexes (to add per module)
  functions/             Cloud Functions Gen 2 (to add)
  storage.rules          (to add)
  docs/                  operational runbooks
  tests/                 emulator integration + acceptance scripts
```

---

## 11. Boundaries and non-goals

- No SQL Connect, Cloud SQL or any second database.
- No direct privileged credentials in any client; Admin SDK credentials only in Functions/CI.
- No payment gateway until the owner chooses one; checkout stays COD/bank transfer with `pending`.
- No Try-On Studio exposure: no route, navigation entry or API surface; code/worker remain dormant.
- No custom-domain or production-routing changes without owner approval.
- Live Auth runs on `legacy-leathers` only; no secondary identity project exists.
