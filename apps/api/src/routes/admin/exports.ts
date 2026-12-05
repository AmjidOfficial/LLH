import { Router } from 'express';
import { all } from '../../db/index.js';
import { requirePermission } from '../../lib/guards.js';
import { can } from '../../lib/rbac.js';
import { recordAudit } from '../../lib/audit.js';
import { PRODUCT_SELECT, imagesFor, toAdminProduct, type ProductRow } from '../../lib/products.js';

const router = Router();

function stamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  // Spreadsheet apps treat these leading characters as formulas.
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

function attachment(res: import('express').Response, filename: string): void {
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
}

router.get('/export/products.csv', requirePermission('catalog:read'), (req, res) => {
  const rows = all<ProductRow>(`${PRODUCT_SELECT} ORDER BY p.updated_at DESC`);
  const gallery = imagesFor(rows.map((row) => row.id));
  const products = rows.map((row) => toAdminProduct(row, gallery.get(row.id)));
  const csv = toCsv(
    [
      'sku',
      'title',
      'slug',
      'gender',
      'category',
      'leather_type',
      'material',
      'colour',
      'sizes',
      'price_pkr',
      'sale_price_pkr',
      'price_status',
      'stock_status',
      'quantity_on_hand',
      'status',
      'image_url',
      'created_at',
      'updated_at'
    ],
    products.map((product) => [
      product.sku,
      product.title,
      product.slug,
      product.gender,
      product.category?.name ?? '',
      product.leatherType ?? '',
      product.material ?? '',
      product.colour ?? '',
      product.sizes.join(' / '),
      product.price.amountPkr ?? '',
      product.price.salePkr ?? '',
      product.price.status,
      product.stock.status,
      product.stock.quantity,
      product.status,
      product.images[0]?.url ?? '',
      product.createdAt,
      product.updatedAt
    ])
  );
  recordAudit(req, 'catalog.exported', 'catalog', null, { format: 'csv', rows: products.length });
  attachment(res, `legacy-leathers-catalogue-${stamp()}.csv`);
  res.type('text/csv; charset=utf-8').send(`\uFEFF${csv}`);
});

router.get('/export/orders.csv', requirePermission('orders:read'), (req, res) => {
  const orders = all<{
    order_number: string;
    customer_name: string;
    customer_phone: string;
    customer_email: string | null;
    subtotal_pkr: number;
    shipping_pkr: number;
    discount_pkr: number;
    total_pkr: number;
    payment_method: string;
    payment_status: string;
    status: string;
    created_at: string;
  }>(
    `SELECT order_number, customer_name, customer_phone, customer_email, subtotal_pkr, shipping_pkr,
            discount_pkr, total_pkr, payment_method, payment_status, status, created_at
     FROM orders ORDER BY created_at DESC`
  );
  const csv = toCsv(
    [
      'order_number',
      'customer_name',
      'customer_phone',
      'customer_email',
      'subtotal_pkr',
      'shipping_pkr',
      'discount_pkr',
      'total_pkr',
      'payment_method',
      'payment_status',
      'status',
      'created_at'
    ],
    orders.map((order) => [
      order.order_number,
      order.customer_name,
      order.customer_phone,
      order.customer_email ?? '',
      order.subtotal_pkr,
      order.shipping_pkr,
      order.discount_pkr,
      order.total_pkr,
      order.payment_method,
      order.payment_status,
      order.status,
      order.created_at
    ])
  );
  recordAudit(req, 'orders.exported', 'orders', null, { format: 'csv', rows: orders.length });
  attachment(res, `legacy-leathers-orders-${stamp()}.csv`);
  res.type('text/csv; charset=utf-8').send(`\uFEFF${csv}`);
});

router.get('/export/backup.json', requirePermission('catalog:read'), (req, res) => {
  const rows = all<ProductRow>(`${PRODUCT_SELECT} ORDER BY p.created_at ASC`);
  const gallery = imagesFor(rows.map((row) => row.id));
  const products = rows.map((row) => toAdminProduct(row, gallery.get(row.id)));
  const variants = all<{
    id: string;
    product_id: string;
    sku: string | null;
    size: string | null;
    colour: string | null;
    price_pkr: number | null;
    stock_quantity: number;
    stock_status: string;
  }>(
    'SELECT id, product_id, sku, size, colour, price_pkr, stock_quantity, stock_status FROM product_variants ORDER BY product_id, size'
  );
  const variantsByProduct = new Map<string, typeof variants>();
  for (const variant of variants) {
    const list = variantsByProduct.get(variant.product_id) ?? [];
    list.push(variant);
    variantsByProduct.set(variant.product_id, list);
  }

  const ordersAllowed = can(req.user?.role, 'orders:read');
  const orders = ordersAllowed
    ? all<Record<string, unknown>>('SELECT * FROM orders ORDER BY created_at ASC')
    : [];
  const items = ordersAllowed ? all<Record<string, unknown>>('SELECT * FROM order_items') : [];
  const itemsByOrder = new Map<string, Record<string, unknown>[]>();
  for (const item of items) {
    const key = String(item.order_id);
    const list = itemsByOrder.get(key) ?? [];
    list.push(item);
    itemsByOrder.set(key, list);
  }

  recordAudit(req, 'backup.exported', 'backup', null, {
    products: products.length,
    orders: orders.length,
    includesOrders: ordersAllowed
  });
  attachment(res, `legacy-leathers-backup-${stamp()}.json`);
  res.json({
    store: 'legacy-leathers',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    includesOrders: ordersAllowed,
    products: products.map((product) => ({
      ...product,
      variants: (variantsByProduct.get(product.id) ?? []).map((variant) => ({
        id: variant.id,
        sku: variant.sku,
        size: variant.size,
        colour: variant.colour,
        pricePkr: variant.price_pkr,
        stockQuantity: variant.stock_quantity,
        stockStatus: variant.stock_status
      }))
    })),
    orders: orders.map((order) => ({ ...order, items: itemsByOrder.get(String(order.id)) ?? [] }))
  });
});

export default router;