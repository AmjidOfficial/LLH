import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const sqliteShim = fileURLToPath(new URL('./test/node-sqlite-shim.ts', import.meta.url));

export default defineConfig({
  resolve: {
    alias: [{ find: /^(node:)?sqlite$/, replacement: sqliteShim }]
  },
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    setupFiles: ['test/setup.ts'],
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
    env: {
      NODE_ENV: 'test',
      DB_PATH: './test-data/llh.db',
      STORAGE_DIR: './test-data/storage',
      MEDIA_SIGNING_SECRET: 'test-signing-secret-0123456789',
      WEB_ORIGIN: 'http://127.0.0.1:5173',
      ADMIN_EMAIL: 'owner@legacyleatherhouse.pk',
      ADMIN_PASSWORD: 'ChangeMe-1998',
      ADMIN_NAME: 'House Owner',
      TRYON_PROVIDER: 'unavailable',
      ASSISTANT_PROVIDER: 'unavailable'
    }
  }
});
