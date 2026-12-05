import { Router } from 'express';
import { z } from 'zod';
import { all, get, run } from '../../db/index.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { parse, trimmed } from '../../lib/validate.js';
import { requirePermission, isAdminRole } from '../../lib/guards.js';
import { allSettings, setSetting, type SettingsMap } from '../../lib/settings.js';
import { hashPassword, passwordIssues } from '../../lib/password.js';
import { createFirebaseAccount, deleteFirebaseAccount } from '../../lib/firebase.js';
import { newId } from '../../lib/ids.js';
import { recordAudit } from '../../lib/audit.js';
import type { Role } from '../../lib/rbac.js';

const router = Router();

router.get('/overview', requirePermission('overview:read'), (_req, res) => {
  const orderTotals = get<{
    orders: number;
    open_orders: number;
    order_value: number | null;
    revenue: number | null;
  }>(
    `SELECT COUNT(*) AS orders,
            SUM(CASE WHEN status NOT IN ('delivered','cancelled') THEN 1 ELSE 0 END) AS open_orders,
            SUM(CASE WHEN status != 'cancelled' THEN total_pkr ELSE 0 END) AS order_value,
            SUM(CASE WHEN payment_status = 'paid' AND status != 'cancelled' THEN total_pkr ELSE 0 END) AS revenue
     FROM orders`
  );

  const last30 = get<{ revenue: number | null; orders: number }>(
    `SELECT SUM(CASE WHEN payment_status = 'paid' THEN total_pkr ELSE 0 END) AS revenue, COUNT(*) AS orders
     FROM orders WHERE created_at >= ?`,
    [new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString()]
  );

  const bestSellers = all<{ product_id: string; title: string; qty: number; value: number }>(
    `SELECT i.product_id, i.product_name AS title, SUM(i.quantity) AS qty, SUM(i.line_total_pkr) AS value
     FROM order_items i JOIN orders o ON o.id = i.order_id
     WHERE o.status != 'cancelled' AND i.product_id IS NOT NULL
     GROUP BY i.product_id, i.product_name ORDER BY qty DESC LIMIT 5`
  );

  const lowStock = all<{
    product_id: string;
    title: string;
    sku: string;
    size: string | null;
    colour: string | null;
    stock_quantity: number;
  }>(
    `SELECT v.product_id, p.title, p.sku, v.size, v.colour, v.stock_quantity
     FROM product_variants v JOIN products p ON p.id = v.product_id
     WHERE p.status = 'active' AND v.stock_quantity > 0 AND v.stock_quantity <= 2
     ORDER BY v.stock_quantity ASC LIMIT 10`
  );

  res.json({
    orders: {
      total: orderTotals?.orders ?? 0,
      open: orderTotals?.open_orders ?? 0,
      orderValuePkr: orderTotals?.order_value ?? 0,
      paidRevenuePkr: orderTotals?.revenue ?? 0,
      last30Days: { revenuePkr: last30?.revenue ?? 0, orders: last30?.orders ?? 0 }
    },
    catalogue: {
      active: get<{ n: number }>("SELECT COUNT(*) AS n FROM products WHERE status = 'active'")?.n ?? 0,
      archived: get<{ n: number }>("SELECT COUNT(*) AS n FROM products WHERE status = 'archived'")?.n ?? 0,
      awaitingPrice: get<{ n: number }>("SELECT COUNT(*) AS n FROM products WHERE status = 'active' AND price_status = 'quotation_required'")?.n ?? 0,
      withoutPhotos: get<{ n: number }>(
        "SELECT COUNT(*) AS n FROM products WHERE status = 'active' AND (image_url IS NULL OR image_url NOT LIKE 'storage:%')"
      )?.n ?? 0
    },
    stock: {
      lowStock,
      outOfStock: get<{ n: number }>(
        "SELECT COUNT(*) AS n FROM products WHERE status = 'active' AND stock_status = 'out_of_stock'"
      )?.n ?? 0
    },
    customers: get<{ n: number }>("SELECT COUNT(*) AS n FROM users WHERE role = 'customer'")?.n ?? 0,
    reviews: {
      pending: get<{ n: number }>("SELECT COUNT(*) AS n FROM reviews WHERE status = 'pending'")?.n ?? 0,
      approved: get<{ n: number }>("SELECT COUNT(*) AS n FROM reviews WHERE status = 'approved'")?.n ?? 0
    },
    bespoke: {
      open: get<{ n: number }>("SELECT COUNT(*) AS n FROM bespoke_orders WHERE status NOT IN ('delivered','rejected')")?.n ?? 0,
      total: get<{ n: number }>('SELECT COUNT(*) AS n FROM bespoke_orders')?.n ?? 0
    },
    tryon: {
      queued: get<{ n: number }>("SELECT COUNT(*) AS n FROM tryon_jobs WHERE status = 'queued'")?.n ?? 0,
      running: get<{ n: number }>("SELECT COUNT(*) AS n FROM tryon_jobs WHERE status = 'running'")?.n ?? 0,
      succeeded: get<{ n: number }>("SELECT COUNT(*) AS n FROM tryon_jobs WHERE status = 'succeeded'")?.n ?? 0,
      failed: get<{ n: number }>("SELECT COUNT(*) AS n FROM tryon_jobs WHERE status = 'failed'")?.n ?? 0
    },
    bestSellers,
    recentOrders: all<{
      id: string;
      order_number: string;
      customer_name: string;
      total_pkr: number;
      status: string;
      created_at: string;
    }>('SELECT id, order_number, customer_name, total_pkr, status, created_at FROM orders ORDER BY created_at DESC LIMIT 8'),
    recentAudit: all<{
      id: string;
      actor_email: string | null;
      action: string;
      entity: string;
      entity_id: string | null;
      created_at: string;
    }>('SELECT id, actor_email, action, entity, entity_id, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 10')
  });
});

