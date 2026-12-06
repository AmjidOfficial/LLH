import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BRAND,
  CATALOGUE,
  CUSTOM_STEPS,
  MEN_COLLECTION,
  PILLARS,
  STYLE_FILTERS,
  WOMEN_COLLECTION,
  telLink,
  telLinkUae,
  waLink,
  waLinkUae,
  type CatalogueJacket
} from '../data/catalogue';
import { JacketCard } from '../components/legacy/JacketCard';
import { JacketDialog } from '../components/legacy/JacketDialog';
import { CustomBuilder, type BuilderPreset } from '../components/legacy/CustomBuilder';
import { Icon } from '../components/Icons';
import { ProductRail } from '../components/ProductRail';
import { AtelierList } from '../components/AtelierList';
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, JsonLd, usePageMeta } from '../components/Seo';

const FAQ = [
  {
    q: 'How do I order a leather jacket from Legacy Leather House?',
    a: 'Choose a catalogue style and send the atelier a message on WhatsApp or add the piece to your bag. Every order is confirmed personally, with sizing and the dispatch window agreed in writing before production begins.'
  },
  {
    q: 'How does sizing and custom fitting work?',
    a: 'Pieces can be made in standard sizes or cut to your own measurements in centimetres — chest, shoulder, sleeve, waist and length. The atelier does not infer a size from height or weight; the size and fit guide explains each measurement.'
  },
  {
    q: 'How long does making and delivery take?',
    a: 'Made-to-order pieces enter the atelier queue after confirmation. The dispatch window and delivery charges depend on your city and are confirmed with you at the time of order; international orders are quoted individually.'
  },
  {
    q: 'Do you deliver outside Pakistan?',
    a: 'Yes. Legacy Leather House delivers to the UAE, Saudi Arabia, Qatar and worldwide from the Peshawar atelier. International delivery is arranged and quoted per order.'
  }
];

const FAQ_JSON = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ.map((item) => ({
    '@type': 'Question',
    name: item.q,
    acceptedAnswer: { '@type': 'Answer', text: item.a }
  }))
};

type GenderFilter = 'all' | 'men' | 'women';

const MARKET_BADGES = ['Men', 'Women', 'Custom', 'UAE', 'Saudi Arabia', 'Qatar', 'Worldwide'];

function CollectionBlock({
  title,
  tagline,
  jackets,
  to,
  linkLabel,
  onOpen
}: {
  title: string;
  tagline: string;
  jackets: CatalogueJacket[];
  to: string;
  linkLabel: string;
  onOpen: (jacket: CatalogueJacket) => void;
}) {
  return (
    <div className="llh-collection__block">
      <div className="llh-collection__head">
        <div>
          <h3>{title}</h3>
          <p>{tagline}</p>
        </div>
        <Link to={to} className="llh-textlink">
          {linkLabel}
          <Icon name="arrow" size={14} />
        </Link>
      </div>
      <ProductRail
        label={`${title} — scroll sideways for more pieces`}
        resetKey={`${title}|${jackets.map((jacket) => jacket.slug).join('|')}`}
      >
        {jackets.map((jacket, index) => (
          <JacketCard key={jacket.slug} jacket={jacket} index={index} onOpen={onOpen} />
        ))}
      </ProductRail>
    </div>
  );
}

