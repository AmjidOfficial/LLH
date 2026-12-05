import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { all, get, run, transaction } from '../../db/index.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { parse, trimmed } from '../../lib/validate.js';
import { requirePermission } from '../../lib/guards.js';
import { newId } from '../../lib/ids.js';
import { slugify } from '../../lib/text.js';
import { recordAudit } from '../../lib/audit.js';
import { assertImage, MEDIA_LIMITS } from '../../lib/images.js';
import { deletePrivate, extensionFor, savePrivate } from '../../lib/storage.js';
import { mediaUrl, storedImage } from '../../lib/media.js';
import { tryonProvider } from '../../tryon/provider.js';
import { deleteJobFiles, processTryonQueue, type TryonJobRow } from '../../tryon/queue.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MEDIA_LIMITS.maxBytes, files: 1, fields: 10 }
});

function uniqueSlug(title: string, excludeId?: string): string {
  const base = slugify(title) || 'post';
  let candidate = base;
  let counter = 1;
  while (get<{ id: string }>('SELECT id FROM posts WHERE slug = ? AND id != ?', [candidate, excludeId ?? ''])) {
    counter += 1;
    candidate = `${base}-${counter}`;
  }
  return candidate;
}

function postPayload(row: {
  id: string;
  slug: string;
  title: string;
  body: string;
  image_url: string | null;
  kind: string;
  status: string;
  pinned: number;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
  updated_at: string;
}) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    body: row.body,
    imageUrl: storedImage(row.image_url),
    kind: row.kind,
    status: row.status,
    pinned: row.pinned === 1,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

router.get('/posts', requirePermission('content:write'), (_req, res) => {
  const rows = all<Parameters<typeof postPayload>[0]>('SELECT * FROM posts ORDER BY created_at DESC LIMIT 200');
  res.json({ items: rows.map(postPayload) });
});

const postSchema = z.object({
  title: z.preprocess(trimmed, z.string().min(2, 'Give the post a title.').max(160)),
  body: z.preprocess(trimmed, z.string().min(10, 'Write the post body.').max(8000)),
  kind: z.enum(['post', 'announcement', 'promotion']).default('post'),
  status: z.enum(['draft', 'published', 'archived']).default('draft'),
  pinned: z.boolean().default(false),
  startsAt: z.string().datetime().nullable().optional(),
  endsAt: z.string().datetime().nullable().optional()
});

