import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { resetAssistantProviderForTests } from '../src/assistant/provider.js';
import { app, newAgent, signedIn, STAFF_PASSWORD, OWNER, type Agent } from './helpers.js';

let owner: Agent;
let ownerId = '';
let customer: Agent;

let inventory: Agent;
let content: Agent;
let orderDesk: Agent;
let adminExtra: Agent;

let productId = '';
let productSlug = '';
let variantId = '';
let zoneId = '';
let orderNumber = '';
let orderId = '';
let reviewId = '';
let postId = '';

const staff = (name: string, role: string) => ({
  fullName: name,
  email: `${role}@llh.test`,
  password: STAFF_PASSWORD,
  role
});

beforeAll(async () => {
  owner = newAgent();
  await owner.post('/api/auth/login').send(OWNER).expect(200);
  const me = await owner.get('/api/auth/me').expect(200);
  ownerId = me.body.user.id;
});

describe('health and public storefront', () => {
  it('reports a live service', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('legacy-leather-house-api');
  });

  it('serves brand settings, collections, delivery zones and honest stats', async () => {
    const res = await request(app).get('/api/storefront').expect(200);
    expect(res.body.brand.name).toBe('Legacy Leather House');
    expect(res.body.brand.tagline).toBe('Timeless Leather for a Bolder Tomorrow');
    expect(res.body.contact.whatsapp).toBe('923155573792');
    expect(res.body.categories).toHaveLength(6);
    expect(res.body.zones.length).toBe(2);
    expect(res.body.zones.every((zone: { active?: unknown }) => zone.active === undefined)).toBe(true);
    expect(res.body.stats).toEqual({ styles: 12, collections: 2 });
  });

  it('lists the 12 seeded catalogue styles — all price-on-request, never invented pricing', async () => {
    const res = await request(app).get('/api/products').query({ limit: 48 }).expect(200);
    expect(res.body.total).toBe(12);
    expect(res.body.items).toHaveLength(12);
    for (const item of res.body.items) {
      expect(item.price.isPublic).toBe(false);
      expect(item.price.status).toBe('quotation_required');
      expect(item.stock.isPublic).toBe(false);
    }
    const summary = await request(app).get('/api/catalogue-summary').expect(200);
    expect(summary.body).toEqual({ total: 12, gender: { men: 6, women: 6 }, priceOnRequest: 12 });
  });

  it('filters by gender and returns a product detail with variants and an empty review set', async () => {
    const men = await request(app).get('/api/products').query({ gender: 'men' }).expect(200);
    expect(men.body.total).toBe(6);
    const women = await request(app).get('/api/products').query({ gender: 'women' }).expect(200);
    expect(women.body.total).toBe(6);

    const variants = await request(app).get('/api/products/classic-biker-jacket/variants').expect(200);
    expect(variants.body.items).toHaveLength(5);
    expect(variants.body.items.every((v: { stockStatus: string }) => v.stockStatus === 'availability_to_confirm')).toBe(true);

    const detail = await request(app).get('/api/products/classic-biker-jacket').expect(200);
    expect(detail.body.product.title).toBe('Classic Biker Jacket');
    expect(detail.body.product.details.photograph).toBe(true);
    expect(detail.body.related.length).toBe(3);
    expect(detail.body.reviews).toEqual({ items: [], average: null, count: 0 });

    await request(app).get('/api/products/no-such-piece').expect(404);
  });
});

