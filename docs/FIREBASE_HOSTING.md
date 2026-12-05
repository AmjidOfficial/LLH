# Firebase Hosting — `legacy-leathers.web.app`

> **Current architecture.** Static Vite SPA on Firebase Hosting, backed by Cloud Firestore
> through the data-layer facade in `apps/web/src/lib/atelierData.ts`. The future
> Next.js/App Hosting plan lives in `FIREBASE_ARCHITECTURE.md`.

The web app (`apps/web`) is a static Vite SPA. `firebase.json` and `.firebaserc` at the
repository root configure Firebase Hosting for project `legacy-leathers`, site
`legacy-leathers`, which serves `https://legacy-leathers.web.app`. The Firebase web-SDK
config in `apps/web/src/lib/firebase.ts` uses the Hosting-linked app
`1:974463386256:web:f5f4d7f637026678ff4e15` (GA4 `G-SXDZL07FTT`) and can be overridden
with `VITE_FIREBASE_*` variables.

## First-time setup

Run every command from the repository root (`llh/`), where `firebase.json` lives:

```bash
npm install -g firebase-tools
firebase login
firebase use legacy-leathers
npm run build
firebase deploy --only firestore:rules,hosting
```

If the CLI login fails at `auth.firebase.tools/attest` (local proxy), bypass the proxy
for the login command:

```bash
env -u HTTPS_PROXY -u HTTP_PROXY -u ALL_PROXY -u https_proxy -u http_proxy -u all_proxy \
  NODE_USE_ENV_PROXY=0 npx firebase login --reauth
```

`npm run build` builds the API type-check plus the SPA; `npm run build:web` builds only the
SPA when the API does not need rebuilding.

## What the configuration does

- `hosting.public` → `apps/web/dist` (the Vite production output).
- `rewrites` → every unmatched path serves `/index.html`, so client-side routes such as
  `/shop`, `/product/…`, `/admin/settings`, `/admin/pos`, `/pos`, `/account` and `/bespoke`
  survive a refresh or deep link.
- `headers` → hashed files under `/assets/**` are cached for one year as immutable;
  unhashed `/brand/**` and `/catalogue/**` images for one day; `index.html` is always
  revalidated so new deploys are picked up immediately. HSTS, CSP, `X-Frame-Options: DENY`
  and `Referrer-Policy: strict-origin-when-cross-origin` are set for every response.

## Project ID note

`.firebaserc` pins `"default": "legacy-leathers"` and `firebase.json` pins the same site
id, so deploys go to `https://legacy-leathers.web.app`. The account running the CLI must
have access to that project (Firebase Console → Project settings → Users and permissions).
This is the only project in use; there is no secondary deployment to target.

Note: site names are globally unique. Project `legacy-leathers` was briefly deleted and
restored on 2026-11-28; deploy requests fail with `TenantManagerException` while the
project's lifecycle state is not `ACTIVE`.

## SEO files and the canonical domain

`index.html` (canonical, Open Graph, Twitter card, JSON-LD), `public/robots.txt` and
`public/sitemap.xml` reference `https://legacy-leathers.web.app`. `public/manifest.webmanifest`
plus the PNG icons in `public/brand/` make the site installable from a mobile browser.
If you later attach a custom domain, update the canonical/OG URLs, the sitemap `<loc>`
entries and the robots sitemap line, then redeploy.

## API path behaviour

This deployment is static and has no Node API. Every `/api/*` request that Hosting answers
with `index.html`, 404, 405 or 501 is transparently handled by the Firestore data layer
(`apps/web/src/lib/api.ts` → `atelierData.ts`), so the catalogue, orders, bespoke requests,
reviews, accounts, admin console and POS all read and write Firestore directly. The old
"shop service is not connected" state is therefore gone.

If a hosted API is ever added, place its rewrite **above** the catch-all:

```json
"rewrites": [
  { "source": "/api/**", "run": { "serviceId": "<api-service-name>", "region": "<region>" } },
  { "source": "**", "destination": "/index.html" }
]
```

Media links (`/media/**`) must be proxied too, or product photographs will 404. Firebase
evaluates rewrites in order, so the API rule must come first.

## Custom domain

1. Open the Firebase Console → **Hosting** → the `legacy-leathers` site.
2. Choose **Add custom domain**, enter the domain, and follow the DNS instructions
   (an `A`/`AAAA` record or the provided TXT verification record).
3. Wait for certificate provisioning (usually minutes to a few hours), then verify
   `https://<domain>` and the SPA refresh behaviour.

## Analytics

GA4 is loaded as raw gtag from `apps/web/src/lib/analytics.ts`, configured by
`VITE_GA_MEASUREMENT_ID` (`G-SXDZL07FTT`, matching the Hosting-linked web app).
`VITE_FIREBASE_ANALYTICS_HOSTS` defaults to `legacy-leathers.web.app`.

Behaviour:

- Analytics initializes only in production builds whose hostname is in the allowlist.
  Local previews, Lighthouse runs and Firebase preview channels send no hits.
- The GA chunk loads after first paint and `navigator.doNotTrack === '1'` disables it.
- The landing page view is emitted by gtag `config`; SPA route changes are sent manually
  (one hit per route change). `/admin` routes are never tracked.
- Google signals and ad personalization are disabled in the gtag config.

Never commit a `serviceAccountKey.json` or any server secret.

Analytics sets cookies via gtag. Before launching for EU/UK traffic, update the privacy
policy to disclose analytics and add a consent gate.

## Post-deploy checks

- `/` renders the hero, market bar and the catalogue.
- `/shop`, `/shop?gender=men`, `/shop?gender=women` load.
- `/admin/settings`, `/admin/pos`, `/pos`, `/account` and `/bespoke` load on direct URL.
- Response headers include HSTS, CSP, `X-Frame-Options: DENY` and
  `Referrer-Policy: strict-origin-when-cross-origin`.
- The floating WhatsApp/call dock opens and closes with Escape.
- `/product/classic-biker-jacket` renders on direct load and on refresh.
- `/#custom` scrolls to the builder; summary copy, email and WhatsApp actions work.
- Soft-404: unknown paths show the styled not-found page.
- `/manifest.webmanifest`, `/robots.txt`, `/sitemap.xml` and `/brand/icon-512.jpg` return 200.
- The live bundle references `legacy-leathers.firebaseapp.com` and no deleted project id.
