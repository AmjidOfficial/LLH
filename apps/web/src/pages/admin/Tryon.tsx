import { useState } from 'react';
import { api, errorMessage } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { can } from '../../lib/types';
import { date } from '../../lib/format';
import { ErrorPanel, LoadingBlock, StatusChip } from '../../components/ui';
import { Icon } from '../../components/Icons';
import { AdminPage, AdminTable, StatCard } from './AdminUI';

interface EngineStatus {
  provider: string;
  configured: boolean;
  health: { ok: boolean; detail: string };
  queue: number;
  running: number;
}

interface AdminJob {
  id: string;
  reference: string;
  productTitle: string | null;
  status: string;
  provider: string | null;
  error: string | null;
  attempts: number;
  createdAt: string;
  expiresAt: string;
  finishedAt: string | null;
  resultUrl: string | null;
  hasSource: boolean;
}

export function AdminTryon() {
  const { user } = useAuth();
  const { notify } = useToast();
  const engine = useApi<EngineStatus>('/api/admin/tryon/engine');
  const jobs = useApi<{ items: AdminJob[] }>('/api/admin/tryon/jobs');
  const [busyId, setBusyId] = useState<string | null>(null);
  const admin = can(user?.role, 'tryon:admin');

  async function retry(job: AdminJob) {
    setBusyId(job.id);
    try {
      const result = await api<{ processed: number }>(`/api/admin/tryon/jobs/${job.id}/retry`, { method: 'POST' });
      notify(result.processed ? 'Job requeued and processed.' : 'Job requeued; the engine is still unavailable or busy.');
      jobs.reload();
      engine.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function remove(job: AdminJob) {
    if (!window.confirm(`Delete job ${job.reference}? Any stored source and result images are deleted with it.`)) return;
    setBusyId(job.id);
    try {
      await api(`/api/admin/tryon/jobs/${job.id}`, { method: 'DELETE' });
      notify('Job deleted.');
      jobs.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AdminPage
      eyebrow="Try-on engine"
      title="Jobs, health and retention."
      lead="The studio states plainly when the engine is unavailable. This console shows the real queue state from the local database and the worker health check — never a simulated result."
      actions={
        <button
          type="button"
          className="btn btn--outline btn--sm"
          onClick={() => {
            engine.reload();
            jobs.reload();
          }}
        >
          <Icon name="arrow" size={14} /> Refresh
        </button>
      }
    >
      <section className="stat-grid" style={{ marginBottom: '1.8rem' }}>
        <StatCard
          label="Engine"
          value={engine.data ? (engine.data.configured ? 'Configured' : 'Unavailable') : '…'}
          note={engine.data?.health.detail ?? 'Reading worker health…'}
          tone={engine.data?.configured && engine.data.health.ok ? 'ok' : 'warn'}
        />
        <StatCard label="Provider" value={engine.data?.provider ?? '—'} note="Adapter name reported by the worker config." />
        <StatCard label="Queued" value={engine.data?.queue ?? '—'} note="Jobs waiting for a worker slot." tone={(engine.data?.queue ?? 0) > 0 ? 'warn' : undefined} />
        <StatCard label="Running" value={engine.data?.running ?? '—'} note="Jobs currently being processed." />
      </section>

      {engine.error && <ErrorPanel message={engine.error} onRetry={engine.reload} />}

      {jobs.error && <ErrorPanel message={jobs.error} onRetry={jobs.reload} />}
      {jobs.loading && !jobs.data && <LoadingBlock label="Reading try-on jobs…" />}

      <AdminTable
        head={
          <tr>
            <th>Job</th>
            <th>Piece</th>
            <th>Status</th>
            <th>Created</th>
            <th>Expires</th>
            <th>Images</th>
            {admin && <th />}
          </tr>
        }
        empty={jobs.data && jobs.data.items.length === 0 ? 'No try-on jobs have been requested yet.' : undefined}
      >
        {(jobs.data?.items ?? []).map((job) => (
          <tr key={job.id}>
            <td>
              <strong>{job.reference}</strong>
              <div className="admin-table-sub">{job.provider ?? 'No provider'} · {job.attempts} attempt{job.attempts === 1 ? '' : 's'}</div>
              {job.error && <div className="admin-table-sub" style={{ color: 'var(--danger)' }}>{job.error}</div>}
            </td>
            <td>{job.productTitle ?? '—'}</td>
            <td>
              <StatusChip status={job.status} />
            </td>
            <td className="tiny">{date(job.createdAt)}</td>
            <td className="tiny">{date(job.expiresAt)}</td>
            <td className="tiny">
              {job.hasSource ? 'Source stored' : 'Source removed'}
              {job.resultUrl && (
                <>
                  {' · '}
                  <a className="admin-link" href={job.resultUrl} target="_blank" rel="noreferrer noopener">
                    Result
                  </a>
                </>
              )}
            </td>
            {admin && (
              <td>
                <div className="row" style={{ gap: '0.35rem' }}>
                  {job.status !== 'succeeded' && (
                    <button type="button" className="btn btn--outline btn--sm" disabled={busyId === job.id} onClick={() => retry(job)}>
                      Retry
                    </button>
                  )}
                  <button type="button" className="btn btn--danger btn--sm" disabled={busyId === job.id} onClick={() => remove(job)}>
                    <Icon name="trash" size={13} />
                  </button>
                </div>
              </td>
            )}
          </tr>
        ))}
      </AdminTable>

      <p className="hint" style={{ marginTop: '1rem' }}>
        Source photographs are private and are deleted when a job is deleted or its retention window expires.
        Result files are served through short-lived signed URLs.
      </p>
    </AdminPage>
  );
}