describe('authentication and origin guard', () => {
  it('rejects wrong credentials without leaking which field failed', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: OWNER.email, password: 'definitely-wrong' })
      .expect(401);
    expect(res.body.error.code).toBe('unauthorized');
  });

  it('refuses cross-origin state changes from unknown origins', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .send(OWNER)
      .expect(403);
    expect(res.body.error.code).toBe('forbidden');
  });

  it('registers a customer and keeps them out of the admin console', async () => {
    customer = newAgent();
    const res = await customer
      .post('/api/auth/register')
      .send({ fullName: 'Test Customer', email: 'customer@llh.test', password: 'Customer-2026!x' })
      .expect(201);
    expect(res.body.user.role).toBe('customer');
    await customer.get('/api/admin/overview').expect(403);
  });

  it('blocks anonymous visitors from the admin API', async () => {
    await request(app).get('/api/admin/overview').expect(401);
    await request(app).get('/api/admin/audit').expect(401);
  });

  it('signs the owner in as super admin', async () => {
    const me = await owner.get('/api/auth/me').expect(200);
    expect(me.body.user.role).toBe('super_admin');
    expect(me.body.user.email).toBe(OWNER.email);
  });

  it('changes a password, signs out other sessions and rejects the old secret', async () => {
    const member = newAgent();
    await member
      .post('/api/auth/register')
      .send({ fullName: 'Password Tester', email: 'password@llh.test', password: 'Customer-2026!x' })
      .expect(201);
    const second = newAgent();
    await second.post('/api/auth/login').send({ email: 'password@llh.test', password: 'Customer-2026!x' }).expect(200);

    await member
      .patch('/api/auth/password')
      .send({ currentPassword: 'not-the-password', newPassword: 'Fresh-2026!z' })
      .expect(401);

    await member
      .patch('/api/auth/password')
      .send({ currentPassword: 'Customer-2026!x', newPassword: 'Fresh-2026!z' })
      .expect(204);

    await second.get('/api/admin/overview').expect(401);
    const me = await member.get('/api/auth/me').expect(200);
    expect(me.body.user.email).toBe('password@llh.test');
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'password@llh.test', password: 'Customer-2026!x' })
      .expect(401);
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'password@llh.test', password: 'Fresh-2026!z' })
      .expect(200);
  });
});

describe('RBAC separation between staff roles', () => {
  beforeAll(async () => {
    for (const member of [
      staff('Inventory Lead', 'inventory_manager'),
      staff('Content Lead', 'content_manager'),
      staff('Order Desk', 'order_manager'),
      staff('Second Admin', 'admin')
    ]) {
      await owner.post('/api/admin/users').send(member).expect(201);
    }
    inventory = await signedIn('inventory_manager@llh.test', STAFF_PASSWORD);
    content = await signedIn('content_manager@llh.test', STAFF_PASSWORD);
    orderDesk = await signedIn('order_manager@llh.test', STAFF_PASSWORD);
    adminExtra = await signedIn('admin@llh.test', STAFF_PASSWORD);
  });

  it('gives inventory managers catalogue and stock access only', async () => {
    await inventory.get('/api/admin/overview').expect(200);
    await inventory.get('/api/admin/products').expect(200);
    await inventory.get('/api/admin/reviews').expect(403);
    await inventory.get('/api/admin/audit').expect(403);
    await inventory.put('/api/admin/settings/brand').send({}).expect(403);
  });

  it('gives content managers moderation and content access, not catalogue writes', async () => {
    await content.get('/api/admin/reviews').expect(200);
    await content.get('/api/admin/posts').expect(200);
    await content
      .post('/api/admin/products')
      .send({ title: 'Not allowed', description: 'Content managers cannot create products.', gender: 'men' })
      .expect(403);
    await content.get('/api/admin/audit').expect(403);
  });

  it('gives order managers order and bespoke access, not content writes', async () => {
    await orderDesk.get('/api/admin/orders').expect(200);
    await orderDesk.get('/api/admin/bespoke').expect(200);
    await orderDesk.post('/api/admin/posts').send({ title: 'No', body: 'Order desk cannot publish posts.' }).expect(403);
    await orderDesk.get('/api/admin/reviews').expect(403);
  });

  it('lets admins manage settings but not other staff accounts', async () => {
    await adminExtra.get('/api/admin/settings').expect(200);
    await adminExtra.get('/api/admin/users').expect(200);
    await adminExtra
      .post('/api/admin/users')
      .send(staff('Intruder', 'order_manager'))
      .expect(403);
  });

  it('stops the owner from disabling their own account', async () => {
    const res = await owner.patch(`/api/admin/users/${ownerId}`).send({ status: 'disabled' }).expect(403);
    expect(res.body.error.message).toContain('cannot disable your own account');
  });
});

