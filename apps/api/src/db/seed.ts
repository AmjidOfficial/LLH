import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { env } from '../env.js';
import { all, get, run, transaction } from './index.js';
import { migrate } from './migrate.js';
import { hashPassword, passwordIssues } from '../lib/password.js';
import { newId } from '../lib/ids.js';
import { savePrivate } from '../lib/storage.js';
import { DEFAULT_SETTINGS, setSetting } from '../lib/settings.js';

const SEED_PHOTOS = path.resolve(process.cwd(), 'seed-assets', 'catalogue');

interface SeedProduct {
  sku: string;
  slug: string;
  title: string;
  subtitle: string;
  gender: 'men' | 'women';
  leatherType: string;
  colour: string;
  description: string;
  photo: string;
  cataloguePage: number;
  featured?: boolean;
}

const CATALOGUE: SeedProduct[] = [
  {
    sku: 'LLH-M-001',
    slug: 'classic-biker-jacket',
    title: 'Classic Biker Jacket',
    subtitle: 'Premium Leather',
    gender: 'men',
    leatherType: 'Premium Leather',
    colour: 'Distressed dark brown',
    description:
      'Distressed dark brown leather biker style with quilted shoulders, asymmetric front zip, lapel snaps, chest zip pocket and waist belt.',
    photo: 'men-classic-biker.jpg',
    cataloguePage: 3,
    featured: true
  },
  {
    sku: 'LLH-M-002',
    slug: 'cafe-racer-jacket',
    title: 'Cafe Racer Jacket',
    subtitle: 'Modern Fit',
    gender: 'men',
    leatherType: 'Modern Fit',
    colour: 'Black',
    description:
      'Sleek black cafe racer style with snap-tab collar, quilted shoulder panels, chest zip pocket and gold-tone zippers.',
    photo: 'men-cafe-racer.jpg',
    cataloguePage: 3
  },
  {
    sku: 'LLH-M-003',
    slug: 'bomber-jacket',
    title: 'Bomber Jacket',
    subtitle: 'Timeless Style',
    gender: 'men',
    leatherType: 'Timeless Style',
    colour: 'Rich brown',
    description:
      'Rich brown bomber style with ribbed collar, cuffs and hem, front zip and angled flap pockets.',
    photo: 'men-bomber.jpg',
    cataloguePage: 3
  },
  {
    sku: 'LLH-M-004',
    slug: 'vintage-leather-jacket',
    title: 'Vintage Leather Jacket',
    subtitle: 'Rugged Look',
    gender: 'men',
    leatherType: 'Rugged Look',
    colour: 'Weathered brown',
    description:
      'Weathered brown vintage trucker style with point collar, button front and chest flap pockets.',
    photo: 'men-vintage.jpg',
    cataloguePage: 3
  },
  {
    sku: 'LLH-M-005',
    slug: 'suede-jacket-men',
    title: 'Suede Jacket',
    subtitle: 'Refined Casual',
    gender: 'men',
    leatherType: 'Refined Casual',
    colour: 'Warm tan',
    description:
      'Warm tan suede trucker style with point collar, button placket and chest flap pockets.',
    photo: 'men-suede.jpg',
    cataloguePage: 3
  },
  {
    sku: 'LLH-M-006',
    slug: 'hooded-leather-jacket',
    title: 'Hooded Leather Jacket',
    subtitle: 'Urban Style',
    gender: 'men',
    leatherType: 'Urban Style',
    colour: 'Black',
    description:
      'Black hooded leather style with attached drawstring hood, quilted shoulders, chest zip pocket and ribbed hem and cuffs.',
    photo: 'men-hooded.jpg',
    cataloguePage: 3
  },
  {
    sku: 'LLH-W-001',
    slug: 'womens-biker-jacket',
    title: "Women's Biker Jacket",
    subtitle: 'Bold & Stylish',
    gender: 'women',
    leatherType: 'Bold & Stylish',
    colour: 'Dark brown',
    description:
      'Dark brown women’s biker style with fitted shape, asymmetric zip front and classic lapel detailing.',
    photo: 'women-biker.jpg',
    cataloguePage: 5,
    featured: true
  },
  {
    sku: 'LLH-W-002',
    slug: 'cropped-leather-jacket',
    title: 'Cropped Leather Jacket',
    subtitle: 'Modern Fit',
    gender: 'women',
    leatherType: 'Modern Fit',
    colour: 'Warm brown',
    description:
      'Warm brown cropped jacket style with a clean zip front and pointed collar.',
    photo: 'women-cropped.jpg',
    cataloguePage: 5
  },
  {
    sku: 'LLH-W-003',
    slug: 'classic-leather-jacket-women',
    title: 'Classic Leather Jacket',
    subtitle: 'Timeless Elegance',
    gender: 'women',
    leatherType: 'Timeless Elegance',
    colour: 'Black',
    description: 'Black fitted jacket style with a clean front zip and timeless shape.',
    photo: 'women-classic.jpg',
    cataloguePage: 5
  },
  {
    sku: 'LLH-W-004',
    slug: 'long-leather-coat',
    title: 'Long Leather Coat',
    subtitle: 'Chic & Sophisticated',
    gender: 'women',
    leatherType: 'Chic & Sophisticated',
    colour: 'Deep burgundy-brown',
    description:
      'Deep burgundy-brown long coat style with tailored lapels and a double-breasted front.',
    photo: 'women-long-coat.jpg',
    cataloguePage: 5
  },
  {
    sku: 'LLH-W-005',
    slug: 'belted-leather-jacket',
    title: 'Belted Leather Jacket',
    subtitle: 'Flattering Fit',
    gender: 'women',
    leatherType: 'Flattering Fit',
    colour: 'Brown',
    description:
      'Brown fitted jacket style with a waist belt, buckle and tailored lapels.',
    photo: 'women-belted.jpg',
    cataloguePage: 5
  },
  {
    sku: 'LLH-W-006',
    slug: 'suede-jacket-women',
    title: 'Suede Jacket',
    subtitle: 'Everyday Luxury',
    gender: 'women',
    leatherType: 'Everyday Luxury',
    colour: 'Warm tan',
    description:
      'Warm tan suede jacket style with point collar and classic chest flap pockets.',
    photo: 'women-suede.jpg',
    cataloguePage: 5
  }
];

