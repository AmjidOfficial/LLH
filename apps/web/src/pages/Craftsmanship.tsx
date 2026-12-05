import { Link } from 'react-router-dom';
import { PageHead, WhatsAppLink } from '../components/ui';
import { Icon } from '../components/Icons';

export function CraftsmanshipPage() {
  return (
    <>
      <PageHead
        eyebrow="Craftsmanship"
        title={
          <>
            Four hands,
            <br />
            <span className="italic" style={{ color: 'var(--brass-bright)' }}>
              many hours.
            </span>
          </>
        }
        lead="A leather jacket is a small building: panels, linings, seams, hardware and edge finishing, each with its own sequence. This is how the Peshawar atelier works."
        breadcrumb={[{ label: 'Home', to: '/' }, { label: 'Craftsmanship' }]}
      />

      <section className="section">
        <div className="wrap craft-block">
          <div className="craft-block__media">
            <img src="/catalogue/men-suede.jpg" alt="Suede jacket — studio photograph" />
          </div>
          <div className="craft-block__copy">
            <span className="eyebrow">01 · The hide</span>
            <h2>Leather is chosen against the piece.</h2>
            <p className="lead">
              A café racer wants a hide that holds a clean edge; a trench wants drape. The atelier
              discusses leather type and finish with you, then confirms the material before cutting.
            </p>
            <ul className="feature-list">
              <li>Cowhide, lambskin, goatskin, suede and buffalo, subject to availability.</li>
              <li>Colour and finish agreed before cutting.</li>
              <li>Linings selected for climate and wear.</li>
            </ul>
          </div>
        </div>

        <div className="wrap craft-block craft-block--reverse" style={{ marginTop: 'var(--section)' }}>
          <div className="craft-block__media">
            <img src="/catalogue/women-cropped.jpg" alt="Cropped leather jacket — studio photograph" />
          </div>
          <div className="craft-block__copy">
            <span className="eyebrow">02 · The pattern</span>
            <h2>Measured for one wearer.</h2>
            <p className="lead">
              Standard sizes are catalogue options. For a measured garment the atelier records chest,
              shoulder, sleeve, waist and length in centimetres, then asks how you want the piece to sit
              — close, regular or relaxed. Nothing is inferred from height or weight.
            </p>
            <ul className="feature-list">
              <li>Measurements recorded on the commission, not reconstructed later.</li>
              <li>Fit preference noted before cutting.</li>
              <li>Bespoke requests reviewed for feasibility before quotation.</li>
            </ul>
            <Link to="/size-guide" className="link" style={{ marginTop: '1.4rem' }}>
              How to measure
              <Icon name="arrow" size={14} />
            </Link>
          </div>
        </div>

        <div className="wrap craft-block" style={{ marginTop: 'var(--section)' }}>
          <div className="craft-block__media">
            <img src="/catalogue/women-long-coat.jpg" alt="Long leather coat — studio photograph" />
          </div>
          <div className="craft-block__copy">
            <span className="eyebrow">03 · The finish</span>
            <h2>Edges, hardware, and the last look.</h2>
            <p className="lead">
              Seams are closed, edges are finished, hardware is set and the piece is checked against the
              commission notes. Dispatch timing is confirmed in writing once production begins — the
              atelier does not promise dates it cannot hold.
            </p>
            <ul className="feature-list">
              <li>Hardware chosen with the client.</li>
              <li>Quality check against the original notes.</li>
              <li>Care guidance confirmed with the finished piece.</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="section band-dark grain">
        <div className="wrap feature-split">
          <div className="feature-copy">
            <span className="eyebrow eyebrow--light">Materials &amp; care</span>
            <h2>What we can and cannot promise.</h2>
            <p className="lead" style={{ color: 'rgba(242,233,216,0.7)' }}>
              Leather ages with its owner. We can promise material selection, measured construction and
              an honest conversation about timing. We cannot promise that every hide behaves
              identically, or that a photograph shows the exact piece you will receive.
            </p>
            <div className="row" style={{ marginTop: '1.8rem' }}>
              <WhatsAppLink
                className="btn btn--gold"
                label="Ask about materials"
                message="Assalam-o-Alaikum, I would like to ask about leather options and care."
              />
              <Link to="/bespoke" className="btn btn--light">
                Commission a piece
              </Link>
            </div>
          </div>
          <div className="feature-figure">
            <img src="/catalogue/men-bomber.jpg" alt="Bomber jacket catalogue — studio photograph" />
            <span className="feature-figure__caption">Checked against the notes</span>
          </div>
        </div>
      </section>
    </>
  );
}
