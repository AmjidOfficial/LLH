import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, errorMessage } from '../lib/api';
import { useApi } from '../lib/useApi';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import type { AdminVariant, PublicProduct } from '../lib/types';
import { date, pkr } from '../lib/format';
import { ProductCard } from '../components/ProductCard';
import { ErrorPanel, FieldError, LoadingBlock, Stars, WhatsAppLink } from '../components/ui';
import { Icon } from '../components/Icons';
import { localProductPayload, type ProductPayload } from '../data/staticCatalogue';
import { recordRecentlyViewed } from '../lib/recentlyViewed';
import { RecentlyViewed } from '../components/RecentlyViewed';
import { DEFAULT_DESCRIPTION, JsonLd, SITE_ORIGIN, usePageMeta } from '../components/Seo';

function stockTone(status: string): string {
  if (status === 'in_stock') return 'ok';
  if (status === 'low_stock') return 'warn';
  if (status === 'sold' || status === 'out_of_stock') return 'danger';
  return 'plain';
}

export function ProductPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const cart = useCart();
  const { notify } = useToast();
  const { data, loading, error, reload } = useApi<ProductPayload>(slug ? `/api/products/${slug}` : null);
  // Static hosting: fall back to the bundled catalogue plate when the API is unreachable.
  const fallback = useMemo(() => (slug ? localProductPayload(slug) : null), [slug]);
  const payload = data ?? (error && !loading ? fallback : null);
  const product = payload?.product;

  usePageMeta({
    title: product ? `${product.title} — Legacy Leather House` : 'Jacket details — Legacy Leather House',
    description: product ? product.description.slice(0, 158) : DEFAULT_DESCRIPTION,
    path: `/product/${slug ?? ''}`,
    image: product?.images[0] ? `${SITE_ORIGIN}${product.images[0].url}` : undefined,
    type: 'product'
  });

  const [activeImage, setActiveImage] = useState(0);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [reviewRating, setReviewRating] = useState('5');
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewBody, setReviewBody] = useState('');
  const [reviewName, setReviewName] = useState('');
  const [reviewConsent, setReviewConsent] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSent, setReviewSent] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);

  const purchasable = !!product && product.price.isPublic && product.stock.isPublic;
  const variants = useApi<{ items: AdminVariant[] }>(
    purchasable && slug ? `/api/products/${slug}/variants` : null
  );
  const wishlist = useApi<{ items: PublicProduct[] }>(user ? '/api/account/wishlist' : null, [user?.id]);
  const saved = useMemo(
    () => !!product && !!wishlist.data?.items.some((item) => item.id === product.id),
    [product, wishlist.data]
  );

  useEffect(() => {
    setActiveImage(0);
    setVariantId(null);
    setQuantity(1);
    setReviewSent(false);
    setReviewBody('');
    setReviewTitle('');
  }, [slug]);

  useEffect(() => {
    if (!product) return;
    recordRecentlyViewed({
      slug: product.slug,
      title: product.title,
      gender: product.gender,
      image: product.images[0]?.url ?? null
    });
  }, [product]);

  const variantList = variants.data?.items ?? [];
  const selectedVariant = variantList.find((variant) => variant.id === variantId) ?? null;
  const image = product?.images[activeImage] ?? product?.images[0];

  async function toggleWishlist() {
    if (!product) return;
    if (!user) {
      navigate(`/account?next=${encodeURIComponent(`/product/${product.slug}`)}`);
      return;
    }
    try {
      if (saved) {
        await api(`/api/account/wishlist/${product.id}`, { method: 'DELETE' });
        notify('Removed from your list.');
      } else {
        await api('/api/account/wishlist', { method: 'POST', body: { productId: product.id } });
        notify('Saved to your list.');
      }
      wishlist.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  }

  function addToBag() {
    if (!product) return;
    if (variantList.length > 0 && !selectedVariant) {
      notify('Choose a size before adding to the bag.', 'error');
      return;
    }
    cart.add(product, {
      variantId: selectedVariant?.id ?? undefined,
      size: selectedVariant?.size ?? undefined,
      colour: selectedVariant?.colour ?? product.colour ?? undefined,
      quantity
    });
    notify(`${product.title} added to your bag.`);
  }

  async function submitReview(event: FormEvent) {
    event.preventDefault();
    if (!product) return;
    setReviewError(null);
    if (!reviewConsent) {
      setReviewError('Please confirm consent to publish your review.');
      return;
    }
    setSubmittingReview(true);
    try {
      await api('/api/reviews', {
        method: 'POST',
        body: {
          productId: product.id,
          rating: Number(reviewRating),
          title: reviewTitle || undefined,
          body: reviewBody,
          authorName: user ? undefined : reviewName,
          consent: true
        }
      });
      setReviewSent(true);
      setReviewBody('');
      setReviewTitle('');
    } catch (err) {
      setReviewError(errorMessage(err));
    } finally {
      setSubmittingReview(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="wrap section">
        <h1 className="sr-only">Jacket details</h1>
        <LoadingBlock label="Opening the catalogue plate…" />
      </div>
    );
  }
  if (!product) {
    return (
      <div className="wrap section">
        <h1 className="sr-only">Jacket details</h1>
        <ErrorPanel
          message="That piece could not be found in the catalogue."
          onRetry={reload}
        />
        <div style={{ marginTop: '1.4rem' }}>
          <Link to="/shop" className="link">
            Back to the collection
          </Link>
        </div>
      </div>
    );
  }

  const tryonMessage = `Assalam-o-Alaikum, I am interested in ${product.title} (${product.sku}). Please share the price and availability.`;

  const productJson = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    sku: product.sku,
    description: product.description,
    image: product.images.map((img) => (img.url.startsWith('http') ? img.url : `${SITE_ORIGIN}${img.url}`)),
    url: `${SITE_ORIGIN}/product/${product.slug}`,
    brand: { '@type': 'Brand', name: 'Legacy Leather House' },
    category: product.category?.name,
    material: product.material ?? undefined,
    color: product.colour ?? undefined
  };
  const productBreadcrumbJson = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: 'Collection', item: `${SITE_ORIGIN}/shop` },
      { '@type': 'ListItem', position: 3, name: product.title, item: `${SITE_ORIGIN}/product/${product.slug}` }
    ]
  };

  return (
    <>
      <JsonLd id="product-jsonld" data={productJson} />
      <JsonLd id="breadcrumb-jsonld" data={productBreadcrumbJson} />
      <div className="wrap" style={{ paddingBlock: '1.4rem 0' }}>
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <span>/</span>
          <Link to="/shop">Collection</Link>
          <span>/</span>
          <span>{product.title}</span>
        </nav>
      </div>

      <section className="wrap product-layout">
        <div className="product-gallery">
          <div className="plate product-plate">
            <div className="plate__media">
              {image ? <img src={image.url} alt={image.alt} /> : <span className="plate__empty">Photograph pending</span>}
            </div>
            {product.details?.illustration === true && <span className="plate__flag">Catalogue style</span>}
            <span className="plate__no">{product.sku}</span>
          </div>
          {product.images.length > 1 && (
            <div className="product-thumbs">
              {product.images.map((img, index) => (
                <button
                  key={`${img.url}-${index}`}
                  type="button"
                  className={`product-thumb ${index === activeImage ? 'is-on' : ''}`}
                  onClick={() => setActiveImage(index)}
                  aria-label={`View image ${index + 1}`}
                >
                  <img src={img.url} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="product-info">
          <span className="eyebrow eyebrow--bare">
            {product.gender === 'men' ? 'Men' : product.gender === 'women' ? 'Women' : 'Unisex'}
            {product.category ? ` · ${product.category.name}` : ''}
          </span>
          <h1 className="product-title">{product.title}</h1>
          {product.subtitle && <p className="product-subtitle">{product.subtitle}</p>}

          <div className="product-price">
            {product.price.isPublic ? (
              <span className="price-amount">{pkr(selectedVariant?.pricePkr ?? product.price.amountPkr)}</span>
            ) : (
              <span className="price-request">{product.price.label}</span>
            )}
            <span className={`chip chip--${stockTone(product.stock.status)}`}>{product.stock.label}</span>
          </div>

          {product.details?.illustration === true && (
            <div className="badge-note">
              <Icon name="article" size={16} />
              <span>
                <strong>Illustrated reference</strong>
                <br />
                This plate is a catalogue illustration. A photograph of the actual piece is added once
                the atelier photographs it.
              </span>
            </div>
          )}

          {product.price.isPublic ? (
            <div className="buy-panel">
              {variantList.length > 0 && (
                <div className="field">
                  <span className="label">Size</span>
                  <div className="size-row">
                    {variantList.map((variant) => {
                      const available = variant.stockStatus === 'in_stock' || variant.stockStatus === 'low_stock';
                      return (
                        <button
                          key={variant.id}
                          type="button"
                          className={`size-btn ${variant.id === variantId ? 'is-on' : ''}`}
                          disabled={!available}
                          onClick={() => {
                            setVariantId(variant.id);
                            setQuantity(1);
                          }}
                        >
                          {variant.size ?? 'One size'}
                          {variant.colour ? <small>{variant.colour}</small> : null}
                        </button>
                      );
                    })}
                  </div>
                  {variantList.every((variant) => variant.stockStatus !== 'in_stock' && variant.stockStatus !== 'low_stock') && (
                    <span className="hint">
                      This piece is cut to order. Message the atelier on WhatsApp to arrange your size
                      and delivery.
                    </span>
                  )}
                </div>
              )}
              <div className="row" style={{ alignItems: 'flex-end', gap: '1rem' }}>
                <label className="field" style={{ width: '110px' }}>
                  <span className="label">Quantity</span>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={Math.min(10, selectedVariant?.stockQuantity ?? 10)}
                    value={quantity}
                    onChange={(event) => setQuantity(Math.max(1, Number(event.target.value) || 1))}
                  />
                </label>
                <button type="button" className="btn btn--gold" onClick={addToBag} style={{ flex: 1 }}>
                  <Icon name="bag" size={17} />
                  Add to bag
                </button>
              </div>
              <div className="row">
                <button type="button" className="btn btn--outline" onClick={toggleWishlist}>
                  <Icon name="heart" size={16} />
                  {saved ? 'Saved' : 'Save'}
                </button>
                <WhatsAppLink className="btn btn--ghost" label="Ask a question" message={tryonMessage} />
              </div>
            </div>
          ) : (
            <div className="buy-panel">
              <div className="notice notice--info">
                <Icon name="clock" size={17} />
                <span>
                  This piece is priced on request. Send a message and the atelier replies personally with
                  a written quotation and delivery timing.
                </span>
              </div>
              <WhatsAppLink className="btn btn--gold btn--block" label="Request price on WhatsApp" message={tryonMessage} />
              <div className="row">
                <Link
                  to={`/bespoke?style=${encodeURIComponent(product.title)}`}
                  className="btn btn--outline"
                  style={{ flex: 1 }}
                >
                  Commission in your measurements
                </Link>
                <button type="button" className="btn btn--outline" onClick={toggleWishlist}>
                  <Icon name="heart" size={16} />
                  {saved ? 'Saved' : 'Save'}
                </button>
              </div>
            </div>
          )}

          <p className="product-description">{product.description}</p>

          <dl className="spec-list">
            {product.leatherType && (
              <div>
                <dt>Leather</dt>
                <dd>{product.leatherType}</dd>
              </div>
            )}
            {product.material && (
              <div>
                <dt>Material</dt>
                <dd>{product.material}</dd>
              </div>
            )}
            {product.colour && (
              <div>
                <dt>Colour</dt>
                <dd>{product.colour}</dd>
              </div>
            )}
            {product.sizes.length > 0 && (
              <div>
                <dt>Sizes offered</dt>
                <dd>{product.sizes.join(' · ')}</dd>
              </div>
            )}
            <div>
              <dt>Reference</dt>
              <dd className="mono">{product.sku}</dd>
            </div>
            {product.manufacturingDays ? (
              <div>
                <dt>Making window</dt>
                <dd>{product.manufacturingDays} days after confirmation</dd>
              </div>
            ) : null}
          </dl>

          <div className="accordion">
            <details open>
              <summary>Fit, sizing &amp; commissioning</summary>
              <p>
                Standard sizes are listed above. For a precise fit, the atelier takes measurements in
                centimetres — chest, shoulder, sleeve, waist and length. We do not infer a size from
                height or weight alone. See the{' '}
                <Link to="/size-guide" className="inline-link">
                  size &amp; fit guide
                </Link>
                .
              </p>
            </details>
            <details>
              <summary>Delivery &amp; returns</summary>
              <p>{payload?.shippingNote}</p>
              <p>
                <Link to="/shipping-returns" className="inline-link">
                  Read the full shipping &amp; returns policy
                </Link>
              </p>
            </details>
            <details>
              <summary>Leather care</summary>
              <p>
                Wipe with a soft, dry cloth and keep away from prolonged heat and direct sun. For
                conditioning or repair, ask the atelier — specific care guidance is confirmed with your
                piece rather than assumed.
              </p>
            </details>
          </div>
        </div>
      </section>

      <section className="section section--sand">
        <div className="wrap">
          <div className="reviews-head">
            <div>
              <span className="eyebrow">Verified reviews</span>
              <h2 style={{ fontSize: 'var(--fs-h3)', marginTop: '0.7rem' }}>
                What owners say
              </h2>
              <div className="row" style={{ marginTop: '0.8rem' }}>
                <Stars rating={payload?.reviews.average ?? null} count={payload?.reviews.count ?? 0} />
                <span className="tiny">Only moderated, approved reviews are published.</span>
              </div>
            </div>
          </div>

          <div className="review-grid">
            <div className="review-list">
              {(payload?.reviews.items ?? []).length === 0 && (
                <div className="panel panel--pad">
                  <p className="lead" style={{ margin: 0 }}>
                    No approved reviews for this piece yet. If you own it, you can submit one below —
                    the atelier reads every review before publishing.
                  </p>
                </div>
              )}
              {(payload?.reviews.items ?? []).map((review) => (
                <article key={review.id} className="panel panel--pad review-card">
                  <Stars rating={review.rating} />
                  {review.title && <h3>{review.title}</h3>}
                  <p>{review.body}</p>
                  <span className="tiny">
                    {review.authorName} · {date(review.createdAt)}
                  </span>
                </article>
              ))}
            </div>

            <form className="panel panel--pad stack" onSubmit={submitReview}>
              <span className="eyebrow eyebrow--bare">Write a review</span>
              <div className="field">
                <label htmlFor="review-rating">Rating</label>
                <select
                  id="review-rating"
                  className="select"
                  value={reviewRating}
                  onChange={(event) => setReviewRating(event.target.value)}
                >
                  <option value="5">5 — Exceptional</option>
                  <option value="4">4 — Very good</option>
                  <option value="3">3 — Good</option>
                  <option value="2">2 — Fair</option>
                  <option value="1">1 — Poor</option>
                </select>
              </div>
              {!user && (
                <div className="field">
                  <label htmlFor="review-name">Name to show</label>
                  <input
                    id="review-name"
                    className="input"
                    value={reviewName}
                    onChange={(event) => setReviewName(event.target.value)}
                    placeholder="e.g. Hamza K."
                  />
                </div>
              )}
              <div className="field">
                <label htmlFor="review-title">Headline (optional)</label>
                <input
                  id="review-title"
                  className="input"
                  value={reviewTitle}
                  onChange={(event) => setReviewTitle(event.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="review-body">Your review</label>
                <textarea
                  id="review-body"
                  className="textarea"
                  value={reviewBody}
                  onChange={(event) => setReviewBody(event.target.value)}
                  placeholder="How does the leather and fit feel? At least a sentence."
                  required
                />
              </div>
              <label className="check">
                <input
                  type="checkbox"
                  checked={reviewConsent}
                  onChange={(event) => setReviewConsent(event.target.checked)}
                />
                <span>I agree that this review may be published after moderation.</span>
              </label>
              <FieldError message={reviewError} />
              {reviewSent && (
                <div className="notice notice--ok">
                  Thank you — your review is waiting for atelier moderation and will appear once approved.
                </div>
              )}
              <button type="submit" className="btn btn--ink" disabled={submittingReview}>
                {submittingReview ? 'Sending…' : 'Submit review'}
              </button>
            </form>
          </div>
        </div>
      </section>

      {(payload?.related.length ?? 0) > 0 && (
        <section className="section">
          <div className="wrap">
            <div className="between" style={{ marginBottom: '2rem' }}>
              <h2 style={{ fontSize: 'var(--fs-h3)' }}>More from the house</h2>
              <Link to="/shop" className="link">
                All styles
                <Icon name="arrow" size={14} />
              </Link>
            </div>
            <div className="grid-products">
              {payload?.related.map((related, index) => (
                <ProductCard key={related.id} product={related} index={index} />
              ))}
            </div>
          </div>
        </section>
      )}

      <RecentlyViewed currentSlug={slug} />
    </>
  );
}
