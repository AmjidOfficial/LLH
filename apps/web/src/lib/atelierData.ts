import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  deleteDoc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot
} from 'firebase/firestore';
import { updateProfile } from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import { firebaseAuth, firebaseDb, firebaseStorage, firebaseFunctions } from './firebase';
import { ApiError } from './errors';
import { localCategories, queryLocalCatalogue } from '../data/staticCatalogue';
import { DEFAULT_SETTINGS, STATIC_ZONES } from './storeSettings';
import {
  getDownloadURL,
  ref as storageRef,
  uploadBytes
} from 'firebase/storage';
import {
  can,
  OWNER_EMAIL,
  STAFF_ROLES,
  type AdminBespoke,
  type AdminProduct,
  type AdminVariant,
  type AuditEntry,
  type BespokeSummary,
  type Category,
  type InventoryMovement,
  type Order,
  type OrderItem,
  type Post,
  type PublicProduct,
  type Review,
  type Role,
  type StockStatus,
  type User
} from './types';

export interface DataRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

interface CheckoutItemInput {
  productId: string;
  variantId?: string;
  quantity: number;
}

interface CheckoutInput {
  customer: { name: string; phone: string; email: string };
  address: Record<string, string | undefined>;
  items: CheckoutItemInput[];
  zoneId: string;
  paymentMethod: 'cod' | 'bank_transfer';
  note?: string;
}

const db = firebaseDb;

// ---------------------------------------------------------------------------
// Small shared helpers
// ---------------------------------------------------------------------------

const nowIso = () => new Date().toISOString();
const str = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);
const strOrNull = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);
const num = (value: unknown, fallback = 0) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const numOrNull = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const flag = (value: unknown) => value === true;

function iso(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value && typeof value === 'object' && 'seconds' in value) {
    const seconds = Number((value as { seconds?: unknown }).seconds);
    if (Number.isFinite(seconds)) return new Date(seconds * 1000).toISOString();
  }
  return '';
}

function digits(value: string): string {
  return value.replace(/\D+/g, '');
}

function randomToken(length = 6): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((byte) => (byte % 36).toString(36))
    .join('')
    .toUpperCase();
}

async function digest(value: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

const trackKey = async (reference: string, phone: string) =>
  digest(`${reference.trim().toUpperCase()}|${digits(phone)}`);

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 70) || `piece-${randomToken(4).toLowerCase()}`
  );
}

function safeFileName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').slice(-60);
}

const STOCK_STATUSES: StockStatus[] = ['in_stock', 'low_stock', 'out_of_stock', 'availability_to_confirm', 'sold'];

function stockStatus(value: unknown): StockStatus {
  return STOCK_STATUSES.includes(value as StockStatus) ? (value as StockStatus) : 'availability_to_confirm';
}

function stockLabel(status: StockStatus): string {
  switch (status) {
    case 'in_stock':
      return 'In stock';
    case 'low_stock':
      return 'Low stock';
    case 'out_of_stock':
      return 'Out of stock';
    case 'sold':
      return 'Sold';
    default:
      return 'Made to order';
  }
}

function priceLabel(status: string, amount: number | null): string {
  if (status === 'quotation_required' || amount === null) return 'Price on request';
  return `PKR ${amount.toLocaleString('en-PK')}`;
}

function roleOf(value: unknown): Role {
  return typeof value === 'string' && (STAFF_ROLES as string[]).includes(value) ? (value as Role) : 'customer';
}

async function claims(): Promise<Record<string, unknown>> {
  const user = firebaseAuth.currentUser;
  if (!user) return {};
  try {
    return (await user.getIdTokenResult()).claims;
  } catch {
    return {};
  }
}

async function requireUser(): Promise<NonNullable<typeof firebaseAuth.currentUser>> {
  const user = firebaseAuth.currentUser;
  if (!user) throw new ApiError(401, 'unauthenticated', 'Sign in with a staff account to continue.', null);
  return user;
}

async function currentRole(): Promise<Role> {
  const user = firebaseAuth.currentUser;
  if (!user) return 'customer';
  const token = await claims();
  const data = await readUserDoc(user.uid);
  return userFrom(user, data, typeof token.role === 'string' ? token.role : undefined).role;
}

function toApiError(error: unknown, path: string): ApiError {
  if (error instanceof ApiError) return error;
  const code =
    typeof error === 'object' && error !== null && 'code' in error ? String((error as { code?: unknown }).code) : '';
  const message = error instanceof Error ? error.message : 'The atelier database could not complete that request.';
  if (code === 'permission-denied') {
    return new ApiError(
      403,
      'permission_denied',
      'Firestore refused this action for your account. Sign in with a staff account whose role allows it.',
      null
    );
  }
  if (code === 'unauthenticated') {
    return new ApiError(401, 'unauthenticated', 'Your session has expired. Sign in again.', null);
  }
  if (code === 'unavailable') {
    return new ApiError(503, 'unavailable', 'The atelier database is unreachable right now. Check the connection and retry.', null);
  }
  if (code === 'failed-precondition') {
    return new ApiError(503, 'index_required', message, null);
  }
  console.error('[atelier-data]', path, error);
  return new ApiError(500, 'firestore_error', message, null);
}

// ---------------------------------------------------------------------------
// Product mapping
// ---------------------------------------------------------------------------

function variantFrom(value: Record<string, unknown>, index: number): AdminVariant {
  return {
    id: str(value.id, `variant-${index}`),
    sku: strOrNull(value.sku),
    size: strOrNull(value.size),
    colour: strOrNull(value.colour),
    pricePkr: numOrNull(value.pricePkr),
    stockQuantity: num(value.stockQuantity),
    stockStatus: stockStatus(value.stockStatus)
  };
}

function productFromDoc(id: string, data: DocumentData): AdminProduct {
  const price = (data.price ?? {}) as Record<string, unknown>;
  const stock = (data.stock ?? {}) as Record<string, unknown>;
  const category = data.category && typeof data.category === 'object' ? (data.category as Record<string, unknown>) : null;
  const status = price.status === 'fixed' || price.status === 'sold' ? price.status : 'quotation_required';
  return {
    id,
    sku: str(data.sku, id.toUpperCase()),
    slug: str(data.slug, id),
    title: str(data.title, 'Untitled piece'),
    subtitle: strOrNull(data.subtitle),
    description: str(data.description),
    gender: data.gender === 'women' || data.gender === 'unisex' ? data.gender : 'men',
    category: category ? { slug: str(category.slug), name: str(category.name) } : null,
    categoryId: strOrNull(data.categoryId),
    leatherType: strOrNull(data.leatherType),
    material: strOrNull(data.material),
    colour: strOrNull(data.colour),
    sizes: Array.isArray(data.sizes) ? (data.sizes as unknown[]).filter((size): size is string => typeof size === 'string') : [],
    price: {
      amountPkr: numOrNull(price.amountPkr),
      listPkr: numOrNull(price.listPkr),
      salePkr: numOrNull(price.salePkr),
      status,
      label: str(price.label, priceLabel(status, numOrNull(price.amountPkr))),
      isPublic: flag(price.isPublic)
    },
    stock: {
      status: stockStatus(stock.status),
      quantity: num(stock.quantity),
      label: str(stock.label, stockLabel(stockStatus(stock.status))),
      isPublic: flag(stock.isPublic)
    },
    manufacturingDays: numOrNull(data.manufacturingDays),
    tryonEnabled: flag(data.tryonEnabled),
    featured: flag(data.featured),
    status: data.status === 'archived' ? 'archived' : 'active',
    images: Array.isArray(data.images)
      ? (data.images as Record<string, unknown>[])
          .filter((image) => typeof image?.url === 'string')
          .map((image) => ({
            id: strOrNull(image.id),
            url: str(image.url),
            alt: str(image.alt, str(data.title)),
            kind: image.kind === 'illustration' ? 'illustration' : 'photo'
          }))
      : [],
    details: (data.details && typeof data.details === 'object' ? data.details : {}) as Record<string, unknown>,
    createdAt: iso(data.createdAt),
    archivedAt: data.archivedAt ? iso(data.archivedAt) : null,
    updatedAt: iso(data.updatedAt),
    variants: Array.isArray(data.variants)
      ? (data.variants as Record<string, unknown>[]).map((variant, index) => variantFrom(variant, index))
      : [],
    origin: 'inventory'
  };
}

function staticAdmin(product: PublicProduct): AdminProduct {
  return {
    ...product,
    categoryId: null,
    archivedAt: null,
    updatedAt: '',
    variants: [],
    origin: 'catalogue'
  };
}

const STATIC_PRODUCTS: AdminProduct[] = queryLocalCatalogue({}).map(staticAdmin);

async function loadAllProducts(): Promise<AdminProduct[]> {
  const snapshot = await getDocs(collection(db, 'products'));
  const stored = snapshot.docs.map((item) => productFromDoc(item.id, item.data()));
  const shadowed = new Set(stored.map((item) => item.id));
  return [...stored, ...STATIC_PRODUCTS.filter((item) => !shadowed.has(item.id))];
}

async function loadPublicProducts(): Promise<PublicProduct[]> {
  return (await loadAllProducts()).filter((product) => product.status === 'active');
}

function categoryFor(categoryId: string | null): { slug: string; name: string } | null {
  if (!categoryId) return null;
  const match = localCategories().find((category) => category.id === categoryId);
  return match ? { slug: match.slug, name: match.name } : null;
}

function productWrite(id: string, body: Record<string, unknown>, base: AdminProduct | null): AdminProduct {
  const title = str(body.title, base?.title ?? 'Untitled piece');
  const priceStatusRaw = body.priceStatus;
  const priceStatus = priceStatusRaw === 'fixed' || priceStatusRaw === 'sold' ? priceStatusRaw : 'quotation_required';
  const listPkr = numOrNull(body.pricePkr);
  const salePkr = numOrNull(body.salePricePkr);
  const amountPkr = priceStatus === 'quotation_required' ? null : salePkr ?? listPkr;
  const status = stockStatus(body.stockStatus);
  const quantity = Math.max(0, num(body.quantityOnHand, base?.stock.quantity ?? 0));
  const categoryId = strOrNull(body.categoryId);
  const category = categoryFor(categoryId);
  const variants = base?.variants ?? [];
  return {
    id,
    sku: base?.sku ?? `LL-${slugify(title).toUpperCase().replace(/-/g, '').slice(0, 10)}-${randomToken(3)}`,
    slug: base?.slug ?? `${slugify(title)}-${randomToken(3).toLowerCase()}`,
    title,
    subtitle: strOrNull(body.subtitle),
    description: str(body.description),
    gender: body.gender === 'women' || body.gender === 'unisex' ? body.gender : 'men',
    category,
    categoryId,
    leatherType: strOrNull(body.leatherType),
    material: strOrNull(body.material),
    colour: strOrNull(body.colour),
    sizes: Array.isArray(body.sizes) ? (body.sizes as unknown[]).filter((size): size is string => typeof size === 'string') : [],
    price: {
      amountPkr,
      listPkr,
      salePkr,
      status: priceStatus,
      label: priceLabel(priceStatus, amountPkr),
      isPublic: priceStatus === 'fixed' && amountPkr !== null
    },
    stock: {
      status,
      quantity,
      label: stockLabel(status),
      isPublic: status !== 'availability_to_confirm'
    },
    manufacturingDays: numOrNull(body.manufacturingDays),
    tryonEnabled: flag(body.tryonEnabled),
    featured: flag(body.featured),
    status: base?.status ?? 'active',
    images: base?.images ?? [],
    details: (base?.details ?? {}) as Record<string, unknown>,
    createdAt: base?.createdAt || nowIso(),
    archivedAt: base?.archivedAt ?? null,
    updatedAt: nowIso(),
    variants,
    origin: base?.origin ?? 'inventory'
  };
}

async function audit(action: string, entity: string, entityId: string | null, details: Record<string, unknown>) {
  const user = firebaseAuth.currentUser;
  await addDoc(collection(db, 'audit_logs'), {
    action,
    entity,
    entityId,
    details,
    actorEmail: user?.email ?? null,
    actorUid: user?.uid ?? null,
    ip: null,
    createdAt: nowIso(),
    _ts: serverTimestamp()
  });
}

// ---------------------------------------------------------------------------
// User mapping
// ---------------------------------------------------------------------------

