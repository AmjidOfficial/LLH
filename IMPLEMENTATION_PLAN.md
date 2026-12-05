# Legacy Leather House 360 — Implementation Plan

Date: 2026-12-03
Stack: Firebase only — Vite SPA on Hosting, **Cloud Firestore** (owner decision 2026-12-04), Express API on Functions Gen 2 (after Blaze), Auth, Storage, App Check, FCM, GA4, Flutter, Emulator Suite. (Next.js/App Hosting is deferred; the working Vite app is preserved. SQL Connect/Cloud SQL is dropped.)
Phase order follows brief §40. Each phase ends with a gate; a phase is not "done" until its gate is evidenced in `PROJECT_STATUS.md`.

---

## Phase 0 — Audit, safety, decisions (current)

**Goal:** know exactly what exists, protect it, and get approval before paid resources or code changes.

| Work | Status 2026-12-03 |
|---|---|
| Repository baseline in Git (`20bb4d8`, `fed07e8`) | done |
| Try-On Studio inactive — no public/admin route or navigation; code retained | done 2026-12-03 (typecheck passed; not deployed) |
| SQLite snapshot + verified restore drill | done (`docs/BACKUP_RESTORE.md`) |
| Eight required documents | this set |
| Firebase cloud state verified | done 2026-12-04 — single project `legacy-leathers`, Auth enabled, live build/CSP compared (CLI runs on Node 24; login bypasses the local proxy) |
| Owner approvals: Blaze, database, staging project, project of record | Project of record `legacy-leathers` (the only project); database **Firestore** (2026-12-04); Auth enabled in `legacy-leathers`; Blaze pending a billing account; staging deferred |

Exit gate: owner completes console actions (Blaze upgrade + Email/Password Auth on `legacy-leathers`), then Phase 1 builds on that project.

---

## Phase 1 — Firebase foundation

**Scope:** environments, identity, 12 roles, **Firestore collections + rules + indexes** (organisation through measurements), product/SKU master, pricing engine, customer register, measurement register, admin shell.

Deliverables:

1. Staging project; Firestore database + rules + indexes (production `default` already created); Hosting site kept.
2. `dataconnect/schema/` for organisation, users/roles/permissions/role_permissions/user_locations, products/categories/variants/images/barcodes, price_lists/product_prices/pricing_rules/supplier_prices/price_override_logs, customers/contacts/addresses/consents/activity, measurement templates/profiles/values (versioned), document_sequences.
3. Firebase Auth: email/password, verification, reset; `beforeUserCreated`/`beforeSignIn`; custom claims; bootstrap super_admin script; two existing staff accounts mapped and re-verified.
4. Existing Vite SPA on Hosting: public layout + server-enforced `/admin` guard + login through Functions.
5. Pricing service: resolved price for (variant, list, customer tier, qty, date) + override with approval/audit; no hardcoded prices.
6. Customer service: `LLH-CUS-…` allocation, duplicate check before registration (mobile/CNIC/email), international phone normalisation, household members allowed to share a mobile, consent capture, CNIC encryption if collected.
7. CRM: purchase history, lifetime value, VIP classification, preferences, outstanding balances, custom orders, feedback, follow-up reminders, WhatsApp links, activity history.
8. Measurement service: template-driven values (jacket/coat/trouser/shirt/custom, cm and inches), immutable approved versions, comparison/history, printable PDF, customer-approved reference photos, redaction for unauthorised viewers.
9. Tests: role/permission matrix across every operation; pricing cases; measurement versioning; duplicate-customer rules; emulator seed.

Exit gate: acceptance Tests 3 (pricing) and 4 (measurements) pass on staging; every role authenticated via Firebase only; no endpoint returns data to an unauthorised role (scripted matrix).

**Depends on:** a billing account → Blaze + Email/Password Auth in `legacy-leathers`; staging deferred.

---

## Phase 2 — Inventory, purchasing, ecommerce

**Scope:** stock ledger, warehouses, transfers, counts, suppliers, POs/GRN, storefront on the existing Vite SPA, cart/checkout/orders.

Deliverables:

