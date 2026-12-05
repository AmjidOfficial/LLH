import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { get, run } from '../db/index.js';
import { hashPassword, passwordIssues, verifyPassword } from '../lib/password.js';
import { createSession, destroySession } from '../lib/session.js';
import { parse, normalisePhone, trimmed } from '../lib/validate.js';
import { badRequest, conflict, forbidden, unauthorized } from '../lib/errors.js';
import { enforceRate } from '../lib/ratelimit.js';
import { newId } from '../lib/ids.js';
import { requireAuth } from '../lib/guards.js';
import { verifyFirebaseIdToken } from '../lib/firebase.js';
import type { Role } from '../lib/rbac.js';

const router = Router();

const emailSchema = z.preprocess(trimmed, z.string().email('Enter a valid email address.').max(200));
const passwordSchema = z.string().min(1, 'Enter your password.').max(200);

const registerSchema = z.object({
  fullName: z.preprocess(trimmed, z.string().min(2, 'Enter your full name.').max(120)),
  email: emailSchema,
  password: z.string().min(10, 'Use at least 10 characters.').max(200),
  phone: z.preprocess(trimmed, z.string().max(30).optional())
});

const loginSchema = z.object({
  email: emailSchema,
  password: passwordSchema
});

const passwordChangeSchema = z.object({
  currentPassword: passwordSchema,
  newPassword: z.string().min(10, 'Use at least 10 characters.').max(200)
});

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  phone: string | null;
  role: Role;
  status: string;
  firebase_uid: string | null;
}

const firebaseTokenSchema = z.object({
  idToken: z.string().min(20, 'Missing sign-in token.').max(6000)
});

const firebaseRegisterSchema = z.object({
  idToken: z.string().min(20, 'Missing sign-up token.').max(6000),
  fullName: z.preprocess(trimmed, z.string().min(2, 'Enter your full name.').max(120)),
  phone: z.preprocess(trimmed, z.string().max(30).optional())
});

function publicUser(row: Pick<UserRow, 'id' | 'email' | 'full_name' | 'phone' | 'role'>) {
  return { id: row.id, email: row.email, fullName: row.full_name, phone: row.phone, role: row.role };
}

router.post('/register', async (req, res) => {
  enforceRate(`auth:register:${req.clientIp}`, 5, 3600, 'Too many sign-up attempts. Try again later.');

  if (typeof req.body?.idToken === 'string') {
    const body = parse(firebaseRegisterSchema, req.body, 'details');
    const identity = await verifyFirebaseIdToken(body.idToken);
    if (!identity) throw unauthorized('That sign-up could not be verified. Please try again.');
    const existing = get<{ id: string }>('SELECT id FROM users WHERE email = ? OR firebase_uid = ?', [
      identity.email,
      identity.uid
    ]);
    if (existing) throw conflict('An account with this email already exists. Try signing in instead.');

    const now = new Date().toISOString();
    const id = newId();
    run(
      `INSERT INTO users (id, email, password_hash, full_name, phone, role, status, firebase_uid, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'customer', 'active', ?, ?, ?)`,
      [
        id,
        identity.email,
        hashPassword(crypto.randomBytes(24).toString('base64url')),
        body.fullName,
        body.phone ? normalisePhone(body.phone) : null,
        identity.uid,
        now,
        now
      ]
    );
    createSession(req, res, id);
    res.status(201).json({
      user: publicUser({ id, email: identity.email, full_name: body.fullName, phone: body.phone ?? null, role: 'customer' })
    });
    return;
  }

  const body = parse(registerSchema, req.body, 'details');
  const issues = passwordIssues(body.password);
  if (issues.length) throw badRequest(issues.join(' '), issues);

  const existing = get<{ id: string }>('SELECT id FROM users WHERE email = ?', [body.email.toLowerCase()]);
  if (existing) throw conflict('An account with this email already exists. Try signing in instead.');

  const now = new Date().toISOString();
  const id = newId();
  run(
    `INSERT INTO users (id, email, password_hash, full_name, phone, role, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'customer', 'active', ?, ?)`,
    [
      id,
      body.email.toLowerCase(),
      hashPassword(body.password),
      body.fullName,
      body.phone ? normalisePhone(body.phone) : null,
      now,
      now
    ]
  );
  createSession(req, res, id);
  res.status(201).json({
    user: publicUser({ id, email: body.email.toLowerCase(), full_name: body.fullName, phone: body.phone ?? null, role: 'customer' })
  });
});