export function HomePage() {
  const [gender, setGender] = useState<GenderFilter>('all');
  const [style, setStyle] = useState('All styles');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<CatalogueJacket | null>(null);
  const [preset, setPreset] = useState<BuilderPreset | null>(null);

  usePageMeta({ title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, path: '/' });

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return CATALOGUE.filter((jacket) => {
      if (gender !== 'all' && jacket.gender !== gender) return false;
      if (style !== 'All styles' && jacket.style !== style) return false;
      if (!needle) return true;
      return [jacket.title, jacket.tagline, jacket.style, jacket.notes, ...jacket.tags]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [gender, style, query]);

  const men = visible.filter((jacket) => jacket.gender === 'men');
  const women = visible.filter((jacket) => jacket.gender === 'women');
  const hasFilters = gender !== 'all' || style !== 'All styles' || query.trim() !== '';

  const clearFilters = () => {
    setGender('all');
    setStyle('All styles');
    setQuery('');
  };

  const customise = (jacket: CatalogueJacket) => {
    setSelected(null);
    setPreset({ slug: jacket.slug, at: Date.now() });
    window.setTimeout(() => {
      document.getElementById('custom-builder')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  return (
    <div className="llh-page">
      <section className="llh-hero">
        <div className="wrap llh-hero__inner">
          <div className="llh-hero__copy">
            <span className="llh-kicker">Legacy Leather House · Since 1998</span>
            <h1>
              Timeless Leather
              <span>for a Bolder Tomorrow</span>
            </h1>
            <p className="llh-hero__tagline">{BRAND.supporting}</p>
            <p className="llh-hero__lead">
              Leather jackets made to order in Pakistan and delivered worldwide — shaped with care,
              finished by hand and made to become part of your story.
            </p>
            <div className="llh-hero__cta">
              <Link to="/men" className="llh-btn llh-btn--gold">
                Explore Men’s Collection
                <Icon name="arrow" size={16} />
              </Link>
              <Link to="/women" className="llh-btn llh-btn--gold">
                Explore Women’s Collection
                <Icon name="arrow" size={16} />
              </Link>
              <a href="#custom" className="llh-btn llh-btn--outline">
                Start a Custom Jacket
                <Icon name="arrow" size={16} />
              </a>
            </div>
            <ul className="llh-hero__meta">
              <li>Since 1998</li>
              <li>Made in Pakistan</li>
              <li>Worldwide delivery</li>
            </ul>
          </div>

          <div className="llh-hero__visual">
            <button
              type="button"
              className="llh-hero__plate llh-hero__plate--main"
              onClick={() => setSelected(MEN_COLLECTION[0])}
              aria-haspopup="dialog"
              aria-label="Classic Biker Jacket — Premium Leather. Open details."
            >
              <img
                src={MEN_COLLECTION[0].image}
                alt={MEN_COLLECTION[0].alt}
                width={350}
                height={325}
                fetchPriority="high"
              />
              <span className="llh-hero__plate-caption">
                <span>{MEN_COLLECTION[0].title}</span>
                <span>{MEN_COLLECTION[0].tagline}</span>
              </span>
            </button>
            <button
              type="button"
              className="llh-hero__plate llh-hero__plate--small"
              onClick={() => setSelected(WOMEN_COLLECTION[0])}
              aria-haspopup="dialog"
              aria-label="Women’s Biker Jacket — Bold & Stylish. Open details."
            >
              <img src={WOMEN_COLLECTION[0].image} alt={WOMEN_COLLECTION[0].alt} width={344} height={312} />
              <span className="llh-hero__plate-caption">
                <span>{WOMEN_COLLECTION[0].title}</span>
                <span>{WOMEN_COLLECTION[0].tagline}</span>
              </span>
            </button>
            <figure className="llh-hero__logo">
              <img
                src="/brand/legacy-leathers-plate.jpg"
                alt="Legacy Leather House — LL monogram on a leather plaque"
                width={900}
                height={654}
                decoding="async"
              />
            </figure>
          </div>
        </div>
      </section>

      <section className="llh-market" aria-label="Made in Pakistan, delivered worldwide">
        <div className="wrap llh-market__inner">
          <p className="llh-market__origin">
            <strong>Made in Pakistan.</strong>
            <span>
              From Pakistan to the World: We proudly serve customers in UAE, Saudi Arabia, Qatar and
              worldwide.
            </span>
          </p>
          <ul className="llh-market__badges">
            {MARKET_BADGES.map((badge) => (
              <li key={badge}>{badge}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="llh-section llh-collection" id="collection">
        <div className="wrap">
          <header className="llh-section__head">
            <span className="llh-kicker">The catalogue · 12 pieces</span>
            <h2>
              Two collections. <em>One standard.</em>
            </h2>
            <p>
              Rugged styles for him, considered cuts for her. Every jacket is made to order, in the
              leather, suede, colour and size you choose.
            </p>
          </header>

          <div className="llh-filterbar">
            <div className="llh-tabs" role="group" aria-label="Filter by collection">
              {(
                [
                  ['all', 'All', CATALOGUE.length],
                  ['men', 'Men’s', MEN_COLLECTION.length],
                  ['women', 'Women’s', WOMEN_COLLECTION.length]
                ] as const
              ).map(([value, label, count]) => (
                <button
                  key={value}
                  type="button"
                  className={gender === value ? 'llh-tab is-on' : 'llh-tab'}
                  aria-pressed={gender === value}
                  onClick={() => setGender(value)}
                >
                  {label}
                  <span>{String(count).padStart(2, '0')}</span>
                </button>
              ))}
            </div>

            <label className="llh-search">
              <span className="sr-only">Search the catalogue</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search style, leather or detail"
              />
              {query && (
                <button type="button" onClick={() => setQuery('')} aria-label="Clear search">
                  <Icon name="close" size={14} />
                </button>
              )}
            </label>
          </div>

          <div className="llh-tagrow" role="group" aria-label="Filter by style">
            {STYLE_FILTERS.map((tag) => (
              <button
                key={tag}
                type="button"
                className={style === tag ? 'llh-chip is-on' : 'llh-chip'}
                aria-pressed={style === tag}
                onClick={() => setStyle(tag)}
              >
                {tag}
              </button>
            ))}
          </div>

          <div className="llh-results" aria-live="polite">
            <span>
              {visible.length} of {CATALOGUE.length} pieces
            </span>
            {hasFilters && (
              <button type="button" className="llh-textlink" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>

          {men.length > 0 && (
            <CollectionBlock
              title="Men’s Collection"
              tagline="Rugged styles. Timeless appeal."
              jackets={men}
              to="/men"
              linkLabel="View the men’s wardrobe"
              onOpen={setSelected}
            />
          )}

          {women.length > 0 && (
            <CollectionBlock
              title="Women’s Collection"
              tagline="Bold styles. Timeless appeal."
              jackets={women}
              to="/women"
              linkLabel="View the women’s wardrobe"
              onOpen={setSelected}
            />
          )}

          {visible.length === 0 && (
            <div className="llh-empty">
              <span className="llh-kicker llh-kicker--bare">Nothing matches that search</span>
              <h3>No pieces fit those filters.</h3>
              <p>Try a different style, or ask the atelier directly — custom commissions are always open.</p>
              <div className="llh-empty__actions">
                <button type="button" className="llh-btn llh-btn--outline" onClick={clearFilters}>
                  Clear filters
                </button>
                <a
                  className="llh-btn llh-btn--gold"
                  href={waLink('Hello Legacy Leather House, I am looking for a style not shown in the catalogue.')}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  <Icon name="whatsapp" size={16} />
                  Ask on WhatsApp
                </a>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="llh-section llh-heritage" id="heritage">
        <div className="wrap llh-heritage__grid">
          <div className="llh-heritage__copy">
            <span className="llh-kicker">Our heritage</span>
            <h2>
              Since <em>1998.</em>
            </h2>
            <p className="llh-heritage__story">
              For over 25 years, Legacy Leather House has been dedicated to craftsmanship, quality and
              timeless design. Every jacket is created with attention to detail and made to become part
              of your story.
            </p>
            <p className="llh-heritage__origin">{BRAND.origin}.</p>
            <img
              className="llh-heritage__plaque"
              src="/brand/legacy-leathers-plate.jpg"
              alt="Legacy Leather House monogram and wordmark embossed in antique gold on a stitched leather plaque"
              width={900}
              height={654}
              loading="lazy"
            />
          </div>
          <ol className="llh-pillars">
            {PILLARS.map((pillar, index) => (
              <li key={pillar.title}>
                <span>{String(index + 1).padStart(2, '0')}</span>
                <div>
                  <h3>{pillar.title}</h3>
                  <p>{pillar.note}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="llh-section llh-custom" id="custom">
        <div className="wrap">
          <header className="llh-section__head llh-section__head--split">
            <div>
              <span className="llh-kicker">Bespoke commissions</span>
              <h2>
                Create a jacket that’s <em>truly yours.</em>
              </h2>
            </div>
            <div>
              <p className="llh-custom__line">Your Style. Your Leather. Your Fit. Your Story.</p>
              <p>
                Start from a catalogue piece or bring your own idea. Choose the material and colour,
                share your measurements, and the atelier will confirm the details with you.
              </p>
            </div>
          </header>

          <ol className="llh-steps">
            {CUSTOM_STEPS.map((step) => (
              <li key={step.no}>
                <span className="llh-steps__no">{step.no}</span>
                <h3>{step.title}</h3>
                <p>{step.note}</p>
              </li>
            ))}
          </ol>

          <CustomBuilder preset={preset} />
        </div>
      </section>

      <AtelierList />

      <section className="llh-section llh-contact" id="contact">
        <div className="wrap">
          <div className="llh-contact__panel">
            <span className="llh-kicker llh-kicker--light">Contact the atelier</span>
            <h2>Let’s create your next jacket.</h2>
            <p>
              Tell us the style, your measurements or just an idea. We answer personally and ship from
              Pakistan to UAE, Saudi Arabia, Qatar and worldwide.
            </p>
            <div className="llh-contact__actions">
              <a className="llh-btn llh-btn--gold" href={telLink()}>
                <Icon name="phone" size={17} />
                {BRAND.phoneDisplay}
              </a>
              <a
                className="llh-btn llh-btn--outline"
                href={waLink('Hello Legacy Leather House, I would like to discuss a leather jacket.')}
                target="_blank"
                rel="noreferrer noopener"
              >
                <Icon name="whatsapp" size={17} />
                WhatsApp
              </a>
              <a className="llh-btn llh-btn--outline" href={telLinkUae()}>
                <Icon name="phone" size={17} />
                UAE {BRAND.uaePhoneDisplay}
              </a>
              <a
                className="llh-btn llh-btn--outline"
                href={waLinkUae('Hello Legacy Leather House, I would like to discuss a leather jacket from the UAE.')}
                target="_blank"
                rel="noreferrer noopener"
              >
                <Icon name="whatsapp" size={17} />
                UAE WhatsApp
              </a>
              <a className="llh-btn llh-btn--outline" href={`mailto:${BRAND.email}`}>
                <Icon name="mail" size={17} />
                {BRAND.email}
              </a>
            </div>
            <p className="llh-contact__markets">
              <strong>From Pakistan to the World.</strong> UAE · Saudi Arabia · Qatar · Worldwide
            </p>
          </div>
        </div>
      </section>

      <section className="llh-section llh-faq" id="questions" aria-labelledby="faq-title">
        <JsonLd id="faq-jsonld" data={FAQ_JSON} />
        <div className="wrap">
          <span className="llh-kicker">Answers</span>
          <h2 id="faq-title">Questions, answered plainly.</h2>
          <div className="accordion">
            {FAQ.map((item) => (
              <details key={item.q}>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {selected && (
        <JacketDialog jacket={selected} onClose={() => setSelected(null)} onCustomise={customise} />
      )}
    </div>
  );
}
