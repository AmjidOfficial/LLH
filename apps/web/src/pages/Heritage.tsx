import { Link } from 'react-router-dom';
import { PageHead, WhatsAppLink } from '../components/ui';
import { Icon } from '../components/Icons';

export function HeritagePage() {
  return (
    <>
      <PageHead
        eyebrow="The house"
        title={
          <>
            An atelier,
            <br />
            <span className="italic" style={{ color: 'var(--brass-bright)' }}>
              not a warehouse.
            </span>
          </>
        }
        lead="Legacy Leather House works from Zaryab Colony, Peshawar. The house mark carries “Since 1998”, as recorded on the original plaque. Today the atelier serves customers directly, by WhatsApp and by measured commission."
        breadcrumb={[{ label: 'Home', to: '/' }, { label: 'Heritage' }]}
      />

      <section className="section">
        <div className="wrap feature-split">
          <div className="feature-figure">
            <img src="/catalogue/men-vintage.jpg" alt="Vintage leather jacket catalogue — studio photograph" />
            <span className="feature-figure__caption">Peshawar, by hand</span>
          </div>
          <div className="feature-copy">
            <span className="eyebrow">What the house is</span>
            <h2>Leather, cut for a person — not a shelf.</h2>
            <p className="lead">
              Every catalogue plate is a style reference. Each piece is made to order in the Peshawar
              atelier, measured and finished by hand — slower than a marketplace, and made to last.
            </p>
            <ul className="feature-list">
              <li>Family atelier trade in genuine leather garments.</li>
              <li>Direct contact with the workshop on WhatsApp.</li>
              <li>Measured commissions for customers who cannot visit.</li>
              <li>Written quotations before production begins.</li>
            </ul>
            <div className="row" style={{ marginTop: '2rem' }}>
              <Link to="/craftsmanship" className="btn btn--ink">
                Inside the workshop
              </Link>
              <WhatsAppLink
                className="btn btn--outline"
                label="Speak to the atelier"
                message="Assalam-o-Alaikum, I would like to know more about Legacy Leather House."
              />
            </div>
          </div>
        </div>
      </section>

      <section className="section section--sand">
        <div className="wrap heritage-timeline">
          <div>
            <span className="eyebrow">A short record</span>
            <h2 className="display-2" style={{ marginTop: '0.8rem' }}>
              The house mark, and what it means.
            </h2>
          </div>
          <ol className="timeline timeline--large">
            <li>
              <span className="timeline__dot" />
              <div>
                <strong>1998 · The plaque</strong>
                <p>
                  The original logo plaque reads “Since 1998”. The visual language — embossed leather,
                  antique brass, the LL monogram — is carried into this storefront.
                </p>
              </div>
            </li>
            <li>
              <span className="timeline__dot" />
              <div>
                <strong>Today · Zaryab Colony</strong>
                <p>
                  The atelier works from Zaryab Colony, Peshawar, cutting jackets, long coats and
                  bespoke pieces in leather, suede and lined finishes.
                </p>
              </div>
            </li>
            <li>
              <span className="timeline__dot" />
              <div>
                <strong>Recorded · the catalogue</strong>
                <p>
                  Twelve jacket plates are published as style references. Each is priced on request,
                  with material and delivery confirmed before production begins.
                </p>
              </div>
            </li>
            <li>
              <span className="timeline__dot" />
              <div>
                <strong>Next · measured and previewed</strong>
                <p>
                  A measured commission flow: your numbers are recorded with consent, versioned, and
                  confirmed with you before a single cut is made.
                </p>
              </div>
            </li>
          </ol>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="section-head">
            <div>
              <span className="eyebrow">House rules</span>
              <h2>How the house works.</h2>
            </div>
          </div>
          <div className="value-grid">
            <div className="panel panel--pad stack">
              <Icon name="shield" size={26} />
              <h3>Genuine leather, real work</h3>
              <p className="muted">
                Everything published here comes from the Peshawar workshop — the leathers we cut, the
                finishes we use and the photographs on file.
              </p>
            </div>
            <div className="panel panel--pad stack">
              <Icon name="ruler" size={26} />
              <h3>Measured, not guessed</h3>
              <p className="muted">
                We never assign a size from height or weight. Commissions use measurements recorded in
                centimetres, plus a fit preference.
              </p>
            </div>
            <div className="panel panel--pad stack">
              <Icon name="lock" size={26} />
              <h3>Private by default</h3>
              <p className="muted">
                Try-on photographs live in private storage with a short retention window. They are
                never published and never used for training without separate consent.
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
