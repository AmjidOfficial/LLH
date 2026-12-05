import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { Request, Response } from 'express';
import { env } from '../env.js';
import { get, run } from '../db/index.js';
import { newId, newReference } from '../lib/ids.js';
import { badRequest, forbidden, notFound, unavailable } from '../lib/errors.js';
import { normalisePhone } from '../lib/validate.js';
import { assertImage, PORTRAIT_LIMITS } from '../lib/images.js';
import { deletePrivate, extensionFor, mimeForKey, readPrivate, savePrivate } from '../lib/storage.js';
import { mediaUrl, verifyMediaSignature } from '../lib/media.js';
import { enforceRate } from '../lib/ratelimit.js';
import { can } from '../lib/rbac.js';
import { tryonProvider } from '../tryon/provider.js';
import { deleteJobFiles, processTryonQueue, type TryonJobRow } from '../tryon/queue.js';
import { recordAudit } from '../lib/audit.js';

const router = Router();

const TRYON_COOKIE = 'llh_tryon';
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: PORTRAIT_LIMITS.maxBytes, files: 1, fields: 10 }
});

function visitorKey(req: Request, res: Response): string {
  const existing = req.cookies?.[TRYON_COOKIE];
  if (typeof existing === 'string' && /^[A-Za-z0-9_-]{20,64}$/.test(existing)) return existing;
  const key = crypto.randomBytes(24).toString('base64url');
  res.cookie(TRYON_COOKIE, key, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
    maxAge: 30 * 24 * 60 * 60 * 1000
  });
  return key;
}

function ownsJob(req: Request, job: TryonJobRow): boolean {
  if (req.user && job.user_id === req.user.id) return true;
  if (req.user && can(req.user.role, 'tryon:admin')) return true;
  const key = req.cookies?.[TRYON_COOKIE];
  if (typeof key === 'string' && job.guest_key && job.guest_key === key) return true;
  return false;
}

function jobPayload(job: TryonJobRow, includeSource: boolean) {
  const product = job.product_id
    ? get<{ title: string }>('SELECT title FROM products WHERE id = ?', [job.product_id])
    : undefined;
  return {
    id: job.id,
    reference: job.reference,
    status: job.status,
    productId: job.product_id,
    productTitle: product?.title ?? null,
    provider: job.provider,
    createdAt: job.created_at,
    expiresAt: job.expires_at,
    finishedAt: job.finished_at,
    error: job.status === 'failed' ? job.error_message : null,
    sourceUrl: includeSource && job.source_key !== 'deleted' ? mediaUrl(job.source_key, 600) : null,
    resultUrl: job.status === 'succeeded' && job.result_key ? mediaUrl(job.result_key, 900) : null
  };
}

router.get('/tryon/config', async (_req, res) => {
  const provider = tryonProvider();
  const health = provider.available()
    ? await provider.healthCheck()
    : { ok: false, detail: provider.unavailableReason() ?? 'Worker is not configured.' };
  res.json({
    available: provider.available() && health.ok,
    provider: provider.name,
    reason: health.ok ? null : health.detail,
    retentionHours: env.TRYON_RETENTION_HOURS,
    jobsPerHour: env.TRYON_JOBS_PER_HOUR,
    requirements: {
      formats: ['JPEG', 'PNG', 'WebP'],
      minResolution: `${PORTRAIT_LIMITS.minWidth} × ${PORTRAIT_LIMITS.minHeight} px`,
      maxSizeMb: Math.round(PORTRAIT_LIMITS.maxBytes / 1024 / 1024),
      guidance: [
        'Stand facing the camera with your full torso visible.',
        'Use even light and a plain background where possible.',
        'Wear fitted clothing so the shoulders and arms are readable.',
        'Photograph yourself, or have permission from the person in the photo.'
      ]
    }
  });
});

