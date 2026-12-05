import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, errorMessage } from '../lib/api';
import { useApi } from '../lib/useApi';
import { useToast } from '../context/ToastContext';
import type { PublicProduct, TryonConfig, TryonJob } from '../lib/types';
import { dateTime, TRYON_STATUS_LABELS, humanise } from '../lib/format';
import { LoadingBlock, PageHead, WhatsAppLink } from '../components/ui';
import { Icon } from '../components/Icons';

const TERMINAL = ['succeeded', 'failed', 'expired'];

export function StudioPage() {
  const [params] = useSearchParams();
  const { notify } = useToast();
  const config = useApi<TryonConfig>('/api/tryon/config');
  const products = useApi<{ items: PublicProduct[] }>('/api/products?limit=48');
  const tryonPieces = useMemo(
    () => (products.data?.items ?? []).filter((product) => product.tryonEnabled),
    [products.data]
  );

  const preselected = useMemo(() => {
    const slug = params.get('product');
    return tryonPieces.find((product) => product.slug === slug) ?? tryonPieces[0] ?? null;
  }, [params, tryonPieces]);

  const [productId, setProductId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [job, setJob] = useState<TryonJob | null>(null);
  const [deleting, setDeleting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (preselected) setProductId(preselected.id);
  }, [preselected]);

  useEffect(() => {
    if (!job || TERMINAL.includes(job.status)) return;
    const jobId = job.id;
    const timer = setInterval(async () => {
      try {
        const data = await api<{ job: TryonJob }>(`/api/tryon/jobs/${jobId}`);
        setJob(data.job);
      } catch {
        // transient polling failure — keep the last known state
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [job?.id, job?.status]);

  const available = config.data?.available ?? false;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    if (!config.data) return;
    if (!productId) {
      setFormError('Choose a piece that has try-on open.');
      return;
    }
    if (!file) {
      setFormError('Choose a photograph of yourself.');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setFormError('Use a JPEG, PNG or WebP photograph.');
      return;
    }
    if (file.size > config.data.requirements.maxSizeMb * 1024 * 1024) {
      setFormError(`Keep the photograph under ${config.data.requirements.maxSizeMb} MB.`);
      return;
    }
    if (!consent) {
      setFormError('Explicit consent is required before a photograph is processed.');
      return;
    }
    const body = new FormData();
    body.append('photo', file);
    body.append('productId', productId);
    body.append('consent', 'true');
    setSubmitting(true);
    try {
      const data = await api<{ job: TryonJob; message: string }>('/api/tryon/jobs', {
        method: 'POST',
        body
      });
      setJob(data.job);
      notify(data.message);
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function deleteJob() {
    if (!job) return;
    setDeleting(true);
    try {
      await api(`/api/tryon/jobs/${job.id}`, { method: 'DELETE' });
      setJob(null);
      notify('Your photograph and result have been deleted.');
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <PageHead
        eyebrow="Atelier studio"
        title={
          <>
            Preview a piece,
            <br />
            <span className="italic" style={{ color: 'var(--brass-bright)' }}>
              honestly.
            </span>
          </>
        }
        lead="A self-hosted virtual try-on pipeline: real garment photograph, real customer photograph, private processing. If the GPU engine is not connected, the studio says so — it never shows a composite as a result."
        breadcrumb={[{ label: 'Home', to: '/' }, { label: 'Try-on studio' }]}
      >
        <div className="row" style={{ marginTop: '1.6rem' }}>
          <span className={`chip ${available ? 'chip--ok' : 'chip--warn'}`}>
            {config.loading ? 'Checking engine…' : available ? 'Engine connected' : 'Engine awaiting GPU worker'}
          </span>
          <span className="tiny">Retention {config.data?.retentionHours ?? 24} h · {config.data?.jobsPerHour ?? 6} jobs / hour</span>
        </div>
      </PageHead>

      <section className="section">
        <div className="wrap studio-layout">
          <div className="studio-main">
            <div className="panel panel--pad stack">
              <div className="between">
                <div>
                  <span className="eyebrow eyebrow--bare">Step 01</span>
                  <h2 style={{ fontSize: 'var(--fs-xl)', marginTop: '0.4rem' }}>Choose a piece &amp; photograph</h2>
                </div>
                <span className="tiny">Private by design</span>
              </div>

              {!available && (
                <div className="notice notice--error">
                  <Icon name="shield" size={18} />
                  <span>
                    <strong>The try-on engine is not connected in this environment.</strong>
                    <br />
                    {config.data?.reason ?? 'No GPU worker is configured.'} No result can be produced
                    until a real worker and model are connected and tested.
                  </span>
                </div>
              )}

              <form className="stack" onSubmit={submit}>
                <div className="form-grid">
                  <div className="field span-2">
                    <label htmlFor="tryon-product">Catalogue piece</label>
                    <select
                      id="tryon-product"
                      className="select"
                      value={productId}
                      onChange={(event) => setProductId(event.target.value)}
                      disabled={!available || tryonPieces.length === 0}
                    >
                      {tryonPieces.length === 0 && <option value="">No piece has try-on open yet</option>}
                      {tryonPieces.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.title} · {product.sku}
                        </option>
                      ))}
                    </select>
                    <span className="hint">
                      A piece becomes eligible when the atelier sets a real garment photograph and opens
                      try-on for it. Catalogue illustrations alone cannot be used.
                    </span>
                  </div>
                  <div className="field span-2">
                    <label htmlFor="tryon-photo">Your photograph</label>
                    <input
                      ref={fileRef}
                      id="tryon-photo"
                      className="input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                      disabled={!available}
                    />
                    <span className="hint">
                      {config.data?.requirements.minResolution ?? '860 × 1000 px'} minimum ·{' '}
                      {config.data?.requirements.maxSizeMb ?? 8} MB max · JPEG, PNG or WebP. Stored in
                      private storage and deleted after {config.data?.retentionHours ?? 24} hours.
                    </span>
                  </div>
                </div>

                <label className="check">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(event) => setConsent(event.target.checked)}
                    disabled={!available}
                  />
                  <span>
                    I consent to this photograph being processed for a try-on preview. I confirm it is my
                    own photograph or that I have the person’s permission. I understand it will not be
                    published or used for model training.
                  </span>
                </label>

                {formError && <div className="notice notice--error">{formError}</div>}

                <div className="row">
                  <button type="submit" className="btn btn--gold" disabled={!available || submitting}>
                    {submitting ? 'Queuing…' : 'Create try-on job'}
                  </button>
                  <WhatsAppLink
                    className="btn btn--outline"
                    label="Ask the atelier instead"
                    message="Assalam-o-Alaikum, I would like to see a leather piece on me. Can you help?"
                  />
                </div>
                {!available && (
                  <p className="hint">
                    Submission is disabled because no genuine result could be produced. The atelier can
                    still advise on fit and finish on WhatsApp.
                  </p>
                )}
              </form>
            </div>

            {job && (
              <div className="panel panel--pad stack studio-result">
                <div className="between">
                  <div>
                    <span className="eyebrow eyebrow--bare">Job {job.reference}</span>
                    <h3 style={{ fontSize: 'var(--fs-xl)', marginTop: '0.4rem' }}>{job.productTitle ?? 'Try-on'}</h3>
                  </div>
                  <span
                    className={`chip ${
                      job.status === 'succeeded'
                        ? 'chip--ok'
                        : job.status === 'failed' || job.status === 'expired'
                          ? 'chip--danger'
                          : 'chip--warn'
                    }`}
                  >
                    {TRYON_STATUS_LABELS[job.status] ?? humanise(job.status)}
                  </span>
                </div>

                <div className="studio-result__images">
                  <figure>
                    <div className="studio-frame">
                      {job.sourceUrl ? <img src={job.sourceUrl} alt="Your uploaded photograph" /> : <span className="plate__empty">Source expired</span>}
                    </div>
                    <figcaption>Your photograph</figcaption>
                  </figure>
                  <figure>
                    <div className="studio-frame studio-frame--result">
                      {job.resultUrl ? (
                        <img src={job.resultUrl} alt="Try-on result" />
                      ) : (
                        <div className="studio-pending">
                          <span className="spinner spinner--light" />
                          <span>
                            {job.status === 'failed'
                              ? 'The engine could not produce a result.'
                              : job.status === 'expired'
                                ? 'This job expired and its files were deleted.'
                                : 'Waiting for the atelier engine…'}
                          </span>
                        </div>
                      )}
                    </div>
                    <figcaption>Atelier result</figcaption>
                  </figure>
                </div>

                {job.error && <div className="notice notice--error">{job.error}</div>}

                <div className="between">
                  <span className="hint">
                    Photos are deleted automatically on {dateTime(job.expiresAt)}.
                  </span>
                  <div className="row">
                    {job.resultUrl && (
                      <a className="btn btn--outline btn--sm" href={job.resultUrl} download>
                        <Icon name="download" size={15} /> Download
                      </a>
                    )}
                    <button type="button" className="btn btn--danger btn--sm" onClick={deleteJob} disabled={deleting}>
                      <Icon name="trash" size={15} /> {deleting ? 'Deleting…' : 'Delete now'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="studio-steps">
              {[
                ['01', 'Upload', 'A full-torso photograph with even light. File type, size and dimensions are validated before anything is queued.'],
                ['02', 'Queue', 'An idempotent job is created server-side and dispatched to a separately deployable GPU worker.'],
                ['03', 'Render', 'A commercially licensed open-source try-on model runs on rented GPU compute, outside the web runtime.'],
                ['04', 'Preview', 'A genuine generated image returns to private storage, accessed through a short-lived signed URL.'],
                ['05', 'Delete', 'Your source and result are deleted after the retention window, or immediately when you ask.']
              ].map(([no, title, body]) => (
                <div key={no} className="studio-step">
                  <span className="step__no">{no}</span>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </div>
              ))}
            </div>
          </div>

          <aside className="studio-side">
            <div className="panel panel--pad stack">
              <span className="eyebrow eyebrow--bare">Photograph guidance</span>
              <ul className="feature-list" style={{ marginTop: 0 }}>
                {(config.data?.requirements.guidance ?? [
                  'Stand facing the camera with your full torso visible.',
                  'Use even light and a plain background where possible.',
                  'Wear fitted clothing so shoulders and arms are readable.'
                ]).map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div className="panel panel--pad stack">
              <span className="eyebrow eyebrow--bare">Privacy rules</span>
              <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
                Photographs are stored privately, never published, and never used to train a model
                without separate, explicit consent. You can delete a job at any time. Retention is{' '}
                {config.data?.retentionHours ?? 24} hours by default.
              </p>
              <ul className="feature-list" style={{ marginTop: 0 }}>
                <li>Consent is required before processing.</li>
                <li>Signed, expiring URLs only.</li>
                <li>No training, no resale, no public gallery.</li>
              </ul>
            </div>
            <div className="panel panel--pad stack">
              <span className="eyebrow eyebrow--bare">Engine status</span>
              {config.loading ? (
                <LoadingBlock label="Checking…" />
              ) : (
                <>
                  <div className="row">
                    <span className={`chip ${available ? 'chip--ok' : 'chip--warn'}`}>
                      {available ? 'Connected' : 'Not connected'}
                    </span>
                    <span className="tiny">Provider: {config.data?.provider ?? 'unknown'}</span>
                  </div>
                  <p className="hint">{config.data?.reason ?? 'A GPU worker has not been attached to this environment.'}</p>
                  <Link to="/contact" className="link">
                    Talk to the atelier
                    <Icon name="arrow" size={14} />
                  </Link>
                </>
              )}
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}