router.post('/firebase', async (req, res) => {
  enforceRate(`auth:firebase:${req.clientIp}`, 30, 900, 'Too many sign-in attempts. Wait a few minutes.');
  const body = parse(firebaseTokenSchema, req.body, 'credentials');
  const identity = await verifyFirebaseIdToken(body.idToken);
  if (!identity) throw unauthorized('That sign-in could not be verified. Please try again.');

  const row =
    get<UserRow>('SELECT * FROM users WHERE firebase_uid = ?', [identity.uid]) ??
    get<UserRow>('SELECT * FROM users WHERE email = ?', [identity.email]);
  if (!row) {
    throw forbidden('No atelier account is linked to this sign-in. Ask the super admin to create one.');
  }
  if (row.status !== 'active') throw unauthorized('This account has been disabled. Contact the atelier.');
  if (row.firebase_uid !== identity.uid) {
    run('UPDATE users SET firebase_uid = ?, updated_at = ? WHERE id = ?', [
      identity.uid,
      new Date().toISOString(),
      row.id
    ]);
  }
  createSession(req, res, row.id);
  res.json({ user: publicUser(row) });
});

router.post('/login', (req, res) => {
  const body = parse(loginSchema, req.body, 'credentials');
  const emailKey = body.email.toLowerCase();
  enforceRate(`auth:login:ip:${req.clientIp}`, 60, 900, 'Too many sign-in attempts from this network. Wait a few minutes.');
  enforceRate(`auth:login:${req.clientIp}:${emailKey}`, 10, 900, 'Too many sign-in attempts. Wait a few minutes.');

  const row = get<UserRow>('SELECT * FROM users WHERE email = ?', [emailKey]);
  const dummyHash =
    's2$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';
  const valid = verifyPassword(body.password, row?.password_hash ?? dummyHash);
  if (!row || !valid) throw unauthorized('Email or password is incorrect.');
  if (row.status !== 'active') throw unauthorized('This account has been disabled. Contact the atelier.');

  createSession(req, res, row.id);
  res.json({ user: publicUser(row) });
});

router.post('/logout', (req, res) => {
  destroySession(req, res);
  res.status(204).end();
});

router.get('/me', (req, res) => {
  res.json({ user: req.user ? publicUser({ ...req.user, full_name: req.user.fullName }) : null });
});

const profileSchema = z.object({
  fullName: z.preprocess(trimmed, z.string().min(2).max(120)).optional(),
  phone: z.preprocess(trimmed, z.string().max(30).optional())
});

router.patch('/password', requireAuth, (req, res) => {
  enforceRate(`auth:password:${req.user!.id}`, 5, 900, 'Too many password attempts. Wait a few minutes.');
  const body = parse(passwordChangeSchema, req.body, 'password');
  const row = get<UserRow>('SELECT * FROM users WHERE id = ?', [req.user!.id]);
  if (!row) throw unauthorized();
  if (row.firebase_uid) {
    throw badRequest('Your password is managed by Firebase Authentication. Change it from your account settings.');
  }
  if (!verifyPassword(body.currentPassword, row.password_hash)) {
    throw unauthorized('Your current password is incorrect.');
  }
  const issues = passwordIssues(body.newPassword);
  if (issues.length) throw badRequest(issues.join(' '), issues);
  if (body.currentPassword === body.newPassword) {
    throw badRequest('Choose a password different from the current one.');
  }

  run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [
    hashPassword(body.newPassword),
    new Date().toISOString(),
    row.id
  ]);
  run('DELETE FROM sessions WHERE user_id = ?', [row.id]);
  createSession(req, res, row.id);
  res.status(204).end();
});

router.patch('/profile', requireAuth, (req, res) => {
  const body = parse(profileSchema, req.body, 'profile');
  const now = new Date().toISOString();
  run('UPDATE users SET full_name = COALESCE(?, full_name), phone = COALESCE(?, phone), updated_at = ? WHERE id = ?', [
    body.fullName ?? null,
    body.phone ? normalisePhone(body.phone) : null,
    now,
    req.user!.id
  ]);
  const row = get<UserRow>('SELECT * FROM users WHERE id = ?', [req.user!.id])!;
  res.json({ user: publicUser(row) });
});

export default router;
