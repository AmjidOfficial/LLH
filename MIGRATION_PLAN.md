# Legacy Leather House 360 — Migration Plan

Date: 2026-12-03 (updated 2026-12-04)
Scope: SQLite + Express + Vite SPA → **Cloud Firestore** + Cloud Functions Gen 2, on the existing Vite SPA and Hosting site, inside Firebase only. SQL Connect/Cloud SQL and Next.js/App Hosting are dropped per the 2026-12-04 owner decision.
Governing rules (brief §2): never delete/overwrite the Firebase project, Hosting site, database or storage files before backups, verified restores, dependency mapping, this plan and a staging rehearsal. Keep `legacy-leathers.web.app` live and unchanged until acceptance. No domain/routing changes without owner approval.

---

## 1. Migration principles

1. **Production stays up.** The current Hosting site is not modified until the replacement passes acceptance on staging.
2. **Backup before every irreversible step**, and verify the restore, not just the backup file.
3. **Separate environment first.** All rehearsals run on `legacy-leathers-staging` with its own Cloud SQL instance.
4. **Additive schema changes.** Expand → backfill → switch reads → contract. No destructive migration in a single deploy.
5. **One source of truth.** After cutover, SQL Connect is authoritative; SQLite is archived read-only for one release cycle.
6. **Reversible steps preferred.** Hosting rollback and App Hosting rollout rollback remain available at each gate.

---

## 2. What moves, what retires

| Asset | Action | Target |
|---|---|---|
| Products, variants, categories, images (12/60/…) | ETL + file copy | SQL Connect `products`, `product_variants`, `categories`; Storage `products/…` |
| Product imagery in `apps/web/public/catalogue/` | Copy, keep originals | Storage + existing Hosting paths until cutover |
| Staff users (2) | Keep Firebase UIDs; create `users` + `user_roles` + `user_locations` rows | SQL Connect |
| Customers, bespoke requests, reviews, posts, wishlists, settings | ETL (row counts verified) | SQL Connect equivalents |
| Orders/items/events (local-only data) | ETL as historical sales, flagged `source='legacy-local'` | SQL Connect `sales`, `sale_items` |
| `sessions` table | Retire | Firebase ID tokens + `__session` SSR cookie |
| Legacy scrypt password hashes | Retire (do not migrate) | Firebase Auth only |
| Express routes | Port logic | SQL Connect operations + Functions (mapping in §6) |
| Vite SPA | Migrate UI | Next.js App Router, same URLs |
| Try-On worker | Keep dormant — no routes/navigation | unchanged, activation deferred |
| `apps/api/data/llh.db` | Archive read-only | `data/backups/` + off-repo copy |

---

## 3. Phase M0 — Freeze, backup, verify (no cloud changes)

1. Stop local writers; snapshot SQLite: `VACUUM INTO 'data/backups/llh-<date>-premigration.db'`; run `PRAGMA integrity_check`; restore into a scratch file and compare table counts (procedure and 2026-12-03 drill evidence in `docs/BACKUP_RESTORE.md`).
2. Export logical JSON per table (`users` without password hashes, products, variants, orders, settings…) and checksums.
3. Archive the current Hosting build (`apps/web/dist`) and record the live `Last-Modified` + release ID (`firebase hosting:releases:list` after re-auth).
4. Inventory Storage objects if any **[U]**; if a bucket exists, list and copy before any rule change.
5. Record the exact commit (`fed07e8`) as the migration baseline.

Exit gate: snapshot restore verified, exports checksummed, release ID recorded.

---

## 4. Phase M1 — Environments and project consolidation

1. **Resolved 2026-12-04:** the only project is `legacy-leathers` (974463386256), which owns the live Hosting site, Firestore and Auth. The previous project and its accounts are deleted; accounts are recreated directly in production. firebase-tools 15.37 runs on Node 24; if login fails at `auth.firebase.tools/attest`, bypass the local proxy for that command.
2. Enable Blaze + budget alerts (50/90/100%) — **owner approval required** (COST_AND_USAGE_PLAN.md).
3. Create `legacy-leathers-staging` (new project), Hosting site `legacy-leathers-staging`, App Hosting backend, Cloud SQL instance (smallest tier), Storage bucket, App Check keys.
4. Enable required APIs: Cloud SQL Admin, SQL Connect, Cloud Functions, Artifact Registry, Cloud Build, Eventarc, Secret Manager, FCM, App Check.
5. Configure Auth providers on staging; add `localhost` and staging domains as authorized.

Exit gate: staging deploys an empty Next.js page; Cloud SQL reachable from the SQL Connect emulator and from staging Functions.

---

## 5. Phase M2 — Schema and seed on staging

1. Author `dataconnect/schema/*.graphql` per `DATABASE_SCHEMA.md` (organisation, products/pricing, customers/CRM, sales, purchases, inventory, factory, accounting, management).
2. Add `@auth`/`@check`/`@redact` directives, `@transaction` mutations, unique idempotency indexes, document-sequence tables.
3. Apply schema to staging Cloud SQL; run seed (roles, permissions, chart of accounts, units, tax, warehouses, settings).
4. Test with SQL Connect emulator + local Postgres in CI.

Exit gate: schema applies cleanly from empty; seed idempotent; auth directive tests pass.

---

## 6. Phase M3 — Data ETL (staging)

Order of import (FK-safe): organisations/locations → users/staff → customers → categories → products → variants → images(metadata) → orders/items/events → reviews/posts/wishlists/bespoke → settings → audit.

Controls:

- Idempotent loader keyed by legacy ID → new UUID in a `migration_map` table.
- Row-count and checksum comparison per table; SKU set equality; order totals recomputed from items and compared to stored totals; user email set equality.
- All money converted to `numeric(14,2)` PKR; no float arithmetic in the loader.
- Document numbers: bootstrap `document_sequences` above `max(existing)` per type; migrated orders receive `LLH-SO-…` numbers in chronological order, never reused.
- Customers without accounts get `LLH-CUS-…` numbers; the two staff users keep Firebase UIDs as `users.firebase_uid`.
- Re-run the loader from scratch must produce identical counts (idempotency proof).

Exit gate: reconciliation report all green; spot-check 10 products, 10 orders, 2 staff accounts in the staging UI.

---

## 7. Phase M4 — Identity cutover preparation

1. Confirm both staff accounts exist in the **production** project's Firebase Auth (already proven) and in staging (recreate for tests).
2. Set custom claims (`role`, `org_id`) via Admin SDK script; write `users`/`user_roles`/`user_locations` rows.
3. Enable MFA policy for privileged roles (staging first).
4. Verify `beforeSignIn` blocks disabled accounts; role change forces token refresh.
5. Delete the legacy scrypt login route from production builds at cutover (not before staging proves Firebase-only login for every role).

Exit gate: every role can sign in on staging via Firebase only; permission matrix test green; disabled user blocked immediately.

---

## 8. Phase M5 — Application migration (Next.js)

Route parity table (all must resolve on staging before cutover):

| Legacy path | Next.js destination | Notes |
|---|---|---|
| `/`, `/shop`, `/men`, `/women`, `/product/[slug]` | App Router pages | SEO metadata, structured data |
| `/collections` | redirect → `/shop` | preserve existing behaviour |
| `/bespoke`, `/heritage`, `/craftsmanship`, `/size-guide`, `/reviews`, `/contact` | static/RSC pages | copy and components reused |
| `/cart`, `/checkout`, `/track`, `/account`, `/orders` | RSC + client islands | checkout via server action + `@transaction` |
| `/admin/**` | SSR-guarded route group | server-side permission check per request |
| `/pos`, `/factory` | new SSR routes | Phase 3/5 |
| `/studio` | no route (inactive), code retained | unchanged policy |

API mapping (Express → target):

| Express route group | Target |
|---|---|
| `/api/auth/*` | Firebase Auth + `beforeSignIn` hook + `__session` cookie |
| `/api/products`, `/api/categories` | SQL Connect queries |
| `/api/checkout`, `/api/orders` | `placeOrder` `@transaction` + `sales` Functions |
| `/api/admin/*` (products, orders, customers, content, reviews, team, settings) | SQL Connect mutations with `@check` + Functions for privileged actions |
| `/api/uploads` | callable Function → Storage signed upload |
| `/api/studio/*` | unchanged worker behind Function proxy |

Rules:

- No route is considered migrated until it has an automated test or a scripted acceptance check.
- Keep the Vite SPA deployed on production Hosting untouched until Phase 7 approval.

Exit gate: staging passes acceptance Tests 2–4 (ecommerce, pricing, measurements) and the admin console works with real roles.

---

## 9. Phase M6 — Storage migration

1. Create bucket + `storage.rules` (public product media only; private prefixes deny-by-default).
2. Upload product images with stable object names; write paths into SQL Connect; verify checksums.
3. Verify rules with the emulator: anonymous read of a public product image succeeds; anonymous read of `customers/*` fails; staff read of own-location customer files succeeds.
4. Keep Hosting-served copies until cutover; then update image URLs to Storage/CDN and re-check CSP `img-src` (must add `https://firebasestorage.googleapis.com` and the Storage download host).

Exit gate: no broken images on staging; rule test suite green.

---

## 10. Phase M7 — Production cutover

Preconditions: all ten acceptance tests signed off on staging; backups verified; owner approval recorded; rollback rehearsed.

Sequence (one environment at a time, out of hours):

1. Final SQLite snapshot + export; Cloud SQL backup taken.
2. Apply schema to production Cloud SQL; run ETL; reconciliation report reviewed.
3. Deploy Functions, SQL Connect, Storage rules; smoke-test with staff accounts.
4. App Hosting rollout for the Next.js app; keep Hosting site serving static assets and redirects.
5. Point the production Hosting rewrites at the App Hosting backend (or serve the Next.js app through Hosting as designed); verify all routes.
6. Run acceptance Tests 1–10 against production with test data then cleaned/marked.
7. Monitor 48h: error rate, SQL latency, auth failures, cost.

**Rollback**: restore previous Hosting release, revert rewrites to the static SPA, keep the new database intact (additive), re-point DNS only if a domain change was involved (none planned). SQLite remains the fallback read source until owner sign-off.

---

## 11. Post-cutover

- Archive SQLite and exports (read-only) for one release cycle; delete nothing without owner sign-off.
- Retire `apps/api` scrypt auth and session code paths; keep tests migrated to the new services.
- Update `PROJECT_STATUS.md`, runbooks, and staff instructions.
- Schedule first Cloud SQL restore drill within 30 days of launch.

---

## 12. Risk register (migration-specific)

| Risk | Mitigation |
|---|---|
| Wrong project targeted | confirm project of record before M1; explicit `--project` on every command |
| Sequence gaps/reuse | allocate inside transaction; bootstrap above max; reconciliation query |
| Lost images | checksum copy, keep originals, verify counts |
| Auth lockout of staff | staging rehearsal per role; owner + super_admin tested last; recovery procedure documented |
| CSP blocks Storage/Auth/App Hosting | update CSP in the same change as URL changes; test in staging |
| Duplicate orders on retry | idempotency keys + unique indexes; ETL idempotent |
| Cost surprise | budget alerts and staging instance sizing before enablement |
| Environment drift | one `firebase use` alias per shell; config via env vars; no manual console edits without recording them |