describe('catalogue management keeps availability honest', () => {
  it('creates a piece without inventing a price', async () => {
    const res = await owner
      .post('/api/admin/products')
      .send({
        title: 'Atelier Test Piece',
        description: 'A structured test piece used only by the automated acceptance suite.',
        gender: 'women',
        colour: 'Black',
        sizes: ['S', 'M']
      })
      .expect(201);
    productId = res.body.product.id;
    productSlug = res.body.product.slug;
    expect(res.body.product.variants).toHaveLength(2);
    expect(res.body.product.variants.every((v: { stockStatus: string }) => v.stockStatus === 'availability_to_confirm')).toBe(true);
    expect(res.body.product.price.status).toBe('quotation_required');
  });

  it('rejects a fixed price without an amount', async () => {
    const res = await owner
      .post('/api/admin/products')
      .send({
        title: 'Broken Price Piece',
        description: 'This should be rejected by the price consistency check.',
        gender: 'men',
        priceStatus: 'fixed'
      })
      .expect(400);
    expect(res.body.error.code).toBe('bad_request');
  });

  it('keeps children’s pieces out of the catalogue', async () => {
    const created = await owner
      .post('/api/admin/products')
      .send({
        title: 'Kids Biker Jacket',
        description: 'This must never enter the adult catalogue.',
        gender: 'men'
      })
      .expect(400);
    expect(created.body.error.code).toBe('bad_request');

    const patched = await owner
      .patch(`/api/admin/products/${productId}`)
      .send({ subtitle: 'Children’s sizing' })
      .expect(400);
    expect(patched.body.error.code).toBe('bad_request');
  });

  it('exports the catalogue and a backup without a 200-row cap', async () => {
    const csv = await owner.get('/api/admin/export/products.csv').expect(200);
    expect(csv.headers['content-disposition']).toContain('attachment');
    expect(csv.text.split('\r\n').length).toBeGreaterThan(12);
    expect(csv.text).toContain('"sku","title"');

    const backup = await owner.get('/api/admin/export/backup.json').expect(200);
    expect(backup.body.products.length).toBeGreaterThanOrEqual(12);
    expect(backup.body.includesOrders).toBe(true);
    expect(Array.isArray(backup.body.orders)).toBe(true);

    const orders = await owner.get('/api/admin/export/orders.csv').expect(200);
    expect(orders.headers['content-disposition']).toContain('orders');
  });

  it('sets variant stock, then a verified price, and publishes it to the storefront', async () => {
    await owner
      .put(`/api/admin/products/${productId}/variants`)
      .send({
        variants: [
          { size: 'S', colour: 'Black', stockQuantity: 0, stockStatus: 'out_of_stock' },
          { size: 'M', colour: 'Black', stockQuantity: 3, stockStatus: 'in_stock' }
        ]
      })
      .expect(200);

    await owner
      .patch(`/api/admin/products/${productId}`)
      .send({ pricePkr: 12500, priceStatus: 'fixed', stockStatus: 'in_stock', quantityOnHand: 3 })
      .expect(200);

    const listed = await request(app).get('/api/products').query({ q: 'Atelier Test Piece' }).expect(200);
    expect(listed.body.total).toBe(1);
    expect(listed.body.items[0].price.isPublic).toBe(true);
    expect(listed.body.items[0].price.amountPkr).toBe(12500);
    expect(listed.body.items[0].stock.isPublic).toBe(true);

    const variants = await request(app).get(`/api/products/${productSlug}/variants`).expect(200);
    const medium = variants.body.items.find((v: { size: string }) => v.size === 'M');
    expect(medium.stockQuantity).toBe(3);
    expect(medium.stockStatus).toBe('in_stock');
    variantId = medium.id;
  });

  it('archives and restores without destroying the record', async () => {
    await owner.post(`/api/admin/products/${productId}/archive`).expect(200);
    const hidden = await request(app).get('/api/products').query({ q: 'Atelier Test Piece' }).expect(200);
    expect(hidden.body.total).toBe(0);
    const archived = await owner.get('/api/admin/products').query({ status: 'archived' }).expect(200);
    expect(archived.body.items.some((p: { id: string }) => p.id === productId)).toBe(true);

    await owner.post(`/api/admin/products/${productId}/restore`).expect(200);
    const shown = await request(app).get('/api/products').query({ q: 'Atelier Test Piece' }).expect(200);
    expect(shown.body.total).toBe(1);
  });
});