router.get('/settings', requirePermission('overview:read'), (_req, res) => {
  res.json({ settings: allSettings() });
});

const brandSchema = z.object({
  name: z.string().min(2).max(80),
  shortName: z.string().min(2).max(8),
  tagline: z.string().max(120),
  supporting: z.string().max(160),
  established: z.coerce.number().int().min(1800).max(2100).nullable(),
  logoUrl: z.string().max(300),
  monogramUrl: z.string().max(300)
});
const contactSchema = z.object({
  phone: z.string().max(40),
  phoneAlt: z.string().max(40),
  whatsapp: z.string().max(20),
  phoneUae: z.string().max(40),
  whatsappUae: z.string().max(20),
  email: z.string().max(200),
  address: z.string().max(300),
  mapUrl: z.string().max(500)
});
const socialSchema = z.object({
  facebook: z.string().max(300),
  instagram: z.string().max(300),
  tiktok: z.string().max(300)
});
const commerceSchema = z.object({
  currency: z.string().min(2).max(6),
  codEnabled: z.boolean(),
  bankTransferEnabled: z.boolean(),
  bankDetails: z.string().max(1000),
  madeToOrderDays: z.coerce.number().int().min(1).max(365),
  showEstimates: z.boolean()
});
const policiesSchema = z.object({
  shipping: z.string().min(20).max(6000),
  returns: z.string().min(20).max(6000),
  privacy: z.string().min(20).max(8000),
  terms: z.string().min(20).max(8000)
});

const SETTINGS_SCHEMAS = {
  brand: brandSchema,
  contact: contactSchema,
  social: socialSchema,
  commerce: commerceSchema,
  policies: policiesSchema
} as const;

router.put('/settings/:key', requirePermission('settings:write'), (req, res) => {
  const key = String(req.params.key) as keyof typeof SETTINGS_SCHEMAS;
  const schema = SETTINGS_SCHEMAS[key];
  if (!schema) throw notFound('Unknown settings group.');
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw badRequest('Check the settings values.', parsed.error.issues);
  setSetting(key, parsed.data as SettingsMap[typeof key]);
  recordAudit(req, 'settings.updated', 'settings', key, { group: key });
  res.json({ settings: allSettings() });
});

router.get('/users', requirePermission('settings:write'), (_req, res) => {
  const rows = all<{
    id: string;
    email: string;
    full_name: string;
    phone: string | null;
    role: string;
    status: string;
    created_at: string;
    order_count: number;
  }>(
    `SELECT u.id, u.email, u.full_name, u.phone, u.role, u.status, u.created_at,
            (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count
     FROM users u ORDER BY CASE u.role WHEN 'super_admin' THEN 0 WHEN 'customer' THEN 2 ELSE 1 END, u.created_at DESC
     LIMIT 500`
  );
  res.json({
    items: rows.map((r) => ({
      id: r.id,
      email: r.email,
      fullName: r.full_name,
      phone: r.phone,
      role: r.role,
      status: r.status,
      createdAt: r.created_at,
      orderCount: r.order_count
    }))
  });
});

const staffSchema = z.object({
  email: z.string().email().max(200),
  fullName: z.preprocess(trimmed, z.string().min(2).max(120)),
  password: z.string().min(10).max(200),
  role: z.enum(['admin', 'inventory_manager', 'content_manager', 'order_manager'])
});