router.post('/tryon/jobs', upload.single('photo'), async (req, res) => {
  const provider = tryonProvider();
  const health = provider.available()
    ? await provider.healthCheck()
    : { ok: false, detail: provider.unavailableReason() ?? 'Worker is not configured.' };
  if (!provider.available() || !health.ok) {
    throw unavailable(
      'The try-on engine is not connected to this environment yet, so no result can be produced. You can still request a piece on WhatsApp.',
      { reason: health.detail }
    );
  }
  if (req.body.consent !== 'true') {
    throw badRequest('Explicit consent is required before a photograph can be processed.');
  }
  enforceRate(
    `tryon:${req.clientIp}`,
    env.TRYON_JOBS_PER_HOUR,
    3600,
    'You have reached the try-on limit for this hour. Try again later.'
  );

  const productId = typeof req.body.productId === 'string' ? req.body.productId : '';
  const product = get<{
    id: string;
    title: string;
    tryon_enabled: number;
    image_url: string | null;
    status: string;
  }>('SELECT id, title, tryon_enabled, image_url, status FROM products WHERE id = ?', [productId]);

  if (!product || product.status !== 'active') throw notFound('That piece is not in the catalogue.');
  if (product.tryon_enabled !== 1) {
    throw badRequest('The atelier has not opened try-on for this piece yet. Try another piece or ask on WhatsApp.');
  }
  if (!product.image_url || !product.image_url.startsWith('storage:')) {
    throw badRequest(
      'This piece still uses a catalogue illustration. A real garment photograph is required before try-on can run.'
    );
  }
  if (!req.file) throw badRequest('Upload a photograph of yourself.');

  const info = assertImage(req.file.buffer, PORTRAIT_LIMITS);
  const sourceKey = savePrivate('tryon', req.file.buffer, extensionFor(info.mime));
  const key = visitorKey(req, res);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + env.TRYON_RETENTION_HOURS * 3600 * 1000).toISOString();

  const id = newId();
  const reference = newReference('TRY');
  run(
    `INSERT INTO tryon_jobs (
      id, reference, user_id, guest_key, product_id, source_key, status, provider, attempts,
      consent_at, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'queued', ?, 0, ?, ?, ?)`,
    [id, reference, req.user?.id ?? null, key, product.id, sourceKey, provider.name, now, expiresAt, now]
  );
  recordAudit(req, 'tryon.queued', 'tryon_job', id, { reference, productId: product.id });

  const job = get<TryonJobRow>('SELECT * FROM tryon_jobs WHERE id = ?', [id])!;
  res.status(201).json({
    job: jobPayload(job, true),
    message: `Queued for the atelier engine. Your photo and result are deleted automatically after ${env.TRYON_RETENTION_HOURS} hours.`
  });
});

router.get('/tryon/jobs/:id', (req, res) => {
  const job = get<TryonJobRow>('SELECT * FROM tryon_jobs WHERE id = ?', [String(req.params.id)]);
  if (!job || !ownsJob(req, job)) throw notFound('Try-on job not found.');
  res.json({ job: jobPayload(job, true) });
});

router.delete('/tryon/jobs/:id', (req, res) => {
  const job = get<TryonJobRow>('SELECT * FROM tryon_jobs WHERE id = ?', [String(req.params.id)]);
  if (!job || !ownsJob(req, job)) throw notFound('Try-on job not found.');
  deleteJobFiles(job);
  run('DELETE FROM tryon_jobs WHERE id = ?', [job.id]);
  recordAudit(req, 'tryon.deleted_by_owner', 'tryon_job', job.id, { reference: job.reference });
  res.status(204).end();
});

router.get('/media-status', (_req, res) => {
  const provider = tryonProvider();
  res.json({ provider: provider.name, available: provider.available(), reason: provider.unavailableReason() });
});

export const tryonRouter = router;

export function mediaHandler(req: Request, res: Response): void {
  const rawPath = req.path.replace(/^\//, '');
  let key = '';
  try {
    key = rawPath.split('/').map(decodeURIComponent).join('/');
  } catch {
    throw forbidden('This media link is not valid.');
  }
  const exp = typeof req.query.exp === 'string' ? req.query.exp : undefined;
  const sig = typeof req.query.sig === 'string' ? req.query.sig : undefined;
  if (!verifyMediaSignature(key, exp, sig)) {
    throw forbidden('This media link has expired. Reload the page to get a fresh link.');
  }
  const buffer = readPrivate(key);
  res.setHeader('Content-Type', mimeForKey(key));
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', 'inline');
  res.send(buffer);
}

export { processTryonQueue, deletePrivate };