describe('checkout, stock reservation and idempotency', () => {
  const payload = () => ({
    customer: { name: 'Ayesha Khan', phone: '0300 1234567', email: 'ayesha@example.com' },
    address: { line1: '12 Mall Road', city: 'Peshawar', country: 'Pakistan' },
    items: [{ productId, variantId, quantity: 2 }],
    zoneId,
    paymentMethod: 'cod',
    consent: true
  });

  beforeAll(async () => {
    const storefront = await request(app).get('/api/storefront').expect(200);
    zoneId = storefront.body.zones.find((zone: { region: string }) => zone.region === 'Pakistan').id;
  });

  it('copies the price server-side and reserves variant stock', async () => {
    const res = await request(app)
      .post('/api/checkout')
      .set('Idempotency-Key', 'llh-test-idem-1')
      .send(payload())
      .expect(201);
    orderNumber = res.body.order.orderNumber;
    orderId = res.body.order.id;
    expect(orderNumber).toMatch(/^LLH-\d{4}-[A-Z0-9]{5}$/);
    expect(res.body.order.totals).toEqual({ subtotalPkr: 25000, shippingPkr: 500, discountPkr: 0, totalPkr: 25500 });
    expect(res.body.order.status).toBe('placed');
    expect(res.body.order.payment).toEqual({ method: 'cod', status: 'pending' });
    expect(res.body.order.items[0].unitPricePkr).toBe(12500);

    const variants = await request(app).get(`/api/products/${productSlug}/variants`).expect(200);
    const medium = variants.body.items.find((v: { id: string }) => v.id === variantId);
    expect(medium.stockQuantity).toBe(1);
  });

  it('replays the same request without creating a second order', async () => {
    const res = await request(app)
      .post('/api/checkout')
      .set('Idempotency-Key', 'llh-test-idem-1')
      .send(payload())
      .expect(200);
    expect(res.body.replayed).toBe(true);
    expect(res.body.order.orderNumber).toBe(orderNumber);
    const orders = await owner.get('/api/admin/orders').expect(200);
    expect(orders.body.items.filter((o: { order_number: string }) => o.order_number === orderNumber)).toHaveLength(1);
  });

  it('refuses to oversell the remaining variant stock', async () => {
    const res = await request(app)
      .post('/api/checkout')
      .set('Idempotency-Key', 'llh-test-idem-2')
      .send(payload())
      .expect(409);
    expect(res.body.error.code).toBe('conflict');
    expect(res.body.error.details.items[0].reason).toBe('Only 1 left in that size/colour.');
  });

  it('refuses price-on-request styles instead of inventing a price', async () => {
    const seeded = await request(app).get('/api/products').query({ q: 'Cafe Racer' }).expect(200);
    const res = await request(app)
      .post('/api/checkout')
      .set('Idempotency-Key', 'llh-test-idem-3')
      .send({
        ...payload(),
        items: [{ productId: seeded.body.items[0].id, quantity: 1 }]
      })
      .expect(409);
    expect(res.body.error.details.items[0].reason).toContain('Price on request');
  });

  it('rejects an empty or invalid bag before touching the database', async () => {
    const res = await request(app)
      .post('/api/checkout')
      .send({ ...payload(), items: [] })
      .expect(400);
    expect(res.body.error.code).toBe('bad_request');
  });

  it('tracks an order by number and phone, and hides it from strangers', async () => {
    const tracked = await request(app)
      .get('/api/orders/track')
      .query({ number: orderNumber, phone: '0300 1234567' })
      .expect(200);
    expect(tracked.body.order.orderNumber).toBe(orderNumber);
    expect(tracked.body.order.customer.email).toBe('a•••@example.com');

    await request(app).get('/api/orders/track').query({ number: orderNumber, phone: '0300 0000000' }).expect(404);
    await request(app).get(`/api/orders/${orderNumber}`).expect(404);
  });
});

