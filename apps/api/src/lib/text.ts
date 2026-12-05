export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function formatPkr(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return 'Price on request';
  return `PKR ${amount.toLocaleString('en-PK')}`;
}
