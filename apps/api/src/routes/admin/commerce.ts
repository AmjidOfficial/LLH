import { Router } from 'express';
import { z } from 'zod';
import { all, get, run, transaction } from '../../db/index.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { parse, trimmed } from '../../lib/validate.js';
import { requirePermission } from '../../lib/guards.js';
import { newId } from '../../lib/ids.js';
import { recordAudit } from '../../lib/audit.js';
import { mediaUrl } from '../../lib/media.js';
import { orderPayload } from '../checkout.js';

const router = Router();

type OrderStatus = 'placed' | 'confirmed' | 'in_production' | 'quality_check' | 'dispatched' | 'delivered' | 'cancelled';

const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  placed: ['confirmed', 'cancelled'],
  confirmed: ['in_production', 'cancelled'],
  in_production: ['quality_check', 'cancelled'],
  quality_check: ['dispatched', 'cancelled'],
  dispatched: ['delivered'],
  delivered: [],
  cancelled: []
};

router.get('/orders', requirePermission('orders:read'), (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const q = typeof req.query.q === 'string' ? req.query.q.toLowerCase() : '';
  const clauses: string[] = [];
  const values: string[] = [];
  if (status && status !== 'all') {
    clauses.push('o.status = ?');
    values.push(status);
  }
  if (q) {
    clauses.push('(lower(o.order_number) LIKE ? OR lower(o.customer_name) LIKE ? OR o.customer_phone LIKE ?)');
    values.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = all<{
    id: string;
    order_number: string;
    customer_name: string;
    customer_phone: string;
    total_pkr: number;
    status: string;
    payment_status: string;
    payment_method: string;
    created_at: string;
    item_count: number;
  }>(
    `SELECT o.id, o.order_number, o.customer_name, o.customer_phone, o.total_pkr, o.status,
            o.payment_status, o.payment_method, o.created_at,
            (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id) AS item_count
     FROM orders o ${where} ORDER BY o.created_at DESC LIMIT 200`,
    values
  );
  res.json({ items: rows });
});

router.get('/orders/:id', requirePermission('orders:read'), (req, res) => {
  const order = get<Parameters<typeof orderPayload>[0]>('SELECT * FROM orders WHERE id = ?', [String(req.params.id)]);
  if (!order) throw notFound('Order not found.');
  res.json({ order: orderPayload(order) });
});

const statusSchema = z.object({
  status: z.enum(['confirmed', 'in_production', 'quality_check', 'dispatched', 'delivered', 'cancelled']),
  note: z.preprocess(trimmed, z.string().max(400).optional())
});

router.patch('/orders/:id/status', requirePermission('orders:write'), (req, res) => {
  const id = String(req.params.id);
  const body = parse(statusSchema, req.body, 'status change');
  const order = get<{ id: string; status: OrderStatus; order_number: string }>(
    'SELECT id, status, order_number FROM orders WHERE id = ?',
    [id]
  );
  if (!order) throw notFound('Order not found.');
  if (!TRANSITIONS[order.status].includes(body.status)) {
    throw badRequest(`An order that is "${order.status}" cannot move to "${body.status}".`);
  }

  const now = new Date().toISOString();
  transaction(() => {
    run('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?', [body.status, now, id]);
    run('INSERT INTO order_events (id, order_id, status, note, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
      newId(),
      id,
      body.status,
      body.note ?? null,
      req.user?.id ?? null,
      now
    ]);

    if (body.status === 'cancelled') {
      const items = all<{ product_id: string | null; variant_id: string | null; quantity: number }>(
        'SELECT product_id, variant_id, quantity FROM order_items WHERE order_id = ?',
        [id]
      );
      for (const item of items) {
        if (!item.product_id) continue;
        if (item.variant_id) {
          run('UPDATE product_variants SET stock_quantity = stock_quantity + ? WHERE id = ?', [
            item.quantity,
            item.variant_id
          ]);
        }
        run('UPDATE products SET quantity_on_hand = quantity_on_hand + ?, updated_at = ? WHERE id = ?', [
          item.quantity,
          now,
          item.product_id
        ]);
        run(
          `INSERT INTO inventory_movements (id, product_id, variant_id, delta, reason, note, actor_id, created_at)
           VALUES (?, ?, ?, ?, 'order_cancelled', ?, ?, ?)`,
          [newId(), item.product_id, item.variant_id, item.quantity, `Order ${order.order_number} cancelled`, req.user?.id ?? null, now]
        );
      }
    }
  });

  recordAudit(req, 'order.status_changed', 'order', id, { from: order.status, to: body.status });
  const updated = get<Parameters<typeof orderPayload>[0]>('SELECT * FROM orders WHERE id = ?', [id])!;
  res.json({ order: orderPayload(updated) });
});