describe('order operations and live analytics', () => {
  it('enforces the status pipeline', async () => {
    const invalid = await orderDesk.patch(`/api/admin/orders/${orderId}/status`).send({ status: 'delivered' }).expect(400);
    expect(invalid.body.error.message).toContain('cannot move to');

    const confirmed = await orderDesk.patch(`/api/admin/orders/${orderId}/status`).send({ status: 'confirmed' }).expect(200);
    expect(confirmed.body.order.status).toBe('confirmed');
    expect(confirmed.body.order.timeline.map((t: { status: string }) => t.status)).toEqual(['placed', 'confirmed']);
  });

  it('records payment and reflects it in overview revenue', async () => {
    const paid = await orderDesk.patch(`/api/admin/orders/${orderId}/payment`).send({ status: 'paid' }).expect(200);
    expect(paid.body.order.payment.status).toBe('paid');

    const overview = await owner.get('/api/admin/overview').expect(200);
    expect(overview.body.orders.total).toBe(1);
    expect(overview.body.orders.open).toBe(1);
    expect(overview.body.orders.paidRevenuePkr).toBe(25500);
    expect(overview.body.orders.last30Days.revenuePkr).toBe(25500);
    expect(overview.body.catalogue.active).toBe(13);
    expect(overview.body.catalogue.awaitingPrice).toBe(12);
    expect(overview.body.recentOrders[0].order_number).toBe(orderNumber);
    expect(overview.body.bestSellers[0].qty).toBe(2);
  });
});

describe('review moderation gates publication', () => {
  it('accepts a review as pending and keeps it off the storefront', async () => {
    const res = await request(app)
      .post('/api/reviews')
      .send({
        productId,
        rating: 5,
        title: 'Beautifully finished',
        body: 'The stitching and hardware look excellent in person. The atelier answered every question.',
        authorName: 'Ayesha K.',
        consent: true
      })
      .expect(201);
    reviewId = res.body.review.id;
    expect(res.body.review.status).toBe('pending');

    const detail = await request(app).get(`/api/products/${productSlug}`).expect(200);
    expect(detail.body.reviews.count).toBe(0);
  });

  it('requires explicit consent', async () => {
    const res = await request(app)
      .post('/api/reviews')
      .send({ productId, rating: 4, body: 'A review body long enough to pass validation.', authorName: 'No Consent' })
      .expect(400);
    expect(res.body.error.code).toBe('bad_request');
  });

  it('publishes only after moderation', async () => {
    const pending = await content.get('/api/admin/reviews').query({ status: 'pending' }).expect(200);
    expect(pending.body.items.some((r: { id: string }) => r.id === reviewId)).toBe(true);

    await content.patch(`/api/admin/reviews/${reviewId}`).send({ status: 'approved' }).expect(200);
    const detail = await request(app).get(`/api/products/${productSlug}`).expect(200);
    expect(detail.body.reviews.count).toBe(1);
    expect(detail.body.reviews.average).toBe(5);
    expect(detail.body.reviews.items[0].authorName).toBe('Ayesha K.');
  });

  it('deletes a review and takes it off the storefront', async () => {
    await content.delete(`/api/admin/reviews/${reviewId}`).expect(204);
    const detail = await request(app).get(`/api/products/${productSlug}`).expect(200);
    expect(detail.body.reviews.count).toBe(0);
  });
});