function userFrom(fbUser: { uid: string; email: string | null; displayName: string | null; phoneNumber: string | null }, data: DocumentData | null, role?: string): User {
  const email = fbUser.email ?? '';
  // Mirrors the owner-email fallback in firestore.rules so the console opens
  // for the owner even before a role claim has been provisioned. An explicit
  // claim or profile role still wins.
  const fromClaim = roleOf(role);
  const fromDoc = roleOf(data?.role);
  const resolved: Role =
    fromClaim !== 'customer'
      ? fromClaim
      : fromDoc !== 'customer'
        ? fromDoc
        : email.toLowerCase() === OWNER_EMAIL
          ? 'super_admin'
          : 'customer';
  return {
    id: fbUser.uid,
    email,
    fullName: str(data?.fullName, fbUser.displayName || email.split('@')[0] || 'Customer'),
    phone: strOrNull(data?.phone) ?? fbUser.phoneNumber,
    role: resolved
  };
}

async function readUserDoc(uid: string): Promise<DocumentData | null> {
  try {
    const snapshot = await getDoc(doc(db, 'users', uid));
    return snapshot.exists() ? snapshot.data() : null;
  } catch (error) {
    console.warn('[atelier-data] user profile read skipped:', error);
    return null;
  }
}

async function currentUserPayload(fbUser: { uid: string; email: string | null; displayName: string | null; phoneNumber: string | null }) {
  const token = await claims();
  const data = await readUserDoc(fbUser.uid);
  return userFrom(fbUser, data, typeof token.role === 'string' ? token.role : undefined);
}

async function ensureUserDoc(fbUser: { uid: string; email: string | null }, fullName: string, phone: string | null) {
  const existing = await readUserDoc(fbUser.uid);
  if (existing) return;
  await setDoc(doc(db, 'users', fbUser.uid), {
    email: fbUser.email ?? '',
    fullName,
    phone,
    role: 'customer',
    status: 'active',
    createdAt: nowIso(),
    _ts: serverTimestamp()
  });
}

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------

function reviewFrom(id: string, data: DocumentData): Review {
  return {
    id,
    productId: strOrNull(data.productId),
    productTitle: strOrNull(data.productTitle),
    authorName: str(data.authorName, 'Customer'),
    rating: num(data.rating, 5),
    title: strOrNull(data.title),
    body: str(data.body),
    status: str(data.status, 'pending'),
    createdAt: iso(data.createdAt)
  };
}

// ---------------------------------------------------------------------------
// Orders and bespoke
// ---------------------------------------------------------------------------

function orderFrom(id: string, data: DocumentData): Order {
  const customer = (data.customer ?? {}) as Record<string, unknown>;
  const totals = (data.totals ?? {}) as Record<string, unknown>;
  const payment = (data.payment ?? {}) as Record<string, unknown>;
  return {
    id,
    orderNumber: str(data.orderNumber, id),
    customer: {
      name: str(customer.name),
      phone: str(customer.phone),
      email: strOrNull(customer.email)
    },
    address: (data.address ?? {}) as Record<string, string>,
    totals: {
      subtotalPkr: num(totals.subtotalPkr),
      shippingPkr: num(totals.shippingPkr),
      discountPkr: num(totals.discountPkr),
      totalPkr: num(totals.totalPkr)
    },
    payment: { method: str(payment.method, 'cod'), status: str(payment.status, 'pending') },
    status: str(data.status, 'placed'),
    note: strOrNull(data.note),
    createdAt: iso(data.createdAt),
    updatedAt: iso(data.updatedAt),
    items: Array.isArray(data.items)
      ? (data.items as Record<string, unknown>[]).map((item, index) => ({
          id: str(item.id, `item-${index}`),
          name: str(item.name),
          sku: strOrNull(item.sku),
          quantity: num(item.quantity, 1),
          unitPricePkr: num(item.unitPricePkr),
          lineTotalPkr: num(item.lineTotalPkr),
          options: (item.options ?? {}) as Record<string, string | null>
        }))
      : [],
    timeline: Array.isArray(data.timeline)
      ? (data.timeline as Record<string, unknown>[]).map((event) => ({
          status: str(event.status),
          note: strOrNull(event.note),
          at: iso(event.at)
        }))
      : []
  };
}

function bespokeFrom(id: string, data: DocumentData): AdminBespoke {
  return {
    id,
    reference: str(data.reference, id),
    productType: str(data.productType, 'Leather jacket'),
    status: str(data.status, 'requested'),
    quotePkr: numOrNull(data.quotePkr),
    createdAt: iso(data.createdAt),
    updatedAt: iso(data.updatedAt),
    fullName: str(data.fullName),
    phone: str(data.phone),
    email: strOrNull(data.email),
    size: strOrNull(data.size),
    colour: strOrNull(data.colour),
    leather: strOrNull(data.leather),
    measurements: (data.measurements ?? {}) as Record<string, number>,
    instructions: str(data.instructions),
    designImageUrl: strOrNull(data.designImageUrl),
    budgetNote: strOrNull(data.budgetNote),
    adminNotes: strOrNull(data.adminNotes),
    quoteNotes: strOrNull(data.quoteNotes)
  };
}

const ORDER_STATUSES = ['placed', 'confirmed', 'in_production', 'quality_check', 'dispatched', 'delivered', 'cancelled'];
const PAYMENT_STATUSES = ['pending', 'paid', 'refunded', 'failed'];
const BESPOKE_STATUSES = [
  'requested',
  'under_review',
  'quotation',
  'approved',
  'production',
  'quality_check',
  'dispatched',
  'delivered',
  'rejected'
];

function assertEnum(value: string, allowed: string[], label: string): string {
  if (!allowed.includes(value)) throw new ApiError(400, 'invalid_status', `${label} is not a recognised status.`, null);
  return value;
}

// ---------------------------------------------------------------------------
// Checkout
// ---------------------------------------------------------------------------

async function checkout(body: CheckoutInput, idempotency: string | null): Promise<{ order: Order }> {
  if (idempotency) {
    const session = await getDoc(doc(db, 'checkout_sessions', idempotency));
    if (session.exists()) {
      const stored = session.data().order as Order | undefined;
      if (stored) return { order: stored };
    }
  }
  const name = body.customer?.name?.trim();
  const phone = body.customer?.phone?.trim();
  if (!name || !phone) throw new ApiError(400, 'invalid_customer', 'Enter your name and phone number.', null);
  if (!Array.isArray(body.items) || body.items.length === 0) {
    throw new ApiError(400, 'empty_cart', 'Your bag is empty.', null);
  }
  if (body.items.length > 20) throw new ApiError(400, 'too_many_items', 'Please split this into smaller orders.', null);

  const problems: { productId: string; title: string; reason: string }[] = [];
  const items: OrderItem[] = [];
  const productIds: string[] = [];
  let subtotal = 0;

  for (const line of body.items) {
    const quantity = Math.max(1, Math.min(10, Math.floor(line.quantity)));
    const snapshot = await getDoc(doc(db, 'products', line.productId));
    if (!snapshot.exists()) {
      problems.push({ productId: line.productId, title: line.productId, reason: 'This piece is no longer in the catalogue.' });
      continue;
    }
    const product = productFromDoc(snapshot.id, snapshot.data());
    if (product.status !== 'active') {
      problems.push({ productId: product.id, title: product.title, reason: 'This piece has been withdrawn from sale.' });
      continue;
    }
    if (product.price.status !== 'fixed' || product.price.amountPkr === null) {
      problems.push({ productId: product.id, title: product.title, reason: 'This piece is quoted by the atelier, not sold online.' });
      continue;
    }
    if (product.stock.isPublic && (product.stock.status === 'out_of_stock' || product.stock.status === 'sold')) {
      problems.push({ productId: product.id, title: product.title, reason: 'This piece is out of stock.' });
      continue;
    }
    let variant: AdminVariant | null = null;
    if (line.variantId) {
      variant = (product.variants ?? []).find((row) => row.id === line.variantId) ?? null;
      if (!variant) {
        problems.push({ productId: product.id, title: product.title, reason: 'That size is no longer offered.' });
        continue;
      }
      if (variant.stockStatus === 'out_of_stock' || variant.stockStatus === 'sold') {
        problems.push({ productId: product.id, title: product.title, reason: 'That size is out of stock.' });
        continue;
      }
      if (variant.stockQuantity < quantity) {
        problems.push({ productId: product.id, title: product.title, reason: 'Not enough stock for that size.' });
        continue;
      }
    } else if (product.stock.isPublic && product.stock.quantity < quantity) {
      problems.push({ productId: product.id, title: product.title, reason: 'Not enough stock for that quantity.' });
      continue;
    }
    const unit = product.price.amountPkr;
    const lineTotal = unit * quantity;
    subtotal += lineTotal;
    productIds.push(product.id);
    items.push({
      id: `${product.id}:${variant?.id ?? 'default'}`,
      name: product.title,
      sku: variant?.sku ?? product.sku,
      quantity,
      unitPricePkr: unit,
      lineTotalPkr: lineTotal,
      options: { size: variant?.size ?? null, colour: variant?.colour ?? product.colour }
    });
  }

  if (problems.length > 0) {
    throw new ApiError(409, 'stock_conflict', 'Some pieces changed while you were checking out.', { items: problems });
  }

  const zone = STATIC_ZONES.find((entry) => entry.id === body.zoneId) ?? STATIC_ZONES[0];
  const shipping = zone ? (zone.free_over_pkr !== null && subtotal >= zone.free_over_pkr ? 0 : zone.rate_pkr) : 0;
  const total = subtotal + shipping;
  const orderNumber = `LLH-${Date.now().toString(36).toUpperCase()}-${randomToken(4)}`;
  const createdAt = nowIso();
  const fbUser = firebaseAuth.currentUser;
  const trackId = await trackKey(orderNumber, phone);
  const orderId = `order_${Date.now().toString(36)}_${randomToken(5).toLowerCase()}`;

  const order: Order = {
    id: orderId,
    orderNumber,
    customer: { name, phone, email: body.customer.email?.trim() || null },
    address: Object.fromEntries(Object.entries(body.address ?? {}).filter(([, value]) => value)) as Record<string, string>,
    totals: { subtotalPkr: subtotal, shippingPkr: shipping, discountPkr: 0, totalPkr: total },
    payment: { method: body.paymentMethod === 'bank_transfer' ? 'bank_transfer' : 'cod', status: 'pending' },
    status: 'placed',
    note: body.note?.trim() || null,
    createdAt,
    updatedAt: createdAt,
    items,
    timeline: [{ status: 'placed', note: null, at: createdAt }]
  };

  await setDoc(doc(db, 'orders', orderId), {
    ...order,
    customerUid: fbUser?.uid ?? null,
    productIds,
    trackingId: trackId,
    createdAt,
    updatedAt: createdAt,
    _ts: serverTimestamp()
  });

  await setDoc(doc(db, 'order_tracking', trackId), {
    orderId,
    orderNumber,
    phoneHash: trackId,
    status: order.status,
    paymentStatus: order.payment.status,
    customer: order.customer,
    address: order.address,
    totals: order.totals,
    payment: order.payment,
    note: order.note,
    items: order.items,
    timeline: order.timeline,
    createdAt,
    updatedAt: createdAt,
    _ts: serverTimestamp()
  });

  if (idempotency) {
    try {
      await setDoc(doc(db, 'checkout_sessions', idempotency), {
        order,
        orderNumber,
        createdAt,
        _ts: serverTimestamp()
      });
    } catch (error) {
      console.warn('[atelier-data] checkout session not recorded:', error);
    }
  }

  return { order };
}

// ---------------------------------------------------------------------------
// Public storefront endpoints
// ---------------------------------------------------------------------------

async function listProducts(url: URL): Promise<{ total: number; items: PublicProduct[] }> {
  const gender = url.searchParams.get('gender');
  const category = url.searchParams.get('category');
  const term = (url.searchParams.get('q') ?? '').trim().toLowerCase();
  const sort = url.searchParams.get('sort') ?? 'featured';
  const limit = Math.min(200, Number(url.searchParams.get('limit')) || 48);

  let items = await loadPublicProducts();
  if (gender === 'men' || gender === 'women') items = items.filter((product) => product.gender === gender);
  if (category) items = items.filter((product) => product.category?.slug === category);
  if (term) {
    items = items.filter((product) =>
      [product.title, product.slug, product.category?.name ?? '', product.description]
        .join(' ')
        .toLowerCase()
        .includes(term)
    );
  }
  const price = (product: PublicProduct) => product.price.amountPkr ?? Number.MAX_SAFE_INTEGER;
  if (sort === 'price_asc') items = [...items].sort((a, b) => price(a) - price(b));
  else if (sort === 'price_desc') items = [...items].sort((a, b) => price(b) - price(a));
  else items = [...items].sort((a, b) => Number(b.featured) - Number(a.featured));
  return { total: items.length, items: items.slice(0, limit) };
}