1. `inventory_movements` (append-only) + `inventory_balances`, reservations, transfers, counts, adjustments with approval; balance = sum(movements) invariant job.
2. Suppliers, purchase requisitions/orders/items, goods received, purchase returns, supplier invoices/payments, supplier balances.
3. Vite storefront (existing routes): `/`, `/shop` with Men/Women/Jackets/Bags/Belts/Accessories/New Arrivals filters, `/collections`→`/shop`, `/product/[slug]` (SKU, leather, colour, size, variants, media, availability, care, delivery, returns, related), `/cart`, `/checkout`, `/account`, `/orders`, `/track`, `/contact`, editorial pages — visual parity with the current brand, SEO metadata, image optimisation, CSP-compatible.
4. Checkout `@transaction`: order + items + reservation + `LLH-SO-…`; COD, bank transfer with **manual payment verification** by staff, and a payment-provider adapter interface for a future approved gateway (no simulated card success); guest checkout plus account checkout; `pending` until a recorded fact changes it.
5. Order lifecycle: placed → confirmed → fulfilled / cancelled; status history; customer tracking endpoint.
6. Storage: bucket + rules + product media migration; signed uploads for admin.
7. Admin: products, inventory, purchases, orders screens wired to Firestore/Functions.

Exit gate: acceptance Tests 2 (ecommerce sale) and 5 (purchase) pass; stock reconciles after order + receipt + return-to-stock; no oversell under concurrent checkout test.

---

## Phase 3 — POS

**Scope:** register UI, split payments, discounts with limits, returns/exchanges, offline queue and sync.

Deliverables:

1. `/pos` in the SPA: product search (barcode/SKU), variants, customer attach/quick-create/walk-in, measurement lookup, cart, qty changes, taxes, authorised discounts, manual price with permission, split/partial payments, credit sales, change, receipt (print + PDF/Storage copy).
2. Cash register sessions: open/close, cashier shifts, expected vs counted cash, closing report.
3. Returns/exchanges with manager approval thresholds; refund state driven by recorded facts.
4. Offline mode: IndexedDB queue (web) / secure local SQLite (Flutter POS), device-specific transaction IDs, last-synced stock snapshot, configurable offline selling limits, stock allocated to devices/registers before offline work, idempotent replay, conflict queue — never assume unlimited shared stock and never overwrite newer records silently.
5. Sync monitoring screen: queued/failed items, retry, audit.

Exit gate: acceptance Tests 1 (POS sale), 7 (returns) and 9 (offline POS) pass; replay of the same queue twice creates no duplicates.

**Depends on:** Phase 2 stock ledger; POS hardware identified (printer/scanner) if printing is required.

---

## Phase 4 — Accounting, expenses, multi-currency, HR

**Scope:** chart of accounts, journals, payments, expenses, statements, FX, HR/payroll.

Deliverables:

1. Chart of accounts seeded for a Pakistani retail/wholesale/factory business; journal entries/lines with debit=credit enforcement and period locks.
2. Automatic postings from sales, purchases, POS, payroll and stock adjustments (no manual duplicate entry).
3. Payment accounts (cash/bank/wallet), bank transactions, reconciliation.
4. Expenses + categories + receipts in Storage.
5. Exchange rates + foreign-currency invoices/payments with base-amount snapshots; revaluation job.
6. Reports: trial balance, P&L, balance sheet, cash flow, customer/supplier ledgers, aged receivables/payables.
7. HR (brief §26): employee profiles + IDs, departments, job roles, staff locations, attendance, shifts, leave, salaries, advances, payroll runs, commission, sales/production performance; salary data permission-restricted; payroll posts to accounting.

Exit gate: acceptance Test 8 (multi-currency) passes; trial balance balances after a scripted month of mixed transactions; posted entries are immutable (reversal only).

---

## Phase 5 — Manufacturing

**Scope:** raw materials, BOMs, production orders, stages, QC, outputs, wastage, labour, costing.

Deliverables:

1. Raw material master + stock in its own warehouse category.
2. BOM per product/variant with versioning and yield/wastage allowances.
3. Production order lifecycle: planned → issued → cutting → stitching → finishing → QC → output; material issue/consumption; labour records.
4. QC pass/fail with rework path; wastage records; finished-goods receipt into inventory (movement, not overwrite).
5. Production costing (materials + labour + overhead allocation) → posted to accounting.
6. `/factory` screens + production reports (output, wastage, stage times, cost per unit).

Exit gate: acceptance Test 6 (manufacturing) passes; produced unit cost reconciles to journal postings; material consumption matches BOM ± recorded wastage.

---

## Phase 6 — Mobile, notifications, analytics, BI

**Scope:** Flutter Android/iOS, PWA, FCM, GA4 events, reports/dashboards.

Deliverables:

