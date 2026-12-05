import 'dotenv/config';
import path from 'node:path';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  WEB_ORIGIN: z.string().default('http://127.0.0.1:5173'),
  DB_PATH: z.string().default('./data/llh.db'),
  STORAGE_DIR: z.string().default('./storage'),
  MEDIA_SIGNING_SECRET: z.string().min(16).default('dev-only-insecure-signing-secret-change-me'),
  ADMIN_EMAIL: z.string().email().default('owner@legacyleatherhouse.pk'),
  ADMIN_PASSWORD: z.string().min(8).default('ChangeMe-1998'),
  ADMIN_NAME: z.string().default('House Owner'),
  FIREBASE_PROJECT_ID: z.string().default('legacy-leathers'),
  // Public web API key (safe to ship; used for Identity Toolkit REST calls).
  FIREBASE_WEB_API_KEY: z.string().default('AIzaSyB_hyDBVkNfW7bcxD1osYbzrZM93R9D6wc'),
  TRYON_PROVIDER: z.enum(['unavailable', 'http']).default('unavailable'),
  TRYON_WORKER_URL: z.string().url().optional(),
  TRYON_WORKER_TOKEN: z.string().optional(),
  TRYON_RETENTION_HOURS: z.coerce.number().int().min(1).max(720).default(24),
  TRYON_JOBS_PER_HOUR: z.coerce.number().int().min(1).default(6),
  ASSISTANT_PROVIDER: z.enum(['unavailable', 'http']).default('unavailable'),
  ASSISTANT_URL: z.string().url().optional(),
  ASSISTANT_TOKEN: z.string().optional(),
  ASSISTANT_REQUESTS_PER_HOUR: z.coerce.number().int().min(1).default(30),
  TRUST_PROXY: z.string().optional()
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  throw new Error(`Invalid environment configuration — ${issues}`);
}

export const env = parsed.data;

if (env.NODE_ENV === 'production' && env.MEDIA_SIGNING_SECRET.startsWith('dev-only')) {
  throw new Error('MEDIA_SIGNING_SECRET must be set to a strong random value in production.');
}

const apiRoot = process.cwd();

export const paths = {
  apiRoot,
  dbFile: path.resolve(apiRoot, env.DB_PATH),
  storageDir: path.resolve(apiRoot, env.STORAGE_DIR),
  migrationsDir: path.resolve(apiRoot, 'migrations')
};
