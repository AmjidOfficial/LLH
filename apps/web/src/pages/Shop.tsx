import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApi, useDebounced } from '../lib/useApi';
import { useStorefront } from '../context/StorefrontContext';
import type { PublicProduct } from '../lib/types';
import { ProductCard } from '../components/ProductCard';
import { ProductRail } from '../components/ProductRail';
import { CatalogueSkeleton } from '../components/Skeletons';
import { ErrorPanel, PageHead, EmptyState, WhatsAppLink } from '../components/ui';
import { localCategories, queryLocalCatalogue } from '../data/staticCatalogue';

interface ShopProps {
  gender?: 'men' | 'women';
  heading?: string;
  eyebrow?: string;
  lead?: string;
}

export function ShopPage({ gender, heading, eyebrow, lead }: ShopProps) {
  const { storefront } = useStorefront();
  const [params, setParams] = useSearchParams();
  const category = params.get('category') ?? '';
  const urlQuery = params.get('q') ?? '';
  const [query, setQuery] = useState(urlQuery);
  const [sort, setSort] = useState('featured');
  const debouncedQuery = useDebounced(query, 280);

  useEffect(() => {
    setQuery(urlQuery);
  }, [urlQuery]);

  const search = useMemo(() => {
    const usp = new URLSearchParams();
    if (gender) usp.set('gender', gender);
    if (category) usp.set('category', category);
    if (debouncedQuery.trim()) usp.set('q', debouncedQuery.trim());
    if (sort !== 'featured') usp.set('sort', sort);
    usp.set('limit', '48');
    return `/api/products?${usp.toString()}`;
  }, [gender, category, debouncedQuery, sort]);

  const { data, loading, error, reload } = useApi<{ total: number; items: PublicProduct[] }>(search);

  // When the atelier API is unreachable (static hosting), browse the bundled catalogue instead.
  const localItems = useMemo(
    () => queryLocalCatalogue({ gender, category, q: debouncedQuery, sort }),
    [gender, category, debouncedQuery, sort]
  );
  const items = data?.items ?? localItems;
  const total = data?.total ?? localItems.length;

  const categories = (storefront?.categories?.length ? storefront.categories : localCategories(gender)).filter(
    (cat) => !gender || cat.gender === gender || cat.gender === 'unisex'
  );
  const nameCounts = new Map<string, number>();
  for (const cat of categories) nameCounts.set(cat.name, (nameCounts.get(cat.name) ?? 0) + 1);
  const categoryLabel = (cat: (typeof categories)[number]) =>
    (nameCounts.get(cat.name) ?? 0) > 1 && cat.gender !== 'unisex'
      ? `${cat.gender === 'men' ? 'Men’s' : 'Women’s'} ${cat.name}`
      : cat.name;

  const setCategory = (slug: string) => {
    const next = new URLSearchParams(params);
    if (slug) next.set('category', slug);
    else next.delete('category');
    setParams(next, { replace: true });
  };

  const title =
    heading ?? (gender === 'men' ? 'The men’s wardrobe' : gender === 'women' ? 'The women’s wardrobe' : 'The collection');

  return (
    <>
      <PageHead
        eyebrow={eyebrow ?? 'Catalogue 2026'}
        title={title}
        lead={
          lead ??
          'Twelve catalogue styles, each made to order in the Peshawar atelier. Every piece can be commissioned in your measurements.'
        }
        breadcrumb={[{ label: 'Home', to: '/' }, { label: gender === 'men' ? 'Men' : gender === 'women' ? 'Women' : 'Collections' }]}
      />

      <section className="section section--tight">
        <div className="wrap">
          <div className="filter-bar">
            <div className="filter-bar__chips catalogue-ctas" role="group" aria-label="Filter by category">
              <button
                type="button"
                className={`chip chip--plain catalogue-cta ${category === '' ? 'is-on' : ''}`}
                aria-pressed={category === ''}
                onClick={() => setCategory('')}
              >
                All pieces
                <span className="chip__count">{total}</span>
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`chip chip--plain catalogue-cta ${category === cat.slug ? 'is-on' : ''}`}
                  aria-pressed={category === cat.slug}
                  onClick={() => setCategory(cat.slug)}
                >
                  {categoryLabel(cat)}
                  {cat.product_count !== undefined && <span className="chip__count">{cat.product_count}</span>}
                </button>
              ))}
            </div>
            <div className="filter-bar__controls">
              <label className="search-field">
                <span className="sr-only">Search the catalogue</span>
                <input
                  className="input"
                  type="search"
                  placeholder="Search by name or SKU"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <label className="sort-field">
                <span className="sr-only">Sort</span>
                <select className="select" value={sort} onChange={(event) => setSort(event.target.value)}>
                  <option value="featured">Curated order</option>
                  <option value="price_asc">Price, low to high</option>
                  <option value="price_desc">Price, high to low</option>
                </select>
              </label>
            </div>
          </div>

          <div className="between" style={{ marginBlock: '1.4rem' }}>
            <p className="tiny" style={{ margin: 0 }}>
              {loading ? 'Reading the ledger…' : `${total} ${total === 1 ? 'piece' : 'pieces'}`}
            </p>
            <span className="tiny">Catalogue 2026 · Made to order in Peshawar</span>
          </div>

          {error && items.length === 0 && <ErrorPanel message={error} onRetry={reload} />}
          {loading && !data && <CatalogueSkeleton />}

          {!loading && items.length === 0 && (
            <EmptyState
              title="No pieces match that search."
              action={
                <div className="row">
                  <button
                    type="button"
                    className="btn btn--outline"
                    onClick={() => {
                      setQuery('');
                      setCategory('');
                    }}
                  >
                    Reset filter
                  </button>
                  <WhatsAppLink
                    className="btn btn--gold"
                    label="Ask the atelier"
                    message="Assalam-o-Alaikum, I am looking for a leather piece not shown in the catalogue."
                  />
                </div>
              }
            >
              Try a different style, or ask the atelier directly — bespoke commissions are always open.
            </EmptyState>
          )}

          {items.length > 0 && (
            <>
              <h2 className="sr-only">Catalogue pieces</h2>
              <ProductRail
                label="Catalogue pieces, scroll sideways for more"
                resetKey={`${category}|${debouncedQuery}|${sort}|${items.length}`}
              >
                {items.map((product, index) => (
                  <ProductCard key={product.id} product={product} index={index} />
                ))}
              </ProductRail>
            </>
          )}
        </div>
      </section>
    </>
  );
}