1. Flutter customer app: catalogue, product, cart/checkout (COD/bank), orders, tracking, measurement profile, addresses, notifications; Firebase Auth/App Check/FCM/Crashlytics/Performance/Remote Config; App Distribution builds.
2. Staff-facing companion (scope agreed with owner) for order/stock lookups and approvals if required.
3. PWA completion: installability, offline shell, push (where supported).
4. Analytics events: view_item, add_to_cart, begin_checkout, purchase (real only), search, login; GA4 dashboards.
5. Reports/BI: central dashboard (sales, stock value, receivables, production status), scheduled summaries, exports.

Exit gate: apps installable from App Distribution on test devices; push received; Crashlytics captures a forced test crash; dashboards reconcile with ledger figures.

**Depends on:** Flutter SDK + JDK/Android SDK installed; Apple developer account for iOS distribution.

---

## Phase 7 — Production launch

**Scope:** full acceptance, security review, data migration, reconciliations, backups, release.

Checklist:

1. All ten acceptance tests signed off on staging, then re-run on production with controlled data.
2. Security review against `SECURITY_PLAN.md` §13; App Check enforced; MFA enrolled for privileged roles; dependency audit clean.
3. Production data migration per `MIGRATION_PLAN.md` §10 with reconciliation report.
4. Inventory and financial reconciliation with the owner's opening balances.
5. Firestore backup/export + restore drill (recorded).
6. Performance review: p95 latency, Core Web Vitals, index review, cost review vs `COST_AND_USAGE_PLAN.md`.
7. Staff training + owner manual; support contacts.
8. Owner approval → production release; 48-hour hypercare.

---

## Acceptance test map (brief §41)

| # | Test | Must verify | Phase gate |
|---|---|---|---|
| 1 | POS sale | Create 10 units; sell 1 → on hand 9; invoice + stock movement + payment + journal + customer history + reports all consistent; duplicate submit blocked | 3 |
| 2 | Ecommerce sale | Order decrements stock once; status/payment correct; customer sees order; admin sees same record | 2 |
| 3 | Pricing | Price list/rule/manual override produce expected price; invoice stores the price snapshot; unauthorised override rejected + audited | 1 |
| 4 | Customer measurement | Profile version approved; history immutable; consent recorded; unauthorised role cannot read values or photos | 1 |
| 5 | Purchase | PO → GRN increases stock; supplier balance updated; invoice/payment posting correct | 2 |
| 6 | Manufacturing | BOM consumption, production output, FG receipt and cost posting reconcile | 5 |
| 7 | Returns | Sale → return → refund → stock and ledger correct; no double refund | 3 |
| 8 | Multi-currency | FX rate snapshot on invoice/payment; base amounts correct; revaluation posts | 4 |
| 9 | Offline POS | Queue survives reload; replay once posts; replay twice no duplicates; stock conflict rejects, not oversells | 3 |
| 10 | Security | Every role against restricted customer/payroll/accounting/management data → server rejects; Storage rules and Firestore rules + Functions authorization verified | 1 + final in 7 |

---

## Sequencing dependencies

- Phase 1 schema decisions (money, numbering, locations, ledger shape) are the expensive-to-change ones — freeze them before Phase 2 data exists.
- POS (3) needs inventory (2) and pricing (1); accounting (4) needs sales/purchases (2–3) to post from.
- Manufacturing (5) needs inventory + accounting for costing.
- Mobile (6) needs stable public APIs and auth; it must not invent its own price/stock logic.
- Launch (7) needs every prior gate evidenced.

---

## Working agreement

- Every phase ships with: schema migration, generated SDK, Functions, UI, automated tests, docs update, `PROJECT_STATUS.md` update.
- **The fifteen non-negotiables (brief §42)** are enforceable review criteria:
  1. No fake buttons.
  2. No placeholder data in production.
  3. No hardcoded product prices.
  4. No hardcoded inventory quantities.
  5. No false payment confirmations.
  6. No public access to private business records.
  7. No duplicate stock systems.
  8. No silent modification of invoices.
  9. No unauthorised refunds.
  10. No deletion of posted financial transactions.
  11. No unauthorised location access.
  12. No uncontrolled offline billing.
  13. No insecure storage uploads.
  14. No frontend-only permissions.
  15. No untested production deployment.
- TypeScript + strong validation, reusable components, central business services, DB constraints, transactional mutations, automated tests, emulator testing, version-controlled migrations, error monitoring.
- No production deploy without acceptance evidence; no claim of success without a verified artifact (test output, screenshot, log).
- Paid resources, destructive changes, domain changes and production migrations require owner approval first.
- Firebase remains the platform; any proposal to add another provider is out of scope without explicit owner approval.
