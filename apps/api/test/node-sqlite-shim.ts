import { createRequire } from 'node:module';

// Vite 6 cannot resolve node:sqlite (predates the builtin), so tests load it
// through a runtime require instead of a statically analysed import.
const require = createRequire(import.meta.url);

export const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (path: string) => {
    exec(sql: string): void;
    prepare(sql: string): unknown;
    close(): void;
  };
};
