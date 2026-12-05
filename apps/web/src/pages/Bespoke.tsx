import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, errorMessage } from '../lib/api';
import { useToast } from '../context/ToastContext';
import type { BespokeSummary } from '../lib/types';
import { BESPOKE_STATUS_LABELS, date, humanise, pkr } from '../lib/format';
import { PageHead, StatusChip, WhatsAppLink } from '../components/ui';

const MEASUREMENTS = [
  ['chestCm', 'Chest (cm)'],
  ['shoulderCm', 'Shoulder (cm)'],
  ['sleeveCm', 'Sleeve (cm)'],
  ['waistCm', 'Waist (cm)'],
  ['lengthCm', 'Length (cm)']
] as const;

interface TrackedRequest extends BespokeSummary {
  quoteNotes: string | null;
  atelierNote: string | null;
}

export function BespokePage() {
  const [params] = useSearchParams();
  const { notify } = useToast();
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    productType: 'Leather jacket',
    size: 'Made to measure',
    leather: 'Unsure — advise me',
    colour: '',
    instructions: '',
    budgetNote: ''
  });
  const [measurements, setMeasurements] = useState<Record<string, string>>({});
  const [designImage, setDesignImage] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ reference: string; message: string } | null>(null);

  const [trackRef, setTrackRef] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [tracked, setTracked] = useState<TrackedRequest | null>(null);

  useEffect(() => {
    const style = params.get('style');
    if (style) {
      setForm((current) => ({
        ...current,
        productType: style,
        instructions: `I would like to commission the ${style} in my measurements.`
      }));
    }
  }, [params]);

  function update(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!consent) {
      setError('Please confirm consent so the atelier can contact you about this request.');
      return;
    }
    const body = new FormData();
    for (const [key, value] of Object.entries(form)) {
      if (value.trim()) body.append(key, value.trim());
    }
    const filled = Object.fromEntries(
      Object.entries(measurements)
        .filter(([, value]) => value.trim() !== '')
        .map(([key, value]) => [key, Number(value)])
    );
    if (Object.keys(filled).length > 0) body.append('measurements', JSON.stringify(filled));
    if (designImage) body.append('designImage', designImage);
    body.append('consent', 'true');

    setSubmitting(true);
    try {
      const data = await api<{ request: { reference: string }; message: string }>('/api/bespoke', {
        method: 'POST',
        body
      });
      setReceipt({ reference: data.request.reference, message: data.message });
      notify(`Request ${data.request.reference} received.`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function track(event: FormEvent) {
    event.preventDefault();
    setTrackError(null);
    setTracked(null);
    setTracking(true);
    try {
      const query = new URLSearchParams({ reference: trackRef.trim(), phone: trackPhone.trim() });
      const data = await api<{ request: TrackedRequest }>(`/api/bespoke/track?${query.toString()}`);
      setTracked(data.request);
    } catch (err) {
      setTrackError(errorMessage(err));
    } finally {
      setTracking(false);
    }
  }

  return (
    <>
      <PageHead
        eyebrow="Made for one wearer"
        title={
          <>
            Commission a piece
            <br />
            <span className="italic" style={{ color: 'var(--brass-bright)' }}>
              that is only yours.
            </span>
          </>
        }
        lead="Choose the style, leather and finish; send your measurements or a reference. The atelier reviews every request personally and replies with a written quotation before any work begins."
        breadcrumb={[{ label: 'Home', to: '/' }, { label: 'Bespoke' }]}
      />

      <section className="section">
        <div className="wrap bespoke-layout">
          <div>
            {receipt ? (
              <div className="panel panel--pad stack">
                <span className="eyebrow">Request received</span>
                <h2 style={{ fontSize: 'var(--fs-xl)' }}>Reference {receipt.reference}</h2>
                <p className="lead">{receipt.message}</p>
                <div className="notice notice--info">
                  Keep this reference. You can check progress with it and the phone number you supplied.
                </div>
                <div className="row">
                  <WhatsAppLink
                    className="btn btn--gold"
                    label="Send the reference on WhatsApp"
                    message={`Assalam-o-Alaikum, my bespoke request reference is ${receipt.reference}.`}
                  />
                  <a href="#track" className="btn btn--outline">
                    Track this request
                  </a>
                </div>
              </div>
            ) : (
              <form className="panel panel--pad stack" onSubmit={submit}>
                <div>
                  <span className="eyebrow eyebrow--bare">Bespoke request</span>
                  <h2 style={{ fontSize: 'var(--fs-xl)', marginTop: '0.5rem' }}>Tell the atelier about your piece</h2>
                  <p className="muted" style={{ fontSize: 'var(--fs-sm)', marginTop: '0.6rem' }}>
                    No payment is taken here. A quotation is issued in writing after review.
                  </p>
                </div>

                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="b-name">Full name *</label>
                    <input id="b-name" className="input" required value={form.fullName} onChange={(e) => update('fullName', e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="b-phone">Phone / WhatsApp *</label>
                    <input id="b-phone" className="input" required placeholder="03xx xxxxxxx" value={form.phone} onChange={(e) => update('phone', e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="b-email">Email (optional)</label>
                    <input id="b-email" className="input" type="email" value={form.email} onChange={(e) => update('email', e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="b-type">Type of piece *</label>
                    <select id="b-type" className="select" value={form.productType} onChange={(e) => update('productType', e.target.value)}>
                      <option>Leather jacket</option>
                      <option>Biker jacket</option>
                      <option>Café racer</option>
                      <option>Bomber</option>
                      <option>Trench / long coat</option>
                      <option>Leather bag</option>
                      <option>Belt</option>
                      <option>Other commission</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="b-size">Size or fit</label>
                    <select id="b-size" className="select" value={form.size} onChange={(e) => update('size', e.target.value)}>
                      <option>Made to measure</option>
                      <option>XS</option>
                      <option>S</option>
                      <option>M</option>
                      <option>L</option>
                      <option>XL</option>
                      <option>XXL</option>
                      <option>Not sure — advise me</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="b-leather">Leather preference</label>
                    <select id="b-leather" className="select" value={form.leather} onChange={(e) => update('leather', e.target.value)}>
                      <option>Unsure — advise me</option>
                      <option>Cowhide</option>
                      <option>Lambskin</option>
                      <option>Goatskin</option>
                      <option>Suede</option>
                      <option>Buffalo</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="b-colour">Colour / finish</label>
                    <input id="b-colour" className="input" placeholder="Espresso, black, cognac…" value={form.colour} onChange={(e) => update('colour', e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="b-budget">Budget indication (optional)</label>
                    <input id="b-budget" className="input" placeholder="A range helps the atelier advise" value={form.budgetNote} onChange={(e) => update('budgetNote', e.target.value)} />
                  </div>
                </div>

                <div>
                  <span className="label" style={{ display: 'block', marginBottom: '0.6rem' }}>
                    Measurements (optional, in centimetres)
                  </span>
                  <div className="measure-grid">
                    {MEASUREMENTS.map(([key, label]) => (
                      <div key={key} className="field">
                        <label htmlFor={`m-${key}`}>{label}</label>
                        <input
                          id={`m-${key}`}
                          className="input"
                          type="number"
                          min={10}
                          max={300}
                          value={measurements[key] ?? ''}
                          onChange={(event) => setMeasurements((current) => ({ ...current, [key]: event.target.value }))}
                        />
                      </div>
                    ))}
                  </div>
                  <p className="hint" style={{ marginTop: '0.6rem' }}>
                    We never infer a size from height or weight. If you are unsure, the atelier will guide
                    you through measuring.
                  </p>
                </div>

                <div className="field">
                  <label htmlFor="b-instructions">Design notes *</label>
                  <textarea
                    id="b-instructions"
                    className="textarea"
                    required
                    minLength={10}
                    placeholder="Fit, pockets, hardware, lining, occasion, references…"
                    value={form.instructions}
                    onChange={(e) => update('instructions', e.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="b-image">Reference image (optional)</label>
                  <input
                    id="b-image"
                    className="input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(event) => setDesignImage(event.target.files?.[0] ?? null)}
                  />
                  <span className="hint">Stored privately for this commission only. JPEG, PNG or WebP.</span>
                </div>

                <label className="check">
                  <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
                  <span>
                    I consent to the atelier storing these details to review my request and contact me on
                    WhatsApp or phone. I understand a quotation is required before production.
                  </span>
                </label>

                {error && <div className="notice notice--error">{error}</div>}

                <div className="row">
                  <button type="submit" className="btn btn--gold" disabled={submitting}>
                    {submitting ? 'Sending to the atelier…' : 'Send bespoke request'}
                  </button>
                  <WhatsAppLink
                    className="btn btn--outline"
                    label="Discuss first"
                    message="Assalam-o-Alaikum, I would like to discuss a bespoke leather commission."
                  />
                </div>
              </form>
            )}
          </div>

          <aside className="bespoke-side">
            <div className="panel panel--pad stack">
              <span className="eyebrow eyebrow--bare">How it works</span>
              <ol className="process-list">
                <li>
                  <span>01</span>
                  <div>
                    <strong>Request</strong>
                    <p>You send the style, details and measurements.</p>
                  </div>
                </li>
                <li>
                  <span>02</span>
                  <div>
                    <strong>Review</strong>
                    <p>The atelier checks feasibility, leather and timing.</p>
                  </div>
                </li>
                <li>
                  <span>03</span>
                  <div>
                    <strong>Quotation</strong>
                    <p>A written price is issued; nothing begins before approval.</p>
                  </div>
                </li>
                <li>
                  <span>04</span>
                  <div>
                    <strong>Production</strong>
                    <p>Cut, stitched and finished in the Peshawar atelier.</p>
                  </div>
                </li>
              </ol>
            </div>
            <div className="panel panel--pad stack">
              <span className="eyebrow eyebrow--bare">Prefer to talk?</span>
              <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
                The atelier answers WhatsApp directly. Send references, measurements or a photo of a
                jacket you already own.
              </p>
              <WhatsAppLink
                className="btn btn--ink btn--block"
                label="WhatsApp the atelier"
                message="Assalam-o-Alaikum, I would like to start a bespoke leather commission."
              />
            </div>
          </aside>
        </div>
      </section>

      <section className="section section--sand" id="track">
        <div className="wrap" style={{ maxWidth: '880px' }}>
          <div className="section-head">
            <div>
              <span className="eyebrow">Track a request</span>
              <h2>Where is my commission?</h2>
            </div>
          </div>
          <form className="panel panel--pad stack" onSubmit={track}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="t-ref">Reference</label>
                <input id="t-ref" className="input" placeholder="BSP-XXXXXX" value={trackRef} onChange={(e) => setTrackRef(e.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="t-phone">Phone used on the request</label>
                <input id="t-phone" className="input" placeholder="03xx xxxxxxx" value={trackPhone} onChange={(e) => setTrackPhone(e.target.value)} required />
              </div>
            </div>
            {trackError && <div className="notice notice--error">{trackError}</div>}
            <div>
              <button type="submit" className="btn btn--ink" disabled={tracking}>
                {tracking ? 'Checking…' : 'Find my request'}
              </button>
            </div>
          </form>

          {tracked && (
            <div className="panel panel--pad stack" style={{ marginTop: '1.4rem' }}>
              <div className="between">
                <div>
                  <span className="eyebrow eyebrow--bare">{tracked.reference}</span>
                  <h3 style={{ fontSize: 'var(--fs-lg)', marginTop: '0.3rem' }}>{tracked.productType}</h3>
                  <p className="tiny" style={{ marginTop: '0.3rem' }}>
                    Requested {date(tracked.createdAt)} · updated {date(tracked.updatedAt)}
                  </p>
                </div>
                <StatusChip status={tracked.status} label={BESPOKE_STATUS_LABELS[tracked.status] ?? humanise(tracked.status)} />
              </div>
              {tracked.quotePkr !== null && (
                <div className="notice notice--info">
                  Quotation: <strong>{pkr(tracked.quotePkr)}</strong>
                  {tracked.quoteNotes ? ` — ${tracked.quoteNotes}` : ''}
                </div>
              )}
              {tracked.atelierNote && <p className="lead">{tracked.atelierNote}</p>}
              <ol className="pipeline">
                {['requested', 'under_review', 'quotation', 'approved', 'production', 'quality_check', 'dispatched', 'delivered'].map(
                  (stage) => {
                    const stages = ['requested', 'under_review', 'quotation', 'approved', 'production', 'quality_check', 'dispatched', 'delivered'];
                    const current = stages.indexOf(tracked.status);
                    const index = stages.indexOf(stage);
                    const state = tracked.status === 'rejected' ? 'off' : index < current ? 'done' : index === current ? 'now' : 'off';
                    return (
                      <li key={stage} className={`pipeline__step is-${state}`}>
                        <span />
                        {BESPOKE_STATUS_LABELS[stage]}
                      </li>
                    );
                  }
                )}
              </ol>
              <div className="row">
                <WhatsAppLink
                  className="btn btn--outline btn--sm"
                  label="Ask for an update"
                  message={`Assalam-o-Alaikum, I am checking on bespoke request ${tracked.reference}.`}
                />
              </div>
            </div>
          )}

          <p className="hint" style={{ marginTop: '1.2rem' }}>
            Can’t find it?{' '}
            <Link to="/contact" className="inline-link">
              Contact the atelier
            </Link>{' '}
            or message the reference on WhatsApp.
          </p>
        </div>
      </section>
    </>
  );
}
