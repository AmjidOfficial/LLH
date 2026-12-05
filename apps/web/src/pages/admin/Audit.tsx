import { useState } from 'react';
import { useApi } from '../../lib/useApi';
import { dateTime } from '../../lib/format';
import type { AuditEntry } from '../../lib/types';
import { ErrorPanel, LoadingBlock } from '../../components/ui';
import { Icon } from '../../components/Icons';
import { AdminPage, AdminTable } from './AdminUI';

const ENTITIES = ['', 'product', 'post', 'review', 'order', 'bespoke', 'settings', 'user', 'tryon_job', 'stock'];

export function AdminAudit() {
  const [entity, setEntity] = useState('');
  const [limit, setLimit] = useState(100);
  const { data, loading, error, reload } = useApi<{ items: AuditEntry[] }>(
    `/api/admin/audit?limit=${limit}${entity ? `&entity=${encodeURIComponent(entity)}` : ''}`,
    [entity, limit]
  );

  return (
    <AdminPage
      eyebrow="Audit log"
      title="Who changed what, and when."
      lead="Every write action through the admin API records an audit entry with the actor, entity and a summary of the change. Entries are append-only from the application."
      actions={
        <button type="button" className="btn btn--outline btn--sm" onClick={reload}>
          <Icon name="arrow" size={14} /> Refresh
        </button>
      }
    >
      <div className="admin-toolbar">
        <label className="field" style={{ margin: 0 }}>
          <span className="label">Entity</span>
          <select className="select" value={entity} onChange={(e) => setEntity(e.target.value)}>
            {ENTITIES.map((value) => (
              <option key={value || 'all'} value={value}>
                {value || 'All entities'}
              </option>
            ))}
          </select>
        </label>
        <label className="field" style={{ margin: 0 }}>
          <span className="label">Show</span>
          <select className="select" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
            <option value={50}>Last 50</option>
            <option value={100}>Last 100</option>
            <option value={200}>Last 200</option>
          </select>
        </label>
      </div>

      {error && <ErrorPanel message={error} onRetry={reload} />}
      {loading && !data && <LoadingBlock label="Reading audit entries…" />}

      <AdminTable
        head={
          <tr>
            <th>When</th>
            <th>Actor</th>
            <th>Action</th>
            <th>Entity</th>
            <th>Details</th>
            <th>IP</th>
          </tr>
        }
        empty={data && data.items.length === 0 ? 'No audit entries for this filter.' : undefined}
      >
        {(data?.items ?? []).map((entry) => (
          <tr key={entry.id}>
            <td className="tiny">{dateTime(entry.createdAt)}</td>
            <td className="tiny">{entry.actorEmail ?? 'system'}</td>
            <td><strong>{entry.action}</strong></td>
            <td className="tiny">
              {entry.entity}
              {entry.entityId && <div className="admin-table-sub mono">{entry.entityId}</div>}
            </td>
            <td className="tiny">
              {Object.keys(entry.details).length > 0 ? (
                <details>
                  <summary className="admin-link">View</summary>
                  <pre className="admin-pre">{JSON.stringify(entry.details, null, 2)}</pre>
                </details>
              ) : (
                '—'
              )}
            </td>
            <td className="tiny mono">{entry.ip ?? '—'}</td>
          </tr>
        ))}
      </AdminTable>
    </AdminPage>
  );
}