async function productPayload(slug: string) {
  const products = await loadPublicProducts();
  const product = products.find((item) => item.slug === slug);
  if (!product) throw new ApiError(404, 'not_found', 'That piece could not be found.', null);

  const reviewsSnapshot = await getDocs(query(collection(db, 'reviews'), where('status', '==', 'approved')));
  const reviews = reviewsSnapshot.docs
    .map((item) => reviewFrom(item.id, item.data()))
    .filter((review) => review.productId === product.id);
  const average =
    reviews.length > 0 ? Math.round((reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length) * 10) / 10 : null;

  const related = products
    .filter((item) => item.id !== product.id)
    .sort((a, b) => Number(b.gender === product.gender) - Number(a.gender === product.gender))
    .slice(0, 4);

  return {
    product,
    related,
    reviews: { items: reviews, average, count: reviews.length },
    shippingNote: DEFAULT_SETTINGS.policies.shipping
  };
}

// ---------------------------------------------------------------------------
// Admin endpoints
// ---------------------------------------------------------------------------

async function adminProducts(url: URL): Promise<{ items: AdminProduct[] }> {
  const status = url.searchParams.get('status') ?? 'all';
  const term = (url.searchParams.get('q') ?? '').trim().toLowerCase();
  let items = await loadAllProducts();
  if (status === 'active' || status === 'archived') items = items.filter((item) => item.status === status);
  if (term) {
    items = items.filter((item) =>
      [item.title, item.sku, item.slug].join(' ').toLowerCase().includes(term)
    );
  }
  items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return { items };
}

async function importCatalogue(): Promise<{ imported: number; skipped: number; titles: string[] }> {
  if (!can(await currentRole(), 'catalog:write')) {
    throw new ApiError(403, 'forbidden', 'Your role cannot change the catalogue.', null);
  }
  const at = nowIso();
  const titles: string[] = [];
  let skipped = 0;
  for (const item of STATIC_PRODUCTS) {
    const ref = doc(db, 'products', item.id);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      skipped += 1;
      continue;
    }
    const fields: Record<string, unknown> = { ...item };
    delete fields.origin;
    await setDoc(ref, {
      ...fields,
      categoryId: item.category ? `static-${item.gender}-${item.category.slug}` : null,
      importedFrom: 'catalogue',
      createdAt: at,
      updatedAt: at,
      _ts: serverTimestamp()
    });
    titles.push(item.title);
  }
  await audit('catalogue.imported', 'product', null, { imported: titles.length, skipped, titles });
  return { imported: titles.length, skipped, titles };
}

async function overview(url: URL) {
  const role = await currentRole();
  const financeAllowed = can(role, 'finance:read');
  const requestedDays = Number(url.searchParams.get('days'));
  const days = Number.isInteger(requestedDays) && requestedDays >= 7 && requestedDays <= 365 ? requestedDays : 30;
  const [orders, products, reviews, bespoke, users, sales, audit] = await Promise.all([
    getDocs(collection(db, 'orders')),
    loadAllProducts(),
    getDocs(collection(db, 'reviews')),
    getDocs(collection(db, 'bespoke_orders')),
    getDocs(collection(db, 'users')),
    getDocs(collection(db, 'pos_sales')),
    getDocs(collection(db, 'audit_logs'))
  ]);
  const [purchases, expenses] = financeAllowed
    ? await Promise.all([getDocs(collection(db, 'purchases')), getDocs(collection(db, 'expenses'))])
    : [null, null];

  const orderRows = orders.docs.map((item) => orderFrom(item.id, item.data()));
  const active = products.filter((product) => product.status === 'active');
  const archived = products.filter((product) => product.status === 'archived');
  const reviewRows = reviews.docs.map((item) => reviewFrom(item.id, item.data()));
  const bespokeRows = bespoke.docs.map((item) => bespokeFrom(item.id, item.data()));
  const paid = orderRows.filter((order) => order.payment.status === 'paid');
  const since = Date.now() - days * 24 * 3600 * 1000;

  const sellerMap = new Map<string, { product_id: string; title: string; qty: number; value: number }>();
  const addSeller = (productId: string, title: string, qty: number, value: number) => {
    const current = sellerMap.get(productId) ?? { product_id: productId, title, qty: 0, value: 0 };
    current.qty += qty;
    current.value += value;
    sellerMap.set(productId, current);
  };
  for (const order of paid) {
    for (const item of order.items) addSeller(item.id.split(':')[0], item.name, item.quantity, item.lineTotalPkr);
  }
  const posRows = sales.docs.map((sale) => {
    const data = sale.data();
    const totals = (data.totals ?? {}) as Record<string, unknown>;
    return { total: num(totals.totalPkr), createdAt: iso(data.createdAt) };
  });
  for (const sale of sales.docs) {
    for (const item of (sale.data().items ?? []) as Record<string, unknown>[]) {
      addSeller(str(item.productId), str(item.name), num(item.quantity), num(item.lineTotalPkr));
    }
  }

  const posSales30 = posRows
    .filter((sale) => new Date(sale.createdAt).getTime() >= since)
    .reduce((total, sale) => total + sale.total, 0);
  const purchaseDocs = purchases?.docs ?? [];
  const expenseDocs = expenses?.docs ?? [];
  const moneyOut30 = (docs: typeof purchaseDocs) =>
    docs.reduce((total, item) => {
      const data = item.data();
      return new Date(iso(data.paidAt)).getTime() >= since ? total + num(data.amountPkr) : total;
    }, 0);
  const financeSales30 =
    paid
      .filter((order) => new Date(order.createdAt).getTime() >= since)
      .reduce((total, order) => total + order.totals.totalPkr, 0) + posSales30;
  const purchases30 = moneyOut30(purchaseDocs);
  const expenses30 = moneyOut30(expenseDocs);

  const series = lastMonths(monthOf(nowIso()), 6).map((key) => {
    const online = paid
      .filter((order) => monthOf(order.createdAt) === key)
      .reduce((total, order) => total + order.totals.totalPkr, 0);
    const counter = posRows
      .filter((sale) => monthOf(sale.createdAt) === key)
      .reduce((total, sale) => total + sale.total, 0);
    const monthPurchases = purchaseDocs.reduce((total, item) => {
      const data = item.data();
      return monthOf(iso(data.paidAt)) === key ? total + num(data.amountPkr) : total;
    }, 0);
    const monthExpenses = expenseDocs.reduce((total, item) => {
      const data = item.data();
      return monthOf(iso(data.paidAt)) === key ? total + num(data.amountPkr) : total;
    }, 0);
    const salesTotal = online + counter;
    return {
      month: key,
      onlinePkr: online,
      counterPkr: counter,
      salesPkr: salesTotal,
      purchasesPkr: monthPurchases,
      expensesPkr: monthExpenses,
      netPkr: salesTotal - monthPurchases - monthExpenses
    };
  });

  const orderStatus = orderRows.reduce<Record<string, number>>((counts, order) => {
    counts[order.status] = (counts[order.status] ?? 0) + 1;
    return counts;
  }, {});

  return {
    orders: {
      total: orderRows.length,
      open: orderRows.filter((order) => !['delivered', 'cancelled'].includes(order.status)).length,
      orderValuePkr: orderRows.reduce((sum, order) => sum + order.totals.totalPkr, 0),
      paidRevenuePkr: paid.reduce((sum, order) => sum + order.totals.totalPkr, 0),
      last30Days: {
        revenuePkr: paid
          .filter((order) => new Date(order.createdAt).getTime() >= since)
          .reduce((sum, order) => sum + order.totals.totalPkr, 0),
        orders: orderRows.filter((order) => new Date(order.createdAt).getTime() >= since).length
      }
    },
    catalogue: {
      active: active.length,
      archived: archived.length,
      awaitingPrice: active.filter((product) => product.price.status === 'quotation_required').length,
      withoutPhotos: active.filter((product) => product.images.length === 0).length
    },
    stock: {
      lowStock: products
        .filter((product) => product.stock.status === 'low_stock')
        .slice(0, 12)
        .map((product) => ({
          product_id: product.id,
          title: product.title,
          sku: product.sku,
          size: null,
          colour: product.colour,
          stock_quantity: product.stock.quantity
        })),
      outOfStock: products.filter((product) => ['out_of_stock', 'sold'].includes(product.stock.status)).length
    },
    customers: users.docs.filter((item) => roleOf(item.data().role) === 'customer').length,
    pos: {
      sales: posRows.length,
      revenuePkr: posRows.reduce((sum, sale) => sum + sale.total, 0),
      last30DaysRevenuePkr: posRows
        .filter((sale) => new Date(sale.createdAt).getTime() >= since)
        .reduce((sum, sale) => sum + sale.total, 0)
    },
    reviews: {
      pending: reviewRows.filter((review) => review.status === 'pending').length,
      approved: reviewRows.filter((review) => review.status === 'approved').length
    },
    bespoke: {
      open: bespokeRows.filter((row) => !['delivered', 'rejected'].includes(row.status)).length,
      total: bespokeRows.length
    },
    tryon: { queued: 0, running: 0, succeeded: 0, failed: 0 },
    ...(financeAllowed
      ? {
          finance: {
            salesPkr: financeSales30,
            purchasesPkr: purchases30,
            expensesPkr: expenses30,
            netPkr: financeSales30 - purchases30 - expenses30
          }
        }
      : {}),
    series,
    orderStatus,
    staff: users.docs.filter((item) => roleOf(item.data().role) !== 'customer').length,
    activityCount: audit.docs.length,
    bestSellers: [...sellerMap.values()].sort((a, b) => b.qty - a.qty).slice(0, 5),
    recentOrders: [...orderRows]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 5)
      .map((order) => ({
        id: order.id,
        order_number: order.orderNumber,
        customer_name: order.customer.name,
        total_pkr: order.totals.totalPkr,
        status: order.status,
        created_at: order.createdAt
      })),
    recentAudit: audit.docs
      .map((item) => ({ id: item.id, data: item.data() }))
      .sort((a, b) => iso(b.data.createdAt).localeCompare(iso(a.data.createdAt)))
      .slice(0, 6)
      .map((entry) => ({
        id: entry.id,
        actor_email: strOrNull(entry.data.actorEmail),
        action: str(entry.data.action),
        entity: str(entry.data.entity),
        entity_id: strOrNull(entry.data.entityId),
        created_at: iso(entry.data.createdAt)
      }))
  };
}

// ---------------------------------------------------------------------------
// Finance — purchases and expenses
// ---------------------------------------------------------------------------

const PURCHASE_CATEGORIES = ['leather', 'hardware', 'lining', 'packaging', 'other'] as const;
const EXPENSE_CATEGORIES = ['rent', 'utilities', 'salaries', 'marketing', 'shipping', 'repairs', 'other'] as const;