const CATEGORIES: { slug: string; name: string; gender: 'men' | 'women' | 'unisex'; sort: number }[] = [
  { slug: 'men-jackets', name: 'Jackets', gender: 'men', sort: 1 },
  { slug: 'women-jackets', name: 'Jackets', gender: 'women', sort: 2 },
  { slug: 'leather-bags', name: 'Leather Bags', gender: 'unisex', sort: 3 },
  { slug: 'belts', name: 'Executive Belts', gender: 'unisex', sort: 4 },
  { slug: 'accessories', name: 'Accessories', gender: 'unisex', sort: 5 },
  { slug: 'bespoke', name: 'Bespoke Atelier', gender: 'unisex', sort: 6 }
];

const ZONES = [
  {
    name: 'Atelier collection — Peshawar',
    region: 'Peshawar',
    rate: 0,
    freeOver: null as number | null,
    active: 1,
    note: 'Collect your finished piece from the atelier in Zaryab Colony.'
  },
  {
    name: 'Pakistan — courier delivery',
    region: 'Pakistan',
    rate: 500,
    freeOver: 50000,
    active: 1,
    note: 'Charges and timelines are reconfirmed by the atelier for every order.'
  },
  {
    name: 'International — quotation',
    region: 'International',
    rate: 0,
    freeOver: null,
    active: 0,
    note: 'International delivery is quoted individually. Not offered automatically at checkout.'
  }
];

