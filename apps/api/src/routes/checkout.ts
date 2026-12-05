import { Router } from 'express';
import { z } from 'zod';
import { all, get, run, transaction } from '../db/index.js';
import { newId, newOrderNumber } from '../lib/ids.js';
import { badRequest, conflict, notFound, unavailable } from '../lib/errors.js';
import { parse, normalisePhone, trimmed } from '../lib/validate.js';
import { enforceRate } from '../lib/ratelimit.js';
import { getSetting } from '../lib/settings.js';
import { recordAudit } from '../lib/audit.js';

const router = Router();

const checkoutSchema = z.object({
  customer: z.object({
    name: z.preprocess(trimmed, z.string().min(2, 'Enter your name.').max(120)),
    phone: z.preprocess(trimmed, z.string().min(7, 'Enter a contact number.').max(30)),
    email: z.preprocess(trimmed, z.string().email('Enter a valid email or leave it empty.').max(200).optional().or(z.literal('')))
  }),
  address: z.object({
    line1: z.preprocess(trimmed, z.string().min(3, 'Enter your address.').max(200)),
    line2: z.preprocess(trimmed, z.string().max(200).optional()),
    city: z.preprocess(trimmed, z.string().min(2, 'Enter your city.').max(80)),
    region: z.preprocess(trimmed, z.string().max(80).optional()),
    postalCode: z.preprocess(trimmed, z.string().max(20).optional()),
    country: z.preprocess(trimmed, z.string().min(2).max(80).default('Pakistan'))
  }),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        variantId: z.string().uuid().optional(),
        quantity: z.number().int().min(1).max(10)
      })
    )
    .min(1, 'Your bag is empty.')
    .max(20),
  zoneId: z.string().uuid('Choose a delivery method.'),
  paymentMethod: z.enum(['cod', 'bank_transfer']),
  note: z.preprocess(trimmed, z.string().max(600).optional()),
  consent: z.literal(true)
});

interface OrderRow {
  id: string;
  order_number: string;
  customer_name: string;
  customer_email: string | null;
  customer_phone: string;
  shipping_address: string;
  subtotal_pkr: number;
  shipping_pkr: number;
  discount_pkr: number;
  total_pkr: number;
  payment_method: string;
  payment_status: string;
  status: string;
  customer_note: string | null;
  created_at: string;
  updated_at: string;
}

export function orderPayload(order: OrderRow) {
  const items = all<{
    id: string;
    product_name: string;
    sku: string | null;
    quantity: number;
    unit_price_pkr: number;
    line_total_pkr: number;
    options: string;
  }>('SELECT id, product_name, sku, quantity, unit_price_pkr, line_total_pkr, options FROM order_items WHERE order_id = ?', [
    order.id
  ]);
  const events = all<{ status: string; note: string | null; created_at: string }>(
    'SELECT status, note, created_at FROM order_events WHERE order_id = ? ORDER BY created_at ASC',
    [order.id]
  );
  return {
    id: order.id,
    orderNumber: order.order_number,
    customer: {
      name: order.customer_name,
      phone: order.customer_phone,
      email: order.customer_email
    },
    address: JSON.parse(order.shipping_address) as Record<string, string>,
    totals: {
      subtotalPkr: order.subtotal_pkr,
      shippingPkr: order.shipping_pkr,
      discountPkr: order.discount_pkr,
      totalPkr: order.total_pkr
    },
    payment: { method: order.payment_method, status: order.payment_status },
    status: order.status,
    note: order.customer_note,
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    items: items.map((item) => ({
      id: item.id,
      name: item.product_name,
      sku: item.sku,
      quantity: item.quantity,
      unitPricePkr: item.unit_price_pkr,
      lineTotalPkr: item.line_total_pkr,
      options: JSON.parse(item.options) as Record<string, string>
    })),
    timeline: events.map((e) => ({ status: e.status, note: e.note, at: e.created_at }))
  };
}

