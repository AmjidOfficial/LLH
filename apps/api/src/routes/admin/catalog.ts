import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { all, get, run, transaction } from '../../db/index.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { parse, trimmed } from '../../lib/validate.js';
import { requirePermission } from '../../lib/guards.js';
import { PRODUCT_SELECT, imagesFor, toAdminProduct, type ProductRow, type ProductImageRow } from '../../lib/products.js';
import { newId } from '../../lib/ids.js';
import { slugify } from '../../lib/text.js';
import { assertImage, MEDIA_LIMITS } from '../../lib/images.js';
import { deletePrivate, extensionFor, savePrivate } from '../../lib/storage.js';
import { recordAudit } from '../../lib/audit.js';
import { mediaUrl, storedImage } from '../../lib/media.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MEDIA_LIMITS.maxBytes, files: 1, fields: 10 }
});

const PRICE_STATUSES = ['fixed', 'quotation_required', 'sold'] as const;
const STOCK_STATUSES = ['in_stock', 'low_stock', 'out_of_stock', 'availability_to_confirm', 'sold'] as const;

const productBaseSchema = z.object({
  title: z.preprocess(trimmed, z.string().min(2, 'Give the piece a title.').max(140)),
  subtitle: z.preprocess(trimmed, z.string().max(120).nullable().optional()),
  description: z.preprocess(trimmed, z.string().min(10, 'Describe the piece.').max(6000)),
  gender: z.enum(['men', 'women', 'unisex']),
  categoryId: z.string().uuid().nullable().optional(),
  leatherType: z.preprocess(trimmed, z.string().max(80).nullable().optional()),
  material: z.preprocess(trimmed, z.string().max(160).nullable().optional()),
  colour: z.preprocess(trimmed, z.string().max(80).nullable().optional()),
  sizes: z.array(z.preprocess(trimmed, z.string().min(1).max(20))).max(15).default([]),
  pricePkr: z.coerce.number().int().min(0).nullable().optional(),
  salePricePkr: z.coerce.number().int().min(0).nullable().optional(),
  priceStatus: z.enum(PRICE_STATUSES).default('quotation_required'),
  stockStatus: z.enum(STOCK_STATUSES).default('availability_to_confirm'),
  quantityOnHand: z.coerce.number().int().min(0).max(100000).default(0),
  manufacturingDays: z.coerce.number().int().min(0).max(365).nullable().optional(),
  tryonEnabled: z.boolean().default(false),
  featured: z.boolean().default(false),
  details: z.record(z.string(), z.unknown()).default({})
});

const priceConsistency = (value: z.infer<typeof productBaseSchema>, ctx: z.RefinementCtx) => {
  if (value.priceStatus === 'fixed' && (value.pricePkr === null || value.pricePkr === undefined)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['pricePkr'], message: 'A fixed price needs an amount.' });
  }
  if (
    value.salePricePkr !== null &&
    value.salePricePkr !== undefined &&
    value.pricePkr !== null &&
    value.pricePkr !== undefined &&
    value.salePricePkr >= value.pricePkr
  ) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['salePricePkr'], message: 'Sale price must be below the list price.' });
  }
};

