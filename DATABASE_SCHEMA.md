# Legacy Leather House 360 — Database Schema

Date: 2026-12-03 (Postgres reference); superseded 2026-12-04
Engine: **Cloud Firestore Native** (sole source of truth) — owner decision 2026-12-04. The PostgreSQL/SQL Connect schema below is retained as a **reference model** (entities, invariants, numbering); it is not deployed. The active collection map and conventions are in `FIREBASE_ARCHITECTURE.md` §4, rules in `firestore.rules`, indexes to be added per module.
SQLite via `node:sqlite` remains the local Express fallback, read-only after cutover. Migration steps are in `MIGRATION_PLAN.md`.

---

## 0. SQL Connect implementation

| Concern | Rule |
|---|---|
| Schema files | One `.graphql` module per domain under `dataconnect/schema/` (organisation, products, customers, sales, purchases, inventory, factory, accounting, management) |
| Connector | `dataconnect/connector/connector.yaml` + `operations.gql`; generated SDKs consumed by Functions Gen 2 server code |
| Types | `UUID!` PKs (`@default(expr: "uuidV4()")` or DB default `gen_random_uuid()`), `Timestamp` UTC, `Decimal`/`Int` per §1 money rule |
| Auth | `@auth(level: USER)` on private types/queries; `@check` expressions for role/location; `@redact` on CNIC, measurement values, salary, bank details |
| Transactions | Every multi-write business operation is one `@transaction` mutation; document-number allocation and idempotency check occur inside it |
| Generated SDK | Never hand-write SQL in the client; privileged batch jobs may use the Admin SDK or the Cloud SQL connection in Functions |
| Migrations | Version-controlled schema changes; additive-first (`expand → backfill → switch → contract`); applied to staging before production |
| Emulator | SQL Connect emulator with local Postgres + seed under `dataconnect/seed/` for tests |
| Views | Reporting views (sales daily, stock on hand, trial balance) defined in the schema, not ad-hoc SQL in UI |

---

## 1. Conventions

| Concern | Rule |
|---|---|
| Primary keys | `uuid` default `gen_random_uuid()` for entities; `bigserial` only for append-only ledger rows |
| Timestamps | `timestamptz`, UTC; `created_at`, `updated_at`; business dates as `date` where time is irrelevant |
| Money | `numeric(14,2)` amounts; every financial row stores `amount` + `currency` + (if foreign) `base_amount` + `exchange_rate` snapshot |
| Currency | ISO 4217; base currency PKR from `system_settings` |
| Quantities | `numeric(12,3)` (grams/metres allowed); finished goods usually whole units |
| Soft delete | `archived_at` only for catalogue/content; financial and stock ledgers are **never** deleted or edited |
| Tenancy | `org_id` on all business tables; `location_id` on all transactional tables |
| IDs shown to people | `document_sequences` produce gap-free, non-recycled numbers (`LLH-CUS-000001`, `LLH-SO-…`, `LLH-PO-…`, `LLH-INV-…`, `LLH-WO-…`) |
| Enum-like fields | Postgres enums or CHECK constraints; no free text for statuses |
| Indexing | FK columns, status+date composites, SKU/barcode unique, customer search trigram |
| Audit | `audit_logs` append-only; posted journals and stock movements immutable |

### Opening balance pattern

Every entity that accumulates value (stock, customer receivable, supplier payable, cash/bank) uses the
same pattern: an immutable movement table + a fast balance table updated in the same transaction.
Balances are recomputable from movements at any time (reconciliation job asserts equality).

---

## 2. Current SQLite schema (as built) and mapping

19 domain tables. Kept: products/variants/images/categories, users, sessions, orders/order_items,
reviews, posts, bespoke_orders, settings, shipping_zones, audit_logs, rate_limits, wishlists,
inventory_movements, tryon_jobs, order_events.

