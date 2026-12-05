import { CATALOGUE, DEFAULT_POLICY_SUMMARIES, type CatalogueJacket } from './catalogue';
import type { Category, PublicProduct, ReviewSet } from '../lib/types';

// Static fallback for deployments where the atelier API is not reachable
// (e.g. Firebase Hosting rewrites /api/* to index.html). Catalogue plates are
// shown as "price on request" — no price, stock or availability is invented.

const styleSlug = (style: string) =>
  style
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

function toProduct(jacket: CatalogueJacket): PublicProduct {
  return {
    id: `static-${jacket.slug}`,
    sku: jacket.slug,
    slug: jacket.slug,
    title: jacket.title,
    subtitle: jacket.tagline,
    description: jacket.notes,
    gender: jacket.gender,
    category: { slug: styleSlug(jacket.style), name: jacket.style },
    leatherType: null,
    material: null,
    colour: null,
    sizes: [],
    price: {
      amountPkr: null,
      listPkr: null,
      salePkr: null,
      status: 'quotation_required',
      label: 'Price on request',
      isPublic: false
    },
    stock: {
      status: 'availability_to_confirm',
      quantity: 0,
      label: 'Made to order',
      isPublic: false
    },
    manufacturingDays: null,
    tryonEnabled: false,
    featured: false,
    status: 'active',
    images: [{ url: jacket.image, alt: jacket.alt, kind: 'photo' }],
    details: {},
    createdAt: ''
  };
}

const PRODUCTS: PublicProduct[] = CATALOGUE.map(toProduct);

export function localCategories(gender?: 'men' | 'women'): Category[] {
  const seen = new Map<string, Category>();
  for (const jacket of CATALOGUE) {
    if (gender && jacket.gender !== gender) continue;
    const slug = styleSlug(jacket.style);
    const key = `${jacket.gender}:${slug}`;
    const existing = seen.get(key);
    if (existing) {
      existing.product_count = (existing.product_count ?? 0) + 1;
    } else {
      seen.set(key, {
        id: `static-${jacket.gender}-${slug}`,
        slug,
        name: jacket.style,
        gender: jacket.gender,
        product_count: 1
      });
    }
  }
  return [...seen.values()];
}

export interface LocalCatalogueQuery {
  gender?: 'men' | 'women';
  category?: string;
  q?: string;
  sort?: string;
}

export function queryLocalCatalogue({ gender, category, q, sort }: LocalCatalogueQuery): PublicProduct[] {
  const term = q?.trim().toLowerCase() ?? '';
  let items = PRODUCTS.filter((product) => {
    if (gender && product.gender !== gender) return false;
    if (category && product.category?.slug !== category) return false;
    if (!term) return true;
    const haystack = [product.title, product.slug, product.category?.name ?? '', product.description]
      .join(' ')
      .toLowerCase();
    return haystack.includes(term);
  });
  if (sort === 'price_asc' || sort === 'price_desc') {
    items = [...items].sort((a, b) => a.title.localeCompare(b.title));
  }
  return items;
}

export interface ProductPayload {
  product: PublicProduct;
  related: PublicProduct[];
  reviews: ReviewSet;
  shippingNote: string;
}

export function localProductPayload(slug: string): ProductPayload | null {
  const product = PRODUCTS.find((item) => item.slug === slug);
  if (!product) return null;
  const sameGender = PRODUCTS.filter(
    (item) => item.slug !== slug && item.gender === product.gender
  );
  const rest = PRODUCTS.filter((item) => item.slug !== slug && item.gender !== product.gender);
  return {
    product,
    related: [...sameGender, ...rest].slice(0, 4),
    reviews: { items: [], average: null, count: 0 },
    shippingNote: DEFAULT_POLICY_SUMMARIES.shipping
  };
}
