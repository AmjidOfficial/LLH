# Legacy Leather House 360 — Security Plan

Date: 2026-12-03
Applies to: storefront, admin/ERP console, POS, SQL Connect schema and operations, Cloud Functions, Cloud Storage, Firebase Auth, Flutter apps.
Must be read with `PROJECT_AUDIT.md` (current state), `FIREBASE_ARCHITECTURE.md` (trust boundaries) and `DATABASE_SCHEMA.md` (data model).

---

## 1. Security objectives

1. Customers' identity, contact and measurement data are confidential.
2. Financial records are accurate, complete and tamper-evident.
3. Only authorised staff can perform privileged actions, at authorised locations, verified server-side.
4. No secret material (service keys, DB credentials, tokens) ever reaches the browser or Git history.
5. Payment state changes only on verified facts — never simulated.
6. Every privileged action is auditable.

---

## 2. Data classification

| Class | Examples | Controls |
|---|---|---|
| Secret | DB credentials, worker/service tokens, signing secrets, TOTP seeds | Env/secret manager only; never in frontend, Git, or logs |
| Confidential (PII) | Phone, email, address, CNIC, measurements, photos, order history | Auth + role checks, encryption at rest for CNIC, masking in lists, consent records |
| Financial | Invoices, payments, journals, payroll | Immutable ledgers, restricted permissions, audit trail, backup protection |
| Internal | Costs, supplier prices, stock levels | Staff-only permissions |
| Public | Catalogue, published content, policies | Normal CDN caching |

CNIC is optional and, when stored, encrypted at the application layer (AES-256-GCM, key in secret
manager) with a keyed hash for duplicate detection. It is masked (`••••-•••••••-•`) in all list views.

---

## 3. Authentication

- **Firebase Authentication** (email/password) is the only browser sign-in path from Phase 1.
  The legacy scrypt `/api/auth/login` is removed from production routes (test-only or deleted).
- **Password policy**: ≥10 chars, letter + digit, blocklist; enforced server-side.
- **MFA (TOTP)**: mandatory for `super_admin`, `owner`, `general_manager`, `accountant`; supported for
  all staff. Enrolment enforced at next login; recovery codes issued once and hashed.
- **Reset**: Firebase reset flow; successful reset revokes all sessions and increments a
  `session_epoch` so existing tokens die.
- **Throttling**: per-IP (existing) + per-account exponential backoff; lockout after repeated failures
  with alert; never disclose whether an email exists.
- **Sessions**: random 256-bit token, SHA-256 at rest, 7-day absolute / configurable idle timeout,
  rotation on privilege change, revoke-all action, cleanup job (exists).

---

## 4. Authorisation

- Server-side permission check on **every** route (`requirePermission` / service-level guards).
  Hiding UI controls is ergonomics only.
- Permission catalogue covers view/create/edit/delete/approve/cancel/refund/discount/export/
  financial/location, grouped by domain (brief §5).
- Location scoping: managers/cashiers restricted via `user_locations`; API rejects cross-location
  reads/writes unless the role is org-wide.
- Sensitive separations enforced by default role matrix: cashier ≠ accounting access; production staff
  ≠ pricing; store manager ≠ other branches; owner/super_admin have management controls.
- **SQL Connect authorisation is the data-layer control**: `@auth(level: USER)` on every private
  query/mutation; `@check` expressions for role and location predicates; `@redact` for CNIC,
  measurement values, salary and bank fields. A permission that cannot be expressed in `@check`
  is enforced in a Functions/Next.js server helper before the mutation runs.
- **Postgres RLS** is defence-in-depth only: SQL Connect connects with a service identity, so
  per-end-user RLS is *not* assumed. Do not design any control that depends on RLS alone.
- Tests: a role/permission matrix test suite asserts 401/403/200 per operation and per role against
  the SQL Connect emulator.

---

## 5. Application security controls