| Current table | Target |
|---|---|
| `users` | `users` (login identity) + `staff` (employment) + `customers` (CRM; customers are no longer `users`) |
| `products` | `products` (master) — costs/wholesale/barcode/tax fields added |
| `product_variants` | `product_variants` + `barcodes`; stock moves to ledger |
| `product_images` | `product_images` (+ `product_videos`) |
| `categories` | `categories` (+ subcategory via `parent_id`) |
| `orders`, `order_items`, `order_events` | `sales_orders`, `sale_items`, `order_status_history` (channel-aware) |
| `inventory_movements` | `inventory_movements` (full ledger with locations/types/reasons) |
| `bespoke_orders` | `sales_quotations` + `sales_orders` (channel = custom) + measurement link |
| `reviews`, `posts`, `settings`, `shipping_zones`, `audit_logs`, `rate_limits`, `wishlists`, `sessions`, `tryon_jobs` | carried over with org scoping |

Migration is additive: import → verify counts/checksums → switch API → keep SQLite file as archive.

---

## 3. Organisation (brief §23)

- **organisations** — id, name, legal_name, base_currency, timezone, fiscal_year_start, logo_url.
- **branches** — id, org_id, name, type (`retail|warehouse|factory|office`), address, phone, active.
- **locations** — id, branch_id, name, type (`shop|warehouse|factory`), address, active. All stock and
  transactions reference a location.
- **warehouses** — id, location_id, name, type (`finished|raw|packaging|quarantine`), active.
- **departments** — id, org_id, name (cutting, stitching, finishing, QC, retail, accounts…).
- **users** — id, org_id, email unique, firebase_uid unique, full_name, phone, status, mfa_enrolled,
  last_login_at, created_at, updated_at. (Password hash only while the legacy test path exists.)
- **roles** — id, key (`super_admin`…`customer`), name, system (bool).
- **permissions** — id, key (`products.price.edit`, `accounting.view`, …), area, description.
- **role_permissions** — role_id, permission_id.
- **user_locations** — user_id, location_id (location-scoped roles; empty = org-wide).

Invariants: last super_admin cannot be disabled; role changes are audited; permission checks are
server-side on every route.

---

## 4. Products and pricing (brief §7–§8)

- **products** — id, org_id, sku unique, barcode, slug unique, title, subtitle, description,
  category_id, subcategory_id, gender, brand, supplier_id, manufacturer, leather_type, material,
  colour, weight_g, care_instructions, country_of_origin, tax_class_id, stock_threshold,
  status (`draft|active|archived|sold_out`), featured, published_at, archived_at.
  Cost fields: `standard_purchase_cost`, `standard_production_cost` (numeric, PKR base).
- **categories** — id, parent_id, slug, name, gender, sort, active.
- **product_variants** — id, product_id, sku unique, barcode, size, colour, weight_g,
  status, is_default. One sellable SKU per variant (brief §7).
- **product_images** / **product_videos** — id, product_id, url, alt, kind, sort, is_primary.
- **barcodes** — code unique, variant_id, type (`ean|upc|internal`), label.
- **price_lists** — id, name (`standard|wholesale|vip|promo|international|custom`), customer_tier,
  channel, currency, active, effective_from, effective_to.
- **product_prices** — id, product_id, variant_id, price_list_id, currency, amount,
  min_amount (floor), tax_inclusive, effective_from, effective_to.
- **pricing_rules** — id, scope (`product|category|all`), target_id, rule_type
  (`discount_pct|discount_amount|fixed_price`), value, conditions (jsonb: channel/location/tier),
  starts_at, ends_at, priority, active.
- **promotions** — id, code, name, type, value, min_spend, starts_at, ends_at, active, usage_limit.
- **price_overrides** — id, sale_item_id/quote_item_id, original_amount, new_amount, reason,
  requested_by, approved_by, approved_at, status (`pending|approved|rejected`). Manual overrides are
  recorded here, never by mutating `product_prices` (brief §8 B).
- **tax_classes** / **tax_rates** — id, name, rate_pct, country, active.

Pricing resolution (server only): product+variant → price list by customer tier/channel/location/
currency → active promotion/rule → tax → floor check. Historical invoices store the resolved amount.

---

## 5. Customers, CRM and measurements (brief §9)