describe('content publishing', () => {
  it('publishes a post and hides it again when drafted', async () => {
    const res = await content
      .post('/api/admin/posts')
      .send({
        title: 'Winter atelier hours',
        body: 'The atelier closes early on Fridays during winter. Message on WhatsApp before visiting.',
        kind: 'announcement',
        status: 'published'
      })
      .expect(201);
    postId = res.body.post.id;

    const publicList = await request(app).get('/api/posts').expect(200);
    expect(publicList.body.items.some((p: { title: string }) => p.title === 'Winter atelier hours')).toBe(true);

    await content.patch(`/api/admin/posts/${postId}`).send({ status: 'draft' }).expect(200);
    const hidden = await request(app).get('/api/posts').expect(200);
    expect(hidden.body.items.some((p: { id: string }) => p.id === postId)).toBe(false);
  });
});

describe('bespoke commissions', () => {
  let reference = '';

  it('accepts a bespoke request with measurements', async () => {
    const res = await request(app)
      .post('/api/bespoke')
      .field('fullName', 'Bilal Khan')
      .field('phone', '0301 7654321')
      .field('productType', 'Bespoke jacket')
      .field('measurements', JSON.stringify({ chestCm: 102, shoulderCm: 46 }))
      .field('instructions', 'A charcoal cafe racer with a quilted yoke and brass hardware.')
      .field('consent', 'true')
      .expect(201);
    reference = res.body.request.reference;
    expect(reference).toMatch(/^BSP-[A-Z0-9]{6}$/);
    expect(res.body.request.status).toBe('requested');
  });

  it('lets the customer track it by reference and phone', async () => {
    const res = await request(app)
      .get('/api/bespoke/track')
      .query({ reference, phone: '0301 7654321' })
      .expect(200);
    expect(res.body.request.status).toBe('requested');
    expect(res.body.request.quotePkr).toBeNull();
    await request(app).get('/api/bespoke/track').query({ reference, phone: '0300 0000000' }).expect(404);
  });

  it('lets the order desk quote and advance it through the pipeline', async () => {
    const list = await orderDesk.get('/api/admin/bespoke').query({ status: 'requested' }).expect(200);
    const item = list.body.items.find((r: { reference: string }) => r.reference === reference);
    expect(item).toBeTruthy();
    await orderDesk
      .patch(`/api/admin/bespoke/${item.id}`)
      .send({ status: 'quotation', quotePkr: 48000, quoteNotes: 'Includes leather and one fitting.' })
      .expect(200);

    const tracked = await request(app)
      .get('/api/bespoke/track')
      .query({ reference, phone: '0301 7654321' })
      .expect(200);
    expect(tracked.body.request.status).toBe('quotation');
    expect(tracked.body.request.quotePkr).toBe(48000);
  });
});

describe('try-on engine honesty guarantees', () => {
  it('reports the engine as unavailable instead of faking results', async () => {
    const config = await request(app).get('/api/tryon/config').expect(200);
    expect(config.body.available).toBe(false);
    expect(config.body.provider).toBe('none');
    expect(config.body.reason).toContain('not connected');
    expect(config.body.retentionHours).toBe(24);
    expect(config.body.requirements.formats).toEqual(['JPEG', 'PNG', 'WebP']);

    const media = await request(app).get('/api/media-status').expect(200);
    expect(media.body).toMatchObject({ provider: 'none', available: false });
  });

  it('refuses to queue a job while no engine is connected', async () => {
    const res = await request(app)
      .post('/api/tryon/jobs')
      .field('consent', 'true')
      .field('productId', productId)
      .expect(503);
    expect(res.body.error.code).toBe('unavailable');
    expect(res.body.error.details.reason).toContain('GPU worker');
  });

  it('shows staff the real engine state and an empty queue', async () => {
    const engine = await owner.get('/api/admin/tryon/engine').expect(200);
    expect(engine.body.configured).toBe(false);
    expect(engine.body.provider).toBe('none');
    expect(engine.body.health.ok).toBe(false);
    expect(engine.body.queue).toBe(0);

    const jobs = await owner.get('/api/admin/tryon/jobs').expect(200);
    expect(jobs.body.items).toEqual([]);
  });
});