const paymentSchema = z.object({
  status: z.enum(['pending', 'paid', 'refunded', 'failed'])
});

router.patch('/orders/:id/payment', requirePermission('orders:write'), (req, res) => {
  const id = String(req.params.id);
  const body = parse(paymentSchema, req.body, 'payment status');
  run('UPDATE orders SET payment_status = ?, updated_at = ? WHERE id = ?', [body.status, new Date().toISOString(), id]);
  recordAudit(req, 'order.payment_changed', 'order', id, { to: body.status });
  const updated = get<Parameters<typeof orderPayload>[0]>('SELECT * FROM orders WHERE id = ?', [id]);
  if (!updated) throw notFound('Order not found.');
  res.json({ order: orderPayload(updated) });
});

router.get('/bespoke', requirePermission('bespoke:read'), (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const rows = all<{
    id: string;
    reference: string;
    full_name: string;
    phone: string;
    email: string | null;
    product_type: string;
    size: string | null;
    colour: string | null;
    leather: string | null;
    measurements: string;
    instructions: string;
    reference_image_key: string | null;
    budget_note: string | null;
    status: string;
    admin_notes: string | null;
    quote_pkr: number | null;
    quote_notes: string | null;
    created_at: string;
    updated_at: string;
  }>(
    `SELECT * FROM bespoke_orders ${status && status !== 'all' ? 'WHERE status = ?' : ''} ORDER BY created_at DESC LIMIT 200`,
    status && status !== 'all' ? [status] : []
  );
  res.json({
    items: rows.map((row) => ({
      id: row.id,
      reference: row.reference,
      fullName: row.full_name,
      phone: row.phone,
      email: row.email,
      productType: row.product_type,
      size: row.size,
      colour: row.colour,
      leather: row.leather,
      measurements: JSON.parse(row.measurements) as Record<string, number>,
      instructions: row.instructions,
      designImageUrl: row.reference_image_key ? mediaUrl(row.reference_image_key, 1800) : null,
      budgetNote: row.budget_note,
      status: row.status,
      adminNotes: row.admin_notes,
      quotePkr: row.quote_pkr,
      quoteNotes: row.quote_notes,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }))
  });
});

const bespokePatchSchema = z.object({
  status: z
    .enum(['requested', 'under_review', 'quotation', 'approved', 'production', 'quality_check', 'dispatched', 'delivered', 'rejected'])
    .optional(),
  adminNotes: z.preprocess(trimmed, z.string().max(2000).optional()),
  quotePkr: z.coerce.number().int().min(0).max(10000000).nullable().optional(),
  quoteNotes: z.preprocess(trimmed, z.string().max(1000).optional())
});

router.patch('/bespoke/:id', requirePermission('bespoke:write'), (req, res) => {
  const id = String(req.params.id);
  const body = parse(bespokePatchSchema, req.body, 'bespoke update');
  const existing = get<{ id: string; status: string }>('SELECT id, status FROM bespoke_orders WHERE id = ?', [id]);
  if (!existing) throw notFound('Bespoke request not found.');

  const fields: string[] = [];
  const values: (string | number | null)[] = [];
  if (body.status !== undefined) {
    fields.push('status = ?');
    values.push(body.status);
  }
  if (body.adminNotes !== undefined) {
    fields.push('admin_notes = ?');
    values.push(body.adminNotes);
  }
  if (body.quotePkr !== undefined) {
    fields.push('quote_pkr = ?');
    values.push(body.quotePkr ?? null);
  }
  if (body.quoteNotes !== undefined) {
    fields.push('quote_notes = ?');
    values.push(body.quoteNotes);
  }
  if (fields.length === 0) throw badRequest('No changes supplied.');
  fields.push('updated_at = ?');
  values.push(new Date().toISOString());
  run(`UPDATE bespoke_orders SET ${fields.join(', ')} WHERE id = ?`, [...values, id]);

  if (body.quotePkr !== undefined && body.quotePkr !== null && existing.status !== 'quotation' && body.status === undefined) {
    run("UPDATE bespoke_orders SET status = 'quotation' WHERE id = ?", [id]);
  }
  recordAudit(req, 'bespoke.updated', 'bespoke_order', id, { status: body.status ?? existing.status, quotePkr: body.quotePkr ?? null });
  res.json({ updated: true });
});

export default router;
