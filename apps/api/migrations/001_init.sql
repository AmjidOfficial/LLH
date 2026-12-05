PRAGMA foreign_keys = ON;

-- ─────────────────────────── Identity ───────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  full_name     TEXT NOT NULL,
  phone         TEXT,
  role          TEXT NOT NULL DEFAULT 'customer'
                CHECK (role IN ('customer','super_admin','admin','inventory_manager','content_manager','order_manager')),
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS users_role_idx ON users(role, status);

CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  user_agent TEXT,
  ip         TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);

-- ─────────────────────────── Catalogue ──────────────────────────
CREATE TABLE IF NOT EXISTS categories (
  id     TEXT PRIMARY KEY,
  slug   TEXT NOT NULL UNIQUE,
  name   TEXT NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('men','women','unisex')),
  sort   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS products (
  id                TEXT PRIMARY KEY,
  sku               TEXT NOT NULL UNIQUE,
  slug              TEXT NOT NULL UNIQUE,
  title             TEXT NOT NULL,
  subtitle          TEXT,
  description       TEXT NOT NULL,
  category_id       TEXT REFERENCES categories(id) ON DELETE SET NULL,
  gender            TEXT NOT NULL CHECK (gender IN ('men','women','unisex')),
  leather_type      TEXT,
  material          TEXT,
  colour            TEXT,
  sizes             TEXT NOT NULL DEFAULT '[]',
  price_pkr         INTEGER CHECK (price_pkr IS NULL OR price_pkr >= 0),
  sale_price_pkr    INTEGER CHECK (sale_price_pkr IS NULL OR sale_price_pkr >= 0),
  price_status      TEXT NOT NULL DEFAULT 'quotation_required'
                    CHECK (price_status IN ('fixed','quotation_required','sold')),
  stock_status      TEXT NOT NULL DEFAULT 'availability_to_confirm'
                    CHECK (stock_status IN ('in_stock','low_stock','out_of_stock','availability_to_confirm','sold')),
  quantity_on_hand  INTEGER NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  manufacturing_days INTEGER CHECK (manufacturing_days IS NULL OR manufacturing_days >= 0),
  tryon_enabled     INTEGER NOT NULL DEFAULT 0 CHECK (tryon_enabled IN (0,1)),
  featured          INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0,1)),
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  image_url         TEXT,
  image_alt         TEXT,
  details           TEXT NOT NULL DEFAULT '{}',
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  archived_at       TEXT
);
CREATE INDEX IF NOT EXISTS products_status_idx ON products(status, gender);
CREATE INDEX IF NOT EXISTS products_featured_idx ON products(featured, status);
CREATE INDEX IF NOT EXISTS products_category_idx ON products(category_id);