router.post('/checkout', (req, res) => {
  enforceRate(`checkout:${req.clientIp}`, 12, 3600, 'Too many checkout attempts. Contact the atelier on WhatsApp.');

  const body = parse(checkoutSchema, req.body, 'checkout details');
  const commerce = getSetting('commerce');
  if (body.paymentMethod === 'cod' && !commerce.codEnabled) {
    throw conflict('Cash on delivery is not open at the moment.');
  }
  if (body.paymentMethod === 'bank_transfer' && !commerce.bankTransferEnabled) {
    throw conflict('Bank transfer is not configured yet. Choose cash on delivery or contact the atelier.');
  }

  const idempotencyKey =
    typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'].slice(0, 100) : null;
  if (idempotencyKey) {
    const existing = get<OrderRow>('SELECT * FROM orders WHERE idempotency_key = ?', [idempotencyKey]);
    if (existing) {
      res.status(200).json({ order: orderPayload(existing), replayed: true });
      return;
    }
  }

  const zone = get<{ id: string; name: string; rate_pkr: number; free_over_pkr: number | null; active: number }>(
    'SELECT id, name, rate_pkr, free_over_pkr, active FROM shipping_zones WHERE id = ?',
    [body.zoneId]
  );
  if (!zone || zone.active !== 1) throw badRequest('That delivery method is not available.');

  type ProductLite = {
    id: string;
    title: string;
    sku: string;
    price_pkr: number | null;
    sale_price_pkr: number | null;
    price_status: string;
    stock_status: string;
    quantity_on_hand: number;
    status: string;
  };
  type VariantLite = {
    id: string;
    sku: string | null;
    size: string | null;
    colour: string | null;
    price_pkr: number | null;
    stock_quantity: number;
    stock_status: string;
    product_id: string;
  };
  type LineResult =
    | { ok: true; item: (typeof body.items)[number]; product: ProductLite; unitPrice: number; variant: VariantLite | null }
    | { ok: false; productId: string; title: string; reason: string };

  const prepared: LineResult[] = body.items.map((item) => {
    const product = get<ProductLite>(
      'SELECT id, title, sku, price_pkr, sale_price_pkr, price_status, stock_status, quantity_on_hand, status FROM products WHERE id = ?',
      [item.productId]
    );
    const fail = (title: string, reason: string): LineResult => ({ ok: false, productId: item.productId, title, reason });

    if (!product || product.status !== 'active') {
      return fail('Unavailable piece', 'This piece is no longer in the catalogue.');
    }
    if (product.price_status !== 'fixed' || product.price_pkr === null) {
      return fail(product.title, 'Price on request — request a quotation from the atelier instead of checking out.');
    }
    if (product.stock_status !== 'in_stock' && product.stock_status !== 'low_stock') {
      return fail(product.title, 'Availability must be confirmed by the atelier before this piece can be ordered.');
    }

    const unitPrice = product.sale_price_pkr !== null ? product.sale_price_pkr : product.price_pkr;

    if (item.variantId) {
      const variant = get<VariantLite>(
        'SELECT id, sku, size, colour, price_pkr, stock_quantity, stock_status, product_id FROM product_variants WHERE id = ?',
        [item.variantId]
      );
      if (!variant || variant.product_id !== product.id) {
        return fail(product.title, 'That size/colour is not available for this piece.');
      }
      if (variant.stock_status !== 'in_stock' && variant.stock_status !== 'low_stock') {
        return fail(product.title, 'That size/colour must be confirmed by the atelier first.');
      }
      if (variant.stock_quantity < item.quantity) {
        return fail(product.title, `Only ${variant.stock_quantity} left in that size/colour.`);
      }
      return { ok: true, item, product, unitPrice: variant.price_pkr ?? unitPrice, variant };
    }

    const variantCount =
      get<{ n: number }>('SELECT COUNT(*) AS n FROM product_variants WHERE product_id = ?', [product.id])?.n ?? 0;
    if (variantCount > 0) return fail(product.title, 'Choose a size before ordering this piece.');
    if (product.quantity_on_hand < item.quantity) {
      return fail(product.title, `Only ${product.quantity_on_hand} left in stock.`);
    }
    return { ok: true, item, product, unitPrice, variant: null };
  });

  const failures = prepared.filter((p): p is Extract<LineResult, { ok: false }> => !p.ok);
  if (failures.length > 0) {
    throw conflict('Some pieces in your bag cannot be ordered online right now.', {
      items: failures.map((f) => ({ productId: f.productId, title: f.title, reason: f.reason }))
    });
  }

  const lines = prepared.filter((p): p is Extract<LineResult, { ok: true }> => p.ok);
  const subtotal = lines.reduce((sum, p) => sum + p.unitPrice * p.item.quantity, 0);
  const shipping =
    zone.free_over_pkr !== null && subtotal >= zone.free_over_pkr ? 0 : zone.rate_pkr;
  const total = subtotal + shipping;

  const now = new Date().toISOString();
  const orderId = newId();

  const created = transaction(() => {
    for (const line of lines) {
      if (line.variant) {
        const result = run(
          `UPDATE product_variants SET stock_quantity = stock_quantity - ?
           WHERE id = ? AND stock_quantity >= ?`,
          [line.item.quantity, line.variant.id, line.item.quantity]
        );
        if (result.changes !== 1) {
          throw conflict('Stock changed while you were checking out. Review your bag and try again.');
        }
        const nextStatus = (line.variant.stock_quantity - line.item.quantity) <= 0 ? 'out_of_stock' : 'in_stock';
        run('UPDATE product_variants SET stock_status = ? WHERE id = ?', [nextStatus, line.variant.id]);
      }
      if (!line.variant) {
        const result = run(
          'UPDATE products SET quantity_on_hand = quantity_on_hand - ? WHERE id = ? AND quantity_on_hand >= ?',
          [line.item.quantity, line.product.id, line.item.quantity]
        );
        if (result.changes !== 1) {
          throw conflict('Stock changed while you were checking out. Review your bag and try again.');
        }
      }
      run(
        `INSERT INTO inventory_movements (id, product_id, variant_id, delta, reason, note, actor_id, created_at)
         VALUES (?, ?, ?, ?, 'order_reserved', ?, NULL, ?)`,
        [newId(), line.product.id, line.variant?.id ?? null, -line.item.quantity, 'Reserved by online checkout', now]
      );
    }

    let orderNumber = newOrderNumber();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const clash = get<{ id: string }>('SELECT id FROM orders WHERE order_number = ?', [orderNumber]);
      if (!clash) break;
      orderNumber = newOrderNumber();
      if (attempt === 4) throw unavailable('Could not allocate an order number. Please try again.');
    }

    run(
      `INSERT INTO orders (
        id, order_number, user_id, customer_name, customer_email, customer_phone, shipping_address,
        zone_id, subtotal_pkr, shipping_pkr, discount_pkr, total_pkr, currency, payment_method,
        payment_status, status, customer_note, idempotency_key, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'PKR', ?, 'pending', 'placed', ?, ?, ?, ?)`,
      [
        orderId,
        orderNumber,
        req.user?.id ?? null,
        body.customer.name,
        body.customer.email || null,
        normalisePhone(body.customer.phone),
        JSON.stringify({ ...body.address, zone: zone.name }),
        zone.id,
        subtotal,
        shipping,
        total,
        body.paymentMethod,
        body.note ?? null,
        idempotencyKey,
        now,
        now
      ]
    );

    for (const line of lines) {
      run(
        `INSERT INTO order_items (id, order_id, product_id, variant_id, product_name, sku, quantity, unit_price_pkr, line_total_pkr, options)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newId(),
          orderId,
          line.product.id,
          line.variant?.id ?? null,
          line.product.title,
          line.variant?.sku ?? line.product.sku,
          line.item.quantity,
          line.unitPrice,
          line.unitPrice * line.item.quantity,
          JSON.stringify({ size: line.variant?.size ?? null, colour: line.variant?.colour ?? null })
        ]
      );
    }

    run(
      'INSERT INTO order_events (id, order_id, status, note, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [newId(), orderId, 'placed', `Order placed (${body.paymentMethod === 'cod' ? 'cash on delivery' : 'bank transfer'}).`, req.user?.id ?? null, now]
    );

    return get<OrderRow>('SELECT * FROM orders WHERE id = ?', [orderId])!;
  });

  recordAudit(req, 'order.created', 'order', orderId, {
    orderNumber: created.order_number,
    totalPkr: total,
    itemCount: lines.length
  });

  res.status(201).json({ order: orderPayload(created) });
});

const trackSchema = z.object({
  number: z.preprocess(trimmed, z.string().min(4).max(40)),
  phone: z.preprocess(trimmed, z.string().min(7).max(30))
});

router.get('/orders/track', (req, res) => {
  enforceRate(`track:${req.clientIp}`, 30, 900, 'Too many tracking lookups. Wait a little and try again.');
  const query = parse(trackSchema, req.query, 'tracking details');
  const order = get<OrderRow>('SELECT * FROM orders WHERE order_number = ? AND customer_phone = ?', [
    query.number.toUpperCase(),
    normalisePhone(query.phone)
  ]);
  if (!order) throw notFound('No order matches that number and phone. Check both and try again.');
  const payload = orderPayload(order);
  payload.customer.email = payload.customer.email ? payload.customer.email.replace(/(.).*(@.*)/, '$1•••$2') : null;
  res.json({ order: payload });
});

router.get('/orders/:number', (req, res) => {
  const order = get<OrderRow>('SELECT * FROM orders WHERE order_number = ?', [req.params.number]);
  if (!order) throw notFound('Order not found.');
  const isOwner = req.user && order.customer_phone === req.user.phone;
  const staff = req.user && (req.user.role === 'super_admin' || req.user.role === 'admin' || req.user.role === 'order_manager');
  if (!isOwner && !staff) throw notFound('Order not found.');
  res.json({ order: orderPayload(order) });
});

export default router;
