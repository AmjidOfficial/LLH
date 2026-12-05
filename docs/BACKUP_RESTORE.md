# Backup and Restore — Legacy Leather House

Updated: 2026-12-03
Applies to the SQLite database and private storage during the pre-PostgreSQL phase. Postgres backup
policy is defined in `SECURITY_PLAN.md` §7 and takes over at Phase 1 cutover.

---

## What exists today

| Data | Location | Backed up? |
|---|---|---|
| Database (`llh.db`) | `apps/api/data/llh.db` | Manual snapshot (this document) |
| Private media | `apps/api/storage/` | Manual copy (this document) |
| Catalogue seed assets | `apps/api/seed-assets/` | In Git |
| Customer/product JSON export | `GET /api/admin/export/backup.json` (staff) | On demand |

Snapshots live in `apps/api/data/backups/` and are deliberately **git-ignored** (they contain
customer data).

---

## Create a snapshot

Use SQLite's consistent copy (`VACUUM INTO`), not a raw file copy while the API is writing.

```bash
cd apps/api
node -e "
const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const stamp = new Date().toISOString().slice(0,10);
const out = 'data/backups/llh-' + stamp + '.db';
if (fs.existsSync(out)) fs.rmSync(out);
const db = new DatabaseSync('data/llh.db');
db.exec(\"VACUUM INTO '\" + out + \"'\");
db.close();
console.log('snapshot', out);
"
cp -r storage data/backups/storage-$(date +%F)
```

Stop the API first for a fully quiescent backup, or accept that `VACUUM INTO` gives a
transaction-consistent point-in-time copy while running.

---

## Verify a snapshot (restore drill)

Always restore to a scratch file first; never overwrite the live DB during a drill.

```bash
cp data/backups/llh-YYYY-MM-DD.db data/backups/restore-drill.db
node -e "
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('data/backups/restore-drill.db', { readOnly: true });
for (const sql of [
  'PRAGMA integrity_check',
  'SELECT COUNT(*) FROM products',
  'SELECT COUNT(*) FROM product_variants',
  'SELECT COUNT(*) FROM users',
  'SELECT COUNT(*) FROM _migrations'
]) console.log(sql, db.prepare(sql).get());
db.close();
"
rm data/backups/restore-drill.db
```

Expected baseline values (2026-12-03): integrity `ok`, 12 products, 60 variants, 2 users,
3 migrations. Counts differ once real orders/customers exist — verify against the source DB instead.

---

## Restore procedure (disaster recovery)

1. Stop the API.
2. Move the damaged DB aside (never delete): `mv data/llh.db data/llh.db.damaged-$(date +%F)`.
3. Copy the chosen snapshot into place: `cp data/backups/llh-YYYY-MM-DD.db data/llh.db`.
4. Restore `storage/` from the matching `storage-YYYY-MM-DD` copy if media is affected.
5. Start the API; check `GET /api/health` returns `ok`.
6. Spot-check: products count, one product page, one order lookup (if orders exist), admin login.
7. Record the restore (date, snapshot, reason, verification) in `PROJECT_STATUS.md`.

---

## Drill log

| Date | Snapshot | Checks | Result |
|---|---|---|---|
| 2026-12-03 | `llh-2026-12-03.db` (376,832 bytes) | integrity ok · 20 tables · 12 products · 60 variants · 2 users · 5 settings · 3 migrations · roles admin/super_admin | **Passed** |

---

## Phase 1 change

At PostgreSQL cutover, this document is superseded by managed automated backups + PITR; the SQLite
file is archived read-only for one release cycle and restored only for historical reference.
