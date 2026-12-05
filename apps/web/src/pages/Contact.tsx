import { Link } from 'react-router-dom';
import { useStorefront } from '../context/StorefrontContext';
import { PageHead, WhatsAppLink } from '../components/ui';
import { Icon } from '../components/Icons';
import { whatsappLink } from '../lib/format';
import { BRAND } from '../data/catalogue';

export function ContactPage() {
  const { storefront } = useStorefront();
  const contact = storefront?.contact;
  const social = storefront?.social;
  const phoneUae = contact?.phoneUae ?? BRAND.uaePhoneDisplay;
  const whatsappUae = contact?.whatsappUae ?? BRAND.uaeWhatsapp;
  const facebook = social?.facebook ?? BRAND.facebook;

  return (
    <>
      <PageHead
        eyebrow="Contact"
        title={
          <>
            The atelier answers
            <br />
            <span className="italic" style={{ color: 'var(--brass-bright)' }}>
              directly.
            </span>
          </>
        }
        lead="Premium leather jackets & bags | Custom designs | Retail & wholesale | Peshawar, Pakistan. WhatsApp is the fastest route to the workshop — messages are read by the atelier and answered as soon as the bench is free."
        breadcrumb={[{ label: 'Home', to: '/' }, { label: 'Contact' }]}
      />

      <section className="section">
        <div className="wrap contact-layout">
          <div className="stack" style={{ gap: '1.2rem' }}>
            <div className="panel panel--pad" style={{ display: 'grid', gap: '0.35rem' }}>
              <span className="eyebrow eyebrow--bare">Legacy Leathers · Peshawar</span>
              <p className="muted" style={{ margin: 0 }}>
                Leather goods shop · Clothing shop · Shopping &amp; retail
              </p>
              <p className="muted" style={{ margin: 0 }}>
                Premium leather jackets and bags, custom designs, retail and wholesale. Visit the
                workshop in Afghan Colony or order remotely.
              </p>
            </div>
            <div className="contact-card panel panel--pad">
              <span className="eyebrow eyebrow--bare">WhatsApp</span>
              <h2>{contact?.phone ?? '+92 315 5573792'}</h2>
              <p className="muted">
                Send a reference, a photograph or your measurements. For bespoke work, the request form
                logs everything in one place.
              </p>
              <a className="inline-link" href={`tel:${(contact?.phoneAlt ?? '+92 332 8884141').replace(/[^\d+]/g, '')}`}>
                Also on {contact?.phoneAlt ?? '+92 332 8884141'}
              </a>
              <a
                className="inline-link"
                href={whatsappLink(whatsappUae, 'Assalam-o-Alaikum, I would like to speak with the atelier.')}
                target="_blank"
                rel="noreferrer noopener"
              >
                WhatsApp UAE · {phoneUae}
              </a>
              <WhatsAppLink
                className="btn btn--gold"
                label="Open WhatsApp"
                message="Assalam-o-Alaikum, I would like to speak with the atelier."
              />
            </div>

            <div className="contact-grid">
              <div className="panel panel--pad stack">
                <Icon name="phone" size={20} />
                <span className="label">Phone</span>
                <a href={`tel:${(contact?.phone ?? '+92 315 5573792').replace(/[^\d+]/g, '')}`}>
                  {contact?.phone ?? '+92 315 5573792'}
                </a>
                <a href={`tel:${(contact?.phoneAlt ?? '+92 332 8884141').replace(/[^\d+]/g, '')}`}>
                  {contact?.phoneAlt ?? '+92 332 8884141'}
                </a>
                <a href={`tel:${phoneUae.replace(/[^\d+]/g, '')}`}>UAE · {phoneUae}</a>
              </div>
              <div className="panel panel--pad stack">
                <Icon name="mail" size={20} />
                <span className="label">Email</span>
                <a href={`mailto:${contact?.email ?? 'khalidjalil09@gmail.com'}`}>{contact?.email ?? 'khalidjalil09@gmail.com'}</a>
              </div>
              <div className="panel panel--pad stack">
                <Icon name="pin" size={20} />
                <span className="label">Atelier</span>
                <p>{contact?.address ?? 'Afghan Colony Street #02, Opposite Master Snooker Club, Peshawar, Pakistan'}</p>
              </div>
              <div className="panel panel--pad stack">
                <Icon name="truck" size={20} />
                <span className="label">Retail &amp; wholesale</span>
                <p>Single pieces and bulk orders. Delivery is confirmed by zone at checkout; international orders are quoted individually.</p>
              </div>
            </div>

            <div className="panel panel--pad stack">
              <span className="eyebrow eyebrow--bare">Before you write</span>
              <ul className="feature-list" style={{ marginTop: 0 }}>
                <li>
                  Order question? Have the order number ready and use{' '}
                  <Link to="/track" className="inline-link">
                    order tracking
                  </Link>
                  .
                </li>
                <li>
                  Bespoke commission? The{' '}
                  <Link to="/bespoke" className="inline-link">
                    bespoke form
                  </Link>{' '}
                  records style, measurements and references.
                </li>
              </ul>
            </div>
          </div>

          <aside className="stack" style={{ gap: '1.2rem' }}>
            <div className="panel panel--pad stack">
              <span className="eyebrow eyebrow--bare">Find the atelier</span>
              <p className="muted">{contact?.address ?? 'Afghan Colony Street #02, Opposite Master Snooker Club, Peshawar, Pakistan'}</p>
              {contact?.mapUrl && (
                <a className="btn btn--outline" href={contact.mapUrl} target="_blank" rel="noreferrer noopener">
                  <Icon name="pin" size={16} /> Open in maps
                </a>
              )}
              <p className="hint">
                Visits are by arrangement. Message first so the atelier can set time aside for
                measurements or leather selection.
              </p>
            </div>
            <div className="panel panel--pad stack">
              <span className="eyebrow eyebrow--bare">Social</span>
              <div className="row">
                {facebook && (
                  <a className="btn btn--ghost" href={facebook} target="_blank" rel="noreferrer noopener">
                    <Icon name="facebook" size={16} /> Facebook
                  </a>
                )}
                {social?.instagram && (
                  <a className="btn btn--ghost" href={social.instagram} target="_blank" rel="noreferrer noopener">
                    <Icon name="instagram" size={16} /> Instagram
                  </a>
                )}
              </div>
              <p className="hint">Facebook is the house’s public page.</p>
            </div>
            <div className="panel panel--pad stack">
              <span className="eyebrow eyebrow--bare">Payment &amp; orders</span>
              <p className="muted">
                Cash on delivery is the current online option where enabled. Catalogue pieces are
                priced on request — ask the atelier for a written quotation.
              </p>
              <a
                className="link"
                href={whatsappLink(contact?.whatsapp ?? '923155573792', 'Assalam-o-Alaikum, I have a payment question.')}
                target="_blank"
                rel="noreferrer noopener"
              >
                Ask about payment
              </a>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}
