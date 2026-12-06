export type Role =
  | 'customer'
  | 'super_admin'
  | 'admin'
  | 'inventory_manager'
  | 'content_manager'
  | 'order_manager';

export type Permission =
  | 'overview:read'
  | 'catalog:read'
  | 'catalog:write'
  | 'inventory:write'
  | 'orders:read'
  | 'orders:write'
  | 'content:write'
  | 'reviews:moderate'
  | 'bespoke:read'
  | 'bespoke:write'
  | 'settings:write'
  | 'users:manage'
  | 'audit:read'
  | 'tryon:admin'
  | 'pos:price'
  | 'finance:read'
  | 'finance:write';

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  customer: [],
  super_admin: [
    'overview:read',
    'catalog:read',
    'catalog:write',
    'inventory:write',
    'orders:read',
    'orders:write',
    'content:write',
    'reviews:moderate',
    'bespoke:read',
    'bespoke:write',
    'settings:write',
    'users:manage',
    'audit:read',
    'tryon:admin',
    'pos:price',
    'finance:read',
    'finance:write'
  ],
  admin: [
    'overview:read',
    'catalog:read',
    'catalog:write',
    'inventory:write',
    'orders:read',
    'orders:write',
    'content:write',
    'reviews:moderate',
    'bespoke:read',
    'bespoke:write',
    'settings:write',
    'audit:read',
    'tryon:admin',
    'pos:price',
    'finance:read',
    'finance:write'
  ],
  inventory_manager: ['overview:read', 'catalog:read', 'catalog:write', 'inventory:write', 'orders:read'],
  content_manager: ['overview:read', 'catalog:read', 'content:write', 'reviews:moderate'],
  order_manager: ['overview:read', 'catalog:read', 'orders:read', 'orders:write', 'bespoke:read', 'bespoke:write']
};

export const STAFF_ROLES: Role[] = [
  'super_admin',
  'admin',
  'inventory_manager',
  'content_manager',
  'order_manager'
];

// Mirrors the owner-email rule in firestore.rules: this account is always the
// super admin, even before a custom role claim has been provisioned.
export const OWNER_EMAIL = 'owner@legacyleatherhouse.pk';

export function can(role: Role | undefined, permission: Permission): boolean {
  return !!role && ROLE_PERMISSIONS[role].includes(permission);
}

export function isStaff(role: Role | undefined): boolean {
  return !!role && STAFF_ROLES.includes(role);
}

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Super admin',
  admin: 'Admin',
  inventory_manager: 'Inventory manager',
  content_manager: 'Content manager',
  order_manager: 'Order manager',
  customer: 'Customer'
};

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: Role;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  gender: string;
  product_count?: number;
}

export interface ShippingZone {
  id: string;
  name: string;
  region: string;
  rate_pkr: number;
  free_over_pkr: number | null;
  note: string | null;
}

export interface BrandSettings {
  name: string;
  shortName: string;
  tagline: string;
  supporting: string;
  established: number | null;
  logoUrl: string;
  monogramUrl: string;
}

export interface ContactSettings {
  phone: string;
  phoneAlt: string;
  whatsapp: string;
  phoneUae: string;
  whatsappUae: string;
  email: string;
  address: string;
  mapUrl: string;
}

export interface SocialSettings {
  facebook: string;
  instagram: string;
  tiktok: string;
}

export interface CommerceSettings {
  currency: string;
  codEnabled: boolean;
  bankTransferEnabled: boolean;
  bankDetails: string;
  madeToOrderDays: number;
  showEstimates: boolean;
}

export interface PolicySettings {
  shipping: string;
  returns: string;
  privacy: string;
  terms: string;
}

export interface SettingsMap {
  brand: BrandSettings;
  contact: ContactSettings;
  social: SocialSettings;
  commerce: CommerceSettings;
  policies: PolicySettings;
}

export interface Storefront {
  brand: BrandSettings;
  contact: ContactSettings;
  social: SocialSettings;
  commerce: CommerceSettings;
  policySummaries: { shipping: string; returns: string; privacy: string; terms: string };
  categories: Category[];
  zones: ShippingZone[];
  stats: { styles: number; collections: number };
}

export type PriceStatus = 'fixed' | 'quotation_required' | 'sold';
export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock' | 'availability_to_confirm' | 'sold';

export interface ProductImage {
  id?: string | null;
  url: string;
  alt: string;
  kind: 'illustration' | 'photo';
}

export interface PublicProduct {
  id: string;
  sku: string;
  slug: string;
  title: string;
  subtitle: string | null;
  description: string;
  gender: 'men' | 'women' | 'unisex';
  category: { slug: string; name: string } | null;
  leatherType: string | null;
  material: string | null;
  colour: string | null;
  sizes: string[];
  price: {
    amountPkr: number | null;
    listPkr: number | null;
    salePkr: number | null;
    status: PriceStatus;
    label: string;
    isPublic: boolean;
  };
  stock: {
    status: StockStatus;
    quantity: number;
    label: string;
    isPublic: boolean;
  };
  manufacturingDays: number | null;
  tryonEnabled: boolean;
  featured: boolean;
  status: 'active' | 'archived';
  images: ProductImage[];
  details: Record<string, unknown>;
  createdAt: string;
}

export interface AdminProduct extends PublicProduct {
  archivedAt: string | null;
  updatedAt: string;
  categoryId: string | null;
  variants?: AdminVariant[];
  // 'catalogue' = bundled display data with no inventory ledger yet.
  origin: 'inventory' | 'catalogue';
}

export interface AdminVariant {
  id: string;
  sku: string | null;
  size: string | null;
  colour: string | null;
  pricePkr: number | null;
  stockQuantity: number;
  stockStatus: StockStatus;
}

