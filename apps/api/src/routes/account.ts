import { Router } from 'express';
import { z } from 'zod';
import { all, get, run } from '../db/index.js';
import { requireAuth } from '../lib/guards.js';
import { newId } from '../lib/ids.js';
import { notFound } from '../lib/errors.js';
import { parse } from '../lib/validate.js';
import { PRODUCT_SELECT, imagesFor, toPublicProduct, type ProductRow } from '../lib/products.js';
import { orderPayload } from './checkout.js';

const router = Router();

router.get('/account/orders', requireAuth, (req, res) => {
  const rows = all<Parameters<typeof orderPayload>[0]>(
    `SELECT * FROM orders WHERE user_id = ? OR (customer_phone = ? AND ? IS NOT NULL)
     ORDER BY created_at DESC LIMIT 50`,
    [req.user!.id, req.user!.phone ?? '', req.user!.phone ?? null]
  );
  res.json({ orders: rows.map((row) => orderPayload(row)) });
});

router.get('/account/orders/:number', requireAuth, (req, res) => {
  const row = get<Parameters<typeof orderPayload>[0]>(
    'SELECT * FROM orders WHERE order_number = ? AND (user_id = ? OR customer_phone = ?)',
    [String(req.params.number), req.user!.id, req.user!.phone ?? '']
  );
  if (!row) throw notFound('Order not found on this account.');
  res.json({ order: orderPayload(row) });
});

router.get('/account/wishlist', requireAuth, (req, res) => {
  const rows = all<ProductRow>(
    `${PRODUCT_SELECT} JOIN wishlists w ON w.product_id = p.id WHERE w.user_id = ? AND p.status = 'active'
     ORDER BY w.created_at DESC`,
    [req.user!.id]
  );
  const gallery = imagesFor(rows.map((r) => r.id));
  res.json({ items: rows.map((row) => toPublicProduct(row, gallery.get(row.id))) });
});

const wishlistSchema = z.object({ productId: z.string().uuid() });

router.post('/account/wishlist', requireAuth, (req, res) => {
  const body = parse(wishlistSchema, req.body, 'wishlist');
  const product = get<{ id: string }>("SELECT id FROM products WHERE id = ? AND status = 'active'", [body.productId]);
  if (!product) throw notFound('That piece is not in the catalogue.');
  run(
    `INSERT INTO wishlists (user_id, product_id, created_at) VALUES (?, ?, ?)
     ON CONFLICT (user_id, product_id) DO NOTHING`,
    [req.user!.id, body.productId, new Date().toISOString()]
  );
  res.status(201).json({ saved: true });
});

router.delete('/account/wishlist/:productId', requireAuth, (req, res) => {
  run('DELETE FROM wishlists WHERE user_id = ? AND product_id = ?', [
    req.user!.id,
    String(req.params.productId)
  ]);
  res.status(204).end();
});

router.get('/account/bespoke', requireAuth, (req, res) => {
  const rows = all<{
    id: string;
    reference: string;
    product_type: string;
    status: string;
    quote_pkr: number | null;
    created_at: string;
    updated_at: string;
  }>(
    'SELECT id, reference, product_type, status, quote_pkr, created_at, updated_at FROM bespoke_orders WHERE user_id = ? ORDER BY created_at DESC',
    [req.user!.id]
  );
  res.json({
    requests: rows.map((r) => ({
      id: r.id,
      reference: r.reference,
      productType: r.product_type,
      status: r.status,
      quotePkr: r.quote_pkr,
      createdAt: r.created_at,
      updatedAt: r.updated_at
    }))
  });
});

export default router;
