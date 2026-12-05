import { Router } from 'express';
import { all, get } from '../db/index.js';
import { notFound } from '../lib/errors.js';
import { PRODUCT_SELECT, imagesFor, toPublicProduct, type ProductRow } from '../lib/products.js';
import { publicSettings, getSetting } from '../lib/settings.js';
import { storedImage } from '../lib/media.js';

const router = Router();

interface CategoryRow {
  id: string;
  slug: string;
  name: string;
  gender: string;
  product_count?: number;
}

function activeProducts(): ProductRow[] {
  return all<ProductRow>(`${PRODUCT_SELECT} WHERE p.status = 'active'`);
}

function listProducts(params: {
  gender?: string;
  category?: string;
  q?: string;
  sort?: string;
  featured?: boolean;
  limit: number;
  offset: number;
}) {
  const clauses = ["p.status = 'active'"];
  const values: (string | number)[] = [];
  if (params.gender === 'men' || params.gender === 'women') {
    clauses.push('p.gender = ?');
    values.push(params.gender);
  }
  if (params.category) {
    clauses.push('c.slug = ?');
    values.push(params.category);
  }
  if (params.q) {
    clauses.push('(lower(p.title) LIKE ? OR lower(p.description) LIKE ? OR lower(p.sku) LIKE ?)');
    const like = `%${params.q.toLowerCase()}%`;
    values.push(like, like, like);
  }
  if (params.featured) clauses.push('p.featured = 1');

  const order =
    params.sort === 'price_asc'
      ? 'p.price_pkr IS NULL, p.price_pkr ASC, p.title ASC'
      : params.sort === 'price_desc'
        ? 'p.price_pkr IS NULL, p.price_pkr DESC, p.title ASC'
        : 'p.featured DESC, p.title ASC';

  const where = clauses.join(' AND ');
  const total = get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE ${where}`,
    values
  )?.n ?? 0;

  const rows = all<ProductRow>(`${PRODUCT_SELECT} WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`, [
    ...values,
    params.limit,
    params.offset
  ]);
  const gallery = imagesFor(rows.map((r) => r.id));
  return {
    total,
    items: rows.map((row) => toPublicProduct(row, gallery.get(row.id)))
  };
}

router.get('/storefront', (_req, res) => {
  const settings = publicSettings();
  const categories = all<CategoryRow>(
    `SELECT c.id, c.slug, c.name, c.gender,
       (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.status = 'active') AS product_count
     FROM categories c ORDER BY c.sort ASC`
  );
  const zones = all<{ id: string; name: string; region: string; rate_pkr: number; free_over_pkr: number | null; note: string | null }>(
    'SELECT id, name, region, rate_pkr, free_over_pkr, note FROM shipping_zones WHERE active = 1 ORDER BY sort ASC'
  );
  const stats = {
    styles: get<{ n: number }>("SELECT COUNT(*) AS n FROM products WHERE status = 'active'")?.n ?? 0,
    collections: categories.filter((c) => (c.product_count ?? 0) > 0).length
  };
  res.json({ ...settings, categories, zones, stats });
});

router.get('/products', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : undefined;
  const limit = Math.min(48, Math.max(1, Number(req.query.limit) || 24));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const result = listProducts({
    gender: typeof req.query.gender === 'string' ? req.query.gender : undefined,
    category: typeof req.query.category === 'string' ? req.query.category : undefined,
    q,
    sort: typeof req.query.sort === 'string' ? req.query.sort : undefined,
    featured: req.query.featured === '1',
    limit,
    offset
  });
  res.json(result);
});

router.get('/products/:slug/variants', (req, res) => {
  const row = get<{ id: string }>("SELECT id FROM products WHERE slug = ? AND status = 'active'", [
    String(req.params.slug)
  ]);
  if (!row) throw notFound('That piece is not in the catalogue.');
  const variants = all<{
    id: string;
    sku: string | null;
    size: string | null;
    colour: string | null;
    price_pkr: number | null;
    stock_quantity: number;
    stock_status: string;
  }>(
    `SELECT id, sku, size, colour, price_pkr, stock_quantity, stock_status
     FROM product_variants WHERE product_id = ? ORDER BY size ASC, colour ASC`,
    [row.id]
  );
  res.json({
    items: variants.map((variant) => ({
      id: variant.id,
      sku: variant.sku,
      size: variant.size,
      colour: variant.colour,
      pricePkr: variant.price_pkr,
      stockQuantity: variant.stock_quantity,
      stockStatus: variant.stock_status
    }))
  });
});

router.get('/products/:slug', (req, res) => {
  const row = get<ProductRow>(
    `${PRODUCT_SELECT} WHERE p.slug = ? AND p.status = 'active'`,
    [req.params.slug]
  );
  if (!row) throw notFound('That piece is not in the catalogue.');
  const gallery = imagesFor([row.id]);
  const product = toPublicProduct(row, gallery.get(row.id));

  const related = all<ProductRow>(
    `${PRODUCT_SELECT} WHERE p.status = 'active' AND p.id != ? AND (p.gender = ? OR p.category_id = ?)
     ORDER BY (p.category_id = ?) DESC, p.title ASC LIMIT 3`,
    [row.id, row.gender, row.category_id, row.category_id]
  );
  const relatedGallery = imagesFor(related.map((r) => r.id));

  const reviews = all<{ id: string; author_name: string; rating: number; title: string | null; body: string; created_at: string }>(
    `SELECT id, author_name, rating, title, body, created_at FROM reviews
     WHERE status = 'approved' AND product_id = ? ORDER BY created_at DESC LIMIT 20`,
    [row.id]
  );
  const summary = get<{ average: number | null; count: number }>(
    `SELECT AVG(rating) AS average, COUNT(*) AS count FROM reviews WHERE status = 'approved' AND product_id = ?`,
    [row.id]
  );

  res.json({
    product,
    related: related.map((r) => toPublicProduct(r, relatedGallery.get(r.id))),
    reviews: {
      items: reviews.map((r) => ({
        id: r.id,
        authorName: r.author_name,
        rating: r.rating,
        title: r.title,
        body: r.body,
        createdAt: r.created_at
      })),
      average: summary?.average ? Number(summary.average.toFixed(2)) : null,
      count: summary?.count ?? 0
    },
    shippingNote: getSetting('policies').shipping
  });
});

router.get('/posts', (req, res) => {
  const kind = typeof req.query.kind === 'string' ? req.query.kind : undefined;
  const now = new Date().toISOString();
  const clauses = ["status = 'published'", '(starts_at IS NULL OR starts_at <= ?)', '(ends_at IS NULL OR ends_at >= ?)'];
  const values: string[] = [now, now];
  if (kind && ['post', 'announcement', 'promotion'].includes(kind)) {
    clauses.push('kind = ?');
    values.push(kind);
  }
  const rows = all<{
    id: string;
    slug: string;
    title: string;
    body: string;
    image_url: string | null;
    kind: string;
    pinned: number;
    starts_at: string | null;
    ends_at: string | null;
    created_at: string;
  }>(
    `SELECT id, slug, title, body, image_url, kind, pinned, starts_at, ends_at, created_at
     FROM posts WHERE ${clauses.join(' AND ')} ORDER BY pinned DESC, created_at DESC LIMIT 30`,
    values
  );
  res.json({
    items: rows.map((row) => ({ ...row, image_url: storedImage(row.image_url), pinned: row.pinned === 1 }))
  });
});

router.get('/reviews', (req, res) => {
  const productId = typeof req.query.productId === 'string' ? req.query.productId : undefined;
  const rows = all<{
    id: string;
    product_id: string | null;
    author_name: string;
    rating: number;
    title: string | null;
    body: string;
    created_at: string;
  }>(
    `SELECT id, product_id, author_name, rating, title, body, created_at FROM reviews
     WHERE status = 'approved' ${productId ? 'AND product_id = ?' : ''}
     ORDER BY created_at DESC LIMIT 30`,
    productId ? [productId] : []
  );
  res.json({
    items: rows.map((r) => ({
      id: r.id,
      productId: r.product_id,
      authorName: r.author_name,
      rating: r.rating,
      title: r.title,
      body: r.body,
      createdAt: r.created_at
    }))
  });
});

router.get('/catalogue-summary', (_req, res) => {
  const rows = activeProducts();
  res.json({
    total: rows.length,
    gender: {
      men: rows.filter((r) => r.gender === 'men').length,
      women: rows.filter((r) => r.gender === 'women').length
    },
    priceOnRequest: rows.filter((r) => r.price_status === 'quotation_required').length
  });
});

export default router;