describe('photo assistant for catalogue entry', () => {
  const photo = (): Buffer =>
    fs.readFileSync(path.resolve(process.cwd(), 'seed-assets', 'catalogue', 'men-bomber.jpg'));

  it('tells staff honestly that no vision model is connected', async () => {
    const config = await owner.get('/api/admin/assistant/config').expect(200);
    expect(config.body.available).toBe(false);
    expect(config.body.provider).toBe('none');
    expect(config.body.reason).toContain('No vision model');
    expect(config.body.fields.map((f: { field: string }) => f.field)).toContain('title');
    expect(config.body.atelierOnly.map((f: { field: string }) => f.field)).toEqual(
      expect.arrayContaining(['pricePkr', 'stockStatus'])
    );
    expect(config.body.context.categories.length).toBeGreaterThan(0);
  });

  it('rejects a suggestion request with no photograph', async () => {
    const res = await owner.post('/api/admin/assistant/product-suggestions').expect(400);
    expect(res.body.error.code).toBe('bad_request');
  });

  it('returns an unavailable notice rather than invented fields', async () => {
    const res = await owner
      .post('/api/admin/assistant/product-suggestions')
      .attach('photo', photo(), 'piece.jpg')
      .expect(200);
    expect(res.body.status).toBe('unavailable');
    expect(res.body.suggestions).toBeUndefined();
    expect(res.body.reason).toContain('No vision model');
  });

  it('keeps the assistant away from roles without catalogue rights', async () => {
    const res = await orderDesk
      .post('/api/admin/assistant/product-suggestions')
      .attach('photo', photo(), 'piece.jpg')
      .expect(403);
    expect(res.body.error.code).toBe('forbidden');
  });

  it('fails loudly when a configured model cannot be reached', async () => {
    process.env.ASSISTANT_PROVIDER = 'http';
    process.env.ASSISTANT_URL = 'http://127.0.0.1:9/v1/suggest';
    resetAssistantProviderForTests();
    try {
      const res = await owner
        .post('/api/admin/assistant/product-suggestions')
        .attach('photo', photo(), 'piece.jpg')
        .expect(502);
      expect(res.body.error.code).toBe('assistant_unreachable');
      expect(res.body.error.message).toContain('could not be reached');
    } finally {
      process.env.ASSISTANT_PROVIDER = 'unavailable';
      delete process.env.ASSISTANT_URL;
      resetAssistantProviderForTests();
    }
  });
});

describe('settings and the audit trail', () => {
  it('validates settings before saving', async () => {
    await owner
      .put('/api/admin/settings/brand')
      .send({ name: 'Legacy Leather House', shortName: 'TOO-LONG' })
      .expect(400);
  });

  it('persists editable contact settings and exposes them publicly', async () => {
    const current = await owner.get('/api/admin/settings').expect(200);
    const contact = { ...current.body.settings.contact, whatsapp: '923001112223' };
    await owner.put('/api/admin/settings/contact').send(contact).expect(200);

    const storefront = await request(app).get('/api/storefront').expect(200);
    expect(storefront.body.contact.whatsapp).toBe('923001112223');
  });

  it('records every sensitive action in the audit log', async () => {
    const res = await owner.get('/api/admin/audit').query({ limit: 200 }).expect(200);
    const actions = res.body.items.map((entry: { action: string }) => entry.action);
    for (const action of ['product.created', 'order.created', 'order.status_changed', 'review.moderated', 'settings.updated', 'post.created']) {
      expect(actions).toContain(action);
    }
    expect(res.body.items[0]).toHaveProperty('actorEmail');
    const scoped = await owner.get('/api/admin/audit').query({ entity: 'review' }).expect(200);
    expect(scoped.body.items.every((entry: { entity: string }) => entry.entity === 'review')).toBe(true);
  });

  it('lists staff created through the console', async () => {
    const res = await owner.get('/api/admin/users').expect(200);
    const roles = res.body.items.map((user: { role: string }) => user.role);
    expect(roles).toEqual(expect.arrayContaining(['super_admin', 'admin', 'inventory_manager', 'content_manager', 'order_manager', 'customer']));
  });
});
