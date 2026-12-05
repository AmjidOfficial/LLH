import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../env.js';
import { closeDb } from './index.js';
import { migrate } from './migrate.js';

function removeIfExists(file: string) {
  for (const suffix of ['', '-wal', '-shm']) {
    const target = file + suffix;
    if (fs.existsSync(target)) {
      fs.rmSync(target, { force: true });
      console.log(`[db] removed ${path.basename(target)}`);
    }
  }
}

removeIfExists(paths.dbFile);
if (fs.existsSync(paths.storageDir)) {
  fs.rmSync(paths.storageDir, { recursive: true, force: true });
  console.log('[db] cleared private storage');
}
closeDb();
migrate();
console.log('[db] reset complete — run `npm run db:seed`');
