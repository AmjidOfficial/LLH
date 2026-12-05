const pkrFormatter = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });

export function pkr(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return '—';
  return `PKR ${pkrFormatter.format(amount)}`;
}

export function pkrShort(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return '—';
  return pkrFormatter.format(amount);
}

export function date(iso: string | null | undefined): string {
  if (!iso) return '—';
  const value = new Date(iso);
  if (Number.isNaN(value.getTime())) return '—';
  return value.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const value = new Date(iso);
  if (Number.isNaN(value.getTime())) return '—';
  return value.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function relative(iso: string | null | undefined): string {
  if (!iso) return '—';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '—';
  const diff = Date.now() - then;
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d ago`;
  return date(iso);
}

export const ORDER_STATUS_LABELS: Record<string, string> = {
  placed: 'Placed',
  confirmed: 'Confirmed',
  in_production: 'In production',
  quality_check: 'Quality check',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  cancelled: 'Cancelled'
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: 'Payment pending',
  paid: 'Paid',
  refunded: 'Refunded',
  failed: 'Failed'
};

export const BESPOKE_STATUS_LABELS: Record<string, string> = {
  requested: 'Requested',
  under_review: 'Under review',
  quotation: 'Quotation',
  approved: 'Approved',
  production: 'In production',
  quality_check: 'Quality check',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  rejected: 'Closed'
};

export const TRYON_STATUS_LABELS: Record<string, string> = {
  queued: 'Queued',
  running: 'Rendering',
  succeeded: 'Ready',
  failed: 'Failed',
  expired: 'Expired'
};

export function statusTone(status: string): 'ok' | 'warn' | 'danger' | 'plain' {
  if (['delivered', 'paid', 'approved', 'succeeded', 'active', 'in_stock'].includes(status)) return 'ok';
  if (['placed', 'pending', 'queued', 'running', 'in_production', 'low_stock', 'requested', 'under_review'].includes(status))
    return 'warn';
  if (['cancelled', 'failed', 'rejected', 'disabled', 'expired', 'out_of_stock'].includes(status)) return 'danger';
  return 'plain';
}

export function humanise(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function whatsappLink(number: string, message?: string): string {
  const clean = number.replace(/[^\d]/g, '');
  const base = `https://wa.me/${clean}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function maskEmail(email: string | null): string {
  if (!email) return '—';
  return email.replace(/(.).*(@.*)/, '$1•••$2');
}
