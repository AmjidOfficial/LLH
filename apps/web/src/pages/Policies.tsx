import { Link } from 'react-router-dom';
import { useStorefront } from '../context/StorefrontContext';
import { PageHead, WhatsAppLink } from '../components/ui';
import { DEFAULT_POLICY_SUMMARIES } from '../data/catalogue';

type PolicyKey = 'shipping' | 'returns' | 'privacy' | 'terms';

const POLICY_META: Record<PolicyKey, { eyebrow: string; title: string; lead: string }> = {
  shipping: {
    eyebrow: 'Policies',
    title: 'Shipping & returns',
    lead: 'How delivery, confirmation and fault returns work at Legacy Leather House.'
  },
  returns: {
    eyebrow: 'Policies',
    title: 'Returns & faults',
    lead: 'Made-to-order pieces, fault claims and your statutory rights.'
  },
  privacy: {
    eyebrow: 'Policies',
    title: 'Privacy',
    lead: 'What the atelier collects, why, and how photographs and personal data are handled.'
  },
  terms: {
    eyebrow: 'Policies',
    title: 'Terms of use',
    lead: 'The basis on which this site, its catalogue and its imagery are published.'
  }
};

export function PolicyPage({ kind }: { kind: PolicyKey }) {
  const { storefront, loading } = useStorefront();
  const meta = POLICY_META[kind];
  const body = storefront?.policySummaries[kind] || DEFAULT_POLICY_SUMMARIES[kind];

  return (
    <>
      <PageHead
        eyebrow={meta.eyebrow}
        title={meta.title}
        lead={meta.lead}
        breadcrumb={[{ label: 'Home', to: '/' }, { label: meta.title }]}
      />

      <section className="section">
        <div className="wrap policy-layout">
          <article className="policy-body panel panel--pad">
            {loading && !storefront ? (
              <p className="muted">Loading the atelier’s current policy…</p>
            ) : (
              <p className="policy-text">{body}</p>
            )}

            {kind === 'shipping' && (
              <div className="policy-extra">
                <h2>How an order moves</h2>
                <ol className="process-list">
                  <li>
                    <span>01</span>
                    <div>
                      <strong>Order placed</strong>
                      <p>You receive an order number; nothing is charged on the site.</p>
                    </div>
                  </li>
                  <li>
                    <span>02</span>
                    <div>
                      <strong>Atelier confirmation</strong>
                      <p>The team confirms fit and the dispatch window by phone.</p>
                    </div>
                  </li>
                  <li>
                    <span>03</span>
                    <div>
                      <strong>Production or packing</strong>
                      <p>Made-to-order pieces enter the queue; in-stock pieces are packed.</p>
                    </div>
                  </li>
                  <li>
                    <span>04</span>
                    <div>
                      <strong>Dispatch</strong>
                      <p>Delivery charges and timing depend on your zone and are confirmed in writing.</p>
                    </div>
                  </li>
                </ol>
              </div>
            )}

            {kind === 'privacy' && (
              <div className="policy-extra">
                <h2>Photographs and try-on</h2>
                <ul className="feature-list">
                  <li>Consent is required before any photograph is processed.</li>
                  <li>Files are stored privately and served through short-lived signed URLs.</li>
                  <li>The default retention window is 24 hours; you can delete a job immediately.</li>
                  <li>No photograph is published, sold, or used for model training without separate consent.</li>
                  <li>Deletion requests are reviewed and actioned, subject to legal record-keeping for orders.</li>
                </ul>
              </div>
            )}

            {kind === 'terms' && (
              <div className="policy-extra">
                <h2>Catalogue and imagery</h2>
                <ul className="feature-list">
                  <li>Prices marked “on request” are quotations, not offers for immediate sale.</li>
                  <li>AI try-on previews, where available, are visual estimates, not measurements.</li>
                  <li>Brand names and marks on this site belong to Legacy Leather House.</li>
                </ul>
              </div>
            )}

            <div className="policy-foot">
              <WhatsAppLink
                className="btn btn--outline"
                label="Ask the atelier"
                message={`Assalam-o-Alaikum, I have a question about your ${meta.title.toLowerCase()} policy.`}
              />
              <Link to="/contact" className="btn btn--ghost">
                Contact page
              </Link>
            </div>
          </article>

          <aside className="policy-nav panel panel--flat">
            {(['shipping', 'returns', 'privacy', 'terms'] as PolicyKey[]).map((key) => (
              <Link
                key={key}
                to={key === 'shipping' ? '/shipping-returns' : `/${key}`}
                className={key === kind ? 'policy-nav__item is-on' : 'policy-nav__item'}
              >
                {POLICY_META[key].title}
              </Link>
            ))}
            <Link to="/size-guide" className="policy-nav__item">
              Size &amp; fit
            </Link>
          </aside>
        </div>
      </section>
    </>
  );
}
