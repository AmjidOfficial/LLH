# Legacy Leather House 360 — Project Status

Updated: 2026-12-06 (security remediation branch; deployment pending owner authorization and Firebase billing)
Maintainer rule: update this file at the end of every work session and every phase gate.

## Latest engineering verification — 2026-12-06

The original 2026-12-06 CI evidence below refers to commit `19d4e4de3b828ba0f5aa54ee4df2da9c920b54de`. The latest release-branch code commit `97a6a179f13ebbd25c48fedbc4a90ad5dbdea210` passed GitHub Actions run #188 with all four jobs green.

- GitHub Actions push CI run #88 passed all four jobs: app/API typecheck, production build and tests; Firebase Functions typecheck/build; Firestore/Storage Emulator Suite rules tests; and Try-On worker tests.
- CI now checks the web/API typecheck, production build and API tests; Firebase Functions typecheck/build; and Try-On worker tests.
- Hosting Permissions-Policy now permits camera access only to the same origin (`camera=(self)`); microphone, geolocation and payment remain disabled.
- Public metadata, dynamic page SEO, PWA manifest, brand defaults, API defaults, contact/heritage pages and LLH monogram use **Legacy Leather House** and **Zaryab Colony, Peshawar**. Legacy stored brand/address values are normalized on read.
- The Try-On Studio remains disabled and unreachable. No production model, GPU worker or live inference endpoint is configured.

Still not verified or completed:

- No Firebase Hosting deployment was made. The project notes report the Firebase CLI session has expired and project re-authorization is required.
- The owner account is not confirmed as recreated in the current Firebase project; the project notes say it must be created in Firebase Authentication.
- Firestore and Storage rules passed the Emulator Suite tests in GitHub Actions CI run #88. Live post-deploy smoke tests remain outstanding.
- Firebase Gen 2 Functions are type-checked and built by CI but are not deployed. The project notes state that Functions and production Storage require Blaze, which is not enabled in the recorded cloud state.
- No Try-On model or paid GPU service has been activated.
- The deploy workflow is gated on app/API tests, Functions build, and Firestore/Storage Emulator tests. It deploys Hosting and Firestore rules only; it does not deploy Functions or enable billable services.
- Sitemap coverage includes public review and returns pages. Search Console and Bing submission steps are documented in `docs/SEO_INDEXING_CHECKLIST.md`.
- The Open Graph image asset still needs a final visual replacement/review to match the updated LLH wordmark. The deploy workflow still deploys Hosting and Firestore rules only; Functions deployment needs a separate approved Blaze-enabled workflow.

The project state above is code/CI evidence only. It does not replace a fresh Firebase Console check or a live production smoke test. Keep the release PR in draft until the owner-side prerequisites and security tests are complete.

---

## Programme state

| Item | State |
|---|---|
| Platform decision | **Firebase only** (brief 2026-12-03, owner-confirmed 2026-12-04): Vite SPA on Hosting + **Cloud Firestore** as the single business database + Functions Gen 2 (after Blaze), Auth, Storage, App Check, FCM, Flutter. Next.js/App Hosting deferred; SQL Connect dropped per the newest brief. |
| Current release | Live at https://legacy-leathers.web.app/ — storefront + admin console. The deployed bundle is stale (built for the deleted project), so **live sign-in fails** until the corrected build is deployed |
| Current phase | Phase 1 (identity + data foundation) partially delivered; module backends await Blaze |
| Blockers | (1) Firebase CLI login expired — deploy of the corrected bundle awaits owner authorization; (2) the staff accounts were deleted with the previous project and must be recreated in `legacy-leathers` (owner account currently not registered); (3) Functions Gen 2 / Storage / App Check need Blaze; (4) Docker and Java are not installed locally, so emulator testing is unavailable |
| Paid resources enabled | **None.** Firestore database `default` (asia-south1, Native, free tier) and its rules were created 2026-12-04; no Cloud SQL, Functions, Storage or App Hosting |
| Code changed under Firebase brief | 2026-12-04: Firestore data layer behind `/api/*` (storefront, admin, POS), atomic stock transactions, hardened `firestore.rules`/`storage.rules`, POS register, app config migrated to `legacy-leathers`. This build is **not deployed yet** |

---

## Completed modules (verified)

