import { Link } from 'react-router-dom';
import { useApi } from '../lib/useApi';
import type { PublicProduct } from '../lib/types';
import { PageHead } from '../components/ui';
import { Icon } from '../components/Icons';

const MEASUREMENTS = [
  {
    title: 'Chest',
    body: 'Measure around the fullest part of the chest, keeping the tape level under the arms and flat across the shoulder blades. Breathe normally.'
  },
  {
    title: 'Shoulder',
    body: 'From the edge of one shoulder bone to the other, across the back. Use a jacket that fits you well as a guide if you are unsure.'
  },
  {
    title: 'Sleeve',
    body: 'From the shoulder point, slightly bent at the elbow, down to the wrist bone. For a jacket, add the cuff allowance you prefer.'
  },
  {
    title: 'Waist',
    body: 'Around the natural waist, not over a belt. Keep one finger under the tape so the finished jacket can be worn comfortably.'
  },
  {
    title: 'Length',
    body: 'From the base of the neck down the back to the point you want the hem to sit. For women’s long coats, note the intended length.'
  }
];

export function SizeGuidePage() {
  const products = useApi<{ items: PublicProduct[] }>('/api/products?limit=48');

  return (
    <>
      <PageHead
        eyebrow="Size & fit"
        title={
          <>
            Measure once,
            <br />
            <span className="italic" style={{ color: 'var(--brass-bright)' }}>
              wear for years.
            </span>
          </>
        }
        lead="We do not assign a size from height or weight. Send measurements in centimetres and the atelier will advise on fit before cutting."
        breadcrumb={[{ label: 'Home', to: '/' }, { label: 'Size & fit' }]}
      />

      <section className="section">
        <div className="wrap size-layout">
          <div className="stack" style={{ gap: '1.6rem' }}>
            <div>
              <span className="eyebrow">How to measure</span>
              <h2 style={{ marginTop: '0.7rem', fontSize: 'var(--fs-h3)' }}>
                Five numbers the atelier needs.
              </h2>
              <p className="lead" style={{ marginTop: '0.9rem' }}>
                Wear a fitted shirt, stand relaxed, and use a soft tape. Record everything in
                centimetres and round to the nearest half centimetre. If someone is helping, have the
                tape flat against the body without pulling tight.
              </p>
            </div>
            <ol className="measure-steps">
              {MEASUREMENTS.map((item, index) => (
                <li key={item.title}>
                  <span className="measure-steps__no">{String(index + 1).padStart(2, '0')}</span>
                  <div>
                    <h3>{item.title}</h3>
                    <p>{item.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <aside className="stack" style={{ gap: '1.2rem' }}>
            <div className="panel panel--pad stack">
              <span className="eyebrow eyebrow--bare">Fit preference</span>
              <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
                Measurements alone do not decide the fit. Tell the atelier whether you want the jacket
                close to the body, regular, or relaxed over a sweater. This is recorded on the
                commission.
              </p>
              <div className="chip-row">
                <span className="chip chip--plain">Close</span>
                <span className="chip chip--plain">Regular</span>
                <span className="chip chip--plain">Relaxed</span>
              </div>
            </div>
            <div className="panel panel--pad stack">
              <span className="eyebrow eyebrow--bare">A caution about charts</span>
              <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
                Ready-to-wear charts differ between makers and between men’s and women’s blocks. Rather
                than publish a guessed chart, the atelier confirms the block and sizing for the specific
                style before you commit.
              </p>
            </div>
            <div className="panel panel--pad stack">
              <span className="eyebrow eyebrow--bare">Send your measurements</span>
              <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
                Add them to a bespoke request, or message them directly. The atelier replies with fit
                notes before any cutting.
              </p>
              <Link to="/bespoke" className="btn btn--gold">
                Open the bespoke form
              </Link>
            </div>
          </aside>
        </div>
      </section>

      <section className="section section--sand">
        <div className="wrap">
          <div className="section-head">
            <div>
              <span className="eyebrow">Catalogue options</span>
              <h2>Sizes listed per style.</h2>
            </div>
            <p className="lead measure-narrow">
              These are the sizes the atelier offers to cut for each catalogue style. Every piece can
              also be made to your measurements.
            </p>
          </div>
          {products.loading && <p className="muted">Loading the catalogue…</p>}
          <div className="table-wrap" style={{ borderColor: 'var(--line)' }}>
            <table className="data">
              <thead>
                <tr>
                  <th>Style</th>
                  <th>Reference</th>
                  <th>Wardrobe</th>
                  <th>Sizes offered</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {(products.data?.items ?? []).map((product) => (
                  <tr key={product.id}>
                    <td>{product.title}</td>
                    <td className="mono">{product.sku}</td>
                    <td style={{ textTransform: 'capitalize' }}>{product.gender}</td>
                    <td>{product.sizes.join(' · ') || 'Made to measure'}</td>
                    <td>
                      <Link to={`/product/${product.slug}`} className="link" style={{ whiteSpace: 'nowrap' }}>
                        View <Icon name="arrow" size={13} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </>
  );
}
