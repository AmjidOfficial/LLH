export function CatalogueSkeleton({ label = 'Loading the catalogue' }: { label?: string }) {
  return (
    <div className="skeleton-rail" role="status" aria-live="polite" aria-label={label}>
      {Array.from({ length: 4 }, (_, index) => (
        <div className="skeleton-card" key={index} aria-hidden="true">
          <div className="skeleton-card__plate shimmer" />
          <div className="skeleton-card__body">
            <span className="skeleton-line skeleton-line--kicker shimmer" />
            <span className="skeleton-line skeleton-line--title shimmer" />
            <span className="skeleton-line skeleton-line--short shimmer" />
            <div className="skeleton-card__foot">
              <span className="skeleton-line skeleton-line--price shimmer" />
              <span className="skeleton-line skeleton-line--chip shimmer" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}