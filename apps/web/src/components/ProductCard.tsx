import { Link } from 'react-router-dom';
import type { PublicProduct } from '../lib/types';
import { pkr } from '../lib/format';

function stockTone(status: string): string {
  if (status === 'in_stock') return 'ok';
  if (status === 'low_stock') return 'warn';
  if (status === 'out_of_stock' || status === 'sold') return 'danger';
  return 'plain';
}

export function ProductCard({ product, index }: { product: PublicProduct; index?: number }) {
  const image = product.images[0];
  const alternate = product.images[1];
  const plateNo = index !== undefined ? String(index + 1).padStart(2, '0') : null;
  const isIllustration = product.details?.illustration === true;

  return (
    <article className="product-card">
      <Link to={`/product/${product.slug}`} className="plate" aria-label={`View ${product.title}`}>
        <div className="plate__media">
          {image ? (
            <img src={image.url} alt={image.alt} loading="lazy" />
          ) : (
            <span className="plate__empty">Photograph pending</span>
          )}
          {alternate && (
            <img
              src={alternate.url}
              alt=""
              aria-hidden="true"
              loading="lazy"
              className="plate__img--alt"
            />
          )}
        </div>
        {plateNo && <span className="plate__no">N° {plateNo}</span>}
        {isIllustration && <span className="plate__flag">Catalogue style</span>}
      </Link>
      <div className="product-card__body">
        <span className="product-card__kicker">
          {product.gender === 'men' ? 'Men' : product.gender === 'women' ? 'Women' : 'Unisex'}
          {product.category ? ` · ${product.category.name}` : ''}
        </span>
        <h3>
          <Link to={`/product/${product.slug}`}>{product.title}</Link>
        </h3>
        {product.subtitle && <p className="product-card__sub">{product.subtitle}</p>}
        <div className="product-card__foot">
          {product.price.isPublic ? (
            <span className="price">{pkr(product.price.amountPkr)}</span>
          ) : (
            <span className="price price--muted">{product.price.label}</span>
          )}
          <span className={`chip chip--${stockTone(product.stock.status)}`}>{product.stock.label}</span>
        </div>
        <div className="product-card__actions">
          <Link to={`/product/${product.slug}`} className="product-card__action">
            View details
          </Link>
        </div>
      </div>
    </article>
  );
}
