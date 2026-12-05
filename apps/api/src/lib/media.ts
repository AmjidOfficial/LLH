import crypto from 'node:crypto';
import { env } from '../env.js';

const DEFAULT_TTL_SECONDS = 60 * 60;

function sign(key: string, expiresAt: number): string {
  return crypto
    .createHmac('sha256', env.MEDIA_SIGNING_SECRET)
    .update(`${key}:${expiresAt}`)
    .digest('base64url');
}

export function mediaUrl(key: string | null | undefined, ttlSeconds = DEFAULT_TTL_SECONDS): string | null {
  if (!key) return null;
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  const encoded = key.split('/').map(encodeURIComponent).join('/');
  return `/media/${encoded}?exp=${expiresAt}&sig=${sign(key, expiresAt)}`;
}

export function verifyMediaSignature(key: string, exp: string | undefined, sig: string | undefined): boolean {
  if (!exp || !sig) return false;
  const expiresAt = Number(exp);
  if (!Number.isFinite(expiresAt) || expiresAt * 1000 < Date.now()) return false;
  const expected = Buffer.from(sign(key, expiresAt));
  const provided = Buffer.from(sig);
  if (expected.length !== provided.length) return false;
  return crypto.timingSafeEqual(expected, provided);
}

export function storedImage(key: string | null | undefined, ttlSeconds = DEFAULT_TTL_SECONDS): string | null {
  if (!key) return null;
  return key.startsWith('storage:') ? mediaUrl(key.slice('storage:'.length), ttlSeconds) : key;
}
