import { get, run, transaction } from '../db/index.js';
import { tooMany } from './errors.js';

interface BucketRow {
  bucket: string;
  window_start: number;
  count: number;
}

let lastSweep = 0;

function sweep(): void {
  const now = Date.now();
  if (now - lastSweep < 10 * 60 * 1000) return;
  lastSweep = now;
  run('DELETE FROM rate_limits WHERE window_start < ?', [now - 24 * 60 * 60 * 1000]);
}

export interface RateResult {
  remaining: number;
  retryAfterSeconds: number;
}

export function consumeRate(key: string, limit: number, windowSeconds: number): RateResult {
  sweep();
  const windowMs = windowSeconds * 1000;
  const windowStart = Math.floor(Date.now() / windowMs) * windowMs;

  const row = transaction(() => {
    const existing = get<BucketRow>('SELECT bucket, window_start, count FROM rate_limits WHERE bucket = ?', [key]);
    if (!existing || existing.window_start !== windowStart) {
      run(
        `INSERT INTO rate_limits (bucket, window_start, count) VALUES (?, ?, 1)
         ON CONFLICT(bucket) DO UPDATE SET window_start = excluded.window_start, count = 1`,
        [key, windowStart]
      );
      return { bucket: key, window_start: windowStart, count: 1 };
    }
    run('UPDATE rate_limits SET count = count + 1 WHERE bucket = ?', [key]);
    return { bucket: key, window_start: existing.window_start, count: existing.count + 1 };
  });

  const retryAfterSeconds = Math.max(1, Math.ceil((windowStart + windowMs - Date.now()) / 1000));
  return { remaining: Math.max(0, limit - row.count), retryAfterSeconds };
}

export function enforceRate(key: string, limit: number, windowSeconds: number, message: string): void {
  const result = consumeRate(key, limit, windowSeconds);
  if (result.remaining <= 0 && result.retryAfterSeconds > 0) {
    const used = limit - result.remaining;
    if (used >= limit) throw tooMany(message, result.retryAfterSeconds);
  }
}