| Threat | Control |
|---|---|
| SQL injection | Parameterised queries everywhere; no string-built SQL; allow-list sort columns |
| XSS | React escaping; no `dangerouslySetInnerHTML` on user content; strict CSP (hosting) |
| CSRF | SameSite=Lax cookies + origin allow-list on mutations; double-submit CSRF token when the API becomes remotely hosted |
| IDOR | Every fetch scoped by org/location/customer ownership; IDs are UUIDs, not guessable sequences |
| Mass assignment | zod schemas with explicit fields; never spread request bodies into queries |
| Upload abuse | MIME/size limits, memory upload, random object keys, private storage, signed URLs with expiry, consent gate for customer photos |
| Enumeration | Uniform 404 for other users' orders; generic auth errors; masked emails in tracking |
| Duplicate transactions | Idempotency-Key required and unique per operation; replay returns original |
| Oversell | Row-locked stock checks; ledger-derived availability; 409 on conflict |
| Replay/webhooks | Signature verification + idempotent processing (payment gateways, when added) |
| DoS | Rate limits (auth, checkout, uploads, POS sync), body size caps, pagination caps |

Helmet is enabled (CSP disabled at API is acceptable for JSON; hosting CSP is strict). HSTS,
nosniff, frame-deny, referrer policy and permissions policy are set at Firebase Hosting.

### 5.1 Firebase platform controls

| Service | Control |
|---|---|
| Firebase Auth | Email verification before checkout/measurements; password reset; MFA for privileged roles; disabled accounts blocked in `beforeSignIn`; token revocation on role change (`revokeRefreshTokens`); authorised domains limited to production/staging/localhost |
| Custom claims | Coarse role/org only; never trusted from the client; refreshed after every role change; verified by Functions/SQL Connect, not read from local storage |
| App Check | reCAPTCHA Enterprise (web) + Play Integrity/DeviceCheck (mobile); monitoring mode during staging, **enforced** only after callable/Function/SQL Connect traffic is clean; protects Auth, Functions and SQL Connect endpoints |
| SQL Connect | `@auth`/`@check`/`@redact` on every type and operation; no admin operations exposed to clients; generated SDK only, no raw GraphQL passthrough; operation volume limited by query design (pagination, no wide scans) |
| Cloud Functions | All callables verify App Check + Auth; input validated with zod; least-privilege service account; secrets from Secret Manager; egress restricted to required hosts; per-user rate limits in `rate_limits` |
| Cloud Storage | Rules default-deny; public read limited to `products/**` and `collections/**` for published items; private prefixes require role + ownership; no list on private paths; signed URLs short-lived; uploads validated in a callable before the write |
| App Hosting / SSR | `__session` cookie HttpOnly/Secure/SameSite; middleware verifies the ID token on every private route; no privileged SDK on the client; server-only env vars never prefixed `NEXT_PUBLIC_` |
| Hosting headers | Strict CSP updated when Storage/Auth/SQL Connect hosts are added; no `unsafe-eval`; frame-deny retained |

---

## 6. Secrets and environment

- `.env` git-ignored; `.env.example` documents keys without values (already true).
- Production values live in **Secret Manager / App Hosting secrets**; Functions read them via
  `defineSecret`; never in the repo, build artifacts or client bundle.
- `MEDIA_SIGNING_SECRET` must be strong in production (enforced by config guard) until Storage
  signed URLs replace it.
- Firebase **web** API key is public by design; no service-account private keys exist in the repo
  (verified 2026-12-03). `serviceAccountKey.json` must never be committed; CI uses workload identity
  or Application Default Credentials.
- Rotation runbook: DB password, signing secret, worker tokens, TOTP recovery batch, Firebase service
  credentials (if ever used). Rotations logged in `PROJECT_STATUS.md`.

---

## 7. Encryption and backups

- TLS everywhere (HSTS preload at hosting; API behind TLS-terminating proxy).
- Postgres: encryption at rest via managed disk encryption; TLS in transit; Cloud SQL
  automated backups + point-in-time recovery enabled at creation.
