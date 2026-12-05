import crypto from 'node:crypto';
import { env } from '../env.js';

export interface FirebaseIdentity {
  uid: string;
  email: string;
}

const CERT_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let certCache: { keys: Record<string, string>; expiresAt: number } | null = null;

async function loadCertificates(): Promise<Record<string, string>> {
  if (certCache && certCache.expiresAt > Date.now()) return certCache.keys;
  const res = await fetch(CERT_URL);
  if (!res.ok) throw new Error(`Firebase public keys unavailable (${res.status}).`);
  const keys = (await res.json()) as Record<string, string>;
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') ?? '')?.[1] ?? 3600);
  certCache = { keys, expiresAt: Date.now() + Math.max(60, maxAge - 60) * 1000 };
  return keys;
}

function decodePart(part: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
}

/**
 * Verifies a Firebase ID token using Google's public signing certificates.
 * No service-account key is required: audience, issuer, expiry and RS256
 * signature are checked against the project's own token issuer.
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<FirebaseIdentity | null> {
  const parts = idToken.split('.');
  const [headerPart, payloadPart, signaturePart] = parts;
  if (parts.length !== 3 || !headerPart || !payloadPart || !signaturePart) return null;

  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = decodePart(headerPart);
    payload = decodePart(payloadPart);
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
  const keys = await loadCertificates();
  const certificate = keys[header.kid];
  if (!certificate) return null;

  let valid = false;
  try {
    const publicKey = new crypto.X509Certificate(certificate).publicKey;
    valid = crypto.verify(
      'RSA-SHA256',
      Buffer.from(`${headerPart}.${payloadPart}`),
      publicKey,
      Buffer.from(signaturePart, 'base64url')
    );
  } catch {
    return null;
  }
  if (!valid) return null;

  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== env.FIREBASE_PROJECT_ID) return null;
  if (payload.iss !== `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}`) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= now) return null;
  if (typeof payload.sub !== 'string' || payload.sub.length === 0) return null;
  if (typeof payload.email !== 'string' || !payload.email.includes('@')) return null;

  return { uid: payload.sub, email: payload.email.toLowerCase() };
}

export interface FirebaseAccountResult {
  uid: string | null;
  idToken: string | null;
}

/** Creates an email/password Firebase account via the public Identity Toolkit endpoint. */
export async function createFirebaseAccount(email: string, password: string): Promise<FirebaseAccountResult> {
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${env.FIREBASE_WEB_API_KEY}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true })
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    localId?: string;
    idToken?: string;
    error?: { message?: string };
  };
  if (data.error?.message === 'EMAIL_EXISTS') return { uid: null, idToken: null };
  if (!res.ok) throw new Error(`Firebase account creation failed (${data.error?.message ?? res.status}).`);
  return { uid: data.localId ?? null, idToken: data.idToken ?? null };
}

/** Deletes a just-created Firebase account so a failed sign-up leaves no orphan. */
export async function deleteFirebaseAccount(idToken: string): Promise<void> {
  await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${env.FIREBASE_WEB_API_KEY}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ idToken })
  }).catch(() => undefined);
}