- **customers** — id, org_id, customer_no unique (`LLH-CUS-000001`), full_name, mobile, mobile_alt,
  email, cnic_encrypted (nullable), country, city, category (`retail|wholesale|vip`), status,
  marketing_consent, notes, lifetime_value, outstanding_balance, created_at.
  Dedupe keys: normalised mobile, CNIC hash; creating a duplicate requires explicit confirmation.
- **customer_contacts** — id, customer_id, type (`phone|email|whatsapp`), value, verified_at.
- **customer_addresses** — id, customer_id, label, line1, line2, city, region, country, postal_code,
  phone, is_default.
- **measurement_templates** — id, org_id, name (`jacket|biker|bomber|coat|trousers|shirt|custom`),
  fields jsonb [{key,label,unit,required}], active.
- **customer_measurement_profiles** — id, customer_id, template_id, revision, status
  (`draft|approved|superseded`), unit (`cm|in`), measured_by, location_id, approved_at,
  consent_recorded_at, notes, created_at. **Immutable once approved**; updates create a new revision.
- **customer_measurement_values** — id, profile_id, field_key, value numeric, unit.
- **customer_consents** — id, customer_id, consent_type (`measurements|photos|marketing`), granted,
  granted_at, revoked_at, source, evidence_ref.
- **customer_activity** — id, customer_id, type, payload jsonb, actor_id, created_at.
- **wishlists** — customer_id/user_id mapping retained for ecommerce.

Privacy invariants: CNIC encrypted at rest + masked in views; measurement endpoints require
`customers.measurements.view`; photos require consent rows; deletion process documented in
`SECURITY_PLAN.md`.

---

## 6. Sales and orders (brief §13, §10)

- **sales_quotations** — id, quote_no, customer_id/walk_in, location_id, channel
  (`retail|online|wholesale|whatsapp|custom`), status (`draft|sent|accepted|expired|converted`),
  subtotal, discount, tax, total, currency, valid_until, measurement_profile_id, notes.
- **sales_quotations_items** — id, quotation_id, variant_id, description, qty, unit_price, discount,
  line_total, price_override_id.
- **sales_orders** — id, order_no, quotation_id, customer_id, location_id, channel, status
  (`placed|confirmed|processing|ready|dispatched|delivered|cancelled|returned`), fulfillment_type
  (`stock|production|mixed`), payment_status, subtotal, discount, shipping, tax, total,
  currency, base_total, exchange_rate_id, idempotency_key unique, placed_by, created_at.
- **sale_items** — id, order_id, variant_id, sku_snapshot, name_snapshot, qty, unit_price,
  discount, tax, line_total, currency, base_line_total, cost_snapshot (COGS at sale time),
  production_order_id (nullable).
- **sale_payments** — id, order_id, method (`cash|bank|card|digital|credit`), amount, currency,
  base_amount, exchange_rate_id, reference, status (`pending|verified|failed|refunded`), verified_by,
  verified_at, payment_account_id. Split payments = multiple rows.
- **sales_returns** / **return_items** — id, return_no, order_id, reason, status, refund method,
  location, restock action.
- **refunds** — id, return_id/payment_id, amount, method, status, approved_by, posted journal id.
- **order_status_history** — id, order_id, status, note, actor_id, created_at.
- **pos_shifts** — id, location_id, cashier_id, opened_at, opening_cash, closed_at, counted_cash,
  expected_cash, variance, status.
- **pos_offline_sync** — id, device_id, client_txn_id unique, payload jsonb, status
  (`queued|applied|conflict|rejected`), applied_order_id, conflict_reason, received_at.

Invariants: reservation ≠ sale (stock reserved when confirmed, decremented exactly once at
fulfilment — brief §13); totals recomputed server-side; every completed sale posts accounting
entries in the same transaction.

---

## 7. Purchases and suppliers (brief §12)

- **suppliers** — id, code, name, category, contact, address, payment_terms, currency, balance, active.
- **purchase_requisitions** / **purchase_quotations** — request + supplier quote lifecycle.
- **purchase_orders** — id, po_no, supplier_id, location_id, status (`draft|approved|sent|
  partially_received|received|cancelled`), currency, totals, exchange_rate_id, approved_by.
