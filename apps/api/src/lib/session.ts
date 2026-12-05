import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { env } from '../env.js';
import { get, run } from '../db/index.js';
import type { Role } from './rbac.js';

export const SESSION_COOKIE = 'llh_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: Role;
}

interface SessionRow {
  id: string;
  user_id: string;
  expires_at: string;
  email: string;
  full_name: string;
  phone: string | null;
  role: Role;
  status: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
      sessionId?: string;
      clientIp?: string;
    }
  }
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(req: Request, res: Response, userId: string): void {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_TTL_MS);
  run(
    'INSERT INTO sessions (id, user_id, token_hash, user_agent, ip, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [
      crypto.randomUUID(),
      userId,
      hashToken(token),
      (req.headers['user-agent'] ?? '').slice(0, 300),
      req.clientIp ?? null,
      new Date().toISOString(),
      expires.toISOString()
    ]
  );
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
    expires
  });
}

export function destroySession(req: Request, res: Response): void {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token === 'string' && token.length > 0) {
    run('DELETE FROM sessions WHERE token_hash = ?', [hashToken(token)]);
  }
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

export function loadSession(req: Request): AuthUser | null {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== 'string' || token.length < 20) return null;
  const row = get<SessionRow>(
    `SELECT s.id, s.user_id, s.expires_at, u.email, u.full_name, u.phone, u.role, u.status
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    [hashToken(token)]
  );
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    run('DELETE FROM sessions WHERE id = ?', [row.id]);
    return null;
  }
  if (row.status !== 'active') return null;
  req.sessionId = row.id;
  return {
    id: row.user_id,
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
    role: row.role
  };
}

export function cleanupExpiredSessions(): void {
  run('DELETE FROM sessions WHERE expires_at < ?', [new Date().toISOString()]);
}
