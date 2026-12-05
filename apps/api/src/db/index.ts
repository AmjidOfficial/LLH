import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { env, paths } from '../env.js';

let instance: DatabaseSync | null = null;
let depth = 0;

export function db(): DatabaseSync {
  if (instance) return instance;
  fs.mkdirSync(path.dirname(paths.dbFile), { recursive: true });
  instance = new DatabaseSync(paths.dbFile);
  instance.exec('PRAGMA journal_mode = WAL;');
  instance.exec('PRAGMA foreign_keys = ON;');
  instance.exec('PRAGMA busy_timeout = 5000;');
  return instance;
}

export function closeDb(): void {
  if (instance) {
    instance.close();
    instance = null;
  }
}

type Param = string | number | null | boolean;

export function all<T>(sql: string, params: Param[] = []): T[] {
  return db().prepare(sql).all(...(params as never[])) as T[];
}

export function get<T>(sql: string, params: Param[] = []): T | undefined {
  return db().prepare(sql).get(...(params as never[])) as T | undefined;
}

export function run(sql: string, params: Param[] = []): { changes: number; lastInsertRowid: number } {
  const r = db().prepare(sql).run(...(params as never[]));
  return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
}

export function transaction<T>(fn: () => T): T {
  if (depth > 0) {
    depth += 1;
    try {
      return fn();
    } finally {
      depth -= 1;
    }
  }
  const handle = db();
  handle.exec('BEGIN IMMEDIATE');
  depth = 1;
  try {
    const result = fn();
    handle.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      handle.exec('ROLLBACK');
    } catch {
      // rollback failures must not mask the original error
    }
    throw error;
  } finally {
    depth = 0;
  }
}

export function nowIso(offsetMs = 0): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

export function tableExists(name: string): boolean {
  return !!get<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", [name]);
}

export const isTest = env.NODE_ENV === 'test';
