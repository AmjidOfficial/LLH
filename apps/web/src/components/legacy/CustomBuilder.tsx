import { useEffect, useMemo, useState } from 'react';
import {
  BRAND,
  CATALOGUE,
  COLOURS,
  DESTINATIONS,
  FITS,
  MATERIALS,
  MEASUREMENT_FIELDS,
  mailLink,
  waLink,
  type Measurements
} from '../../data/catalogue';
import { copyText } from '../../lib/clipboard';
import { Icon } from '../Icons';

export interface BuilderPreset {
  slug: string;
  at: number;
}

export function CustomBuilder({ preset }: { preset?: BuilderPreset | null }) {
  const [styleSlug, setStyleSlug] = useState(CATALOGUE[0].slug);
  const [material, setMaterial] = useState(MATERIALS[0]);
  const [colour, setColour] = useState(COLOURS[1]);
  const [fit, setFit] = useState(FITS[1]);
  const [measurements, setMeasurements] = useState<Measurements>({});
  const [destination, setDestination] = useState(DESTINATIONS[0]);
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (preset?.slug) setStyleSlug(preset.slug);
  }, [preset?.slug, preset?.at]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const chosen = CATALOGUE.find((jacket) => jacket.slug === styleSlug);
  const styleTitle = chosen ? chosen.title : 'My own design';

  const measurementLine = useMemo(
    () =>
      MEASUREMENT_FIELDS.map((field) => {
        const value = measurements[field.key]?.trim();
        return value ? `${field.label} ${value} cm` : null;
      })
        .filter(Boolean)
        .join(' · '),
    [measurements]
  );

  const brief = useMemo(
    () =>
      [
        'LEGACY LEATHER HOUSE — CUSTOM JACKET BRIEF',
        `Style: ${styleTitle}${chosen ? ` (${chosen.tagline})` : ''}`,
        `Material: ${material}`,
        `Colour: ${colour}`,
        `Fit: ${fit}`,
        `Measurements: ${measurementLine || 'To be shared with the atelier'}`,
        `Destination: ${destination}`,
        name.trim() ? `Name: ${name.trim()}` : '',
        contact.trim() ? `Contact: ${contact.trim()}` : '',
        note.trim() ? `Notes: ${note.trim()}` : '',
        '',
        `${BRAND.name} · ${BRAND.phoneDisplay} · ${BRAND.email}`
      ]
        .filter(Boolean)
        .join('\n'),
    [styleTitle, chosen, material, colour, fit, measurementLine, destination, name, contact, note]
  );

  const updateMeasurement = (key: keyof Measurements, value: string) => {
    setMeasurements((current) => ({ ...current, [key]: value.replace(/[^\d.]/g, '') }));
  };

  return (
    <div className="llh-builder" id="custom-builder">
      <form className="llh-builder__form" onSubmit={(event) => event.preventDefault()}>
        <fieldset className="llh-fieldset">
          <legend>
            <span>01</span> Choose your style
          </legend>
          <label className="llh-field">
            <span>Jacket style</span>
            <select value={styleSlug} onChange={(event) => setStyleSlug(event.target.value)}>
              {CATALOGUE.map((jacket) => (
                <option key={jacket.slug} value={jacket.slug}>
                  {jacket.title} — {jacket.tagline}
                </option>
              ))}
              <option value="own">My own design / something else</option>
            </select>
          </label>
        </fieldset>

        <fieldset className="llh-fieldset">
          <legend>
            <span>02</span> Select leather &amp; colour
          </legend>
          <div className="llh-field-row">
            <label className="llh-field">
              <span>Material</span>
              <select value={material} onChange={(event) => setMaterial(event.target.value)}>
                {MATERIALS.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            </label>
            <label className="llh-field">
              <span>Fit</span>
              <select value={fit} onChange={(event) => setFit(event.target.value)}>
                {FITS.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="llh-colour">
            <span className="llh-colour__label">Colour</span>
            <div className="llh-chips" role="group" aria-label="Colour">
              {COLOURS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={option === colour ? 'llh-chip is-on' : 'llh-chip'}
                  aria-pressed={option === colour}
                  onClick={() => setColour(option)}
                >
                  <span className={`llh-swatch llh-swatch--${option.toLowerCase().replace(/\s/g, '')}`} aria-hidden="true" />
                  {option}
                </button>
              ))}
            </div>
          </div>
        </fieldset>

        <fieldset className="llh-fieldset">
          <legend>
            <span>03</span> Share your measurements
          </legend>
          <p className="llh-fieldset__note">
            Optional — leave blank if you prefer the atelier to guide you. All measurements in centimetres.
          </p>
          <div className="llh-measures">
            {MEASUREMENT_FIELDS.map((field) => (
              <label key={field.key} className="llh-field">
                <span>{field.label}</span>
                <small id={`m-${field.key}`}>{field.hint}</small>
                <span className="llh-field__input">
                  <input
                    inputMode="numeric"
                    value={measurements[field.key] ?? ''}
                    onChange={(event) => updateMeasurement(field.key, event.target.value)}
                    placeholder="—"
                    aria-describedby={`m-${field.key}`}
                  />
                  <span aria-hidden="true">cm</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="llh-fieldset">
          <legend>
            <span>04</span> Destination
          </legend>
          <label className="llh-field">
            <span>Where should we send it?</span>
            <select value={destination} onChange={(event) => setDestination(event.target.value)}>
              {DESTINATIONS.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
        </fieldset>

        <fieldset className="llh-fieldset">
          <legend>
            <span>05</span> Your details
          </legend>
          <div className="llh-field-row">
            <label className="llh-field">
              <span>Name</span>
              <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Optional" autoComplete="name" />
            </label>
            <label className="llh-field">
              <span>Phone or email</span>
              <input
                value={contact}
                onChange={(event) => setContact(event.target.value)}
                placeholder="Optional"
                autoComplete="email"
              />
            </label>
          </div>
          <label className="llh-field">
            <span>Notes or references</span>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              placeholder="A jacket you love, a colour reference, a date you need it by…"
            />
          </label>
        </fieldset>

        <div className="llh-builder__submit">
          <a
            className="llh-btn llh-btn--gold"
            href={waLink(brief)}
            target="_blank"
            rel="noreferrer noopener"
          >
            <Icon name="whatsapp" size={16} />
            Send inquiry on WhatsApp
          </a>
          <a className="llh-btn llh-btn--outline" href={mailLink(`Custom jacket brief — ${styleTitle}`, brief)}>
            <Icon name="mail" size={16} />
            Email the atelier
          </a>
        </div>
      </form>

      <aside className="llh-builder__summary" aria-label="Custom jacket summary">
        <span className="llh-kicker llh-kicker--bare">Your brief</span>
        <h3>{styleTitle}</h3>
        <p className="llh-builder__sub">{chosen ? chosen.tagline : 'Described in your notes'}</p>

        <dl className="llh-summary">
          <div>
            <dt>Material</dt>
            <dd>{material}</dd>
          </div>
          <div>
            <dt>Colour</dt>
            <dd>{colour}</dd>
          </div>
          <div>
            <dt>Fit</dt>
            <dd>{fit}</dd>
          </div>
          <div>
            <dt>Measurements</dt>
            <dd>{measurementLine || 'To be confirmed'}</dd>
          </div>
          <div>
            <dt>Destination</dt>
            <dd>{destination}</dd>
          </div>
          <div>
            <dt>Name</dt>
            <dd>{name.trim() || '—'}</dd>
          </div>
          <div>
            <dt>Contact</dt>
            <dd>{contact.trim() || '—'}</dd>
          </div>
        </dl>

        <div className="llh-builder__actions">
          <a
            className="llh-btn llh-btn--gold"
            href={waLink(brief)}
            target="_blank"
            rel="noreferrer noopener"
          >
            <Icon name="whatsapp" size={16} />
            Send on WhatsApp
          </a>
          <a
            className="llh-btn llh-btn--outline"
            href={mailLink(`Custom jacket brief — ${styleTitle}`, brief)}
          >
            <Icon name="mail" size={16} />
            Email the atelier
          </a>
          <button
            type="button"
            className="llh-btn llh-btn--outline llh-builder__copy"
            onClick={async () => setCopied(await copyText(brief))}
          >
            {copied ? <Icon name="check" size={16} /> : null}
            {copied ? 'Brief copied' : 'Copy summary'}
          </button>
        </div>
        <p className="llh-builder__hint" role="status">
          {copied
            ? 'Brief copied. Paste it into WhatsApp, email or your own notes.'
            : 'This is an inquiry, not an order. The atelier confirms price, material and delivery before any payment.'}
        </p>
      </aside>
    </div>
  );
}