const KIDS_SCOPE = /\b(kids?|children(?:['’]s)?|toddlers?|infants?)\b/i;

const scopeConsistency = (value: { title?: string; subtitle?: string | null }, ctx: z.RefinementCtx) => {
  for (const field of ['title', 'subtitle'] as const) {
    const text = value[field];
    if (text && KIDS_SCOPE.test(text)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [field],
        message: 'Legacy Leather House stocks adult jackets and leather accessories only — children’s pieces are not part of the catalogue.'
      });
    }
  }
};

const productSchema = productBaseSchema.superRefine((value, ctx) => {
  priceConsistency(value, ctx);
  scopeConsistency(value, ctx);
});
const productPatchSchema = productBaseSchema.partial().superRefine(scopeConsistency);

function nextSku(gender: string): string {
  const prefix = gender === 'men' ? 'M' : gender === 'women' ? 'W' : 'U';
  const count = get<{ n: number }>('SELECT COUNT(*) AS n FROM products WHERE sku LIKE ?', [`LLH-${prefix}-%`])?.n ?? 0;
  let candidate = count + 1;
  while (get('SELECT id FROM products WHERE sku = ?', [`LLH-${prefix}-${String(candidate).padStart(3, '0')}`])) {
    candidate += 1;
  }
  return `LLH-${prefix}-${String(candidate).padStart(3, '0')}`;
}

function uniqueSlug(title: string, excludeId?: string): string {
  const base = slugify(title) || 'piece';
  let candidate = base;
  let counter = 1;
  while (
    get<{ id: string }>('SELECT id FROM products WHERE slug = ? AND id != ?', [candidate, excludeId ?? ''])
  ) {
    counter += 1;
    candidate = `${base}-${counter}`;
  }
  return candidate;
}

function loadProduct(id: string) {
  const row = get<ProductRow>(`${PRODUCT_SELECT} WHERE p.id = ?`, [id]);
  if (!row) throw notFound('Product not found.');
  const gallery = getImages(id);
  const variants = all<{
    id: string;
    sku: string | null;
    size: string | null;
    colour: string | null;
    price_pkr: number | null;
    stock_quantity: number;
    stock_status: string;
  }>('SELECT id, sku, size, colour, price_pkr, stock_quantity, stock_status FROM product_variants WHERE product_id = ? ORDER BY size ASC, colour ASC', [id]);
  return {
    ...toAdminProduct(row, gallery),
    variants: variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      size: v.size,
      colour: v.colour,
      pricePkr: v.price_pkr,
      stockQuantity: v.stock_quantity,
      stockStatus: v.stock_status
    })),
    row
  };
}

function getImages(productId: string) {
  return all<ProductImageRow>('SELECT id, product_id, url, alt, kind, sort FROM product_images WHERE product_id = ? ORDER BY sort ASC', [
    productId
  ]);
}