router.post('/posts', requirePermission('content:write'), (req, res) => {
  const body = parse(postSchema, req.body, 'post');
  const id = newId();
  const now = new Date().toISOString();
  run(
    `INSERT INTO posts (id, slug, title, body, kind, status, pinned, starts_at, ends_at, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      uniqueSlug(body.title),
      body.title,
      body.body,
      body.kind,
      body.status,
      body.pinned ? 1 : 0,
      body.startsAt ?? null,
      body.endsAt ?? null,
      req.user?.id ?? null,
      now,
      now
    ]
  );
  recordAudit(req, 'post.created', 'post', id, { title: body.title, kind: body.kind });
  const row = get<Parameters<typeof postPayload>[0]>('SELECT * FROM posts WHERE id = ?', [id])!;
  res.status(201).json({ post: postPayload(row) });
});

const postPatchSchema = postSchema.partial();

router.patch('/posts/:id', requirePermission('content:write'), (req, res) => {
  const id = String(req.params.id);
  const existing = get<Parameters<typeof postPayload>[0]>('SELECT * FROM posts WHERE id = ?', [id]);
  if (!existing) throw notFound('Post not found.');
  const body = parse(postPatchSchema, req.body, 'post');

  const fields: string[] = [];
  const values: (string | number | null)[] = [];
  if (body.title !== undefined) {
    fields.push('title = ?');
    values.push(body.title);
    fields.push('slug = ?');
    values.push(uniqueSlug(body.title, id));
  }
  if (body.body !== undefined) {
    fields.push('body = ?');
    values.push(body.body);
  }
  if (body.kind !== undefined) {
    fields.push('kind = ?');
    values.push(body.kind);
  }
  if (body.status !== undefined) {
    fields.push('status = ?');
    values.push(body.status);
  }
  if (body.pinned !== undefined) {
    fields.push('pinned = ?');
    values.push(body.pinned ? 1 : 0);
  }
  if (body.startsAt !== undefined) {
    fields.push('starts_at = ?');
    values.push(body.startsAt ?? null);
  }
  if (body.endsAt !== undefined) {
    fields.push('ends_at = ?');
    values.push(body.endsAt ?? null);
  }
  if (fields.length === 0) throw badRequest('No changes supplied.');
  fields.push('updated_at = ?');
  values.push(new Date().toISOString());
  run(`UPDATE posts SET ${fields.join(', ')} WHERE id = ?`, [...values, id]);

  recordAudit(req, 'post.updated', 'post', id, { fields: fields.map((f) => f.split(' ')[0]) });
  const row = get<Parameters<typeof postPayload>[0]>('SELECT * FROM posts WHERE id = ?', [id])!;
  res.json({ post: postPayload(row) });
});

router.delete('/posts/:id', requirePermission('content:write'), (req, res) => {
  const id = String(req.params.id);
  const existing = get<{ image_url: string | null }>('SELECT image_url FROM posts WHERE id = ?', [id]);
  if (!existing) throw notFound('Post not found.');
  run('DELETE FROM posts WHERE id = ?', [id]);
  if (existing.image_url?.startsWith('storage:')) deletePrivate(existing.image_url.slice('storage:'.length));
  recordAudit(req, 'post.deleted', 'post', id);
  res.status(204).end();
});

router.post('/posts/:id/image', requirePermission('content:write'), upload.single('image'), (req, res) => {
  const id = String(req.params.id);
  const existing = get<{ image_url: string | null }>('SELECT image_url FROM posts WHERE id = ?', [id]);
  if (!existing) throw notFound('Post not found.');
  if (!req.file) throw badRequest('Choose an image to upload.');
  const info = assertImage(req.file.buffer, MEDIA_LIMITS);
  const key = savePrivate('content', req.file.buffer, extensionFor(info.mime));
  run('UPDATE posts SET image_url = ?, updated_at = ? WHERE id = ?', [
    `storage:${key}`,
    new Date().toISOString(),
    id
  ]);
  if (existing.image_url?.startsWith('storage:')) deletePrivate(existing.image_url.slice('storage:'.length));
  recordAudit(req, 'post.image_uploaded', 'post', id);
  const row = get<Parameters<typeof postPayload>[0]>('SELECT * FROM posts WHERE id = ?', [id])!;
  res.status(201).json({ post: postPayload(row), url: mediaUrl(key, 3600) });
});

router.get('/reviews', requirePermission('reviews:moderate'), (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : 'pending';
  const rows = all<{
    id: string;
    product_id: string | null;
    author_name: string;
    rating: number;
    title: string | null;
    body: string;
    status: string;
    created_at: string;
    product_title: string | null;
  }>(
    `SELECT r.id, r.product_id, r.author_name, r.rating, r.title, r.body, r.status, r.created_at,
            p.title AS product_title
     FROM reviews r LEFT JOIN products p ON p.id = r.product_id
     ${status === 'all' ? '' : 'WHERE r.status = ?'}
     ORDER BY r.created_at DESC LIMIT 200`,
    status === 'all' ? [] : [status]
  );
  res.json({
    items: rows.map((row) => ({
      id: row.id,
      productId: row.product_id,
      productTitle: row.product_title,
      authorName: row.author_name,
      rating: row.rating,
      title: row.title,
      body: row.body,
      status: row.status,
      createdAt: row.created_at
    }))
  });
});

const moderationSchema = z.object({ status: z.enum(['approved', 'rejected', 'pending']) });

router.patch('/reviews/:id', requirePermission('reviews:moderate'), (req, res) => {
  const id = String(req.params.id);
  const body = parse(moderationSchema, req.body, 'moderation');
  const review = get<{ id: string }>('SELECT id FROM reviews WHERE id = ?', [id]);
  if (!review) throw notFound('Review not found.');
  run('UPDATE reviews SET status = ?, moderated_by = ?, moderated_at = ? WHERE id = ?', [
    body.status,
    req.user?.id ?? null,
    new Date().toISOString(),
    id
  ]);
  recordAudit(req, 'review.moderated', 'review', id, { status: body.status });
  res.json({ moderated: true });
});

router.delete('/reviews/:id', requirePermission('reviews:moderate'), (req, res) => {
  const id = String(req.params.id);
  run('DELETE FROM reviews WHERE id = ?', [id]);
  recordAudit(req, 'review.deleted', 'review', id);
  res.status(204).end();
});

router.get('/tryon/jobs', requirePermission('tryon:admin'), (_req, res) => {
  const rows = all<TryonJobRow & { product_title: string | null }>(
    `SELECT j.*, p.title AS product_title FROM tryon_jobs j LEFT JOIN products p ON p.id = j.product_id
     ORDER BY j.created_at DESC LIMIT 100`
  );
  res.json({
    items: rows.map((row) => ({
      id: row.id,
      reference: row.reference,
      productTitle: row.product_title,
      status: row.status,
      provider: row.provider,
      error: row.error_message,
      attempts: row.attempts,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      finishedAt: row.finished_at,
      resultUrl: row.status === 'succeeded' && row.result_key ? mediaUrl(row.result_key, 900) : null,
      hasSource: row.source_key !== 'deleted'
    }))
  });
});

router.get('/tryon/engine', requirePermission('tryon:admin'), async (_req, res) => {
  const provider = tryonProvider();
  const health = provider.available() ? await provider.healthCheck() : { ok: false, detail: provider.unavailableReason() ?? 'Not configured' };
  res.json({
    provider: provider.name,
    configured: provider.available(),
    health,
    queue: get<{ n: number }>("SELECT COUNT(*) AS n FROM tryon_jobs WHERE status = 'queued'")?.n ?? 0,
    running: get<{ n: number }>("SELECT COUNT(*) AS n FROM tryon_jobs WHERE status = 'running'")?.n ?? 0
  });
});

router.post('/tryon/jobs/:id/retry', requirePermission('tryon:admin'), async (req, res) => {
  const id = String(req.params.id);
  const job = get<TryonJobRow>('SELECT * FROM tryon_jobs WHERE id = ?', [id]);
  if (!job) throw notFound('Job not found.');
  if (job.status === 'succeeded') throw badRequest('This job already succeeded.');
  run("UPDATE tryon_jobs SET status = 'queued', attempts = 0, error_message = NULL WHERE id = ?", [id]);
  recordAudit(req, 'tryon.retried', 'tryon_job', id);
  const processed = await processTryonQueue();
  res.json({ requeued: true, processed });
});

router.delete('/tryon/jobs/:id', requirePermission('tryon:admin'), (req, res) => {
  const id = String(req.params.id);
  const job = get<TryonJobRow>('SELECT * FROM tryon_jobs WHERE id = ?', [id]);
  if (!job) throw notFound('Job not found.');
  transaction(() => {
    deleteJobFiles(job);
    run('DELETE FROM tryon_jobs WHERE id = ?', [id]);
  });
  recordAudit(req, 'tryon.deleted_by_admin', 'tryon_job', id);
  res.status(204).end();
});

export default router;
