import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../lib/api';
import { useApi } from '../lib/useApi';
import { useAuth } from '../context/AuthContext';
import type { Review } from '../lib/types';
import { date } from '../lib/format';
import { EmptyState, FieldError, LoadingBlock, PageHead, Stars } from '../components/ui';

export function ReviewsPage() {
  const { user } = useAuth();
  const reviews = useApi<{ items: Review[] }>('/api/reviews');
  const [rating, setRating] = useState('5');
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!consent) {
      setError('Please confirm consent to publish your review.');
      return;
    }
    setBusy(true);
    try {
      await api('/api/reviews', {
        method: 'POST',
        body: {
          rating: Number(rating),
          title: title || undefined,
          body,
          authorName: user ? undefined : name,
          consent: true
        }
      });
      setSent(true);
      setBody('');
      setTitle('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHead
        eyebrow="Reviews"
        title={
          <>
            Words from people
            <br />
            <span className="italic" style={{ color: 'var(--brass-bright)' }}>
              who wear the house.
            </span>
          </>
        }
        lead="Every review is read by the atelier before publication. We do not invent testimonials; if there are none yet, this page will say so."
        breadcrumb={[{ label: 'Home', to: '/' }, { label: 'Reviews' }]}
      />

      <section className="section">
        <div className="wrap review-page">
          <div>
            {reviews.loading && <LoadingBlock />}
            {reviews.error && <div className="notice notice--error">{reviews.error}</div>}
            {reviews.data && reviews.data.items.length === 0 && (
              <EmptyState title="No published reviews yet.">
                Reviews appear here only after moderation. You can submit the first one — the atelier
                will read it before publishing.
              </EmptyState>
            )}
            <div className="review-list">
              {(reviews.data?.items ?? []).map((review) => (
                <article key={review.id} className="panel panel--pad review-card">
                  <Stars rating={review.rating} />
                  {review.title && <h3>{review.title}</h3>}
                  <p>{review.body}</p>
                  <span className="tiny">
                    {review.authorName}
                    {review.productTitle ? ` · ${review.productTitle}` : ''} · {date(review.createdAt)}
                  </span>
                </article>
              ))}
            </div>
          </div>

          <form className="panel panel--pad stack" onSubmit={submit}>
            <span className="eyebrow eyebrow--bare">Write a review</span>
            <p className="hint">
              Reviews may relate to a specific piece or to your commission experience. Keep it honest —
              the atelier reads every submission.
            </p>
            <div className="field">
              <label htmlFor="r-rating">Rating</label>
              <select id="r-rating" className="select" value={rating} onChange={(e) => setRating(e.target.value)}>
                <option value="5">5 — Exceptional</option>
                <option value="4">4 — Very good</option>
                <option value="3">3 — Good</option>
                <option value="2">2 — Fair</option>
                <option value="1">1 — Poor</option>
              </select>
            </div>
            {!user && (
              <div className="field">
                <label htmlFor="r-name">Name to show</label>
                <input id="r-name" className="input" required value={name} onChange={(e) => setName(e.target.value)} />
              </div>
            )}
            <div className="field">
              <label htmlFor="r-title">Headline (optional)</label>
              <input id="r-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="r-body">Your review</label>
              <textarea
                id="r-body"
                className="textarea"
                required
                minLength={20}
                placeholder="At least a sentence about the leather, fit or service."
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            </div>
            <label className="check">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>I agree that this review may be published after moderation.</span>
            </label>
            <FieldError message={error} />
            {sent && (
              <div className="notice notice--ok">
                Thank you — your review is waiting for atelier moderation and will appear once approved.
              </div>
            )}
            <button type="submit" className="btn btn--ink" disabled={busy}>
              {busy ? 'Sending…' : 'Submit review'}
            </button>
            <p className="hint">
              Prefer to speak privately?{' '}
              <Link to="/contact" className="inline-link">
                Contact the atelier
              </Link>
              .
            </p>
          </form>
        </div>
      </section>
    </>
  );
}