router.get('/products', requirePermission('catalog:read'), (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';
  const q = typeof req.query.q === 'string' ? req.query.q.toLowerCase() : '';
  const clauses: string[] = [];
  const values: string[] = [];
  if (status === 'active' || status === 'archived') {
    clauses.push('p.status = ?');
    values.push(status);
  }
  if (q) {
    clauses.push('(lower(p.title) LIKE ? OR lower(p.sku) LIKE ?)');
    values.push(`%${q}%`, `%${q}%`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = all<ProductRow>(`${PRODUCT_SELECT} ${where} ORDER BY p.updated_at DESC LIMIT 200`, values);
  const gallery = imagesFor(rows.map((r) => r.id));
  res.json({ items: rows.map((row) => toAdminProduct(row, gallery.get(row.id))) });
});

router.get('/products/:id', requirePermission('catalog:read'), (req, res) => {
  const { row: _row, ...product } = loadProduct(String(req.params.id));
  res.json({ product });
});

router.post('/products', requirePermission('catalog:write'), (req, res) => {
  const body = parse(productSchema, req.body, 'product');
  const now = new Date().toISOString();
  const id = newId();
  const sku = nextSku(body.gender);
  const slug = uniqueSlug(body.title);

  transaction(() => {
    run(
      `INSERT INTO products (
        id, sku, slug, title, subtitle, description, category_id, gender, leather_type, material, colour,
        sizes, price_pkr, sale_price_pkr, price_status, stock_status, quantity_on_hand, manufacturing_days,
        tryon_enabled, featured, status, image_url, image_alt, details, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', NULL, NULL, ?, ?, ?)`,
      [
        id,
        sku,
        slug,
        body.title,
        body.subtitle ?? null,
        body.description,
        body.categoryId ?? null,
        body.gender,
        body.leatherType ?? null,
        body.material ?? null,
        body.colour ?? null,
        JSON.stringify(body.sizes),
        body.pricePkr ?? null,
        body.salePricePkr ?? null,
        body.priceStatus,
        body.stockStatus,
        body.quantityOnHand,
        body.manufacturingDays ?? null,
        body.tryonEnabled ? 1 : 0,
        body.featured ? 1 : 0,
        JSON.stringify(body.details),
        now,
        now
      ]
    );
    for (const size of body.sizes) {
      run(
        `INSERT INTO product_variants (id, product_id, sku, size, colour, price_pkr, stock_quantity, stock_status, created_at)
         VALUES (?, ?, ?, ?, ?, NULL, 0, ?, ?)`,
        [newId(), id, `${sku}-${size}`, size, body.colour ?? null, 'availability_to_confirm', now]
      );
    }
  });

  recordAudit(req, 'product.created', 'product', id, { sku, title: body.title });
  res.status(201).json({ product: loadProduct(id) });
});

router.patch('/products/:id', requirePermission('catalog:write'), (req, res) => {
  const id = String(req.params.id);
  const existing = get<ProductRow>('SELECT * FROM products WHERE id = ?', [id]);
  if (!existing) throw notFound('Product not found.');
  const body = parse(productPatchSchema, req.body, 'product');

  const fields: string[] = [];
  const values: (string | number | null)[] = [];
  const push = (column: string, value: string | number | null) => {
    fields.push(`${column} = ?`);
    values.push(value);
  };

  if (body.title !== undefined) push('title', body.title);
  if (body.subtitle !== undefined) push('subtitle', body.subtitle ?? null);
  if (body.description !== undefined) push('description', body.description);
  if (body.gender !== undefined) push('gender', body.gender);
  if (body.categoryId !== undefined) push('category_id', body.categoryId ?? null);
  if (body.leatherType !== undefined) push('leather_type', body.leatherType ?? null);
  if (body.material !== undefined) push('material', body.material ?? null);
  if (body.colour !== undefined) push('colour', body.colour ?? null);
  if (body.sizes !== undefined) push('sizes', JSON.stringify(body.sizes));
  if (body.pricePkr !== undefined) push('price_pkr', body.pricePkr ?? null);
  if (body.salePricePkr !== undefined) push('sale_price_pkr', body.salePricePkr ?? null);
  if (body.priceStatus !== undefined) push('price_status', body.priceStatus);
  if (body.stockStatus !== undefined) push('stock_status', body.stockStatus);
  if (body.quantityOnHand !== undefined) push('quantity_on_hand', body.quantityOnHand);
  if (body.manufacturingDays !== undefined) push('manufacturing_days', body.manufacturingDays ?? null);
  if (body.tryonEnabled !== undefined) push('tryon_enabled', body.tryonEnabled ? 1 : 0);
  if (body.featured !== undefined) push('featured', body.featured ? 1 : 0);
  if (body.details !== undefined) push('details', JSON.stringify(body.details));

  if (fields.length === 0) throw badRequest('No changes supplied.');
  push('updated_at', new Date().toISOString());
  run(`UPDATE products SET ${fields.join(', ')} WHERE id = ?`, [...values, id]);

  recordAudit(req, 'product.updated', 'product', id, { fields: fields.map((f) => f.split(' ')[0]) });
  const { row: _row, ...product } = loadProduct(id);
  res.json({ product });
});

router.post('/products/:id/archive', requirePermission('catalog:write'), (req, res) => {
  const id = String(req.params.id);
  run("UPDATE products SET status = 'archived', archived_at = ?, updated_at = ? WHERE id = ?", [
    new Date().toISOString(),
    new Date().toISOString(),
    id
  ]);
  recordAudit(req, 'product.archived', 'product', id);
  res.json({ archived: true });
});

router.post('/products/:id/restore', requirePermission('catalog:write'), (req, res) => {
  const id = String(req.params.id);
  run("UPDATE products SET status = 'active', archived_at = NULL, updated_at = ? WHERE id = ?", [
    new Date().toISOString(),
    id
  ]);
  recordAudit(req, 'product.restored', 'product', id);
  res.json({ restored: true });
});

router.delete('/products/:id', requirePermission('catalog:write'), (req, res) => {
  const id = String(req.params.id);
  const referenced = get<{ n: number }>('SELECT COUNT(*) AS n FROM order_items WHERE product_id = ?', [id])?.n ?? 0;
  if (referenced > 0) {
    throw conflict('This piece appears in past orders, so it cannot be deleted. Archive it instead.');
  }
  const images = getImages(id);
  transaction(() => {
    run('DELETE FROM products WHERE id = ?', [id]);
  });
  for (const image of images) {
    if (image.url.startsWith('storage:')) deletePrivate(image.url.slice('storage:'.length));
  }
  recordAudit(req, 'product.deleted', 'product', id);
  res.status(204).end();
});

const variantsSchema = z.object({
  variants: z
    .array(
      z.object({
        size: z.preprocess(trimmed, z.string().min(1).max(20)),
        colour: z.preprocess(trimmed, z.string().max(60).nullable().optional()),
        pricePkr: z.coerce.number().int().min(0).nullable().optional(),
        stockQuantity: z.coerce.number().int().min(0).max(100000),
        stockStatus: z.enum(STOCK_STATUSES)
      })
    )
    .max(60)
});

router.put('/products/:id/variants', requirePermission('catalog:write'), (req, res) => {
  const id = String(req.params.id);
  const product = get<ProductRow>('SELECT * FROM products WHERE id = ?', [id]);
  if (!product) throw notFound('Product not found.');
  const body = parse(variantsSchema, req.body, 'variants');
  const now = new Date().toISOString();

  transaction(() => {
    const existing = all<{ id: string; size: string | null; colour: string | null; stock_quantity: number }>(
      'SELECT id, size, colour, stock_quantity FROM product_variants WHERE product_id = ?',
      [id]
    );
    const keyOf = (size: string | null, colour: string | null) => `${size ?? ''}::${colour ?? ''}`;
    const byKey = new Map(existing.map((v) => [keyOf(v.size, v.colour), v]));
    const keep = new Set<string>();

    for (const variant of body.variants) {
      const key = keyOf(variant.size, variant.colour ?? null);
      const current = byKey.get(key);
      if (current) {
        keep.add(current.id);
        const delta = variant.stockQuantity - current.stock_quantity;
        run(
          'UPDATE product_variants SET price_pkr = ?, stock_quantity = ?, stock_status = ? WHERE id = ?',
          [variant.pricePkr ?? null, variant.stockQuantity, variant.stockStatus, current.id]
        );
        if (delta !== 0) {
          run(
            `INSERT INTO inventory_movements (id, product_id, variant_id, delta, reason, note, actor_id, created_at)
             VALUES (?, ?, ?, ?, 'correction', 'Variant editor', ?, ?)`,
            [newId(), id, current.id, delta, req.user?.id ?? null, now]
          );
        }
      } else {
        const variantId = newId();
        keep.add(variantId);
        run(
          `INSERT INTO product_variants (id, product_id, sku, size, colour, price_pkr, stock_quantity, stock_status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            variantId,
            id,
            `${product.sku}-${variant.size}${variant.colour ? `-${variant.colour}` : ''}`,
            variant.size,
            variant.colour ?? null,
            variant.pricePkr ?? null,
            variant.stockQuantity,
            variant.stockStatus,
            now
          ]
        );
        if (variant.stockQuantity > 0) {
          run(
            `INSERT INTO inventory_movements (id, product_id, variant_id, delta, reason, note, actor_id, created_at)
             VALUES (?, ?, ?, ?, 'restock', 'Variant created with stock', ?, ?)`,
            [newId(), id, variantId, variant.stockQuantity, req.user?.id ?? null, now]
          );
        }
      }
    }

    for (const variant of existing) {
      if (!keep.has(variant.id)) {
        run('DELETE FROM product_variants WHERE id = ?', [variant.id]);
      }
    }

    const total = get<{ n: number | null }>("SELECT SUM(stock_quantity) AS n FROM product_variants WHERE product_id = ?", [id])?.n ?? 0;
    run('UPDATE products SET sizes = ?, quantity_on_hand = ?, updated_at = ? WHERE id = ?', [
      JSON.stringify(body.variants.map((v) => v.size)),
      total ?? 0,
      now,
      id
    ]);
  });

  recordAudit(req, 'product.variants_updated', 'product', id, { count: body.variants.length });
  const { row: _row, ...productPayload } = loadProduct(id);
  res.json({ product: productPayload });
});

const stockSchema = z.object({
  variantId: z.string().uuid().nullable().optional(),
  delta: z.coerce.number().int().min(-100000).max(100000).refine((v) => v !== 0, 'Enter a non-zero change.'),
  reason: z.enum(['restock', 'correction', 'sale', 'return', 'damage']),
  note: z.preprocess(trimmed, z.string().max(300).optional())
});

router.post('/products/:id/stock', requirePermission('inventory:write'), (req, res) => {
  const id = String(req.params.id);
  const body = parse(stockSchema, req.body, 'stock adjustment');
  const product = get<ProductRow>('SELECT * FROM products WHERE id = ?', [id]);
  if (!product) throw notFound('Product not found.');
  const now = new Date().toISOString();

  const result = transaction(() => {
    if (body.variantId) {
      const variant = get<{ id: string; stock_quantity: number }>(
        'SELECT id, stock_quantity FROM product_variants WHERE id = ? AND product_id = ?',
        [body.variantId, id]
      );
      if (!variant) throw notFound('Variant not found.');
      const next = variant.stock_quantity + body.delta;
      if (next < 0) throw badRequest('Stock cannot go below zero.');
      run('UPDATE product_variants SET stock_quantity = ?, stock_status = ? WHERE id = ?', [
        next,
        next === 0 ? 'out_of_stock' : 'in_stock',
        variant.id
      ]);
      run(
        `INSERT INTO inventory_movements (id, product_id, variant_id, delta, reason, note, actor_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [newId(), id, variant.id, body.delta, body.reason, body.note ?? null, req.user?.id ?? null, now]
      );
    } else {
      const next = product.quantity_on_hand + body.delta;
      if (next < 0) throw badRequest('Stock cannot go below zero.');
      run('UPDATE products SET quantity_on_hand = ?, updated_at = ? WHERE id = ?', [next, now, id]);
      run(
        `INSERT INTO inventory_movements (id, product_id, variant_id, delta, reason, note, actor_id, created_at)
         VALUES (?, ?, NULL, ?, ?, ?, ?, ?)`,
        [newId(), id, body.delta, body.reason, body.note ?? null, req.user?.id ?? null, now]
      );
    }
    return get<{ n: number }>(
      'SELECT COALESCE(SUM(stock_quantity), 0) AS n FROM product_variants WHERE product_id = ?',
      [id]
    );
  });

  run('UPDATE products SET quantity_on_hand = ? WHERE id = ?', [result?.n ?? 0, id]);
  recordAudit(req, 'inventory.adjusted', 'product', id, {
    variantId: body.variantId ?? null,
    delta: body.delta,
    reason: body.reason
  });
  const { row: _row, ...productPayload } = loadProduct(id);
  res.json({ product: productPayload });
});

router.get('/products/:id/movements', requirePermission('catalog:read'), (req, res) => {
  const id = String(req.params.id);
  const rows = all<{
    id: string;
    delta: number;
    reason: string;
    note: string | null;
    created_at: string;
    actor_email: string | null;
    size: string | null;
    colour: string | null;
  }>(
    `SELECT m.id, m.delta, m.reason, m.note, m.created_at, u.email AS actor_email, v.size, v.colour
     FROM inventory_movements m
     LEFT JOIN users u ON u.id = m.actor_id
     LEFT JOIN product_variants v ON v.id = m.variant_id
     WHERE m.product_id = ? ORDER BY m.created_at DESC LIMIT 100`,
    [id]
  );
  res.json({ items: rows });
});

router.post(
  '/products/:id/images',
  requirePermission('catalog:write'),
  upload.single('image'),
  (req, res) => {
    const id = String(req.params.id);
    const product = get<ProductRow>('SELECT * FROM products WHERE id = ?', [id]);
    if (!product) throw notFound('Product not found.');
    if (!req.file) throw badRequest('Choose an image to upload.');
    const info = assertImage(req.file.buffer, MEDIA_LIMITS);
    const key = savePrivate('products', req.file.buffer, extensionFor(info.mime));
    const imageId = newId();
    const kind = req.body.kind === 'illustration' ? 'illustration' : 'photo';
    const makePrimary = req.body.primary === 'true' || !product.image_url;
    transaction(() => {
      run('INSERT INTO product_images (id, product_id, url, alt, kind, sort) VALUES (?, ?, ?, ?, ?, ?)', [
        imageId,
        id,
        `storage:${key}`,
        req.body.alt ? String(req.body.alt).slice(0, 200) : product.title,
        kind,
        0
      ]);
      if (makePrimary) {
        run('UPDATE products SET image_url = ?, image_alt = ?, updated_at = ? WHERE id = ?', [
          `storage:${key}`,
          product.title,
          new Date().toISOString(),
          id
        ]);
      }
    });
    recordAudit(req, 'product.image_uploaded', 'product', id, { imageId, kind });
    const { row: _row, ...productPayload } = loadProduct(id);
    res.status(201).json({ product: productPayload, url: mediaUrl(key, 3600) });
  }
);

router.post('/products/:id/images/:imageId/primary', requirePermission('catalog:write'), (req, res) => {
  const id = String(req.params.id);
  const image = get<ProductImageRow>('SELECT * FROM product_images WHERE id = ? AND product_id = ?', [
    String(req.params.imageId),
    id
  ]);
  if (!image) throw notFound('Image not found.');
  run('UPDATE products SET image_url = ?, updated_at = ? WHERE id = ?', [image.url, new Date().toISOString(), id]);
  recordAudit(req, 'product.primary_image_set', 'product', id, { imageId: image.id });
  res.json({ primaryUrl: storedImage(image.url) });
});

router.delete('/products/:id/images/:imageId', requirePermission('catalog:write'), (req, res) => {
  const id = String(req.params.id);
  const image = get<ProductImageRow>('SELECT * FROM product_images WHERE id = ? AND product_id = ?', [
    String(req.params.imageId),
    id
  ]);
  if (!image) throw notFound('Image not found.');
  run('DELETE FROM product_images WHERE id = ?', [image.id]);
  if (image.url.startsWith('storage:')) deletePrivate(image.url.slice('storage:'.length));
  const product = get<ProductRow>('SELECT * FROM products WHERE id = ?', [id]);
  if (product?.image_url === image.url) {
    const next = get<ProductImageRow>('SELECT * FROM product_images WHERE product_id = ? ORDER BY sort ASC LIMIT 1', [id]);
    run('UPDATE products SET image_url = ? WHERE id = ?', [next?.url ?? null, id]);
  }
  recordAudit(req, 'product.image_deleted', 'product', id, { imageId: image.id });
  const { row: _row, ...productPayload } = loadProduct(id);
  res.json({ product: productPayload });
});

export default router;
