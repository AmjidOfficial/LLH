import type { z, ZodTypeAny } from 'zod';
import { badRequest } from './errors.js';

export function parse<S extends ZodTypeAny>(schema: S, value: unknown, label = 'request'): z.infer<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message
    }));
    throw badRequest(`Please check the ${label} and try again.`, details);
  }
  return result.data as z.infer<S>;
}

export function trimmed(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export function normalisePhone(input: string): string {
  const digits = input.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return `+${digits.slice(1).replace(/\D/g, '')}`;
  if (digits.startsWith('00')) return `+${digits.slice(2)}`;
  if (digits.startsWith('0')) return `+92${digits.slice(1)}`;
  return digits.startsWith('92') ? `+${digits}` : digits;
}

export function isIsoDate(value: string | null | undefined): boolean {
  if (!value) return false;
  const t = Date.parse(value);
  return !Number.isNaN(t);
}
