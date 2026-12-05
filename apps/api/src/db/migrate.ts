import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { paths } from '../env.js';
import { db, all, run, transaction } from './index.js';

const TRACKING_TABLE = `CREATE TABLE IF NOT EXISTS _migrations (
  id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
)`;

export function migrate(): string[] {
  db().exec(TRACKING_TABLE);
  const applied = new Set(all<{ id: string }>('SELECT id FROM _migrations').map((r) => r.id));
  const files = fs
    .readdirSync(paths.migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const ran: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(paths.migrationsDir, file), 'utf8');
    transaction(() => {
      db().exec(sql);
      run('INSERT INTO _migrations (id, applied_at) VALUES (?, ?)', [file, new Date().toISOString()]);
    });
    ran.push(file);
    console.log(`[db] applied ${file}`);
  }
  return ran;
}

export function pendingMigrations(): string[] {
  db().exec(TRACKING_TABLE);
  const applied = new Set(all<{ id: string }>('SELECT id FROM _migrations').map((r) => r.id));
  return fs
    .readdirSync(paths.migrationsDir)
    .filter((f) => f.endsWith('.sql') && !applied.has(f))
    .sort();
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  const ran = migrate();
  console.log(ran.length ? `[db] ${ran.length} migration(s) applied` : '[db] already up to date');
}
