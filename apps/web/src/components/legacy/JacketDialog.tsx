import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BRAND,
  COLOURS,
  DESTINATIONS,
  FITS,
  MATERIALS,
  SIZES,
  mailLink,
  waLink,
  type CatalogueJacket
} from '../../data/catalogue';
import { copyText } from '../../lib/clipboard';
import { Icon } from '../Icons';

export function JacketDialog({
  jacket,
  onClose,
  onCustomise
}: {
  jacket: CatalogueJacket;
  onClose: () => void;
  onCustomise: (jacket: CatalogueJacket) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [size, setSize] = useState('M');
  const [fit, setFit] = useState(FITS[1]);
  const [material, setMaterial] = useState(MATERIALS[0]);
  const [colour, setColour] = useState(COLOURS[1]);
  const [destination, setDestination] = useState(DESTINATIONS[0]);
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
      if (dialog.open) dialog.close();
    };
  }, []);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const inquiry = useMemo(
    () =>
      [
        'LEGACY LEATHER HOUSE — JACKET INQUIRY',
        `${jacket.title} — ${jacket.tagline}`,
        `Size: ${size}`,
        `Fit: ${fit}`,
        `Material: ${material}`,
        `Colour: ${colour}`,
        `Destination: ${destination}`,
        name.trim() ? `Name: ${name.trim()}` : '',
        contact.trim() ? `Contact: ${contact.trim()}` : '',
        note.trim() ? `Notes: ${note.trim()}` : '',
        '',
        `${BRAND.name} · ${BRAND.phoneDisplay} · ${BRAND.email}`
      ]
        .filter(Boolean)
        .join('\n'),
    [jacket, size, fit, material, colour, destination, name, contact, note]
  );

  return (
    <dialog
      ref={dialogRef}
      className="llh-dialog"
      aria-labelledby="jacket-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const dialog = dialogRef.current;
        if (!dialog) return;
        const focusable = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((element) => element.getClientRects().length > 0);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
    >
      <div className="llh-dialog__panel">
        <button type="button" className="llh-dialog__close" onClick={onClose} aria-label="Close jacket details" autoFocus>
          <Icon name="close" size={20} />
        </button>

        <div className="llh-dialog__media">
          <img src={jacket.image} alt={jacket.alt} width={350} height={325} />
          <span className="llh-dialog__stamp">Est. 1998</span>
        </div>

        <div className="llh-dialog__body">
          <span className="llh-kicker llh-kicker--bare">
            {jacket.gender === 'men' ? 'Men’s collection' : 'Women’s collection'} · {jacket.style}
          </span>
          <h2 id="jacket-dialog-title">{jacket.title}</h2>
          <p className="llh-dialog__tagline">{jacket.tagline}</p>
          <p className="llh-dialog__notes">{jacket.notes}</p>

          <ul className="llh-dialog__meta" aria-label="Piece notes">
            <li>Made in Pakistan</li>
            <li>Made to order</li>
            <li>XS – XXL or custom</li>
          </ul>

          <form className="llh-inquiry" onSubmit={(event) => event.preventDefault()}>
            <fieldset className="llh-fieldset">
              <legend>Size</legend>
              <div className="llh-chips">
                {SIZES.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={option === size ? 'llh-chip is-on' : 'llh-chip'}
                    aria-pressed={option === size}
                    onClick={() => setSize(option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="llh-field-row">
              <label className="llh-field">
                <span>Fit</span>
                <select value={fit} onChange={(event) => setFit(event.target.value)}>
                  {FITS.map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </select>
              </label>
              <label className="llh-field">
                <span>Material</span>
                <select value={material} onChange={(event) => setMaterial(event.target.value)}>
                  {MATERIALS.map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </select>
              </label>
              <label className="llh-field">
                <span>Colour</span>
                <select value={colour} onChange={(event) => setColour(event.target.value)}>
                  {COLOURS.map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </select>
              </label>
              <label className="llh-field">
                <span>Destination</span>
                <select value={destination} onChange={(event) => setDestination(event.target.value)}>
                  {DESTINATIONS.map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="llh-field-row">
              <label className="llh-field">
                <span>Your name</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Optional"
                  autoComplete="name"
                />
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
              <span>Notes for the atelier</span>
              <textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={2}
                placeholder="Measurements, colour questions, timing…"
              />
            </label>
          </form>

          <div className="llh-dialog__actions">
            <a className="llh-btn llh-btn--gold" href={waLink(inquiry)} target="_blank" rel="noreferrer noopener">
              <Icon name="whatsapp" size={17} />
              Send on WhatsApp
            </a>
            <a
              className="llh-btn llh-btn--outline"
              href={mailLink(`Jacket inquiry — ${jacket.title}`, inquiry)}
            >
              <Icon name="mail" size={17} />
              Email the atelier
            </a>
            <button
              type="button"
              className="llh-btn llh-btn--quiet"
              onClick={async () => setCopied(await copyText(inquiry))}
            >
              {copied ? <Icon name="check" size={16} /> : null}
              {copied ? 'Copied' : 'Copy inquiry'}
            </button>
          </div>
          <p className="llh-dialog__hint" role="status">
            No payment is taken. The atelier confirms price, material and delivery in writing before any order.
          </p>

          <div className="llh-dialog__foot">
            <Link to={`/product/${jacket.slug}`} onClick={onClose}>
              Open full product page
            </Link>
            <button type="button" onClick={() => onCustomise(jacket)}>
              Customise this style
              <Icon name="arrow" size={14} />
            </button>
            <button type="button" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