CREATE TABLE IF NOT EXISTS product_images (
  id         TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url        TEXT NOT NULL,
  alt        TEXT,
  kind       TEXT NOT NULL DEFAULT 'illustration' CHECK (kind IN ('illustration','photo')),
  sort       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS product_images_product_idx ON product_images(product_id, sort);

CREATE TABLE IF NOT EXISTS product_variants (
  id             TEXT PRIMARY KEY,
  product_id     TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku            TEXT,
  size           TEXT,
  colour         TEXT,
  price_pkr      INTEGER CHECK (price_pkr IS NULL OR price_pkr >= 0),
  stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  stock_status   TEXT NOT NULL DEFAULT 'availability_to_confirm'
                 CHECK (stock_status IN ('in_stock','low_stock','out_of_stock','availability_to_confirm','sold')),
  created_at     TEXT NOT NULL,
  UNIQUE (product_id, size, colour)
);
CREATE INDEX IF NOT EXISTS product_variants_product_idx ON product_variants(product_id);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id         TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variant_id TEXT REFERENCES product_variants(id) ON DELETE SET NULL,
  delta      INTEGER NOT NULL,
  reason     TEXT NOT NULL,
  note       TEXT,
  actor_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS inventory_movements_product_idx ON inventory_movements(product_id, created_at DESC);

-- ─────────────────────────── Commerce ───────────────────────────
CREATE TABLE IF NOT EXISTS shipping_zones (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  region         TEXT NOT NULL,
  rate_pkr       INTEGER NOT NULL DEFAULT 0 CHECK (rate_pkr >= 0),
  free_over_pkr  INTEGER CHECK (free_over_pkr IS NULL OR free_over_pkr >= 0),
  active         INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  sort           INTEGER NOT NULL DEFAULT 0,
  note           TEXT
);

CREATE TABLE IF NOT EXISTS orders (
  id               TEXT PRIMARY KEY,
  order_number     TEXT NOT NULL UNIQUE,
  user_id          TEXT REFERENCES users(id) ON DELETE SET NULL,
  customer_name    TEXT NOT NULL,
  customer_email   TEXT,
  customer_phone   TEXT NOT NULL,
  shipping_address TEXT NOT NULL DEFAULT '{}',
  zone_id          TEXT REFERENCES shipping_zones(id) ON DELETE SET NULL,
  subtotal_pkr     INTEGER NOT NULL DEFAULT 0 CHECK (subtotal_pkr >= 0),
  shipping_pkr     INTEGER NOT NULL DEFAULT 0 CHECK (shipping_pkr >= 0),
  discount_pkr     INTEGER NOT NULL DEFAULT 0 CHECK (discount_pkr >= 0),
  total_pkr        INTEGER NOT NULL DEFAULT 0 CHECK (total_pkr >= 0),
  currency         TEXT NOT NULL DEFAULT 'PKR',
  payment_method   TEXT NOT NULL DEFAULT 'cod' CHECK (payment_method IN ('cod','bank_transfer')),
  payment_status   TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','paid','refunded','failed')),
  status           TEXT NOT NULL DEFAULT 'placed'
                   CHECK (status IN ('placed','confirmed','in_production','quality_check','dispatched','delivered','cancelled')),
  customer_note    TEXT,
  idempotency_key  TEXT UNIQUE,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_user_idx ON orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_status_idx ON orders(status, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_phone_idx ON orders(customer_phone);

CREATE TABLE IF NOT EXISTS order_items (
  id             TEXT PRIMARY KEY,
  order_id       TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id     TEXT REFERENCES products(id) ON DELETE SET NULL,
  variant_id     TEXT REFERENCES product_variants(id) ON DELETE SET NULL,
  product_name   TEXT NOT NULL,
  sku            TEXT,
  quantity       INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_pkr INTEGER NOT NULL CHECK (unit_price_pkr >= 0),
  line_total_pkr INTEGER NOT NULL CHECK (line_total_pkr >= 0),
  options        TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items(order_id);

CREATE TABLE IF NOT EXISTS order_events (
  id         TEXT PRIMARY KEY,
  order_id   TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status     TEXT NOT NULL,
  note       TEXT,
  actor_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS order_events_order_idx ON order_events(order_id, created_at);

CREATE TABLE IF NOT EXISTS wishlists (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, product_id)
);

-- ─────────────────────── Community & content ────────────────────
CREATE TABLE IF NOT EXISTS reviews (
  id            TEXT PRIMARY KEY,
  product_id    TEXT REFERENCES products(id) ON DELETE CASCADE,
  user_id       TEXT REFERENCES users(id) ON DELETE SET NULL,
  author_name   TEXT NOT NULL,
  rating        INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title         TEXT,
  body          TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  moderated_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  moderated_at  TEXT,
  created_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS reviews_status_idx ON reviews(status, created_at DESC);
CREATE INDEX IF NOT EXISTS reviews_product_idx ON reviews(product_id, status);

CREATE TABLE IF NOT EXISTS posts (
  id         TEXT PRIMARY KEY,
  slug       TEXT NOT NULL UNIQUE,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  image_url  TEXT,
  kind       TEXT NOT NULL DEFAULT 'post' CHECK (kind IN ('post','announcement','promotion')),
  status     TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  pinned     INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0,1)),
  starts_at  TEXT,
  ends_at    TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS posts_status_idx ON posts(status, kind, pinned);

-- ─────────────────────── Bespoke & try-on ───────────────────────
CREATE TABLE IF NOT EXISTS bespoke_orders (
  id                 TEXT PRIMARY KEY,
  reference          TEXT NOT NULL UNIQUE,
  user_id            TEXT REFERENCES users(id) ON DELETE SET NULL,
  full_name          TEXT NOT NULL,
  phone              TEXT NOT NULL,
  email              TEXT,
  product_type       TEXT NOT NULL,
  size               TEXT,
  colour             TEXT,
  leather            TEXT,
  measurements       TEXT NOT NULL DEFAULT '{}',
  instructions       TEXT,
  reference_image_key TEXT,
  budget_note        TEXT,
  status             TEXT NOT NULL DEFAULT 'requested'
                     CHECK (status IN ('requested','under_review','quotation','approved','production','quality_check','dispatched','delivered','rejected')),
  admin_notes        TEXT,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS bespoke_status_idx ON bespoke_orders(status, created_at DESC);

CREATE TABLE IF NOT EXISTS tryon_jobs (
  id            TEXT PRIMARY KEY,
  reference     TEXT NOT NULL UNIQUE,
  user_id       TEXT REFERENCES users(id) ON DELETE SET NULL,
  guest_key     TEXT,
  product_id    TEXT REFERENCES products(id) ON DELETE SET NULL,
  source_key    TEXT NOT NULL,
  result_key    TEXT,
  status        TEXT NOT NULL DEFAULT 'queued'
                CHECK (status IN ('queued','running','succeeded','failed','expired')),
  provider      TEXT NOT NULL,
  error_message TEXT,
  attempts      INTEGER NOT NULL DEFAULT 0,
  consent_at    TEXT NOT NULL,
  expires_at    TEXT NOT NULL,
  created_at    TEXT NOT NULL,
  started_at    TEXT,
  finished_at   TEXT
);
CREATE INDEX IF NOT EXISTS tryon_jobs_status_idx ON tryon_jobs(status, created_at);
CREATE INDEX IF NOT EXISTS tryon_jobs_expiry_idx ON tryon_jobs(expires_at);

-- ─────────────────────────── Platform ───────────────────────────
CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket       TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count        INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id          TEXT PRIMARY KEY,
  actor_id    TEXT,
  actor_email TEXT,
  action      TEXT NOT NULL,
  entity      TEXT NOT NULL,
  entity_id   TEXT,
  details     TEXT NOT NULL DEFAULT '{}',
  ip          TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_created_idx ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS audit_entity_idx ON audit_logs(entity, entity_id);