function monthOf(value: string): string {
  // Date-only ledger values are already local calendar dates; avoid a UTC shift.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.slice(0, 7);
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value.slice(0, 7);
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}`;
}

function lastMonths(month: string, count: number): string[] {
  const [year, mon] = month.split('-').map((part) => Number(part));
  const out: string[] = [];
  for (let index = count - 1; index >= 0; index -= 1) {
    const date = new Date(year, mon - 1 - index, 1);
    out.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

function paidAtDate(raw: unknown): string {
  const text = str(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const parsed = new Date(text);
  if (!text || Number.isNaN(parsed.getTime())) {
    throw new ApiError(400, 'invalid_date', 'Choose the date the money moved.', null);
  }
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
}

function pkrAmount(raw: unknown, label: string): number {
  const value = Math.round(num(raw));
  if (!Number.isFinite(value) || value <= 0) {
    throw new ApiError(400, 'invalid_amount', `Enter the ${label} in PKR (greater than zero).`, null);
  }
  if (value > 100000000) {
    throw new ApiError(400, 'invalid_amount', `That ${label} is larger than this ledger accepts.`, null);
  }
  return value;
}

async function createFinanceEntry(kind: 'purchase' | 'expense', body: Record<string, unknown>) {
  if (!can(await currentRole(), 'finance:write')) {
    throw new ApiError(403, 'forbidden', 'Your role cannot record money movements.', null);
  }
  const fbUser = await requireUser();
  const description = str(body.description).trim();
  if (description.length < 2 || description.length > 200) {
    throw new ApiError(400, 'invalid_description', 'Describe what was bought or paid for (2–200 characters).', null);
  }
  const allowed: readonly string[] = kind === 'purchase' ? PURCHASE_CATEGORIES : EXPENSE_CATEGORIES;
  const rawCategory = str(body.category);
  const entry = {
    kind,
    category: allowed.includes(rawCategory) ? rawCategory : 'other',
    supplier: strOrNull(body.supplier)?.slice(0, 120) ?? null,
    description,
    amountPkr: pkrAmount(body.amountPkr, kind === 'purchase' ? 'purchase amount' : 'expense amount'),
    paidAt: paidAtDate(body.paidAt),
    reference: strOrNull(body.reference)?.slice(0, 80) ?? null,
    note: strOrNull(body.note)?.slice(0, 500) ?? null,
    createdAt: nowIso(),
    recordedByEmail: fbUser.email ?? null,
    recordedByUid: fbUser.uid
  };
  const ref = await addDoc(collection(db, kind === 'purchase' ? 'purchases' : 'expenses'), {
    ...entry,
    _ts: serverTimestamp()
  });
  await audit(kind === 'purchase' ? 'finance.purchase' : 'finance.expense', kind, ref.id, {
    description: entry.description,
    amountPkr: entry.amountPkr,
    category: entry.category,
    paidAt: entry.paidAt
  });
  return { entry: { id: ref.id, ...entry } };
}

async function financeSummary(url: URL) {
  if (!can(await currentRole(), 'finance:read')) {
    throw new ApiError(403, 'forbidden', 'Your role cannot read the finance ledger.', null);
  }
  const requested = url.searchParams.get('month') ?? '';
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(requested) ? requested : monthOf(nowIso());

  const [salesSnap, ordersSnap, purchasesSnap, expensesSnap] = await Promise.all([
    getDocs(collection(db, 'pos_sales')),
    getDocs(collection(db, 'orders')),
    getDocs(collection(db, 'purchases')),
    getDocs(collection(db, 'expenses'))
  ]);

  const counterSales = salesSnap.docs.map((item) => {
    const data = item.data();
    const totals = (data.totals ?? {}) as Record<string, unknown>;
    return {
      id: item.id,
      saleNumber: str(data.saleNumber),
      createdAt: iso(data.createdAt),
      totalPkr: num(totals.totalPkr),
      paymentMethod: str(data.paymentMethod, 'cash'),
      cashierEmail: strOrNull(data.cashierEmail),
      items: ((data.items ?? []) as Record<string, unknown>[]).map((line) => ({
        name: str(line.name),
        quantity: num(line.quantity),
        lineTotalPkr: num(line.lineTotalPkr)
      }))
    };
  });

  const paidOrders = ordersSnap.docs
    .map((item) => orderFrom(item.id, item.data()))
    .filter((order) => order.payment.status === 'paid')
    .map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      customerName: order.customer.name,
      createdAt: order.createdAt,
      totalPkr: order.totals.totalPkr
    }));

  const purchases = purchasesSnap.docs.map((item) => {
    const data = item.data();
    return {
      id: item.id,
      kind: 'purchase' as const,
      category: str(data.category, 'other'),
      supplier: strOrNull(data.supplier),
      description: str(data.description),
      amountPkr: num(data.amountPkr),
      paidAt: iso(data.paidAt),
      reference: strOrNull(data.reference),
      note: strOrNull(data.note),
      createdAt: iso(data.createdAt),
      recordedByEmail: strOrNull(data.recordedByEmail)
    };
  });

  const expenses = expensesSnap.docs.map((item) => {
    const data = item.data();
    return {
      id: item.id,
      kind: 'expense' as const,
      category: str(data.category, 'other'),
      supplier: strOrNull(data.supplier),
      description: str(data.description),
      amountPkr: num(data.amountPkr),
      paidAt: iso(data.paidAt),
      reference: strOrNull(data.reference),
      note: strOrNull(data.note),
      createdAt: iso(data.createdAt),
      recordedByEmail: strOrNull(data.recordedByEmail)
    };
  });

  const sum = (rows: { amountPkr: number }[]) => rows.reduce((total, row) => total + row.amountPkr, 0);
  const sumSales = (rows: { totalPkr: number }[]) => rows.reduce((total, row) => total + row.totalPkr, 0);

  const counterMonth = counterSales.filter((sale) => monthOf(sale.createdAt) === month);
  const ordersMonth = paidOrders.filter((order) => monthOf(order.createdAt) === month);
  const purchasesMonth = purchases.filter((row) => monthOf(row.paidAt) === month);
  const expensesMonth = expenses.filter((row) => monthOf(row.paidAt) === month);

  const counterPkr = sumSales(counterMonth);
  const onlinePkr = sumSales(ordersMonth);
  const purchasesPkr = sum(purchasesMonth);
  const expensesPkr = sum(expensesMonth);
  const salesPkr = counterPkr + onlinePkr;

  const series = lastMonths(month, 6).map((key) => {
    const monthSales =
      sumSales(counterSales.filter((sale) => monthOf(sale.createdAt) === key)) +
      sumSales(paidOrders.filter((order) => monthOf(order.createdAt) === key));
    const monthPurchases = sum(purchases.filter((row) => monthOf(row.paidAt) === key));
    const monthExpenses = sum(expenses.filter((row) => monthOf(row.paidAt) === key));
    return {
      month: key,
      salesPkr: monthSales,
      purchasesPkr: monthPurchases,
      expensesPkr: monthExpenses,
      netPkr: monthSales - monthPurchases - monthExpenses
    };
  });

  const newestFirst = (a: string, b: string) => b.localeCompare(a);

  return {
    month,
    totals: {
      salesPkr,
      counterPkr,
      onlinePkr,
      purchasesPkr,
      expensesPkr,
      netPkr: salesPkr - purchasesPkr - expensesPkr,
      tickets: counterMonth.length,
      paidOrders: ordersMonth.length
    },
    series,
    purchases: [...purchasesMonth].sort((a, b) => newestFirst(a.paidAt, b.paidAt) || newestFirst(a.createdAt, b.createdAt)),
    expenses: [...expensesMonth].sort((a, b) => newestFirst(a.paidAt, b.paidAt) || newestFirst(a.createdAt, b.createdAt)),
    counterSales: [...counterMonth].sort((a, b) => newestFirst(a.createdAt, b.createdAt)),
    paidOrders: [...ordersMonth].sort((a, b) => newestFirst(a.createdAt, b.createdAt))
  };
}

async function adminOrders(url: URL) {
  const status = url.searchParams.get('status');
  const term = (url.searchParams.get('q') ?? '').trim().toLowerCase();
  const snapshot = await getDocs(collection(db, 'orders'));
  let orders = snapshot.docs.map((item) => orderFrom(item.id, item.data()));
  if (status && status !== 'all') orders = orders.filter((order) => order.status === status);
  if (term) {
    orders = orders.filter((order) =>
      [order.orderNumber, order.customer.name, order.customer.phone].join(' ').toLowerCase().includes(term)
    );
  }
  orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    items: orders.map((order) => ({
      id: order.id,
      order_number: order.orderNumber,
      customer_name: order.customer.name,
      customer_phone: order.customer.phone,
      total_pkr: order.totals.totalPkr,
      status: order.status,
      payment_status: order.payment.status,
      payment_method: order.payment.method,
      created_at: order.createdAt,
      item_count: order.items.reduce((sum, item) => sum + item.quantity, 0)
    }))
  };
}

// Online orders are validated at checkout but cannot safely write stock from
// an unauthenticated session. Stock is therefore deducted the moment staff
// confirm the order, in the same transaction as the status change, so POS and
// confirmed online orders draw from one ledger.
async function changeOrderStatus(id: string, body: Record<string, unknown>) {
  const status = assertEnum(str(body.status), ORDER_STATUSES, 'That order status');
  const note = strOrNull(body.note);
  const at = nowIso();
  const fbUser = firebaseAuth.currentUser;
  const orderRef = doc(db, 'orders', id);

  const result = await runTransaction(db, async (tx) => {
    const snapshot = await tx.get(orderRef);
    if (!snapshot.exists()) throw new ApiError(404, 'not_found', 'That order could not be found.', null);
    const stored = (snapshot.data() ?? {}) as DocumentData;
    const existing = orderFrom(snapshot.id, stored);
    const wasDeducted = stored.stockDeducted === true;
    const direction: 'out' | 'in' | null =
      status === 'confirmed' && !wasDeducted
        ? 'out'
        : status === 'cancelled' && wasDeducted
          ? 'in'
          : null;
    const timeline = [...existing.timeline, { status, note, at }];

    const productWrites = new Map<string, {
      ref: DocumentReference;
      data: { variants: AdminVariant[]; stock: AdminProduct['stock']; updatedAt: string };
    }>();
    const movements: Record<string, unknown>[] = [];

    if (direction) {
      const refs = existing.items.map((item) => doc(db, 'products', item.id.split(':')[0]));
      const snapshots: DocumentSnapshot[] = [];
      for (const productRef of refs) snapshots.push(await tx.get(productRef));

      snapshots.forEach((productSnapshot, index) => {
        const item = existing.items[index];
        const quantity = item.quantity;
        const rawVariant = item.id.split(':')[1];
        const variantId = rawVariant && rawVariant !== 'default' ? rawVariant : null;
        if (!productSnapshot.exists()) {
          if (direction === 'out') {
            throw new ApiError(
              409,
              'missing_product',
              `${item.name} is no longer in the catalogue. Restore the piece before confirming.`,
              null
            );
          }
          return;
        }
        const product = productFromDoc(productSnapshot.id, (productSnapshot.data() ?? {}) as DocumentData);
        const pendingWrite = productWrites.get(product.id);
        const currentStock = pendingWrite?.data.stock ?? product.stock;
        const variants = pendingWrite?.data.variants ?? product.variants ?? [];
        const variant = variantId ? variants.find((row) => row.id === variantId) ?? null : null;

        if (direction === 'out') {
          if (!product.stock.isPublic && !variant) return;
          if (variantId && variants.length > 0 && !variant) {
            throw new ApiError(409, 'variant_missing', `That size of ${product.title} is no longer offered.`, null);
          }
          if (variant && variant.stockQuantity < quantity) {
            throw new ApiError(
              409,
              'out_of_stock',
              `Only ${variant.stockQuantity} left of ${product.title} in that size.`,
              null
            );
          }
          if (!variant && currentStock.quantity < quantity) {
            throw new ApiError(409, 'out_of_stock', `Only ${currentStock.quantity} left of ${product.title}.`, null);
          }
        } else if (!product.stock.isPublic && !variant) {
          return;
        }

        const delta = direction === 'out' ? -quantity : quantity;
        const nextVariants = variant
          ? variants.map((row) => {
              if (row.id !== variant.id) return row;
              const next = row.stockQuantity + delta;
              const nextVariantStatus: StockStatus =
                next <= 0 ? 'out_of_stock' : next <= 5 ? 'low_stock' : 'in_stock';
              return { ...row, stockQuantity: next, stockStatus: nextVariantStatus };
            })
          : variants;
        const nextQuantity = currentStock.quantity + delta;
        const nextStatus: StockStatus =
          nextQuantity <= 0 ? 'out_of_stock' : nextQuantity <= 5 ? 'low_stock' : 'in_stock';

        productWrites.set(product.id, {
          ref: refs[index],
          data: {
            variants: nextVariants,
            stock: {
              ...currentStock,
              quantity: nextQuantity,
              status: nextStatus,
              label: stockLabel(nextStatus)
            },
            updatedAt: at
          }
        });
        movements.push({
          productId: product.id,
          variantId: variant?.id ?? null,
          delta,
          reason: direction === 'out' ? 'order_confirmed' : 'order_cancelled',
          note: existing.orderNumber,
          size: variant?.size ?? null,
          colour: variant?.colour ?? product.colour,
          actorEmail: fbUser?.email ?? null,
          createdAt: at,
          _ts: serverTimestamp()
        });
      });
    }

    tx.update(orderRef, {
      status,
      timeline,
      updatedAt: at,
      _ts: serverTimestamp(),
      ...(direction === 'out' ? { stockDeducted: true, stockDeductedAt: at } : {}),
      ...(direction === 'in' ? { stockDeducted: false, stockReturnedAt: at } : {})
    });
    const trackId = str(stored.trackingId);
    if (trackId) {
      tx.update(doc(db, 'order_tracking', trackId), { status, timeline, updatedAt: at });
    }
    for (const write of productWrites.values()) tx.update(write.ref, write.data);
    for (const movement of movements) {
      tx.set(doc(collection(db, 'inventory_movements')), movement);
    }

    return {
      previous: existing.status,
      deducted: direction === 'out',
      restocked: direction === 'in',
      order: orderFrom(id, {
        ...stored,
        status,
        timeline,
        updatedAt: at,
        ...(direction === 'out' ? { stockDeducted: true } : {})
      })
    };
  });

  await audit('order.status_changed', 'order', id, {
    from: result.previous,
    to: status,
    note,
    stockDeducted: result.deducted || undefined,
    stockReturned: result.restocked || undefined
  });
  return { order: result.order };
}

async function adminBespoke(url: URL) {
  const status = url.searchParams.get('status');
  const snapshot = await getDocs(collection(db, 'bespoke_orders'));
  let items = snapshot.docs.map((item) => bespokeFrom(item.id, item.data()));
  if (status && status !== 'all') items = items.filter((item) => item.status === status);
  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { items };
}

async function patchBespoke(id: string, body: Record<string, unknown>) {
  const status = assertEnum(str(body.status), BESPOKE_STATUSES, 'That bespoke status');
  const snapshot = await getDoc(doc(db, 'bespoke_orders', id));
  if (!snapshot.exists()) throw new ApiError(404, 'not_found', 'That bespoke request could not be found.', null);
  const quotePkr = numOrNull(body.quotePkr);
  const quoteNotes = strOrNull(body.quoteNotes);
  const adminNotes = strOrNull(body.adminNotes);
  const at = nowIso();
  await updateDoc(doc(db, 'bespoke_orders', id), {
    status,
    quotePkr,
    quoteNotes,
    adminNotes,
    updatedAt: at,
    _ts: serverTimestamp()
  });
  const trackId = str(snapshot.data().trackingId);
  if (trackId) {
    await updateDoc(doc(db, 'bespoke_tracking', trackId), {
      status,
      quotePkr,
      quoteNotes,
      atelierNote: adminNotes,
      updatedAt: at
    });
  }
  await audit('bespoke.updated', 'bespoke', id, { status, quotePkr });
  return { request: bespokeFrom(id, { ...snapshot.data(), status, quotePkr, quoteNotes, adminNotes, updatedAt: at }) };
}

function postFrom(id: string, data: DocumentData): Post {
  return {
    id,
    slug: str(data.slug, id),
    title: str(data.title),
    body: str(data.body),
    image_url: strOrNull(data.imageUrl),
    imageUrl: strOrNull(data.imageUrl),
    kind: data.kind === 'announcement' || data.kind === 'promotion' ? data.kind : 'post',
    status: str(data.status, 'draft'),
    pinned: flag(data.pinned),
    starts_at: strOrNull(data.startsAt),
    ends_at: strOrNull(data.endsAt),
    startsAt: strOrNull(data.startsAt),
    endsAt: strOrNull(data.endsAt),
    created_at: iso(data.createdAt),
    createdAt: iso(data.createdAt)
  };
}

async function adminCustomers() {
  const [usersSnapshot, ordersSnapshot] = await Promise.all([
    getDocs(collection(db, 'users')),
    getDocs(collection(db, 'orders'))
  ]);
  const orders = ordersSnapshot.docs.map((item) => item.data());
  return {
    items: usersSnapshot.docs
      .filter((item) => roleOf(item.data().role) === 'customer')
      .map((item) => {
        const data = item.data();
        const email = str(data.email);
        const matching = orders.filter((order) => {
          const customer = (order.customer ?? {}) as Record<string, unknown>;
          const uid = order.customerUid;
          return uid === item.id || (email && str(customer.email).toLowerCase() === email.toLowerCase());
        });
        return {
          id: item.id,
          email,
          fullName: str(data.fullName, email.split('@')[0] || 'Customer'),
          phone: strOrNull(data.phone),
          createdAt: iso(data.createdAt),
          orderCount: matching.length,
          spendPkr: matching
            .filter((order) => ((order.payment ?? {}) as Record<string, unknown>).status === 'paid')
            .reduce((sum, order) => sum + num(((order.totals ?? {}) as Record<string, unknown>).totalPkr), 0)
        };
      })
  };
}

async function adminUsers() {
  const [usersSnapshot, ordersSnapshot] = await Promise.all([
    getDocs(collection(db, 'users')),
    getDocs(collection(db, 'orders'))
  ]);
  const orders = ordersSnapshot.docs.map((item) => item.data());
  return {
    items: usersSnapshot.docs
      .filter((item) => roleOf(item.data().role) !== 'customer')
      .map((item) => {
        const data = item.data();
        return {
          id: item.id,
          email: str(data.email),
          fullName: str(data.fullName),
          phone: strOrNull(data.phone),
          role: roleOf(data.role),
          status: str(data.status, 'active'),
          createdAt: iso(data.createdAt),
          orderCount: orders.filter((order) => order.customerUid === item.id).length
        };
      })
  };
}

// ---------------------------------------------------------------------------
// Reviews, posts, stock, images
// ---------------------------------------------------------------------------

async function adminReviews(url: URL) {
  const status = url.searchParams.get('status') ?? 'all';
  const snapshot = await getDocs(collection(db, 'reviews'));
  let items = snapshot.docs.map((item) => reviewFrom(item.id, item.data()));
  if (status !== 'all') items = items.filter((review) => review.status === status);
  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { items };
}

async function adminPosts() {
  const snapshot = await getDocs(collection(db, 'posts'));
  const items = snapshot.docs.map((item) => postFrom(item.id, item.data()));
  items.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { items };
}

async function savePost(id: string | null, body: Record<string, unknown>) {
  const title = str(body.title).trim();
  if (!title) throw new ApiError(400, 'invalid_post', 'A post needs a title.', null);
  const at = nowIso();
  const payload = {
    title,
    body: str(body.body),
    kind: body.kind === 'announcement' || body.kind === 'promotion' ? body.kind : 'post',
    status: str(body.status, 'draft'),
    pinned: flag(body.pinned),
    startsAt: strOrNull(body.startsAt),
    endsAt: strOrNull(body.endsAt),
    updatedAt: at,
    _ts: serverTimestamp()
  };
  if (id) {
    await updateDoc(doc(db, 'posts', id), payload);
    await audit('post.updated', 'post', id, { title });
    const snapshot = await getDoc(doc(db, 'posts', id));
    return { post: postFrom(id, snapshot.data() ?? {}) };
  }
  const created = await addDoc(collection(db, 'posts'), {
    ...payload,
    slug: `${slugify(title)}-${randomToken(3).toLowerCase()}`,
    imageUrl: null,
    createdAt: at
  });
  await audit('post.created', 'post', created.id, { title });
  const snapshot = await getDoc(created);
  return { post: postFrom(created.id, snapshot.data() ?? {}) };
}

async function adjustStock(id: string, body: Record<string, unknown>) {
  const delta = Math.trunc(num(body.delta));
  if (!delta) throw new ApiError(400, 'invalid_delta', 'Enter a stock change other than zero.', null);
  const variantId = strOrNull(body.variantId);
  const reason = str(body.reason, 'correction');
  const note = strOrNull(body.note);

  const result = await runTransaction(db, async (tx) => {
    const productRef = doc(db, 'products', id);
    const snapshot = await tx.get(productRef);
    if (!snapshot.exists()) throw new ApiError(404, 'not_found', 'That piece could not be found.', null);
    const product = productFromDoc(snapshot.id, snapshot.data());
    let variants: AdminVariant[] = product.variants ?? [];
    let stockQuantity = product.stock.quantity;
    if (variantId) {
      const variant = (product.variants ?? []).find((row) => row.id === variantId);
      if (!variant) throw new ApiError(404, 'variant_not_found', 'That size could not be found.', null);
      const next = Math.max(0, variant.stockQuantity + delta);
      variants = (product.variants ?? []).map((row) =>
        row.id === variantId
          ? { ...row, stockQuantity: next, stockStatus: next <= 0 ? 'out_of_stock' : next <= 5 ? 'low_stock' : 'in_stock' }
          : row
      );
      stockQuantity = variants.reduce((sum, row) => sum + row.stockQuantity, 0);
    } else {
      stockQuantity = Math.max(0, product.stock.quantity + delta);
    }
    const status: StockStatus =
      stockQuantity <= 0 ? 'out_of_stock' : stockQuantity <= 5 ? 'low_stock' : 'in_stock';
    tx.update(productRef, {
      variants,
      stock: {
        status: product.stock.isPublic ? status : 'availability_to_confirm',
        quantity: stockQuantity,
        label: product.stock.isPublic ? stockLabel(status) : 'Made to order',
        isPublic: product.stock.isPublic
      },
      updatedAt: nowIso()
    });
    return { product, variants };
  });

  const variant = variantId ? (result.variants ?? []).find((row) => row.id === variantId) ?? null : null;
  await addDoc(collection(db, 'inventory_movements'), {
    productId: id,
    variantId,
    delta,
    reason,
    note,
    size: variant?.size ?? null,
    colour: variant?.colour ?? result.product.colour,
    actorEmail: firebaseAuth.currentUser?.email ?? null,
    createdAt: nowIso(),
    _ts: serverTimestamp()
  });
  await audit('stock.adjusted', 'stock', id, { delta, variantId, reason, note });
  return { ok: true };
}

async function movements(id: string) {
  const snapshot = await getDocs(collection(db, 'inventory_movements'));
  return {
    items: snapshot.docs
      .map((item) => ({ id: item.id, data: item.data() }))
      .filter((entry) => entry.data.productId === id)
      .sort((a, b) => iso(b.data.createdAt).localeCompare(iso(a.data.createdAt)))
      .map((entry) => ({
        id: entry.id,
        delta: num(entry.data.delta),
        reason: str(entry.data.reason),
        note: strOrNull(entry.data.note),
        created_at: iso(entry.data.createdAt),
        actor_email: strOrNull(entry.data.actorEmail),
        size: strOrNull(entry.data.size),
        colour: strOrNull(entry.data.colour)
      })) as InventoryMovement[]
  };
}

async function saveVariants(id: string, body: Record<string, unknown>) {
  const rows = Array.isArray(body.variants) ? (body.variants as Record<string, unknown>[]) : [];
  const snapshot = await getDoc(doc(db, 'products', id));
  if (!snapshot.exists()) throw new ApiError(404, 'not_found', 'That piece could not be found.', null);
  const product = productFromDoc(snapshot.id, snapshot.data());
  const variants: AdminVariant[] = rows.map((row, index) => ({
    id: (product.variants ?? [])[index]?.id ?? `variant-${randomToken(4).toLowerCase()}`,
    sku: strOrNull(row.sku) ?? (product.variants ?? [])[index]?.sku ?? null,
    size: strOrNull(row.size),
    colour: strOrNull(row.colour),
    pricePkr: numOrNull(row.pricePkr),
    stockQuantity: Math.max(0, num(row.stockQuantity)),
    stockStatus: stockStatus(row.stockStatus)
  }));
  const quantity = variants.length > 0 ? variants.reduce((sum, row) => sum + row.stockQuantity, 0) : product.stock.quantity;
  const status: StockStatus = quantity <= 0 ? 'out_of_stock' : quantity <= 5 ? 'low_stock' : 'in_stock';
  await updateDoc(doc(db, 'products', id), {
    variants,
    stock: { ...product.stock, quantity, status: product.stock.isPublic ? status : 'availability_to_confirm', label: product.stock.isPublic ? stockLabel(status) : 'Made to order' },
    updatedAt: nowIso()
  });
  await audit('product.variants_updated', 'product', id, { rows: variants.length });
  return { product: productFromDoc(id, { ...snapshot.data(), variants }) };
}

async function uploadImage(id: string, body: FormData, folder: 'product_images' | 'post_images') {
  const file = body.get('image');
  if (!(file instanceof File) || file.size === 0) throw new ApiError(400, 'no_file', 'Choose an image first.', null);
  const path = `${folder}/${id}/${Date.now()}-${safeFileName(file.name || 'image.jpg')}`;
  try {
    const uploaded = await uploadBytes(storageRef(firebaseStorage, path), file, { contentType: file.type || 'image/jpeg' });
    return await getDownloadURL(uploaded.ref);
  } catch (error) {
    console.error('[atelier-data] storage upload failed:', error);
    throw new ApiError(
      503,
      'storage_unavailable',
      'Image upload needs Firebase Storage rules deployed for this project. Send the image on WhatsApp in the meantime.',
      null
    );
  }
}

// ---------------------------------------------------------------------------
// POS
// ---------------------------------------------------------------------------

async function recordPosSale(body: Record<string, unknown>) {
  const fbUser = await requireUser();
  const mayOverridePrice = can(await currentRole(), 'pos:price');
  const lines = (Array.isArray(body.items) ? body.items : []) as Record<string, unknown>[];
  if (lines.length === 0) throw new ApiError(400, 'empty_sale', 'Add at least one piece to the sale.', null);
  if (lines.length > 40) throw new ApiError(400, 'too_many_lines', 'Split this sale into smaller tickets.', null);

  const paymentMethod = ['cash', 'card', 'bank_transfer'].includes(str(body.paymentMethod))
    ? str(body.paymentMethod)
    : 'cash';
  const taxPct = Math.min(30, Math.max(0, num(body.taxPct)));
  const note = strOrNull(body.note);
  const createdAt = nowIso();
  const saleNumber = `POS-${Date.now().toString(36).toUpperCase()}-${randomToken(3)}`;

  const seen = new Set<string>();
  for (const line of lines) {
    const key = `${str(line.productId)}:${strOrNull(line.variantId) ?? 'default'}`;
    if (seen.has(key)) throw new ApiError(400, 'duplicate_line', 'The same size appears twice. Combine the quantities.', null);
    seen.add(key);
  }

  return runTransaction(db, async (tx) => {
    const refs = lines.map((line) => doc(db, 'products', str(line.productId)));
    const snapshots: DocumentSnapshot[] = [];
    for (const productRef of refs) snapshots.push(await tx.get(productRef));

    const saleItems: {
      productId: string;
      name: string;
      sku: string | null;
      variantId: string | null;
      size: string | null;
      colour: string | null;
      quantity: number;
      unitPricePkr: number;
      lineTotalPkr: number;
    }[] = [];
    let subtotal = 0;

    const writes = new Map<string, { ref: typeof refs[number]; data: { variants: AdminVariant[]; stock: AdminProduct['stock']; updatedAt: string } }>();
    const movements: Record<string, unknown>[] = [];
    const priceOverrides: { productId: string; size: string | null; cataloguePkr: number | null; chargedPkr: number }[] = [];

    lines.forEach((line, index) => {
      const snapshot = snapshots[index];
      if (!snapshot.exists()) {
        throw new ApiError(409, 'missing_product', 'One of the pieces is no longer in the catalogue.', null);
      }
      const product = productFromDoc(snapshot.id, (snapshot.data() ?? {}) as DocumentData);
      const quantity = Math.max(1, Math.min(20, Math.floor(num(line.quantity, 1))));
      if (product.status !== 'active') {
        throw new ApiError(409, 'inactive_product', `${product.title} has been archived.`, null);
      }
      if (product.price.status === 'sold') {
        throw new ApiError(409, 'sold', `${product.title} is marked sold and cannot be rung up again.`, null);
      }
      if (product.price.status !== 'fixed' && !mayOverridePrice) {
        throw new ApiError(409, 'not_sellable', `${product.title} is a quoted piece. Only the owner or an admin can set its price at the counter.`, null);
      }
      const pendingWrite = writes.get(product.id);
      const currentStock = pendingWrite?.data.stock ?? product.stock;
      const variants = pendingWrite?.data.variants ?? product.variants ?? [];
      const tracksStock = product.stock.isPublic;
      if (tracksStock && (currentStock.status === 'out_of_stock' || currentStock.status === 'sold')) {
        throw new ApiError(409, 'out_of_stock', `${product.title} is marked out of stock.`, null);
      }

      const variantId = strOrNull(line.variantId);
      let variant: AdminVariant | null = null;
      if (variants.length > 0) {
        if (!variantId) {
          throw new ApiError(409, 'variant_required', `Choose a size for ${product.title}.`, null);
        }
        variant = variants.find((row) => row.id === variantId) ?? null;
        if (!variant) throw new ApiError(409, 'variant_missing', `That size of ${product.title} is no longer offered.`, null);
        if (tracksStock && (variant.stockStatus === 'out_of_stock' || variant.stockStatus === 'sold')) {
          throw new ApiError(409, 'out_of_stock', `That size of ${product.title} is out of stock.`, null);
        }
        if (tracksStock && variant.stockQuantity < quantity) {
          throw new ApiError(409, 'out_of_stock', `Only ${variant.stockQuantity} left of ${product.title} in that size.`, null);
        }
      } else if (tracksStock && currentStock.quantity < quantity) {
        throw new ApiError(409, 'out_of_stock', `Only ${currentStock.quantity} left of ${product.title}.`, null);
      }

      const cataloguePrice = variant?.pricePkr ?? product.price.amountPkr;
      const requestedPrice = numOrNull(line.unitPricePkr);
      let unitPrice: number;
      if (requestedPrice !== null) {
        if (!mayOverridePrice) {
          throw new ApiError(403, 'price_forbidden', 'Only the owner or an admin can change the selling price. Set the price in Catalogue instead.', null);
        }
        if (!Number.isFinite(requestedPrice) || requestedPrice <= 0) {
          throw new ApiError(400, 'invalid_price', `Enter a selling price for ${product.title}.`, null);
        }
        unitPrice = Math.round(requestedPrice);
        if (unitPrice !== cataloguePrice) {
          priceOverrides.push({
            productId: product.id,
            size: variant?.size ?? null,
            cataloguePkr: cataloguePrice,
            chargedPkr: unitPrice
          });
        }
      } else {
        if (cataloguePrice === null) {
          throw new ApiError(409, 'no_price', `${product.title} is priced on request. Enter the agreed price.`, null);
        }
        unitPrice = cataloguePrice;
      }
      const lineTotal = unitPrice * quantity;
      subtotal += lineTotal;

      if (tracksStock) {
        const nextVariants = variant
          ? variants.map((row) => {
              if (row.id !== variantId) return row;
              const next = row.stockQuantity - quantity;
              const nextVariantStatus: StockStatus =
                next <= 0 ? 'out_of_stock' : next <= 5 ? 'low_stock' : 'in_stock';
              return { ...row, stockQuantity: next, stockStatus: nextVariantStatus };
            })
          : variants;
        const nextQuantity = currentStock.quantity - quantity;
        const nextStatus: StockStatus =
          nextQuantity <= 0 ? 'out_of_stock' : nextQuantity <= 5 ? 'low_stock' : 'in_stock';

        writes.set(product.id, {
          ref: refs[index],
          data: {
            variants: nextVariants,
            stock: { ...currentStock, quantity: nextQuantity, status: nextStatus, label: stockLabel(nextStatus) },
            updatedAt: createdAt
          }
        });
        movements.push({
          productId: product.id,
          variantId,
          delta: -quantity,
          reason: 'sale',
          note: `POS ${saleNumber}`,
          size: variant?.size ?? null,
          colour: variant?.colour ?? product.colour,
          actorEmail: fbUser.email ?? null,
          createdAt,
          _ts: serverTimestamp()
        });
      }
      saleItems.push({
        productId: product.id,
        name: product.title,
        sku: variant?.sku ?? product.sku,
        variantId,
        size: variant?.size ?? null,
        colour: variant?.colour ?? product.colour,
        quantity,
        unitPricePkr: unitPrice,
        lineTotalPkr: lineTotal
      });
    });

    const discountPkr = Math.max(0, Math.min(num(body.discountPkr), subtotal));
    const taxPkr = Math.round((subtotal - discountPkr) * taxPct) / 100;
    const totalPkr = subtotal - discountPkr + taxPkr;

    const saleRef = doc(collection(db, 'pos_sales'));
    const sale = {
      saleNumber,
      status: 'completed',
      items: saleItems,
      totals: { subtotalPkr: subtotal, discountPkr, taxPkr, totalPkr },
      paymentMethod,
      cashierEmail: fbUser.email ?? null,
      cashierUid: fbUser.uid,
      note,
      createdAt,
      _ts: serverTimestamp()
    };
    tx.set(saleRef, sale);
    for (const write of writes.values()) tx.update(write.ref, write.data);
    tx.set(doc(collection(db, 'audit_logs')), {
      action: 'pos.sale',
      entity: 'pos_sale',
      entityId: saleRef.id,
      details: { saleNumber, totalPkr, items: saleItems.length, paymentMethod, priceOverrides },
      actorEmail: fbUser.email ?? null,
      actorUid: fbUser.uid,
      ip: null,
      createdAt,
      _ts: serverTimestamp()
    });
    for (const movement of movements) {
      tx.set(doc(collection(db, 'inventory_movements')), movement);
    }

    return { sale: { id: saleRef.id, ...sale, createdAt } };
  });
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

async function route(method: string, url: URL, options: DataRequest): Promise<unknown> {
  const path = url.pathname;

  // ---- Auth --------------------------------------------------------------
  if (path === '/api/auth/me' && method === 'GET') {
    const fbUser = firebaseAuth.currentUser;
    return { user: fbUser ? await currentUserPayload(fbUser) : null };
  }
  if (path === '/api/auth/firebase' && method === 'POST') {
    const fbUser = await requireUser();
    return { user: await currentUserPayload(fbUser) };
  }
  if (path === '/api/auth/register' && method === 'POST') {
    const fbUser = await requireUser();
    const body = (options.body ?? {}) as Record<string, unknown>;
    try {
      await ensureUserDoc(fbUser, str(body.fullName, fbUser.email ?? 'Customer'), strOrNull(body.phone));
    } catch (error) {
      console.warn('[atelier-data] profile document not written during registration:', error);
    }
    return { user: await currentUserPayload(fbUser) };
  }
  if (path === '/api/auth/profile' && method === 'PATCH') {
    const fbUser = await requireUser();
    const body = (options.body ?? {}) as Record<string, unknown>;
    const fullName = str(body.fullName, fbUser.displayName ?? '');
    const existing = await readUserDoc(fbUser.uid);
    const profile = { fullName, phone: strOrNull(body.phone), updatedAt: nowIso(), _ts: serverTimestamp() };
    if (existing) {
      await updateDoc(doc(db, 'users', fbUser.uid), profile);
    } else {
      await setDoc(doc(db, 'users', fbUser.uid), {
        ...profile,
        email: fbUser.email ?? '',
        role: 'customer',
        status: 'active',
        createdAt: nowIso()
      });
    }
    await updateProfile(fbUser, { displayName: fullName }).catch(() => undefined);
    return { user: await currentUserPayload(fbUser) };
  }
  if (path === '/api/auth/logout' && method === 'POST') {
    return {};
  }

  // ---- Storefront --------------------------------------------------------
  if (path === '/api/storefront' && method === 'GET') {
    const products = await loadPublicProducts();
    const categories: Category[] = localCategories();
    return {
      ...DEFAULT_SETTINGS,
      policySummaries: DEFAULT_SETTINGS.policies,
      categories,
      zones: STATIC_ZONES,
      stats: { styles: products.length, collections: new Set(categories.map((c) => c.slug)).size }
    };
  }
  if (path === '/api/products' && method === 'GET') {
    return listProducts(url);
  }
  const productVariants = path.match(/^\/api\/products\/([^/]+)\/variants$/);
  if (productVariants && method === 'GET') {
    const products = await loadPublicProducts();
    const product = products.find((item) => item.slug === decodeURIComponent(productVariants[1]));
    return { items: product ? (await loadAllProducts()).find((item) => item.id === product.id)?.variants ?? [] : [] };
  }
  const productDetail = path.match(/^\/api\/products\/([^/]+)$/);
  if (productDetail && method === 'GET') {
    return productPayload(decodeURIComponent(productDetail[1]));
  }

  // ---- Reviews -----------------------------------------------------------
  if (path === '/api/reviews' && method === 'GET') {
    const snapshot = await getDocs(query(collection(db, 'reviews'), where('status', '==', 'approved')));
    const items = snapshot.docs.map((item) => reviewFrom(item.id, item.data()));
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { items };
  }
  if (path === '/api/reviews' && method === 'POST') {
    const body = (options.body ?? {}) as Record<string, unknown>;
    if (body.consent !== true) throw new ApiError(400, 'consent_required', 'Confirm consent before publishing a review.', null);
    const rating = Number(body.rating);
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      throw new ApiError(400, 'invalid_rating', 'Choose a rating between one and five stars.', null);
    }
    const text = str(body.body).trim();
    if (text.length < 10) throw new ApiError(400, 'invalid_body', 'Write at least a sentence for your review.', null);
    const fbUser = firebaseAuth.currentUser;
    const productId = strOrNull(body.productId);
    let productTitle: string | null = null;
    if (productId) {
      const product = (await loadAllProducts()).find((item) => item.id === productId);
      productTitle = product?.title ?? null;
    }
    const authorName = fbUser
      ? str(body.authorName) || fbUser.displayName || fbUser.email?.split('@')[0] || 'Customer'
      : str(body.authorName, 'Customer');
    const created = await addDoc(collection(db, 'reviews'), {
      productId,
      productTitle,
      authorName,
      rating,
      title: strOrNull(body.title),
      body: text,
      status: 'pending',
      consent: true,
      userId: fbUser?.uid ?? null,
      createdAt: nowIso(),
      _ts: serverTimestamp()
    });
    return { review: reviewFrom(created.id, { rating, title: body.title, body: text, authorName, status: 'pending', productId, productTitle }) };
  }

  // ---- Checkout ----------------------------------------------------------
  if (path === '/api/checkout' && method === 'POST') {
    const idempotency = options.headers?.['idempotency-key'] ?? options.headers?.['Idempotency-Key'];
    if (idempotency && !/^[A-Za-z0-9_-]{8,80}$/.test(idempotency)) {
      throw new ApiError(400, 'invalid_idempotency_key', 'The checkout key was malformed. Reload and try again.', null);
    }
    return checkout(options.body as CheckoutInput, idempotency ?? null);
  }

  // ---- Order tracking ----------------------------------------------------
  if (path === '/api/orders/track' && method === 'GET') {
    const number = url.searchParams.get('number') ?? '';
    const phone = url.searchParams.get('phone') ?? '';
    if (!number.trim() || !phone.trim()) throw new ApiError(400, 'missing_lookup', 'Enter the order number and phone.', null);
    const key = await trackKey(number, phone);
    const snapshot = await getDoc(doc(db, 'order_tracking', key));
    if (!snapshot.exists()) throw new ApiError(404, 'not_found', 'No order matches that number and phone.', null);
    const data = snapshot.data();
    return {
      order: {
        id: str(data.orderId),
        orderNumber: str(data.orderNumber),
        customer: data.customer,
        address: data.address,
        totals: data.totals,
        payment: data.payment,
        status: str(data.status),
        note: strOrNull(data.note),
        createdAt: iso(data.createdAt),
        updatedAt: iso(data.updatedAt),
        items: data.items ?? [],
        timeline: data.timeline ?? []
      } as Order
    };
  }

  // ---- Bespoke -----------------------------------------------------------
  if (path === '/api/bespoke' && method === 'POST') {
    return createBespoke(options.body as FormData);
  }
  if (path === '/api/bespoke/track' && method === 'GET') {
    const reference = url.searchParams.get('reference') ?? '';
    const phone = url.searchParams.get('phone') ?? '';
    if (!reference.trim() || !phone.trim()) throw new ApiError(400, 'missing_lookup', 'Enter the reference and phone.', null);
    const key = await trackKey(reference, phone);
    const snapshot = await getDoc(doc(db, 'bespoke_tracking', key));
    if (!snapshot.exists()) throw new ApiError(404, 'not_found', 'No commission matches that reference and phone.', null);
    const data = snapshot.data();
    return {
      request: {
        id: str(data.requestId),
        reference: str(data.reference),
        productType: str(data.productType),
        status: str(data.status),
        quotePkr: numOrNull(data.quotePkr),
        createdAt: iso(data.createdAt),
        updatedAt: iso(data.updatedAt),
        quoteNotes: strOrNull(data.quoteNotes),
        atelierNote: strOrNull(data.atelierNote)
      }
    };
  }

  // ---- Account -----------------------------------------------------------
  if (path === '/api/account/orders' && method === 'GET') {
    const fbUser = await requireUser();
    const snapshot = await getDocs(query(collection(db, 'orders'), where('customerUid', '==', fbUser.uid)));
    const orders = snapshot.docs.map((item) => orderFrom(item.id, item.data()));
    orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { orders };
  }
  if (path === '/api/account/bespoke' && method === 'GET') {
    const fbUser = await requireUser();
    const snapshot = await getDocs(query(collection(db, 'bespoke_orders'), where('customerUid', '==', fbUser.uid)));
    const requests: BespokeSummary[] = snapshot.docs
      .map((item) => bespokeFrom(item.id, item.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((item) => ({
        id: item.id,
        reference: item.reference,
        productType: item.productType,
        status: item.status,
        quotePkr: item.quotePkr,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt
      }));
    return { requests };
  }
  if (path === '/api/account/wishlist' && method === 'GET') {
    const fbUser = await requireUser();
    const snapshot = await getDoc(doc(db, 'wishlists', fbUser.uid));
    const ids = snapshot.exists() && Array.isArray(snapshot.data().items) ? (snapshot.data().items as string[]) : [];
    const products = await loadPublicProducts();
    return { items: products.filter((product) => ids.includes(product.id)) };
  }
  if (path === '/api/account/wishlist' && method === 'POST') {
    const fbUser = await requireUser();
    const productId = str(((options.body ?? {}) as Record<string, unknown>).productId);
    if (!productId) throw new ApiError(400, 'invalid_product', 'That piece could not be saved.', null);
    await setDoc(doc(db, 'wishlists', fbUser.uid), { items: arrayUnion(productId), updatedAt: nowIso() }, { merge: true });
    return { ok: true };
  }
  const wishlistDelete = path.match(/^\/api\/account\/wishlist\/([^/]+)$/);
  if (wishlistDelete && method === 'DELETE') {
    const fbUser = await requireUser();
    await setDoc(
      doc(db, 'wishlists', fbUser.uid),
      { items: arrayRemove(decodeURIComponent(wishlistDelete[1])), updatedAt: nowIso() },
      { merge: true }
    );
    return { ok: true };
  }

  // ---- Admin: overview ---------------------------------------------------
  if (path === '/api/admin/overview' && method === 'GET') {
    return overview(url);
  }

  // ---- Admin: finance ----------------------------------------------------
  if (path === '/api/admin/finance' && method === 'GET') {
    return financeSummary(url);
  }
  if (path === '/api/admin/purchases' && method === 'POST') {
    return createFinanceEntry('purchase', (options.body ?? {}) as Record<string, unknown>);
  }
  if (path === '/api/admin/expenses' && method === 'POST') {
    return createFinanceEntry('expense', (options.body ?? {}) as Record<string, unknown>);
  }

  // ---- Admin: products ---------------------------------------------------
  if (path === '/api/admin/products' && method === 'GET') {
    return adminProducts(url);
  }
  if (path === '/api/admin/products' && method === 'POST') {
    const body = (options.body ?? {}) as Record<string, unknown>;
    const created = doc(collection(db, 'products'));
    const product = productWrite(created.id, body, null);
    await setDoc(created, product);
    await audit('product.created', 'product', created.id, { title: product.title });
    return { product };
  }
  if (path === '/api/admin/catalogue/import' && method === 'POST') {
    return importCatalogue();
  }
  const productAction = path.match(/^\/api\/admin\/products\/([^/]+)\/(archive|restore)$/);
  if (productAction && method === 'POST') {
    const id = decodeURIComponent(productAction[1]);
    const archive = productAction[2] === 'archive';
    const existing = (await loadAllProducts()).find((item) => item.id === id);
    if (!existing) throw new ApiError(404, 'not_found', 'That piece could not be found.', null);
    const at = nowIso();
    await setDoc(
      doc(db, 'products', id),
      { ...existing, status: archive ? 'archived' : 'active', archivedAt: archive ? at : null, updatedAt: at, _ts: serverTimestamp() },
      { merge: true }
    );
    await audit(archive ? 'product.archived' : 'product.restored', 'product', id, { title: existing.title });
    return { ok: true };
  }
  const productImagePrimary = path.match(/^\/api\/admin\/products\/([^/]+)\/images\/([^/]+)\/primary$/);
  if (productImagePrimary && method === 'POST') {
    const id = decodeURIComponent(productImagePrimary[1]);
    const imageId = decodeURIComponent(productImagePrimary[2]);
    const snapshot = await getDoc(doc(db, 'products', id));
    if (!snapshot.exists()) throw new ApiError(404, 'not_found', 'That piece could not be found.', null);
    const product = productFromDoc(id, snapshot.data());
    const target = product.images.find((image) => image.id === imageId);
    if (!target) throw new ApiError(404, 'not_found', 'That photograph could not be found.', null);
    const images = [target, ...product.images.filter((image) => image.id !== imageId)];
    await updateDoc(doc(db, 'products', id), { images, updatedAt: nowIso() });
    return { ok: true };
  }
  const productImageDelete = path.match(/^\/api\/admin\/products\/([^/]+)\/images\/([^/]+)$/);
  if (productImageDelete && method === 'DELETE') {
    const id = decodeURIComponent(productImageDelete[1]);
    const imageId = decodeURIComponent(productImageDelete[2]);
    const snapshot = await getDoc(doc(db, 'products', id));
    if (!snapshot.exists()) throw new ApiError(404, 'not_found', 'That piece could not be found.', null);
    const product = productFromDoc(id, snapshot.data());
    const images = product.images.filter((image) => image.id !== imageId);
    await updateDoc(doc(db, 'products', id), { images, updatedAt: nowIso() });
    await audit('product.image_removed', 'product', id, { imageId });
    return { ok: true };
  }
  const productImages = path.match(/^\/api\/admin\/products\/([^/]+)\/images$/);
  if (productImages && method === 'POST') {
    const id = decodeURIComponent(productImages[1]);
    const form = options.body as FormData;
    const snapshot = await getDoc(doc(db, 'products', id));
    if (!snapshot.exists()) throw new ApiError(404, 'not_found', 'Save the piece before adding photographs.', null);
    const product = productFromDoc(id, snapshot.data());
    const url = await uploadImage(id, form, 'product_images');
    const image = {
      id: `img-${randomToken(6).toLowerCase()}`,
      url,
      alt: str(form.get('alt'), product.title),
      kind: form.get('kind') === 'illustration' ? 'illustration' : 'photo'
    };
    const images = form.get('primary') === 'true' ? [image, ...product.images] : [...product.images, image];
    await updateDoc(doc(db, 'products', id), { images, updatedAt: nowIso() });
    await audit('product.image_added', 'product', id, { imageId: image.id });
    return { ok: true };
  }
  const productVariantsPut = path.match(/^\/api\/admin\/products\/([^/]+)\/variants$/);
  if (productVariantsPut && method === 'PUT') {
    return saveVariants(decodeURIComponent(productVariantsPut[1]), (options.body ?? {}) as Record<string, unknown>);
  }
  const productStock = path.match(/^\/api\/admin\/products\/([^/]+)\/stock$/);
  if (productStock && method === 'POST') {
    return adjustStock(decodeURIComponent(productStock[1]), (options.body ?? {}) as Record<string, unknown>);
  }
  const productMovements = path.match(/^\/api\/admin\/products\/([^/]+)\/movements$/);
  if (productMovements && method === 'GET') {
    return movements(decodeURIComponent(productMovements[1]));
  }
  const productDetailAdmin = path.match(/^\/api\/admin\/products\/([^/]+)$/);
  if (productDetailAdmin && method === 'GET') {
    const id = decodeURIComponent(productDetailAdmin[1]);
    const products = await loadAllProducts();
    const product = products.find((item) => item.id === id);
    if (!product) throw new ApiError(404, 'not_found', 'That piece could not be found.', null);
    return { product };
  }
  if (productDetailAdmin && method === 'PATCH') {
    const id = decodeURIComponent(productDetailAdmin[1]);
    const products = await loadAllProducts();
    const base = products.find((item) => item.id === id) ?? null;
    if (!base) throw new ApiError(404, 'not_found', 'That piece could not be found.', null);
    const body = (options.body ?? {}) as Record<string, unknown>;
    const product = productWrite(id, body, base);
    await setDoc(doc(db, 'products', id), product, { merge: true });
    await audit('product.updated', 'product', id, { fields: Object.keys(body), title: product.title });
    return { product };
  }
  if (productDetailAdmin && method === 'DELETE') {
    const id = decodeURIComponent(productDetailAdmin[1]);
    const products = await loadAllProducts();
    const product = products.find((item) => item.id === id);
    if (!product) throw new ApiError(404, 'not_found', 'That piece could not be found.', null);
    try {
      const inOrders = await getDocs(query(collection(db, 'orders'), where('productIds', 'array-contains', id)));
      if (!inOrders.empty) {
        throw new ApiError(409, 'in_use', 'That piece appears in order history. Archive it instead of deleting.', null);
      }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      console.warn('[atelier-data] order-history check skipped:', error);
    }
    if (id.startsWith('static-')) {
      // Tombstone bundled styles so they cannot reappear from the fallback list.
      await setDoc(doc(db, 'products', id), {
        ...product,
        status: 'archived',
        archivedAt: nowIso(),
        updatedAt: nowIso(),
        _ts: serverTimestamp()
      });
    } else {
      await deleteDoc(doc(db, 'products', id));
    }
    await audit('product.deleted', 'product', id, { title: product.title });
    return { ok: true };
  }

  // ---- Admin: orders -----------------------------------------------------
  if (path === '/api/admin/orders' && method === 'GET') {
    return adminOrders(url);
  }
  const orderStatus = path.match(/^\/api\/admin\/orders\/([^/]+)\/status$/);
  if (orderStatus && method === 'PATCH') {
    return changeOrderStatus(decodeURIComponent(orderStatus[1]), (options.body ?? {}) as Record<string, unknown>);
  }
  const orderPayment = path.match(/^\/api\/admin\/orders\/([^/]+)\/payment$/);
  if (orderPayment && method === 'PATCH') {
    const id = decodeURIComponent(orderPayment[1]);
    const status = assertEnum(str(((options.body ?? {}) as Record<string, unknown>).status), PAYMENT_STATUSES, 'That payment status');
    const snapshot = await getDoc(doc(db, 'orders', id));
    if (!snapshot.exists()) throw new ApiError(404, 'not_found', 'That order could not be found.', null);
    const payment = { ...((snapshot.data().payment ?? {}) as Record<string, unknown>), status };
    await updateDoc(doc(db, 'orders', id), { payment, updatedAt: nowIso() });
    const trackId = str(snapshot.data().trackingId);
    if (trackId) await updateDoc(doc(db, 'order_tracking', trackId), { paymentStatus: status, payment, updatedAt: nowIso() });
    await audit('order.payment_changed', 'order', id, { status });
    return { ok: true };
  }
  const orderDetail = path.match(/^\/api\/admin\/orders\/([^/]+)$/);
  if (orderDetail && method === 'GET') {
    const id = decodeURIComponent(orderDetail[1]);
    const snapshot = await getDoc(doc(db, 'orders', id));
    if (!snapshot.exists()) throw new ApiError(404, 'not_found', 'That order could not be found.', null);
    return { order: orderFrom(id, snapshot.data()) };
  }

  // ---- Admin: bespoke ----------------------------------------------------
  if (path === '/api/admin/bespoke' && method === 'GET') {
    return adminBespoke(url);
  }
  const bespokePatch = path.match(/^\/api\/admin\/bespoke\/([^/]+)$/);
  if (bespokePatch && method === 'PATCH') {
    return patchBespoke(decodeURIComponent(bespokePatch[1]), (options.body ?? {}) as Record<string, unknown>);
  }

  // ---- Admin: posts ------------------------------------------------------
  if (path === '/api/admin/posts' && method === 'GET') {
    return adminPosts();
  }
  if (path === '/api/admin/posts' && method === 'POST') {
    return savePost(null, (options.body ?? {}) as Record<string, unknown>);
  }
  const postImage = path.match(/^\/api\/admin\/posts\/([^/]+)\/image$/);
  if (postImage && method === 'POST') {
    const id = decodeURIComponent(postImage[1]);
    const url = await uploadImage(id, options.body as FormData, 'post_images');
    await updateDoc(doc(db, 'posts', id), { imageUrl: url, updatedAt: nowIso() });
    return { ok: true };
  }
  const postDetail = path.match(/^\/api\/admin\/posts\/([^/]+)$/);
  if (postDetail && method === 'PATCH') {
    return savePost(decodeURIComponent(postDetail[1]), (options.body ?? {}) as Record<string, unknown>);
  }
  if (postDetail && method === 'DELETE') {
    const id = decodeURIComponent(postDetail[1]);
    await deleteDoc(doc(db, 'posts', id));
    await audit('post.deleted', 'post', id, {});
    return { ok: true };
  }

  // ---- Admin: reviews ----------------------------------------------------
  if (path === '/api/admin/reviews' && method === 'GET') {
    return adminReviews(url);
  }
  const reviewDetail = path.match(/^\/api\/admin\/reviews\/([^/]+)$/);
  if (reviewDetail && method === 'PATCH') {
    const id = decodeURIComponent(reviewDetail[1]);
    const status = str(((options.body ?? {}) as Record<string, unknown>).status, 'pending');
    if (!['pending', 'approved', 'rejected'].includes(status)) {
      throw new ApiError(400, 'invalid_status', 'That review status is not recognised.', null);
    }
    await updateDoc(doc(db, 'reviews', id), { status, moderatedAt: nowIso(), _ts: serverTimestamp() });
    await audit('review.moderated', 'review', id, { status });
    return { ok: true };
  }
  if (reviewDetail && method === 'DELETE') {
    const id = decodeURIComponent(reviewDetail[1]);
    await deleteDoc(doc(db, 'reviews', id));
    await audit('review.deleted', 'review', id, {});
    return { ok: true };
  }

  // ---- Admin: customers, team, audit ------------------------------------
  if (path === '/api/admin/customers' && method === 'GET') {
    return adminCustomers();
  }
  if (path === '/api/admin/users' && method === 'GET') {
    return adminUsers();
  }
  if (path === '/api/admin/users' && method === 'POST') {
    const createStaff = httpsCallable<Record<string, unknown>, unknown>(firebaseFunctions, 'staffCreate');
    try {
      return (await createStaff((options.body ?? {}) as Record<string, unknown>)).data;
    } catch (error) {
      console.error('[atelier-data] staff creation failed:', error);
      throw new ApiError(400, 'staff_create_failed', 'The staff account could not be created. Check the details and your Super Admin access.', null);
    }
  }
  const userPatch = path.match(/^\/api\/admin\/users\/([^/]+)$/);
  if (userPatch && method === 'PATCH') {
    const updateStaff = httpsCallable<Record<string, unknown>, unknown>(firebaseFunctions, 'staffUpdate');
    try {
      return (await updateStaff({ ...(options.body as Record<string, unknown> ?? {}), uid: decodeURIComponent(userPatch[1]) })).data;
    } catch (error) {
      console.error('[atelier-data] staff update failed:', error);
      throw new ApiError(400, 'staff_update_failed', 'The staff account could not be updated. Check the change and your Super Admin access.', null);
    }
  }
  if (path === '/api/admin/audit' && method === 'GET') {
    const limit = Math.min(500, Number(url.searchParams.get('limit')) || 100);
    const entity = url.searchParams.get('entity') ?? '';
    const snapshot = await getDocs(collection(db, 'audit_logs'));
    const items: AuditEntry[] = snapshot.docs
      .map((item) => {
        const data = item.data();
        return {
          id: item.id,
          actorEmail: strOrNull(data.actorEmail),
          action: str(data.action),
          entity: str(data.entity),
          entityId: strOrNull(data.entityId),
          details: (data.details ?? {}) as Record<string, unknown>,
          ip: strOrNull(data.ip),
          createdAt: iso(data.createdAt)
        };
      })
      .filter((entry) => !entity || entry.entity === entity)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
    return { items };
  }

  // ---- POS ---------------------------------------------------------------
  if (path === '/api/pos/sales' && method === 'POST') {
    return recordPosSale((options.body ?? {}) as Record<string, unknown>);
  }

  if (path === '/api/admin/assistant/product-suggestions' && method === 'POST') {
    throw new ApiError(
      503,
      'assistant_unavailable',
      'The photo assistant runs on the atelier service, which is not deployed here. Enter the details by hand.',
      null
    );
  }

  throw new ApiError(
    404,
    'no_handler',
    'This action is not available on the static deployment yet.',
    null
  );
}

async function createBespoke(form: FormData): Promise<{ request: { reference: string; id: string }; message: string }> {
  if (form.get('consent') !== 'true') {
    throw new ApiError(400, 'consent_required', 'Confirm consent so the atelier can contact you.', null);
  }
  const fullName = str(form.get('fullName')).trim();
  const phone = str(form.get('phone')).trim();
  if (!fullName || !phone) throw new ApiError(400, 'invalid_customer', 'Enter your name and phone number.', null);

  const measurements = (() => {
    try {
      const parsed = JSON.parse(str(form.get('measurements'), '{}')) as Record<string, unknown>;
      return Object.fromEntries(
        Object.entries(parsed)
          .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
          .map(([key, value]) => [key, value as number])
      );
    } catch {
      return {};
    }
  })();

  const reference = `BSP-${new Date().getFullYear()}-${randomToken(4)}`;
  const fbUser = firebaseAuth.currentUser;
  let designImageUrl: string | null = null;
  const image = form.get('designImage');
  if (image instanceof File && image.size > 0) {
    if (!fbUser) {
      throw new ApiError(
        401,
        'auth_required',
        'Sign in to attach a reference photograph, or send it to the atelier on WhatsApp with your reference.',
        null
      );
    }
    const path = `bespoke_uploads/${fbUser.uid}/${reference}-${Date.now()}-${safeFileName(image.name || 'reference.jpg')}`;
    try {
      const uploaded = await uploadBytes(storageRef(firebaseStorage, path), image, { contentType: image.type || 'image/jpeg' });
      designImageUrl = await getDownloadURL(uploaded.ref);
    } catch (error) {
      console.error('[atelier-data] bespoke reference upload failed:', error);
      throw new ApiError(
        503,
        'storage_unavailable',
        'The reference photograph could not be stored. Remove it and send it on WhatsApp with your reference, or try again later.',
        null
      );
    }
  }

  const createdAt = nowIso();
  const productType = str(form.get('productType'), 'Leather jacket');
  const trackId = await trackKey(reference, phone);
  const created = await addDoc(collection(db, 'bespoke_orders'), {
    reference,
    status: 'requested',
    fullName,
    phone,
    email: strOrNull(form.get('email')),
    productType,
    size: strOrNull(form.get('size')),
    leather: strOrNull(form.get('leather')),
    colour: strOrNull(form.get('colour')),
    instructions: str(form.get('instructions')),
    budgetNote: strOrNull(form.get('budgetNote')),
    measurements,
    designImageUrl,
    quotePkr: null,
    quoteNotes: null,
    adminNotes: null,
    customerUid: fbUser?.uid ?? null,
    trackingId: trackId,
    createdAt,
    updatedAt: createdAt,
    _ts: serverTimestamp()
  });

  await setDoc(doc(db, 'bespoke_tracking', trackId), {
    requestId: created.id,
    reference,
    phoneHash: trackId,
    status: 'requested',
    productType,
    quotePkr: null,
    quoteNotes: null,
    atelierNote: null,
    createdAt,
    updatedAt: createdAt,
    _ts: serverTimestamp()
  });

  return {
    request: { reference, id: created.id },
    message: 'Your commission request is with the atelier. Keep the reference and phone number to track it.'
  };
}

export async function handleDataApi<T>(path: string, options: DataRequest = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const url = new URL(path, window.location.origin);
  try {
    return (await route(method, url, options)) as T;
  } catch (error) {
    throw toApiError(error, path);
  }
}