- PII fields: CNIC encrypted (app-level); measurement photos in private storage; signed access only.
- Backups: Cloud SQL nightly automated backup + PITR (production), 30-day retention, encrypted at rest;
  Storage object versioning for private prefixes; monthly restore drill with recorded outcome
  (see `docs/BACKUP_RESTORE.md` for the current drill procedure).
- Backups are access-controlled separately from application staff.

---

## 8. Ledger integrity and audit

- Stock and accounting ledgers are append-only; corrections are reversal entries.
- Posted journal entries are immutable; period close locks them.
- `audit_logs` append-only with actor, entity, before/after (for sensitive fields), IP and timestamp;
  writes happen inside the same transaction as the mutation.
- Price overrides, discounts above threshold, refunds, role changes, user disablement and data
  exports are always audited and (where required) approved.

---

## 9. Payment security

- No card data is stored or logged (PAN/CVV never touch LLH systems).
- Online gateways, when added, are tokenised/hosted-field integrations; callbacks verified by
  signature and amount; payment marked paid only after verified confirmation.
- COD/bank/manual verification: staff action only, permission-gated, with reference and audit row.
- Refunds always reference the original payment; partial refunds summed and capped.

---

## 10. Privacy and data subject rights

- Consent records for measurements, photos and marketing (`customer_consents`).
- Customer photos: private, consent-gated, 24-hour retention for try-on/processing, explicit deletion.
- Access/deletion process: staff workflow with permission `customers.privacy.manage`; deletion
  anonymises PII while preserving financial records required for accounting (documented, lawful).
- Data exports are permission-gated and audited.
- Measurement access restricted to authorised roles; all access audited.

---

## 11. POS and offline security

- POS requires an authenticated staff session + open shift; device binding optional.
- Offline queue encrypted at rest (IndexedDB with key derived from session), signed payloads.
- Sync uses idempotency keys; server rejects duplicates; conflicts surfaced, never auto-overwritten.
- Shift close requires counted cash; variance recorded and reviewed.
- Device loss: session revoke-all; device registry with last-seen and force-logout.

---

## 12. Monitoring and response

- Structured logs without secrets/PII; error tracking with alerting.
- Alerts: repeated auth failures, permission-denied spikes, failed sync conflicts, backup failures,
  ledger reconciliation mismatches.
- Incident response: contain (revoke sessions/keys) → assess → fix → review → record.
- Vulnerability management: dependency audit in CI; monthly review; security report at launch (§29).

---

## 13. Security acceptance checklist (per phase)

- [ ] New endpoints have server-side permission checks + tests.
- [ ] New tables have org/location scoping and FK/CHECK constraints.
- [ ] New SQL Connect operations carry `@auth` and, where relevant, `@check`/`@redact`.
- [ ] New callables verify App Check + Auth and validate input.
- [ ] New Storage prefixes have rules tests (anonymous deny, role allow).
- [ ] New PII fields are classified; encryption/masking applied if confidential.
- [ ] New money/inventory operations use transactions + idempotency.
- [ ] New ledgers are append-only with reversal paths.
- [ ] Audit entries exist for privileged actions.
- [ ] No secrets in frontend bundle or Git; dependency audit clean.
- [ ] Rate limits on any new public endpoint.

---

## 14. Known gaps to close (from audit §K)

| Gap | Phase |
|---|---|
| Project ambiguity / wrong-target deploy risk | 0–1 |
| MFA for privileged roles | 1 |
| Dual auth path removal (scrypt + API sessions) | 1 |
| Per-account lockout / backoff | 1 |
| SQL Connect `@auth`/`@check` + location scoping | 1–2 |
| App Check (monitor → enforce) | 1 |
| Cloud SQL backups + PITR + restore drill | 1 (staging), 7 (production drill) |
| CNIC/measurement encryption | 1 |
| Storage rules + signed URLs + bucket creation | 2 |
| Immutable ledgers + period close | 2–4 |
| SSR session cookie + route guards | 1 (with App Hosting) |
| Try-On Studio inactive (no routes/navigation) per brief §3 | 0 — done 2026-12-03 |
| Git history + CI checks | 0 |
