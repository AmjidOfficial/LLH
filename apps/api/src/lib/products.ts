import { all } from '../db/index.js';
import { storedImage } from './media.js';

export interface ProductRow {
  id: string;
  sku: string;
  slug: string;
  title: string;
  subtitle: string | null;
  description: string;
  category_id: string | null;
  category_slug: string | null;
  category_name: string | null;
  gender: 'men' | 'women' | 'unisex';
  leather_type: string | null;
  material: string | null;
  colour: string | null;
  sizes: string;
  price_pkr: number | null;
  sale_price_pkr: number | null;
  price_status: 'fixed' | 'quotation_required' | 'sold';
  stock_status: 'in_stock' | 'low_stock' | 'out_of_stock' | 'availability_to_confirm' | 'sold';
  quantity_on_hand: number;
  manufacturing_days: number | null;
  tryon_enabled: number;
  featured: number;
  status: 'active' | 'archived';
  image_url: string | null;
  image_alt: string | null;
  details: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface ProductImageRow {
  id: string;
  product_id: string;
  url: string;
  alt: string | null;
  kind: 'illustration' | 'photo';
  sort: number;
}

const PRICE_LABEL: Record<ProductRow['price_status'], string> = {
  fixed: 'Fixed price',
  quotation_required: 'Price on request',
  sold: 'Sold'
};

const STOCK_LABEL: Record<ProductRow['stock_status'], string> = {
  in_stock: 'In stock',
  low_stock: 'Low stock',
  out_of_stock: 'Out of stock',
  availability_to_confirm: 'Availability to confirm',
  sold: 'Sold'
};

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function imagesFor(productIds: string[]): Map<string, ProductImageRow[]> {
  const map = new Map<string, ProductImageRow[]>();
  if (productIds.length === 0) return map;
  const placeholders = productIds.map(() => '?').join(',');
  const rows = all<ProductImageRow>(
    `SELECT id, product_id, url, alt, kind, sort FROM product_images
     WHERE product_id IN (${placeholders}) ORDER BY sort ASC`,
    productIds
  );
  for (const row of rows) {
    const list = map.get(row.product_id) ?? [];
    list.push(row);
    map.set(row.product_id, list);
  }
  return map;
}

export function toPublicProduct(row: ProductRow, gallery?: ProductImageRow[]) {
  const primary = row.image_url ? storedImage(row.image_url) : null;
  const images = (gallery ?? []).map((img) => ({
    url: storedImage(img.url) ?? '',
    alt: img.alt ?? row.title,
    kind: img.kind
  }));
  if (primary && !images.some((img) => img.url === primary)) {
    images.unshift({ url: primary, alt: row.image_alt ?? row.title, kind: 'illustration' });
  }
  const effectivePrice =
    row.sale_price_pkr !== null && row.price_status === 'fixed' ? row.sale_price_pkr : row.price_pkr;

  return {
    id: row.id,
    sku: row.sku,
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle,
    description: row.description,
    gender: row.gender,
    category: row.category_slug ? { slug: row.category_slug, name: row.category_name } : null,
    leatherType: row.leather_type,
    material: row.material,
    colour: row.colour,
    sizes: parseJson<string[]>(row.sizes, []),
    price: {
      amountPkr: effectivePrice,
      listPkr: row.price_pkr,
      salePkr: row.sale_price_pkr,
      status: row.price_status,
      label: PRICE_LABEL[row.price_status],
      isPublic: row.price_status === 'fixed' && effectivePrice !== null
    },
    stock: {
      status: row.stock_status,
      quantity: row.quantity_on_hand,
      label: STOCK_LABEL[row.stock_status],
      isPublic: row.stock_status === 'in_stock' || row.stock_status === 'low_stock'
    },
    manufacturingDays: row.manufacturing_days,
    tryonEnabled: row.tryon_enabled === 1,
    featured: row.featured === 1,
    status: row.status,
    images,
    details: parseJson<Record<string, unknown>>(row.details, {}),
    createdAt: row.created_at
  };
}

export function toAdminProduct(row: ProductRow, gallery?: ProductImageRow[]) {
  const base = toPublicProduct(row, gallery);
  const images =
    gallery && gallery.length > 0
      ? gallery.map((img) => ({
          id: img.id,
          url: storedImage(img.url) ?? '',
          alt: img.alt ?? row.title,
          kind: img.kind
        }))
      : base.images.map((img) => ({ id: null, ...img }));
  return {
    ...base,
    images,
    archivedAt: row.archived_at,
    updatedAt: row.updated_at,
    categoryId: row.category_id
  };
}

export const PRODUCT_SELECT = `
  SELECT p.*, c.slug AS category_slug, c.name AS category_name
  FROM products p LEFT JOIN categories c ON c.id = p.category_id`;
