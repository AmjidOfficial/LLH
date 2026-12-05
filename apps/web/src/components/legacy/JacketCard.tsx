import type { CatalogueJacket } from '../../data/catalogue';
import { Icon } from '../Icons';

export function JacketCard({
  jacket,
  index,
  onOpen
}: {
  jacket: CatalogueJacket;
  index: number;
  onOpen: (jacket: CatalogueJacket) => void;
}) {
  return (
    <button
      type="button"
      className="llh-card"
      onClick={() => onOpen(jacket)}
      aria-haspopup="dialog"
      aria-label={`${jacket.title} — ${jacket.tagline}. Open details and inquiry.`}
    >
      <span className="llh-card__media">
        <img src={jacket.image} alt={jacket.alt} loading="lazy" width={350} height={325} />
        <span className="llh-card__no">{String(index + 1).padStart(2, '0')}</span>
        <span className="llh-card__peek" aria-hidden="true">
          View piece
          <Icon name="arrow" size={14} />
        </span>
      </span>
      <span className="llh-card__body">
        <span className="llh-card__title">{jacket.title}</span>
        <span className="llh-card__tagline">{jacket.tagline}</span>
        <span className="llh-card__style">{jacket.style}</span>
      </span>
    </button>
  );
}