router.post('/users', requirePermission('users:manage'), async (req, res) => {
  const body = parse(staffSchema, req.body, 'staff member');
  const issues = passwordIssues(body.password);
  if (issues.length) throw badRequest(issues.join(' '));
  const email = body.email.toLowerCase();
  const existing = get<{ id: string }>('SELECT id FROM users WHERE email = ?', [email]);
  if (existing) throw conflict('A user with this email already exists.');

  // Staff sign in through Firebase Auth; create the directory account first so a
  // failed sign-up never leaves a staff row that cannot authenticate.
  const firebase = await createFirebaseAccount(email, body.password);

  const now = new Date().toISOString();
  const id = newId();
  try {
    run(
      `INSERT INTO users (id, email, password_hash, full_name, phone, role, status, firebase_uid, created_at, updated_at)
       VALUES (?, ?, ?, ?, NULL, ?, 'active', ?, ?, ?)`,
      [id, email, hashPassword(body.password), body.fullName, body.role, firebase.uid, now, now]
    );
  } catch (error) {
    if (firebase.idToken) await deleteFirebaseAccount(firebase.idToken);
    throw error;
  }
  recordAudit(req, 'user.created', 'user', id, { email, role: body.role });
  res.status(201).json({ user: { id, email, role: body.role } });
});

const userPatchSchema = z.object({
  role: z.enum(['admin', 'inventory_manager', 'content_manager', 'order_manager', 'customer', 'super_admin']).optional(),
  status: z.enum(['active', 'disabled']).optional()
});

router.patch('/users/:id', requirePermission('users:manage'), (req, res) => {
  const id = String(req.params.id);
  const body = parse(userPatchSchema, req.body, 'user');
  const user = get<{ id: string; role: Role; email: string }>('SELECT id, role, email FROM users WHERE id = ?', [id]);
  if (!user) throw notFound('User not found.');
  if (user.id === req.user!.id && body.status === 'disabled') {
    throw forbidden('You cannot disable your own account.');
  }
  if (user.id === req.user!.id && body.role !== undefined && body.role !== 'super_admin') {
    throw forbidden('You cannot remove your own super-admin access.');
  }
  if (body.role !== undefined) run('UPDATE users SET role = ?, updated_at = ? WHERE id = ?', [body.role, new Date().toISOString(), id]);
  if (body.status !== undefined) {
    run('UPDATE users SET status = ?, updated_at = ? WHERE id = ?', [body.status, new Date().toISOString(), id]);
    if (body.status === 'disabled') run('DELETE FROM sessions WHERE user_id = ?', [id]);
  }
  if (body.role === undefined && body.status === undefined) throw badRequest('No changes supplied.');
  recordAudit(req, 'user.updated', 'user', id, { role: body.role ?? user.role, status: body.status ?? null });
  res.json({ updated: true });
});

router.get('/customers', requirePermission('orders:read'), (_req, res) => {
  const rows = all<{
    id: string;
    email: string;
    full_name: string;
    phone: string | null;
    created_at: string;
    order_count: number;
    spend: number | null;
  }>(
    `SELECT u.id, u.email, u.full_name, u.phone, u.created_at,
            (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count,
            (SELECT SUM(o.total_pkr) FROM orders o WHERE o.user_id = u.id AND o.payment_status = 'paid') AS spend
     FROM users u WHERE u.role = 'customer' ORDER BY u.created_at DESC LIMIT 500`
  );
  res.json({
    items: rows.map((r) => ({
      id: r.id,
      email: r.email,
      fullName: r.full_name,
      phone: r.phone,
      createdAt: r.created_at,
      orderCount: r.order_count,
      spendPkr: r.spend ?? 0
    }))
  });
});

router.get('/audit', requirePermission('audit:read'), (req, res) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
  const entity = typeof req.query.entity === 'string' ? req.query.entity : '';
  const rows = all<{
    id: string;
    actor_email: string | null;
    action: string;
    entity: string;
    entity_id: string | null;
    details: string;
    ip: string | null;
    created_at: string;
  }>(
    `SELECT id, actor_email, action, entity, entity_id, details, ip, created_at FROM audit_logs
     ${entity ? 'WHERE entity = ?' : ''} ORDER BY created_at DESC LIMIT ?`,
    entity ? [entity, limit] : [limit]
  );
  res.json({
    items: rows.map((r) => ({
      id: r.id,
      actorEmail: r.actor_email,
      action: r.action,
      entity: r.entity,
      entityId: r.entity_id,
      details: JSON.parse(r.details) as Record<string, unknown>,
      ip: r.ip,
      createdAt: r.created_at
    }))
  });
});

export { isAdminRole };
export default router;