- **purchase_items** — id, po_id, variant_id/raw_material_id, qty_ordered, qty_received,
  unit_cost, currency, line_total, landed_cost_alloc.
- **goods_received** (+ **goods_received_items**) — grn_no, po_id, location_id, received_at,
  qty, unit_cost, batch/lot.
- **supplier_invoices** — id, invoice_no, supplier_id, po_id, amount, paid_amount, due_date, status.
- **purchase_returns** / **supplier_payments** / **supplier_credit_notes** — lifecycle + allocation.
- **supplier_ledger** — movement view (immutable entries), balance derived.

Invariants: receiving increases stock via ledger rows (never direct updates); supplier payable posted
to accounting; purchase price history retained per variant (`purchase_price_history`).

---

## 8. Inventory (brief §11, §21)

- **inventory_balances** — id, variant_id, location_id, on_hand, reserved, damaged, in_production,
  available (generated), updated_at. Unique (variant_id, location_id).
- **inventory_movements** — id bigserial, variant_id, location_id, movement_type
  (`opening|receive|issue|transfer_out|transfer_in|sale|return|adjustment|damage|production_in|
  consumption`), qty_delta, reference_type, reference_id, unit_cost_snapshot, reason, actor_id,
  created_at. **Append-only**; balances must equal SUM(delta) — enforced by reconciliation job/tests.
- **stock_reservations** — id, variant_id, location_id, reference_type/order_id, qty, status
  (`active|fulfilled|released|expired`), expires_at.
- **stock_transfers** — id, transfer_no, from_location_id, to_location_id, status, lines jsonb/child
  table; in-transit reduces source availability, never overwrites destination counts.
- **stock_counts** — id, count_no, location_id, status (`draft|submitted|approved`), lines
  (counted vs expected vs variance), approved_by.
- **stock_adjustments** — id, adjustment_no, reason, lines, approved_by.
- **stock_valuations** — periodic snapshot (variant, location, qty, unit_cost, value, method).

Rules: no negative available stock unless an explicitly authorised policy flag is set and audited;
transfer, count, damage, production all go through the ledger; stock ageing from movement dates.

---

## 9. Manufacturing (brief §14)

- **raw_materials** — id, code, name, category (`leather|lining|zipper|button|thread|accessory|
  packaging`), unit, reorder_level, standard_cost, active.
- **raw_material_stock** — material_id, location_id, on_hand, reserved.
- **bills_of_materials** — id, product_id/variant_id, version, output_qty, lines
  (material_id, qty, wastage_pct), active.
- **production_orders** — id, wo_no, sales_order_id/quote_id, variant_id, qty_planned, qty_completed,
  qty_rejected, location_id, status (`planned|material_issued|cutting|stitching|finishing|qc|
  completed|cancelled`), planned_start, planned_end, actual_start, actual_end.
- **material_issues** / **material_consumption** — actual quantities issued and consumed per order.
- **production_stages** — id, order_id, stage, started_at, ended_at, qty_in, qty_out, worker_id.
- **production_outputs** — id, order_id, qty, location_id, unit_cost, accepted (qc pass).
- **quality_checks** — id, order_id, checked_by, result (`pass|fail`), qty_rejected, defect_notes.
- **wastage_records** — id, order_id, material_id/variant_id, qty, reason, approved_by.
- **labour_records** — id, order_id, worker_id, hours/units, rate, cost.
- **production_costs** — id, order_id, material_cost, labour_cost, overhead, wastage_cost,
  total_cost, cost_per_unit (snapshot at completion).

Invariants: material issue decreases raw stock by ledger rows; actual consumption is recorded (not
assumed); completion increases finished-goods stock by ledger rows; costing snapshot is immutable.

---

## 10. Accounting and expenses (brief §15–§17)

- **chart_of_accounts** — id, code unique, name, type (`asset|liability|equity|income|expense`),
  parent_id, is_cash, is_bank, active.
- **journal_entries** — id, entry_no, entry_date, period_id, source_type, source_id, memo,
  status (`posted|reversed`), posted_by, posted_at, reversal_of.
  **Immutable once posted.**
- **journal_lines** — id, entry_id, account_id, debit, credit, currency, base_amount, location_id,
  customer_id/supplier_id (nullable). CHECK (debit = 0 OR credit = 0).