function upsertCategories(): Map<string, string> {
  const ids = new Map<string, string>();
  for (const category of CATEGORIES) {
    const existing = get<{ id: string }>('SELECT id FROM categories WHERE slug = ?', [category.slug]);
    const id = existing?.id ?? newId();
    if (!existing) {
      run('INSERT INTO categories (id, slug, name, gender, sort) VALUES (?, ?, ?, ?, ?)', [
        id,
        category.slug,
        category.name,
        category.gender,
        category.sort
      ]);
    }
    ids.set(category.slug, id);
  }
  return ids;
}

function installCataloguePhoto(item: SeedProduct): string {
  const file = path.join(SEED_PHOTOS, item.photo);
  if (!fs.existsSync(file)) {
    throw new Error(`Catalogue photograph missing from seed assets: ${item.photo}`);
  }
  return `storage:${savePrivate('products', fs.readFileSync(file), 'jpg')}`;
}

function safeJson(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function photoAlt(item: SeedProduct): string {
  return `${item.title} — studio photograph from the Legacy Leather House catalogue, page ${item.cataloguePage}.`;
}

function photoDetails(item: SeedProduct): Record<string, unknown> {
  return {
    catalogueSource: 'Legacy Leather House catalogue (eight-page edition, since 1998)',
    cataloguePage: item.cataloguePage,
    photograph: true,
    priceNote: 'Price on request — the catalogue does not publish a price for this style.',
    availabilityNote:
      'Physical stock, sizes and made-to-order availability must be confirmed by the atelier before sale.'
  };
}

function seedProducts(categoryIds: Map<string, string>): void {
  const now = new Date().toISOString();
  const menSizes = ['S', 'M', 'L', 'XL', 'XXL'];
  const womenSizes = ['XS', 'S', 'M', 'L', 'XL'];

  for (const item of CATALOGUE) {
    const existing = get<{ id: string; image_url: string | null; details: string }>(
      'SELECT id, image_url, details FROM products WHERE sku = ?',
      [item.sku]
    );

    if (existing) {
      const details = safeJson(existing.details);
      const seededPhoto = details?.photograph === true;
      // Replace placeholder art and any row that predates the catalogue photographs;
      // once a row carries photograph metadata the atelier's own upload is left untouched.
      if (!seededPhoto) {
        const key = installCataloguePhoto(item);
        const alt = photoAlt(item);
        run('UPDATE products SET image_url = ?, image_alt = ?, details = ?, updated_at = ? WHERE id = ?', [
          key,
          alt,
          JSON.stringify({ ...details, ...photoDetails(item) }),
          now,
          existing.id
        ]);
        const replaced = run(
          `UPDATE product_images SET url = ?, alt = ?, kind = 'photo' WHERE product_id = ? AND sort = 0`,
          [key, alt, existing.id]
        );
        if (replaced.changes === 0) {
          run(
            `INSERT INTO product_images (id, product_id, url, alt, kind, sort) VALUES (?, ?, ?, ?, 'photo', 0)`,
            [newId(), existing.id, key, alt]
          );
        }
      }
      continue;
    }

    const id = newId();
    const categoryId = categoryIds.get(item.gender === 'men' ? 'men-jackets' : 'women-jackets') ?? null;
    const key = installCataloguePhoto(item);
    const alt = photoAlt(item);
    run(
      `INSERT INTO products (
        id, sku, slug, title, subtitle, description, category_id, gender, leather_type, material,
        colour, sizes, price_pkr, sale_price_pkr, price_status, stock_status, quantity_on_hand,
        manufacturing_days, tryon_enabled, featured, status, image_url, image_alt, details,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 'quotation_required',
        'availability_to_confirm', 0, ?, 0, ?, 'active', ?, ?, ?, ?, ?)`,
      [
        id,
        item.sku,
        item.slug,
        item.title,
        item.subtitle,
        item.description,
        categoryId,
        item.gender,
        item.leatherType,
        'Genuine leather (grade to be confirmed by the atelier)',
        item.colour,
        JSON.stringify(item.gender === 'men' ? menSizes : womenSizes),
        DEFAULT_SETTINGS.commerce.madeToOrderDays,
        item.featured ? 1 : 0,
        key,
        alt,
        JSON.stringify(photoDetails(item)),
        now,
        now
      ]
    );

    run(
      `INSERT INTO product_images (id, product_id, url, alt, kind, sort) VALUES (?, ?, ?, ?, 'photo', 0)`,
      [newId(), id, key, alt]
    );

    for (const size of item.gender === 'men' ? menSizes : womenSizes) {
      run(
        `INSERT INTO product_variants (id, product_id, sku, size, colour, price_pkr, stock_quantity, stock_status, created_at)
         VALUES (?, ?, ?, ?, ?, NULL, 0, 'availability_to_confirm', ?)`,
        [newId(), id, `${item.sku}-${size}`, size, item.colour, now]
      );
    }
  }
}

function seedZones(): void {
  for (const [index, zone] of ZONES.entries()) {
    const existing = get<{ id: string }>('SELECT id FROM shipping_zones WHERE name = ?', [zone.name]);
    if (existing) continue;
    run(
      `INSERT INTO shipping_zones (id, name, region, rate_pkr, free_over_pkr, active, sort, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [newId(), zone.name, zone.region, zone.rate, zone.freeOver, zone.active, index, zone.note]
    );
  }
}

function seedSettings(): void {
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof typeof DEFAULT_SETTINGS)[]) {
    const existing = get<{ key: string }>('SELECT key FROM settings WHERE key = ?', [key]);
    if (!existing) setSetting(key, DEFAULT_SETTINGS[key]);
  }
}

function seedOwner(): void {
  if (env.NODE_ENV === 'production' && (env.ADMIN_PASSWORD === 'ChangeMe-1998' || passwordIssues(env.ADMIN_PASSWORD).length)) {
    throw new Error(
      'Refusing to seed a production super admin with the default or a weak ADMIN_PASSWORD. Set a strong ADMIN_PASSWORD (10+ characters, letters and numbers) and run the seed again.'
    );
  }
  const email = env.ADMIN_EMAIL.toLowerCase();
  const existing = get<{ id: string }>('SELECT id FROM users WHERE email = ?', [email]);
  if (existing) {
    run("UPDATE users SET role = 'super_admin', status = 'active' WHERE id = ?", [existing.id]);
    return;
  }
  const now = new Date().toISOString();
  run(
    `INSERT INTO users (id, email, password_hash, full_name, phone, role, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'super_admin', 'active', ?, ?)`,
    [newId(), email, hashPassword(env.ADMIN_PASSWORD), env.ADMIN_NAME, DEFAULT_SETTINGS.contact.phone, now, now]
  );
}

export function seed(): void {
  migrate();
  transaction(() => {
    const categoryIds = upsertCategories();
    seedProducts(categoryIds);
    seedZones();
    seedSettings();
    seedOwner();
  });

  const counts = {
    categories: get<{ n: number }>('SELECT COUNT(*) AS n FROM categories')?.n ?? 0,
    products: get<{ n: number }>('SELECT COUNT(*) AS n FROM products')?.n ?? 0,
    variants: get<{ n: number }>('SELECT COUNT(*) AS n FROM product_variants')?.n ?? 0,
    zones: get<{ n: number }>('SELECT COUNT(*) AS n FROM shipping_zones')?.n ?? 0
  };
  console.log('[db] seed complete', counts);
  console.log(`[db] super admin: ${env.ADMIN_EMAIL}`);
  const unverified = all<{ n: number }>(
    "SELECT COUNT(*) AS n FROM products WHERE price_status = 'quotation_required'"
  )[0]?.n;
  console.log(`[db] ${unverified} catalogue styles awaiting verified price and stock (as intended)`);
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  seed();
  process.exit(0);
}
