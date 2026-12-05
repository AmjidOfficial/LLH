import { useState } from 'react';
import { api, errorMessage } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { can } from '../../lib/types';
import type { Review } from '../../lib/types';
import { date } from '../../lib/format';
import { ErrorPanel, LoadingBlock, Stars, StatusChip } from '../../components/ui';
import { Icon } from '../../components/Icons';
import { AdminPage } from './AdminUI';

const FILTERS = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'all', label: 'All' }
];

export function AdminReviews() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [status, setStatus] = useState('pending');
  const { data, loading, error, reload } = useApi<{ items: Review[] }>(`/api/admin/reviews?status=${status}`, [status]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const moderate = can(user?.role, 'reviews:moderate');

  async function setReviewStatus(review: Review, next: 'approved' | 'rejected' | 'pending') {
    setBusyId(review.id);
    try {
      await api(`/api/admin/reviews/${review.id}`, { method: 'PATCH', body: { status: next } });
      notify(`Review ${next}.`);
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function remove(review: Review) {
    if (!window.confirm('Delete this review permanently?')) return;
    setBusyId(review.id);
    try {
      await api(`/api/admin/reviews/${review.id}`, { method: 'DELETE' });
      notify('Review deleted.');
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AdminPage
      eyebrow="Reviews"
      title="Moderated by hand, never invented."
      lead="Only approved reviews are public. The storefront reads exactly the status set here — there is no auto-approval."
      actions={
        <button type="button" className="btn btn--outline btn--sm" onClick={reload}>
          <Icon name="arrow" size={14} /> Refresh
        </button>
      }
    >
      <div className="admin-tabs" style={{ marginBottom: '1.6rem' }}>
        {FILTERS.map((filter) => (
          <button
            key={filter.value}
            type="button"
            className={`admin-tab ${status === filter.value ? 'is-on' : ''}`}
            onClick={() => setStatus(filter.value)}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {error && <ErrorPanel message={error} onRetry={reload} />}
      {loading && !data && <LoadingBlock label="Reading reviews…" />}
      {data && data.items.length === 0 && (
        <div className="panel panel--pad">
          <p className="muted">No {status === 'all' ? '' : `${status} `}reviews.</p>
        </div>
      )}

      <div className="stack" style={{ gap: '1rem' }}>
        {(data?.items ?? []).map((review) => (
          <article key={review.id} className="panel panel--pad">
            <div className="between" style={{ alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap' }}>
              <div>
                <Stars rating={review.rating} />
                {review.title && <h3 style={{ fontSize: 'var(--fs-md)', marginTop: '0.4rem' }}>{review.title}</h3>}
                <p className="muted" style={{ marginTop: '0.5rem' }}>{review.body}</p>
                <p className="tiny" style={{ marginTop: '0.6rem' }}>
                  {review.authorName}
                  {review.productTitle ? ` · ${review.productTitle}` : ''} · {date(review.createdAt)}
                </p>
              </div>
              <div className="stack" style={{ gap: '0.5rem', minWidth: '170px' }}>
                <StatusChip status={review.status ?? 'pending'} />
                {moderate && (
                  <div className="stack" style={{ gap: '0.4rem' }}>
                    {review.status !== 'approved' && (
                      <button type="button" className="btn btn--gold btn--sm" disabled={busyId === review.id} onClick={() => setReviewStatus(review, 'approved')}>
                        Approve
                      </button>
                    )}
                    {review.status !== 'rejected' && (
                      <button type="button" className="btn btn--outline btn--sm" disabled={busyId === review.id} onClick={() => setReviewStatus(review, 'rejected')}>
                        Reject
                      </button>
                    )}
                    {review.status !== 'pending' && (
                      <button type="button" className="btn btn--ghost btn--sm" disabled={busyId === review.id} onClick={() => setReviewStatus(review, 'pending')}>
                        Return to pending
                      </button>
                    )}
                    <button type="button" className="btn btn--danger btn--sm" disabled={busyId === review.id} onClick={() => remove(review)}>
                      <Icon name="trash" size={13} /> Delete
                    </button>
                  </div>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
    </AdminPage>
  );
}
