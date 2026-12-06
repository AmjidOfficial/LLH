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
and must be recreated. Console access is gated on signed token claims and the owner email.

Verification update (2026-12-06): Firestore and Storage rules passed automated Emulator Suite tests in GitHub Actions. The Hosting Permissions-Policy allows camera access only on the same origin for user-initiated capture; microphone, geolocation and payment remain blocked. The rules are not yet confirmed deployed to production.

Known open items: Blaze/billing not active (Functions, App Check), no MFA yet, owner account recreation and Firebase CLI re-authorization remain, and the corrected bundle awaits deployment. See `PROJECT_STATUS.md` for the current status.