| Module | Evidence |
|---|---|
| Storefront pages (home, shop, men, women, product, bespoke, cart, checkout, track, account, editorial, policies, 404) | Browser-verified; live routes 200 |
| Checkout: server totals, delivery zones, oversell 409, idempotency, COD/bank only | Automated tests; `paymentMethod` enum verified |
| Accounts: Firebase sign-in, local sessions, wishlist, orders | Automated tests + browser |
| Admin console: overview, products, orders, bespoke, content, reviews, customers, inventory, team, settings | Automated tests; RBAC matrix verified |
| RBAC 6 roles, 15 permissions, server enforcement | 2026-12-03 live split test (admin 403 on staff create; super_admin passes) |
| Phase 0.1 local Git | `main`, baseline `20bb4d8`, Phase 0 commit `fed07e8`; private GitHub remote still pending |
| Phase 0.2 Try-On Studio inactive | Public and admin routes, nav entries, overview card and product toggle removed; page/worker/tables retained. `/studio` renders 404 (headless DOM check); `/admin/tryon` shows sign-in gate only |
| Phase 0.3 DB snapshot + drill | `apps/api/data/backups/llh-2026-12-03.db`; restore passed (`integrity_check` ok, 20 tables, 12 products/60 variants/2 users/5 settings) |
| Phase 0.4 Firebase audit + docs | `PROJECT_AUDIT.md` (A–N), `FIREBASE_ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `SECURITY_PLAN.md`, `MIGRATION_PLAN.md`, `IMPLEMENTATION_PLAN.md`, `COST_AND_USAGE_PLAN.md`, this file |
| Live sign-in (both roles) | **Not working yet** — the deployed bundle targets the deleted project, and the accounts were deleted with it |
| Password reset | "Forgot password?" flow exists; works once the owner account is recreated in `legacy-leathers` |
| Custom claims | Not set in `legacy-leathers`; `owner@` is granted staff rights by the client and rules. Other roles need Admin SDK claims (Phase 1) |
| Production Firestore | Database `default`, `asia-south1`, Native, free tier. Comprehensive rules/indexes are in the repo and ship with the pending deploy |
| CSP repair | Live header now allows Identity Toolkit/secure-token/installations; stale 2026-12-01 bundle replaced |

---

## In progress

| Item | Note |
|---|---|
| Production Auth | **Enabled 2026-12-04** (Email/Password). A probe returns `INVALID_LOGIN_CREDENTIALS`; `owner@` is not yet registered and must be recreated in the console |
| Business API on live | Static Hosting answers `/api/*` from Firestore via the client data layer; Functions Gen 2 still needs Blaze |

---

## Pending modules (by phase)

| Phase | Modules |
|---|---|
| 1 | Staging project · Auth claims · 12 roles/permissions · SQL Connect schema · org/locations · products/SKU · pricing engine · customers + `LLH-CUS` · measurements |
| 2 | Inventory ledger · locations/transfers/counts · suppliers · purchasing · storefront wiring · checkout/orders · Storage rules |
| 3 | POS · shifts · split payments · returns/exchanges · offline queue |
| 4 | Double-entry accounting · expenses · multi-currency · statements · HR/attendance/payroll |
| 5 | Manufacturing (raw materials, BOM, production, QC, costing) |
| 6 | Flutter Android/iOS · PWA · FCM · GA4 · Crashlytics/Performance/Remote Config · reports/BI |
| 7 | Acceptance run · security review · data migration · reconciliations · backup drill · launch |

---

## Tests

| Suite | Result | Date |
|---|---|---|
| API e2e (vitest, 49 tests) | **49/49 passed** | 2026-12-03 10:22 |
| Web typecheck + build | Passed after studio removal | 2026-12-03 10:21 |
| Try-On route absence | `/studio` → 404; no `path:"studio"` / `path:"tryon"` in built bundle | 2026-12-03 |
| RBAC live split (browser + API) | Passed | 2026-12-03 |
| Backup restore drill | Passed | 2026-12-03 |
| Acceptance Tests 1–10 (brief §41) | Not started — defined in `IMPLEMENTATION_PLAN.md` | — |

---

## Known bugs / conflicts

| # | Item | Severity | Status |
|---|---|---|---|
| 1 | Try-On Studio linked publicly and reachable by staff (brief §3 requires hidden **and inactive**) | Medium | **Fixed 2026-12-03** — all routes/nav/toggle removed; page + worker retained dormant; not deployed |
| 2 | Admin data endpoints require the API; the live site is static Hosting | High | **Resolved 2026-12-04** — `/api/*` is answered by the Firestore data layer (`atelierData.ts`); no Node API needed |
| 3 | Private GitHub remote not connected | Medium | Open (gh CLI unavailable) |
| 4 | Legacy scrypt login coexists with Firebase | Medium | Open — removed at Phase 1 cutover |
| 5 | No automated Cloud SQL backups yet | High | Open — enable with instance creation |
| 6 | No MFA for privileged accounts | High | Open — Phase 1 |
| 7 | Firebase CLI login fails at `auth.firebase.tools/attest` when routed through the local proxy (reads as "credentials no longer valid") | High (blocker) | **Diagnosed 2026-12-04** — firebase-tools 15.37 works on Node 24; run login with proxy variables unset (`env -u HTTPS_PROXY -u HTTP_PROXY … NODE_USE_ENV_PROXY=0 npx firebase login --reauth`). Deploy awaits the one-time authorization code |
| 8 | Split-brain projects: the deployed bundle authenticated against the previous project, which has since been deleted | High (risk) | **Config migrated 2026-12-04** — all code/config now targets `legacy-leathers`; the old project and its accounts are gone. Only the stale live bundle still needs replacing |
| 9 | Storage rules | Medium | **Added 2026-12-04** — `storage.rules` covers catalogue/post images and private bespoke uploads; ships with the pending deploy |
| 10 | No App Check | Medium | Open — Phase 1 monitor, later enforce |
| 11 | Hosting CSP blocked `identitytoolkit.googleapis.com` | High | **Fixed** — CSP allows Identity Toolkit, secure token and installations; retained in the pending build |
| 12 | Live site has no API | High | **Resolved 2026-12-04** — Firestore data layer answers every `/api/*` route |
| 13 | Live build is stale: `index-vnrDByiT.js`, compiled for the deleted project | High | **Open** — corrected build `index-CKwVZ15a.js` (project `legacy-leathers`, app `f5f4d7`) awaits deploy |
| 14 | Sign-in fails on both live and localhost | High | **Causes identified** — live bundle targets the deleted project; `legacy-leathers` Auth is enabled but no accounts exist. Create `owner@` in Authentication → Users, then deploy |

---

## Deployment status

| Environment | URL | State |
|---|---|---|
| Production (static SPA) | https://legacy-leathers.web.app/ | Live but stale: serves `index-vnrDByiT.js` built for the deleted project. Corrected build `index-CKwVZ15a.js` is ready; deployment pending |
| Staging | — | Does not exist yet (requires owner approval) |
| Local dev | API :4000 · Web :5173 | Operational |

Verified project facts (2026-12-04):

| Project | Number | Resources |
|---|---|---|
| legacy-leathers | 974463386256 | Hosting sites `legacy-leathers` (live URL) + `legacyleathers` (empty, 404); Hosting-linked web app `1:974463386256:web:f5f4d7f637026678ff4e15`; Firestore `default` (asia-south1); Auth enabled (Email/Password, no accounts yet); Spark |

There is no second project. Functions and App Hosting remain unavailable on Spark.

Deployment is only reported successful when post-deploy checks pass. No production deployment happens without owner approval.

---

## Decisions

| Decision | Status |
|---|---|
| Platform: Firebase only (no Supabase/Vercel/AWS/Neon/PlanetScale; no Firestore as second truth) | **Directive 2026-12-03 — permanent** |
| Database engine: **Cloud Firestore** (Native) | **Confirmed 2026-12-04 by the owner** in favour of the newest brief; SQL Connect/Cloud SQL dropped. Production database `default` created in `legacy-leathers` (asia-south1, free tier). No second source of truth. |
| Auth source | **`legacy-leathers` only** (Email/Password enabled 2026-12-04). The earlier bridge is retired with the deleted project; accounts are recreated directly in production. |
| Permanent web app for production | **`1:974463386256:web:f5f4d7f637026678ff4e15`** (live site's app), applied at migration |
| Hosting: existing Vite SPA on Firebase Hosting (kept); App Hosting deferred | Latest brief 2026-12-03 — preserve the working architecture |
| Git: private GitHub repository | Approved earlier; remote still pending |
| Phase 0 execution | Done 2026-12-03 |
| Blaze + staging project + Cloud SQL creation | **Blaze approved 2026-12-03** on `legacy-leathers`; staging deferred; Cloud SQL to be created after upgrade |
| Project of record (prod) | **`legacy-leathers` (974463386256) — the only project.** The previous project and its accounts are deleted |
| Money model: `numeric(14,2)` + FX snapshot | Pending owner confirmation |
| MFA enforcement: privileged roles from Phase 1 | Pending owner confirmation |

---

## Deliverables tracker (brief §43)

Status: N = not started · P = partial/legacy exists · D = done and verified.

| # | Deliverable | Status | Phase |
|---|---|---|---|
| 1 | Complete updated source code | P — storefront/admin exist; ERP absent | 1–6 |
| 2 | Firebase project configuration | P — Hosting only; no App Hosting/Functions/SQL Connect | 1 |
| 3 | SQL Connect schema | N | 1 |
| 4 | SQL Connect connectors | N | 1 |
| 5 | Database migrations | N (SQLite migrations only) | 1–2 |
| 6 | Cloud Functions | N | 1+ |
| 7 | Authentication and permissions | P — Auth login + 6 roles; 12-role model pending | 1 |
| 8 | Storage rules | N | 2 |
| 9 | Ecommerce website | P — Vite SPA live; backend wiring pending | 2 |
| 10 | Admin portal | P — local-API only | 1–2 |
| 11 | POS | N | 3 |
| 12 | Inventory | N | 2 |
| 13 | Purchases | N | 2 |
| 14 | Manufacturing | N | 5 |
| 15 | Accounting | N | 4 |
| 16 | CRM and measurement register | N | 1 |
| 17 | Flutter Android app | N | 6 |
| 18 | Flutter iOS app | N | 6 |
| 19 | Customer PWA | P — installable SPA shell | 6 |
| 20 | Automated test suite | P — 49 API tests; ERP/acceptance tests absent | 1–7 |
| 21 | API documentation | N | 7 |
| 22 | Deployment documentation | P — legacy runbooks; Firebase runbooks pending | 1–7 |
| 23 | Backup plan | P — SQLite drill done; Cloud SQL plan written | 1 |
| 24 | Security report | P — plan written; audit at launch pending | 7 |
| 25 | Cost and usage plan | D — draft delivered (estimates) | 0 |
| 26 | Staff user manual | N | 7 |
| 27 | Owner user manual | N | 7 |
| 28 | Production release checklist | N | 7 |

---

## Session log

- 2026-12-03: Full codebase audit; 49/49 API tests pass; six programme documents written.
- 2026-12-03: Owner approved PostgreSQL, Cloud Run + Cloud SQL, private GitHub, and Phase 0. Executed local Git, studio hiding, DB snapshot + restore drill.
- 2026-12-03: Firebase-only master prompt received (supersedes stack). Inspected repo and live site; Firebase CLI token found expired, so cloud resources could not be verified. Wrote `PROJECT_AUDIT.md` (A–N), `FIREBASE_ARCHITECTURE.md`, `MIGRATION_PLAN.md`, `COST_AND_USAGE_PLAN.md`; updated `DATABASE_SCHEMA.md`, `SECURITY_PLAN.md`, `IMPLEMENTATION_PLAN.md`, this file. No cloud changes made.
- 2026-12-03 (re-check): brief re-supplied byte-identical. Found and fixed a §3 gap — Try-On Studio was still reachable by staff and listed in admin nav; removed all routes/nav/toggle, retained page/worker/tables. `/studio` verified 404 headless; typecheck + build pass; 49/49 API tests pass. Docs updated (studio policy, HR phase, guest checkout/manual payment verification, POS/offline specifics, CRM, acceptance assertions, 15-rule checklist, deliverables tracker).
- 2026-12-03 (live login diagnosis): owner reported "Network error reaching the sign-in service" on `legacy-leathers.web.app/account`. Verified both staff accounts are registered in Firebase via direct Identity Toolkit REST sign-in (idToken issued). Reproduced the live failure in headless Chrome: Hosting CSP `connect-src` blocks `identitytoolkit.googleapis.com`. Fixed `firebase.json` CSP (Auth + installations endpoints, authDomain in `frame-src`) and verified on a local static server with the corrected CSP: Firebase calls return 200 JSON with no violations. Live login still cannot complete because `/api/auth/firebase` has no backend on the static site. Not deployed.
- 2026-12-03 (project split audit, new brief): confirmed both staff accounts signed in against the previous project (since deleted; credentials were retired with it and are deliberately not recorded here). Live Hosting was already on `legacy-leathers`; the bundle and Auth were on the other project. No deploy made.
- 2026-12-03 (owner decisions): production project confirmed as `legacy-leathers`; Blaze approved there; staging deferred. `auth:export` against production returns `CONFIGURATION_NOT_FOUND`, so Auth has never been initialised in that project — owner must enable Email/Password in the console before accounts can be recreated. No cloud change made.

- 2026-12-03 (billing check): using the existing CLI OAuth session read-only, Cloud Billing reports one billing account (`billingAccounts/01316E-8F55BD-EFC54A`, a closed GDP credit) and `projects/legacy-leathers/billingInfo` → `billingEnabled: false`. Blaze is therefore impossible until the owner adds a payment method / opens a billing account; no billing change was attempted.
- 2026-12-03 (new brief, 838 lines): brief changes the database to Cloud Firestore and reorders the phases. Owner resolved the conflict in favour of **SQL Connect Postgres** at that time. No cloud change made.
- 2026-12-04 (749-line brief + owner decisions): owner chose **Firestore** and the live-site web app `f5f4d7`. Created Firestore `default` (asia-south1, Native, free tier). The previous project was later deleted; its accounts were not carried over.
- 2026-12-04 (migration complete in code): all runtime config moved to `legacy-leathers` (project, authDomain, storage bucket, web app `f5f4d7`, GA4 `G-SXDZL07FTT`). Remote API/IndexedDB defaults updated. Auth Email/Password became enabled (probe: `INVALID_LOGIN_CREDENTIALS`); `owner@` is not yet registered. Firestore data layer, POS, atomic stock transactions, hardened rules and storage rules are built; corrected bundle is `index-CKwVZ15a.js`. Deployment awaits owner authorization of the Firebase CLI.
- 2026-12-04 (live sign-in diagnosis): the live site still serves `index-vnrDByiT.js`, compiled for the deleted project, so sign-in cannot succeed there. Localhost also failed because the owner account does not exist yet. Both issues are isolated; no passwords were requested or stored.


## Security remediation — 2026-12-06 (release branch only)

Implemented on `fix/llh-production-readiness` after the full audit:

- Removed owner-email-only staff access from Firestore and Storage rules.
- Functions staff management now trusts only a verified `super_admin` custom claim; it no longer trusts a profile role or matching email.
- Customer profile writes are self-only and cannot change role, status, email or claims.
- Direct client writes to orders, order tracking, checkout sessions, POS sales, audit logs, inventory movements, purchases and expenses are denied.
- Direct client stock/variant changes are denied; stock adjustments and variant edits use trusted callables.
- POS sales, finance entries, order status/payment changes and cancellations use trusted callables. Cancellation restores the stock reservation and records the movement.
- Checkout was moved from browser-side writes into a Gen 2 callable. It validates products/prices, checks shipping/payment configuration, reserves available stock, and creates order, tracking and idempotency records in a Firestore transaction.
- Emulator tests cover email-only owner denial, role escalation, direct order creation, stock tampering and protected ledgers.
- Staff provisioning returns both password setup and email verification links.

Important limitations still open:

- Functions Gen 2 is not deployed. The checkout UI will not complete orders until the callable is deployed to the Blaze-enabled Firebase project.
- App Check is not yet configured in the web client or enforced on callables.
- Trusted callables now cover POS sale posting, stock adjustments, variant stock editing, purchase/expense entries, order status transitions and payment status updates. These have build/typecheck coverage, but still need callable integration tests and live acceptance tests.
- The owner custom claim bootstrap procedure and verified owner account are still outstanding.
- New orders now receive a random 256-bit private tracking token, delivered only in the confirmation link; legacy orders retain the old number/phone lookup path. Rate limiting and a customer recovery/OTP flow remain outstanding.
- Open Graph preview image still carries the old brand text.
- No production deploy or live smoke test has been performed.
