import { Link } from 'react-router-dom';
import { EmptyState } from '../components/ui';

export function NotFoundPage() {
  return (
    <section className="section">
      <div className="wrap" style={{ maxWidth: '720px' }}>
        <h1 className="sr-only">Page not found</h1>
        <EmptyState
          title="That page is not in the catalogue."
          action={
            <div className="row">
              <Link to="/" className="btn btn--gold">
                Return home
              </Link>
              <Link to="/shop" className="btn btn--outline">
                Browse the collection
              </Link>
            </div>
          }
        >
          The link may be old or mistyped. The atelier can help if you were looking for a specific piece.
        </EmptyState>
      </div>
    </section>
  );
}
