import { all, get, run } from '../db/index.js';
import { deletePrivate, extensionFor, readPrivate, savePrivate } from '../lib/storage.js';
import { mimeForKey } from '../lib/storage.js';
import { tryonProvider, type TryonProvider } from './provider.js';

export interface TryonJobRow {
  id: string;
  reference: string;
  user_id: string | null;
  guest_key: string | null;
  product_id: string | null;
  source_key: string;
  result_key: string | null;
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'expired';
  provider: string;
  error_message: string | null;
  attempts: number;
  consent_at: string;
  expires_at: string;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

const MAX_ATTEMPTS = 3;

let draining = false;

async function runJob(job: TryonJobRow, provider: TryonProvider): Promise<void> {
  const product = job.product_id
    ? get<{ id: string; title: string; image_url: string | null; leather_type: string | null }>(
        'SELECT id, title, image_url, leather_type FROM products WHERE id = ?',
        [job.product_id]
      )
    : undefined;

  if (!product || !product.image_url || !product.image_url.startsWith('storage:')) {
    throw new Error('Selected piece has no garment photograph available for try-on.');
  }

  const garmentKey = product.image_url.slice('storage:'.length);
  const source = readPrivate(job.source_key);
  const garment = readPrivate(garmentKey);

  const result = await provider.run({
    jobId: job.id,
    source,
    sourceMime: mimeForKey(job.source_key),
    garment,
    garmentMime: mimeForKey(garmentKey),
    productTitle: product.title,
    size: null,
    colour: null
  });

  const key = savePrivate('tryon', result.buffer, extensionFor(result.mime));
  run("UPDATE tryon_jobs SET status = 'succeeded', result_key = ?, finished_at = ?, error_message = NULL WHERE id = ?", [
    key,
    new Date().toISOString(),
    job.id
  ]);
}

export async function processTryonQueue(providerOverride?: TryonProvider): Promise<number> {
  if (draining) return 0;
  draining = true;
  let processed = 0;
  try {
    const provider = providerOverride ?? tryonProvider();
    if (!provider.available()) return 0;

    const jobs = all<TryonJobRow>(
      "SELECT * FROM tryon_jobs WHERE status = 'queued' ORDER BY created_at ASC LIMIT 3"
    );
    for (const job of jobs) {
      const now = new Date().toISOString();
      const claimed = run(
        "UPDATE tryon_jobs SET status = 'running', started_at = ?, attempts = attempts + 1 WHERE id = ? AND status = 'queued'",
        [now, job.id]
      );
      if (claimed.changes !== 1) continue;
      try {
        await runJob(job, provider);
      } catch (error) {
        const attempts = job.attempts + 1;
        const message = error instanceof Error ? error.message : 'Unknown engine error';
        if (attempts >= MAX_ATTEMPTS) {
          run(
            "UPDATE tryon_jobs SET status = 'failed', error_message = ?, finished_at = ? WHERE id = ?",
            [message.slice(0, 500), new Date().toISOString(), job.id]
          );
        } else {
          run("UPDATE tryon_jobs SET status = 'queued', error_message = ? WHERE id = ?", [
            message.slice(0, 500),
            job.id
          ]);
        }
      }
      processed += 1;
    }
  } finally {
    draining = false;
  }
  return processed;
}

export function expireTryonJobs(): number {
  const now = new Date().toISOString();
  const expired = all<TryonJobRow>(
    'SELECT * FROM tryon_jobs WHERE expires_at < ? AND status IN (\'queued\',\'running\',\'succeeded\',\'failed\')',
    [now]
  );
  for (const job of expired) {
    deletePrivate(job.source_key);
    if (job.result_key) deletePrivate(job.result_key);
    run(
      "UPDATE tryon_jobs SET status = 'expired', source_key = 'deleted', result_key = NULL WHERE id = ?",
      [job.id]
    );
  }
  return expired.length;
}

export function deleteJobFiles(job: TryonJobRow): void {
  deletePrivate(job.source_key);
  if (job.result_key) deletePrivate(job.result_key);
}
