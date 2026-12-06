# Security — quick reference

Full policy and controls: [`SECURITY_PLAN.md`](SECURITY_PLAN.md).

Invariants (updated 2026-12-04):

- Firebase is the only identity source; roles are verified server-side. Hiding UI is never the control.
- No secrets in the repository or client bundle: no service-account JSON, no private keys, no staff passwords.
  Public Firebase web config (apiKey, appId, authDomain) is safe by design.
- Storage and database rules default to deny; customer photos and CNIC data are private and permission-scoped.
- Posted financial records are immutable; corrections are reversals, never silent edits.
- No simulated payments, fake inventory or fabricated AI results.
- Production changes require owner approval; backups precede destructive work.
- The Try-On Studio stays disabled and unreachable while its code is retained.

Current state (2026-12-04): there is one project, `legacy-leathers`. Its Firestore database exists;
comprehensive staff/public rules are in `firestore.rules` and `storage.rules` and ship with the pending
deploy. Auth (Email/Password) is enabled, but the staff accounts were deleted with the previous project
and must be recreated. Privileged access is now gated on a verified Firebase custom claim (`role=super_admin`); email-only owner fallback has been removed from Firestore and Storage rules.

Verification update (2026-12-06): Firestore and Storage rules passed automated Emulator Suite tests in GitHub Actions. The Hosting Permissions-Policy allows camera access only on the same origin for user-initiated capture; microphone, geolocation and payment remain blocked. The rules are not yet confirmed deployed to production.

Known open items: Blaze/billing not active (Functions, App Check), no MFA yet, owner account recreation and Firebase CLI re-authorization remain, and the corrected bundle awaits deployment. See `PROJECT_STATUS.md` for the current status.


## Security remediation update — 2026-12-06

The release branch now contains additional fail-closed controls (not yet deployed):

- Firestore and Storage no longer grant staff access from the owner email alone.
- Super Admin callable authorization requires a verified email and the signed Firebase custom claim; Firestore profile role fields are not accepted as authority.
- Client-side writes to orders, checkout sessions, POS sales, inventory movements, purchases and expenses are denied. Audit events are append-only and actor-bound; order and bespoke tracking updates are field-limited.
- Customer profile updates cannot change role, status, email or claims.
- Product stock and variant quantities are protected from direct client updates. Trusted callables now handle inventory adjustments, variant stock editing and POS sale posting.
- Trusted callables also handle purchase/expense entries, order status transitions, payment status updates and cancellation stock restoration.
- Checkout now calls a Firebase Functions Gen 2 callable. It validates submitted product prices and availability on the server, checks configured payment methods, and reserves stock plus writes the order/tracking/idempotency records in one Firestore transaction.
- Emulator tests now cover owner-email-only denial, customer/admin role escalation, direct order creation, inventory tampering and protected ledgers.

Remaining release gates: deploy Functions Gen 2 (Blaze required), initialise and enforce App Check after the web client is configured, complete App Check setup and callable integration testing for POS, inventory, finance and order lifecycle, complete tracking rate limiting and customer recovery/OTP, provision the owner custom claim securely, and complete live end-to-end testing. Do not create the owner account or deploy until the owner bootstrap procedure has been completed.
