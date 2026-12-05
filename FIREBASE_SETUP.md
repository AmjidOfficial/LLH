# Firebase Setup — current state and owner actions

Last verified: 2026-12-04. There is exactly one Firebase project: **`legacy-leathers`**
(974463386256, Spark plan). The earlier project was deleted permanently; nothing in this
repository references it any more, and no data or accounts were carried over.

## 1. Project and web apps

| Item | Value |
|---|---|
| Project | `legacy-leathers` |
| Project number | `974463386256` |
| Hosting site | `legacy-leathers` → https://legacy-leathers.web.app |
| Web app (Hosting-linked) | `1:974463386256:web:f5f4d7f637026678ff4e15`, measurement `G-SXDZL07FTT` |
| Second web app | `1:974463386256:web:20de5c616b96017dff4e15`, linked to the unused `legacyleathers` site |

`apps/web/src/lib/firebase.ts` reads `VITE_FIREBASE_*` overrides and falls back to the
Hosting-linked app above. The second app is harmless (same project, same API key) but the
code intentionally uses only the Hosting-linked one.

## 2. Authentication

Email/Password is **enabled** as of 2026-12-04. Verified by a direct Identity Toolkit
probe: sign-in now returns `INVALID_LOGIN_CREDENTIALS` instead of `CONFIGURATION_NOT_FOUND`,
which means the Auth configuration exists.

The accounts themselves do **not** exist yet (verified: `accounts:createAuthUri` did not
report `owner@legacyleatherhouse.pk` as registered). Recreate them:

1. https://console.firebase.google.com/project/legacy-leathers/authentication/users
2. **Add user** → `owner@legacyleatherhouse.pk` with a password you choose.
3. Repeat for `amjid@legacyleatherhouse.pk` when needed.
4. Authorised domains must include `legacy-leathers.web.app` and `localhost`.

The owner email is granted staff rights automatically by the client and by
`firestore.rules` (email check), so no custom claim is required for `owner@`.
Other staff roles (`super_admin`, etc.) need custom claims, which require an Admin SDK
service account — deliberately not stored in this repository. Until then, `amjid@` can
sign in but will only have customer rights.

## 3. Firestore

- Database `default` (asia-south1, Native mode).
- Rules: `firestore.rules` (staff claims/owner email for admin + POS, public catalogue and
  approved reviews, get-only tracking and checkout documents).
- Indexes: `firestore.indexes.json`.
- Rules and indexes are deployed with `firebase deploy --only firestore:rules,firestore:indexes`.

## 4. Hosting deployment

```bash
cd llh
npm run build
npx firebase deploy --only firestore:rules,hosting
```

Current blocker: the Firebase CLI login has expired. The normal browser handshake fails
when routed through the local proxy (`Failed to make request to https://auth.firebase.tools/attest`),
so run the login with the proxy variables unset:

```bash
env -u HTTPS_PROXY -u HTTP_PROXY -u ALL_PROXY -u https_proxy -u http_proxy -u all_proxy \
  NODE_USE_ENV_PROXY=0 npx firebase login --reauth
```

firebase-tools 15.37 runs correctly on Node 24. Once logged in, the deploy above ships
`apps/web/dist`. The currently live bundle predates the migration and still points at the
deleted project, so sign-in on https://legacy-leathers.web.app stays broken until this
deploy runs.

## 5. What not to do

- Do not create, reference or deploy to the deleted project.
- Do not change custom domains or production routing without owner approval.
- Do not paste passwords, service-account JSON or API secrets into chat or the repository;
  this document must never contain account passwords.
- Do not report a deployment as successful without post-deploy checks.

## 6. Verification

```bash
npx firebase projects:list
npx firebase deploy --only firestore:rules,hosting
curl -s https://legacy-leathers.web.app/ | grep -o 'assets/index-[A-Za-z0-9_-]*\.js'
# live bundle must contain legacy-leathers.firebaseapp.com and no deleted-project id
```

Sign-in smoke test: create the owner user, sign in at
https://legacy-leathers.web.app/account?next=%2Fadmin, confirm `/admin` opens, reload the
page and confirm the session persists.
