# Legacy Leather House — full-stack storefront, atelier console and try-on platform

A local, self-contained build of the LLH platform: React storefront, RBAC admin console,
Node API with SQLite persistence, and a separately deployable FastAPI try-on worker.
Nothing in this repository touches the live Hatchable database or any production service.

Status: **local build, verified by an automated API suite and manual browser checks.**
See [docs/EXISTING_FEATURES.md](docs/EXISTING_FEATURES.md) for what is proven to work and
[docs/TECHNICAL_DEBT.md](docs/TECHNICAL_DEBT.md) for what is deliberately not finished yet.

## Layout

```
llh/
├── apps/
│   ├── api/                  Node 24 + Express 5 API, node:sqlite, migrations, seed
│   │   ├── migrations/       001_init.sql (19 tables), 002_bespoke_quotes.sql
│   │   ├── seed-assets/      the 12 catalogue photographs (JPEG) used by the seed
│   │   ├── src/              app.ts, routes/, lib/, tryon/, assistant/, db/
│   │   └── test/             vitest + supertest integration suite (46 tests)
│   └── web/                  React 19 + Vite 6 + react-router 7, hand-written CSS
│       └── src/              pages/ (storefront + admin), context/, components/, lib/
├── services/
│   └── tryon-worker/         FastAPI GPU worker (stateless; brings no model weights)
├── docs/                     audit, features, debt, roadmap
└── .env.example
```

## Quick start

Requires **Node >= 22.5** (the API uses the built-in `node:sqlite`). Node 24 is what this
build was developed and tested on.

```bash
cp .env.example .env            # adjust secrets before anything non-local
npm install
npm run db:seed                 # migrates + seeds 12 catalogue styles with the real
                                # catalogue photographs, 60 variants, 6 categories,
                                # 3 delivery zones, settings, owner account
npm run dev                     # API on http://127.0.0.1:4000, web on http://127.0.0.1:5173
```

The local seed creates the owner account `owner@legacyleatherhouse.pk`. Its development
password comes from `ADMIN_PASSWORD` in your untracked `.env`; no password is recorded here.
Firebase production accounts are created in the Firebase console and are unrelated to the seed.

The seed is intentionally honest: all 12 catalogue styles are `quotation_required` /
`availability_to_confirm`, so nothing is sellable until the atelier sets a verified price
and real stock in the console.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | API (tsx watch) + Vite dev server |
| `npm run build` | Type-check and build API (`dist/`) and web (`apps/web/dist/`) |
| `npm run typecheck` | Both workspaces, no emit |
| `npm test` | API integration suite against a throwaway SQLite DB (`apps/api/test-data`, deleted on each run) |
| `npm run db:migrate` / `db:seed` / `db:reset` | Local database lifecycle |

## Roles

`super_admin` (owner), `admin`, `inventory_manager`, `content_manager`, `order_manager`,
`customer`. Permissions are defined in `apps/api/src/lib/rbac.ts` and enforced per route;
the console mirrors them. Only the super admin can create staff accounts.

## Try-on engine

**Inactive per brief §3:** the storefront studio and admin Try-on pages are not routed or linked.
The worker and its configuration remain below for future activation only.

When reactivated, the studio and admin page always show the real engine state. Without a worker,
the API returns `503` with the reason and the UI says the engine is awaiting a GPU worker — it
never fabricates a result.

To connect a real engine:

1. Deploy `services/tryon-worker` to a GPU host (Docker image included).
2. Supply a commercially licensed model through `MODEL_ADAPTER=entrypoint` and
   `MODEL_ENTRYPOINT=module:function`, then set `MODEL_LICENSE_CONFIRMED=true`
   (the worker refuses to load weights without it).
3. Point the API at it: `TRYON_PROVIDER=http`, `TRYON_WORKER_URL=...`,
   `TRYON_WORKER_TOKEN=...`.

Customer photos are processed statelessly, stored privately with signed URLs, and deleted
after `TRYON_RETENTION_HOURS` (default 24). No training happens without separate consent.

## Admin photo assistant

The catalogue console can draft product fields from a photograph. The assistant is a thin
adapter around a vision model the operator controls; no model is bundled and no result is
invented locally.

- `POST /api/admin/assistant/product-suggestions` (multipart `photo`, permission
  `catalog:write`) sends the image plus the current catalogue context (categories, existing
  colours/leather types/titles) to `ASSISTANT_URL` and returns per-field suggestions with
  a confidence score.
- Only editable text/select fields are suggested: title, subtitle, description, department,
  category, leather type, material, colour, sizes. Price, stock and SKU are explicitly
  excluded — the response lists them under `atelierOnly` with the reason.
- Unconfigured (`ASSISTANT_PROVIDER=unavailable`, the default): the endpoint returns
  `status: "unavailable"` with the reason and the UI shows that notice instead of fields.
- Configured but unreachable or malformed: the endpoint fails with `502` — never a
  placeholder answer.
- The contract for a self-hosted model: accept multipart `image` + `context` (JSON) and
  reply `{ suggestions: { title, subtitle, … }, notes: [] }`. Entries may be plain strings
  or `{ value, confidence, note }`; `category` may be a slug or name.
- Suggested values only fill the form in the browser; nothing is saved until the admin
  reviews the fields and presses Save.

The web console embeds this in two places: “Start from a photograph” on the new-piece page
and “Read the upload for suggestions” inside the Photographs tab of an existing piece.

## Deployment notes

- **Web** — static Vite build, deployable to any static host. Firebase Hosting for
  `legacy-leathers.web.app` is pre-configured (`firebase.json`, `.firebaserc`); see
  [docs/FIREBASE_HOSTING.md](docs/FIREBASE_HOSTING.md) for the exact commands.
- **API** — a long-running Node service. It needs a persistent disk for the SQLite file
  and private media, or a completed Postgres/object-storage port (see the roadmap).
  Firebase Hosting cannot proxy to an external API, so run the site and API on one origin
  (`/api`, `/media` reverse-proxied) — see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) and
  `Dockerfile.api`.
- **Try-on worker** — GPU host running the provided Docker image.
- Secrets live only in server environment variables; nothing sensitive is compiled into
  the frontend.

## Documentation

- [docs/PROJECT_AUDIT.md](docs/PROJECT_AUDIT.md)
- [docs/EXISTING_FEATURES.md](docs/EXISTING_FEATURES.md)
- [docs/TECHNICAL_DEBT.md](docs/TECHNICAL_DEBT.md)
- [docs/IMPLEMENTATION_ROADMAP.md](docs/IMPLEMENTATION_ROADMAP.md)
- [docs/FIREBASE_HOSTING.md](docs/FIREBASE_HOSTING.md)
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- [services/tryon-worker/README.md](services/tryon-worker/README.md)