export interface Review {
  id: string;
  productId?: string | null;
  productTitle?: string | null;
  authorName: string;
  rating: number;
  title: string | null;
  body: string;
  status?: string;
  createdAt: string;
}

export interface ReviewSet {
  items: Review[];
  average: number | null;
  count: number;
}

export interface Post {
  id: string;
  slug: string;
  title: string;
  body: string;
  image_url: string | null;
  imageUrl?: string | null;
  kind: 'post' | 'announcement' | 'promotion';
  status?: string;
  pinned: boolean;
  starts_at?: string | null;
  ends_at?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  created_at: string;
  createdAt?: string;
}

export interface OrderItem {
  id: string;
  name: string;
  sku: string | null;
  quantity: number;
  unitPricePkr: number;
  lineTotalPkr: number;
  options: Record<string, string | null>;
}

export interface Order {
  id: string;
  orderNumber: string;
  trackingToken?: string;
  customer: { name: string; phone: string; email: string | null };
  address: Record<string, string>;
  totals: { subtotalPkr: number; shippingPkr: number; discountPkr: number; totalPkr: number };
  payment: { method: string; status: string };
  status: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
  timeline: { status: string; note: string | null; at: string }[];
}

export interface BespokeSummary {
  id: string;
  reference: string;
  productType: string;
  status: string;
  quotePkr: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminBespoke extends BespokeSummary {
  fullName: string;
  phone: string;
  email: string | null;
  size: string | null;
  colour: string | null;
  leather: string | null;
  measurements: Record<string, number>;
  instructions: string;
  designImageUrl: string | null;
  budgetNote: string | null;
  adminNotes: string | null;
  quoteNotes: string | null;
}

export interface TryonConfig {
  available: boolean;
  provider: string;
  reason: string | null;
  retentionHours: number;
  jobsPerHour: number;
  requirements: {
    formats: string[];
    minResolution: string;
    maxSizeMb: number;
    guidance: string[];
  };
}

export interface TryonJob {
  id: string;
  reference: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'expired';
  productId: string | null;
  productTitle: string | null;
  provider: string | null;
  createdAt: string;
  expiresAt: string;
  finishedAt: string | null;
  error: string | null;
  sourceUrl: string | null;
  resultUrl: string | null;
}

export interface Overview {
  orders: {
    total: number;
    open: number;
    orderValuePkr: number;
    paidRevenuePkr: number;
    last30Days: { revenuePkr: number; orders: number };
  };
  catalogue: { active: number; archived: number; awaitingPrice: number; withoutPhotos: number };
  stock: {
    lowStock: { product_id: string; title: string; sku: string; size: string | null; colour: string | null; stock_quantity: number }[];
    outOfStock: number;
  };
  customers: number;
  // Absent when the connected backend does not track counter sales (the
  // legacy Node API has no POS tables); Firestore always returns it.
  pos?: { sales: number; revenuePkr: number; last30DaysRevenuePkr: number };
  reviews: { pending: number; approved: number };
  bespoke: { open: number; total: number };
  tryon: { queued: number; running: number; succeeded: number; failed: number };
  bestSellers: { product_id: string; title: string; qty: number; value: number }[];
  recentOrders: { id: string; order_number: string; customer_name: string; total_pkr: number; status: string; created_at: string }[];
  recentAudit: { id: string; actor_email: string | null; action: string; entity: string; entity_id: string | null; created_at: string }[];
  orderStatus?: Record<string, number>;
  series?: {
    month: string;
    onlinePkr: number;
    counterPkr: number;
    salesPkr: number;
    purchasesPkr: number;
    expensesPkr: number;
    netPkr: number;
  }[];
  staff?: number;
  activityCount?: number;
  // Money in and out over the last 30 days. Counter sales + paid online orders
  // count as sales; purchases are stock spend, not cost of goods.
  finance?: { salesPkr: number; purchasesPkr: number; expensesPkr: number; netPkr: number };
}

export interface FinanceEntry {
  id: string;
  kind: 'purchase' | 'expense';
  category: string;
  supplier: string | null;
  description: string;
  amountPkr: number;
  paidAt: string;
  reference: string | null;
  note: string | null;
  createdAt: string;
  recordedByEmail: string | null;
}

export interface FinanceMonthRow {
  month: string;
  salesPkr: number;
  purchasesPkr: number;
  expensesPkr: number;
  netPkr: number;
}

export interface FinanceCounterSale {
  id: string;
  saleNumber: string;
  createdAt: string;
  totalPkr: number;
  paymentMethod: string;
  cashierEmail: string | null;
  items: { name: string; quantity: number; lineTotalPkr: number }[];
}

export interface FinanceOnlineOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  createdAt: string;
  totalPkr: number;
}

export interface FinanceSummary {
  month: string;
  totals: {
    salesPkr: number;
    counterPkr: number;
    onlinePkr: number;
    purchasesPkr: number;
    expensesPkr: number;
    netPkr: number;
    tickets: number;
    paidOrders: number;
  };
  series: FinanceMonthRow[];
  purchases: FinanceEntry[];
  expenses: FinanceEntry[];
  counterSales: FinanceCounterSale[];
  paidOrders: FinanceOnlineOrder[];
}

export interface AuditEntry {
  id: string;
  actorEmail: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  details: Record<string, unknown>;
  ip: string | null;
  createdAt: string;
}

export interface InventoryMovement {
  id: string;
  delta: number;
  reason: string;
  note: string | null;
  created_at: string;
  actor_email: string | null;
  size: string | null;
  colour: string | null;
}

export interface StockRow {
  product_id: string;
  title: string;
  sku: string;
  size: string | null;
  colour: string | null;
  stock_quantity: number;
}
