# Deployment runbook

> **Historical (pre-Firebase-only).** This runbook describes deploying the Express + SQLite API. Under the 2026-12-03 Firebase-only directive the API retires at cutover; the target is Next.js on App Hosting with SQL Connect. See `FIREBASE_ARCHITECTURE.md` and `MIGRATION_PLAN.md`. Kept for the transition period only.

Two independent pieces ship from this repository:

| Piece | What it is | Where it runs today |
| --- | --- | --- |
| Storefront (`apps/web`) | Static React build, catalogue, contact, WhatsApp/call | Firebase Hosting, **https://legacy-leathers.web.app** |
| API + SQLite (`apps/api`) | Auth, orders, inventory, admin console, try-on queue | Not deployed yet |

The storefront keeps working without the API (bundled catalogue fallback, WhatsApp ordering), but
sign-in, cart checkout, reviews and the admin console need the API reachable at the same origin as
the site (`/api/...`).

## API environment

Copy `.env.example` and set at minimum:

```
NODE_ENV=production
PORT=4000
WEB_ORIGIN=https://legacy-leathers.web.app
DB_PATH=/data/llh.db                 # absolute path on a persistent volume
STORAGE_DIR=/data/storage            # private photos/results; never inside a web root
MEDIA_SIGNING_SECRET=<32+ random characters>
ADMIN_EMAIL=<owner email>
ADMIN_PASSWORD=<strong, unique; never the seed default>
ADMIN_NAME=<owner display name>
TRUST_PROXY=1                        # when behind Caddy/nginx/Cloud Run
```

Generate a signing secret with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Production refuses to boot with the development `MEDIA_SIGNING_SECRET`, and `db:seed` refuses the
default/weak `ADMIN_PASSWORD` when `NODE_ENV=production`.

First boot applies migrations automatically. Seed once with `npm run db:seed -w apps/api` (it is
idempotent) before the first real login.

## Option A — single VM with Caddy (recommended)

SQLite plus on-disk media need a persistent disk, so one small VM is the cheapest correct host.

```bash
git clone <repo> && cd llh
npm ci
npm run build -w apps/api
npm run build:web
npm run db:seed -w apps/api       # with production env loaded
cd apps/api && node dist/index.js # or a systemd unit with WorkingDirectory=<repo>/apps/api
```

Caddy (same origin for site and API, automatic HTTPS):

```
legacyleathers.example {
    root * /srv/llh/apps/web/dist
    handle /api/* {
        reverse_proxy 127.0.0.1:4000
    }
    handle /media/* {
        reverse_proxy 127.0.0.1:4000
    }
    try_files {path} /index.html
    file_server
}
```

Keep `/data` (DB and storage) on a volume, back it up nightly, and set `WEB_ORIGIN` to the exact
HTTPS origin. Once the custom domain is live, update `apps/web/index.html` canonical/OG URLs,
`public/sitemap.xml`, and `VITE_GA_MEASUREMENT_ID`'s GA4 data stream domain allowlist.

## Option B — container

`Dockerfile.api` builds the API with a `/data` volume and a healthcheck. It was authored but **not
built on this machine** (Docker is not installed here), so build it before relying on it:

```bash
docker build -f Dockerfile.api -t llh-api .
docker run -d --name llh-api -p 4000:4000 \
  --env-file .env.production -v llh-data:/data llh-api
```

Firebase Hosting cannot reverse-proxy to an arbitrary external host. If the API runs on another
domain, the API needs CORS + cross-site cookie work that is **not implemented**; serving site and
API from one origin (Option A, or a load balancer in front of both) avoids that.

Cloud Run note: the container needs a writable persistent volume for `/data`. Plain Cloud Run disks
are ephemeral and SQLite on Cloud Storage FUSE is not safe; a Filestore/NFS mount or a VM is
required.

## Verify a deployment

```bash
curl -sS https://<host>/api/health                 # {"status":"ok",...}
curl -sSI https://<host>/api/storefront | grep -i strict-transport
curl -sS https://<host>/shop -o /dev/null -w '%{http_code}\n'   # 200 SPA fallback
```

Then sign in at `/account` with the owner account, open `/admin`, create a test draft piece, and
delete it. Confirm `/media/...` links expire (they are time-signed) and that try-on stays disabled
until a provider and real garment photography exist.

## Remaining owner decisions

- Where the API is hosted and billed (VM vs Cloud Run + Filestore); no approved production database
  changes have been made.
- Custom domain and matching canonical/GA4 stream settings.
- Strong production `ADMIN_PASSWORD`; reset or remove the second seeded account whose password is
  unknown (`amjid@legacyleatherhouse.pk`).
- Real prices, stock and garment photography; try-on provider credentials.
- Analytics consent for EU/UK visitors before enabling outside Pakistan-focused traffic.