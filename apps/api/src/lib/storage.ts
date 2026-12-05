import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { paths } from '../env.js';
import { badRequest, notFound } from './errors.js';

export type StorageScope = 'tryon' | 'bespoke' | 'products' | 'content';
const SCOPES: StorageScope[] = ['tryon', 'bespoke', 'products', 'content'];

export function ensureStorage(): void {
  for (const scope of SCOPES) {
    fs.mkdirSync(path.join(paths.storageDir, scope), { recursive: true });
  }
}

export function savePrivate(scope: StorageScope, buffer: Buffer, ext: string): string {
  const now = new Date();
  const folder = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const key = `${scope}/${folder}/${crypto.randomUUID()}.${ext}`;
  const target = resolvePrivate(key);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, buffer);
  return key;
}

export function resolvePrivate(key: string): string {
  if (!key || key.includes('..') || key.includes('\\')) {
    throw badRequest('Invalid media key.');
  }
  const [scope] = key.split('/');
  if (!scope || !SCOPES.includes(scope as StorageScope)) {
    throw badRequest('Invalid media scope.');
  }
  const target = path.resolve(paths.storageDir, key);
  if (!target.startsWith(path.resolve(paths.storageDir) + path.sep)) {
    throw badRequest('Invalid media path.');
  }
  return target;
}

export function readPrivate(key: string): Buffer {
  const target = resolvePrivate(key);
  if (!fs.existsSync(target)) throw notFound('That file is no longer available.');
  return fs.readFileSync(target);
}

export function privateExists(key: string): boolean {
  try {
    return fs.existsSync(resolvePrivate(key));
  } catch {
    return false;
  }
}

export function deletePrivate(key: string): void {
  try {
    const target = resolvePrivate(key);
    if (fs.existsSync(target)) fs.unlinkSync(target);
  } catch {
    // deleting a missing or invalid key is a no-op
  }
}

export function extensionFor(mime: string): string {
  switch (mime) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    default:
      return 'jpg';
  }
}

export function mimeForKey(key: string): string {
  if (key.endsWith('.png')) return 'image/png';
  if (key.endsWith('.webp')) return 'image/webp';
  if (key.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}
