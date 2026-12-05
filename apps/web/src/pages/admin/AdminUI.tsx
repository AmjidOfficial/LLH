import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export function AdminPage({
  eyebrow,
  title,
  lead,
  actions,
  children
}: {
  eyebrow: string;
  title: ReactNode;
  lead?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="admin-page">
      <header className="admin-head">
        <div>
          <span className="eyebrow eyebrow--bare">{eyebrow}</span>
          <h1>{title}</h1>
          {lead && <p className="admin-head__lead">{lead}</p>}
        </div>
        {actions && <div className="admin-head__actions">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  note,
  tone = 'plain',
  to
}: {
  label: string;
  value: ReactNode;
  note?: string;
  tone?: 'plain' | 'ok' | 'warn' | 'danger';
  to?: string;
}) {
  const body = (
    <>
      <span className="tiny">{label}</span>
      <strong>{value}</strong>
      {note && <span className="stat-card__note">{note}</span>}
    </>
  );
  const className = `stat-card stat-card--${tone}${to ? ' stat-card--link' : ''}`;
  return to ? (
    <Link to={to} className={className}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

export function PanelTitle({ title, side }: { title: ReactNode; side?: ReactNode }) {
  return (
    <div className="admin-panel-head">
      <h2>{title}</h2>
      {side}
    </div>
  );
}

export function AdminTable({
  head,
  children,
  empty
}: {
  head: ReactNode[] | ReactNode;
  children?: ReactNode;
  empty?: string | null;
}) {
  const cells = Array.isArray(head) ? head : [head];
  const headRow = Array.isArray(head) ? <tr>{head.map((cell, index) => <th key={index}>{cell}</th>)}</tr> : head;
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>{headRow}</thead>
        <tbody>
          {children ?? (
            <tr>
              <td colSpan={cells.length} className="admin-table-empty">
                {empty ?? 'Nothing here yet.'}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
