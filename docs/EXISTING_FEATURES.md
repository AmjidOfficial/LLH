# Legacy Leather House — existing features

Legend: **[T]** covered by the automated API suite (46 tests) ·
**[B]** exercised in a real browser session · **[C]** code-complete but not executed
on this machine · **[—]** not built.

## Storefront (React)

| Area | Status | Notes |
| --- | --- | --- |
| Home | [B] | Hero, brand tagline, live catalogue stats, featured pieces, studio teaser. |
| Shop / Men / Women | [B] | Filters (gender, category, search, sort), honest price/availability labels, real catalogue photographs (all 12 styles from the printed catalogue). |
| Product detail | [B] | Gallery, sizes, specs, policy accordions, moderated reviews. Price-on-request pieces show WhatsApp/bespoke actions instead of a buy button. |
| Cart | [B] | Persistent bag (localStorage), quantity limits, only verified-price lines enter. |
| Checkout | [T] | Server-computed totals, delivery zones, COD / bank transfer gating, per-item conflict reasons, idempotent submission. |
| Order tracking | [T] | Lookup by order number + phone; masked email; strangers get 404. |
| Account | [B] | Orders, bespoke references, server-backed wishlist, profile update. |
| Wishlist | [B] | Stored server-side per customer (`/api/account/wishlist`). |
| Reviews page | [B] | Approved reviews only; submission requires consent. |
| Bespoke | [B] | Measurements, leather/colour/budget, optional design image, request tracking. |
| Try-On Studio | [B] | Real engine state; explains unavailability and privacy; consent gate. |
| Heritage / Craftsmanship / Size guide / Contact | [B] | Brand storytelling, measurement guidance, WhatsApp/phone/address from settings. |
| Policies | [B] | Shipping & returns, returns, privacy, terms sourced from editable settings. |
| 404 | [B] | Explicit not-found page inside the storefront shell. |
| Responsive layout | [B] | Breakpoints at 1080/960/700 px; mobile menu. |

## Admin console (RBAC)

| Section | Status | Notes |
| --- | --- | --- |
| Login gate | [B][T] | Shared account page redirects staff back to `/admin`; role read from session. |
| Overview | [B][T] | Live orders, paid revenue (30 days + all time), catalogue, stock alerts, reviews, try-on queue, best sellers, audit feed. |
| Catalogue | [B][T] | List/filter, create, edit, price/stock status, sizes, details, feature/try-on toggles, archive/restore, delete. |
| Product editor | [B][T] | Variant stock grid, image upload/primary/delete, inventory movements, audit history, photo assistant suggestions (honest unavailable state, Apply/Apply all, price & stock excluded). |
| Orders | [B][T] | Status tabs/search, detail, status pipeline transitions, payment status, cancellation restock. |
| Bespoke | [B][T] | Queue by status, notes, quote amount/notes, pipeline updates. |
| Content | [B][T] | Posts/announcements/promotions, draft/publish/archive, optional image, scheduling window, delete. |
| Reviews | [B][T] | Pending/approved/rejected/all, approve/reject/reset, delete. |
| Try-on | [B][T] | Real engine health, queue, job list, retry, delete, retention explanation. |
| Customers | [B] | Customer list with order count, spend, WhatsApp link. |
| Team | [B][T] | Staff creation (super admin only), role changes, enable/disable, self-protection. |
| Settings | [B][T] | Brand, contact (incl. WhatsApp number), social, commerce, policies — validated server-side. |
| Audit log | [B][T] | Filter by entity, limit, JSON details. |

## API (Express)

| Group | Status | Highlights |
| --- | --- | --- |
| Health | [T] | `/api/health`. |
| Storefront | [T] | Settings, categories, active zones, live stats; products, variants, detail, posts, reviews, catalogue summary. |
| Auth | [T] | Register, login (rate-limited), logout, me, profile; scrypt hashes, hashed session tokens. |
| Checks | [T] | Origin allow-list on writes; 401/403 distinction; zod validation everywhere; error envelope. |
| Checkout | [T] | Stock-safe order creation, idempotency replay, tracking; no gateway claims. |
| Reviews | [T] | Consent required, pending by default. |
| Bespoke | [T] | Request, reference tracking, admin pipeline/quote. |
| Try-on | [T] | Config, job creation (engine-gated), ownership checks, deletion, signed media, media status. |
| Admin products | [T] | CRUD, variants, stock adjustments + movements, images, archive/restore. |
| Admin orders/bespoke | [T] | Pipeline transitions, payment status, quoting. |
| Admin content/reviews | [T] | Posts CRUD + image upload; review moderation. |
| Admin assistant | [T] | Vision-model adapter (`unavailable` / `http`), catalogue context, per-user hourly limit, RBAC gate; never suggests price or stock. |
| Admin platform | [T] | Overview, settings groups, users, customers, audit. |
| Security | [T] | Rate limiting, RBAC matrix, audit log, helmet, body limit, upload validation. |

## Try-on worker (FastAPI)

| Area | Status | Notes |
| --- | --- | --- |
| Health + contract | [C] | `/health` semantics aligned with API; bearer auth; streamed size limits; image validation. |
| Adapter system | [C] | `entrypoint` adapter with licence gate; `UnavailableAdapter` otherwise. |
| Privacy | [C] | Stateless: no disk writes, no byte logging. |
| Model weights | [—] | Deliberately not bundled; operator supplies a commercially licensed model. |
| Pytest suite / Docker build | [C] | Written, but not executed here (no Python/Docker on this machine). |

## Not built (by design or pending)

- Payment gateway integration, invoices/receipts, email/SMS notifications.
- Postgres adapter and data migration from Hatchable (awaiting approval and rehearsal).
- Object storage for media (local disk + signed URLs today).
- GPU model selection/training, try-on quality tuning.
- Vision model weights for the photo assistant; the operator connects a self-hosted service via `ASSISTANT_URL`.
- CI pipeline, automated browser tests, production deployment.
