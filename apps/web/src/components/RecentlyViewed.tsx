import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { readRecentlyViewed, type RecentItem } from '../lib/recentlyViewed';
import { Icon } from './Icons';

export function RecentlyViewed({ currentSlug }: { currentSlug?: string }) {
  const [items, setItems] = useState<RecentItem[]>([]);

  useEffect(() => {
    setItems(readRecentlyViewed().filter((item) => item.slug !== currentSlug));
  }, [currentSlug]);

  if (items.length === 0) return null;

  return (
    <section className="section section--tight" aria-labelledby="recent-title">
      <div className="wrap">
        <div className="between" style={{ marginBottom: '1.1rem' }}>
          <h2 id="recent-title" style={{ fontSize: 'var(--fs-xl)' }}>
            Recently viewed
          </h2>
          <Link to="/shop" className="link">
            All styles
            <Icon name="arrow" size={14} />
          </Link>
        </div>
        <div className="recent-row">
          {items.map((item) => (
            <Link key={item.slug} to={`/product/${item.slug}`} className="recent-card">
              {item.image ? (
                <img src={item.image} alt="" loading="lazy" width={92} height={115} />
              ) : (
                <span className="recent-card__empty" aria-hidden="true" />
              )}
              <span className="recent-card__body">
                <small>{item.gender === 'women' ? 'Women' : item.gender === 'men' ? 'Men' : 'Unisex'}</small>
                <strong>{item.title}</strong>
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
