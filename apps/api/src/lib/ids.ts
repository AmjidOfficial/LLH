import crypto from 'node:crypto';

export function newId(): string {
  return crypto.randomUUID();
}

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function randomCode(length: number): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) out += ALPHABET[bytes[i]! % ALPHABET.length];
  return out;
}

export function newReference(prefix: string, length = 6): string {
  return `${prefix}-${randomCode(length)}`;
}

export function newOrderNumber(): string {
  const d = new Date();
  const stamp = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}`;
  return `LLH-${stamp}-${randomCode(5)}`;
}