- **payment_accounts** — id, name, type (`cash|bank`), chart_account_id, location_id, currency,
  opening_balance.
- **bank_transactions** — id, payment_account_id, date, amount, reference, reconciled, journal_id.
- **expense_categories** — id, name, chart_account_id, active.
- **expenses** — id, expense_no, category_id, amount, currency, base_amount, date, payment_account_id,
  location_id, cost_centre, receipt_url, status (`draft|approved|posted|paid`), approved_by,
  journal_id, recurring_rule_id.
- **recurring_expenses** — template + schedule.
- **exchange_rates** — id, currency, rate_to_base, effective_from, source (`manual|provider`),
  approved_by. (brief §16)
- **accounting_periods** — id, name, starts_on, ends_on, status (`open|closed`), closed_by.

Posting rules (examples): sale → Dr cash/AR, Cr sales revenue; Dr COGS, Cr inventory. Purchase
receiving → Dr inventory, Cr AP. Expense → Dr expense, Cr cash/bank. Refund → reversal entries.
Trial balance must net to zero per period; closing locks the period.

**Payment accounts** double as cash-register sources for POS shift reconciliation.

---

## 11. HR (brief §18)

- **staff** — id, user_id, employee_no, department_id, job_role, locations (via user_locations),
  joined_on, status, salary, commission_pct.
- **attendance** — id, staff_id, date, check_in, check_out, status.
- **shifts** / **leave_requests** / **salary_payments** / **advances** / **payroll_runs**.

Salary data restricted by permission `hr.salary.view`.

---

## 12. Platform tables

- **document_sequences** — key (`customer|sales_order|quotation|purchase_order|invoice|work_order|
  transfer|count|expense`), prefix, next_value, padding. Allocation inside the insert transaction.
- **notifications** — id, user_id, type, title, body, read_at, link, created_at.
- **audit_logs** — id, org_id, actor_id, actor_email, action, entity, entity_id, details jsonb, ip,
  created_at. Append-only.
- **system_settings** — key, value jsonb, updated_by, updated_at (brand, contact, policies, commerce
  toggles, base currency, numbering).
- **sessions** — existing hashed-session table, org/user scoped, with rotation metadata.
- **rate_limits** — retained.
- **wishlists**, **reviews**, **posts**, **shipping_zones**, **tryon_jobs** — carried over.

---

## 13. Cross-cutting invariants (must hold in every phase)

1. Sum of `inventory_movements.qty_delta` equals `inventory_balances.on_hand` per variant/location.
2. Every posted `journal_entries` group has total debit = total credit.
3. Completed sales decrement stock exactly once (reservation released or fulfilled, never both).
4. Historical invoices never change when prices/rates change; FX and price snapshots travel with lines.
5. Customer numbers, order numbers and document sequences never recycle.
6. Approved measurements are immutable; revisions are additive.
7. Ledger tables have no UPDATE/DELETE paths in code; reversal rows only.
8. All transactional rows carry `org_id` (and `location_id` where applicable).
9. Duplicate submission is impossible for sales/receiving/production outputs (unique idempotency key).
10. API-level permission checks exist for every endpoint; DB-level constraints reject invalid states.

---

## 14. Migration procedure (SQLite → SQL Connect / Cloud SQL)

Detailed phases, gates and rollback live in `MIGRATION_PLAN.md`. Summary:

1. Snapshot SQLite (`VACUUM INTO`), verify restore, export JSON + checksums.
2. Apply the SQL Connect schema to staging Cloud SQL; seed reference data.
3. Import via idempotent loader with a `migration_map` (legacy id → UUID): users → staff → customers → categories → products → variants → images → orders → items → events → wishlists → reviews → posts → bespoke → settings → audit.
4. Verify: per-table row counts, SKU set equality, order totals recomputed, user email set, document-sequence bootstrap above historical maxima.
5. Run the full test suite + acceptance tests against staging; then production cutover in `MIGRATION_PLAN.md` §10.
6. Keep the SQLite file archived read-only for one release cycle; never delete without owner sign-off.
