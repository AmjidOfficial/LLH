import { afterAll } from 'vitest';
import { env } from '../src/env.js';
import { seed } from '../src/db/seed.js';
import { closeDb } from '../src/db/index.js';

if (env.NODE_ENV !== 'test' || !env.DB_PATH.includes('test-data')) {
  throw new Error('Refusing to run tests against a non-test database. Check vitest.config.ts env.');
}

seed();

afterAll(() => {
  closeDb();
});
