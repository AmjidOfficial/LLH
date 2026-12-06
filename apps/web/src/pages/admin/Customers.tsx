import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../../lib/useApi';
import { date, pkr, whatsappLink } from '../../lib/format';
import { ErrorPanel, LoadingBlock } from '../../components/ui';
import { Icon } from '../../components/Icons';
import { AdminPage, AdminTable } from './AdminUI';

interface CustomerRow {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  createdAt: string;
  orderCount: number;
  spendPkr: number;
}

export function AdminCustomers() {
  const { data, loading, error, reload } = useApi<{ items: CustomerRow[] }>('/api/admin/customers');
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    const items = data?.items ?? [];
    if (!term) return items;
    return items.filter((row) =>
      [row.fullName, row.email, row.phone ?? ''].some((value) => value.toLowerCase().includes(term))
    );
  }, [data, query]);

  return (
    <AdminPage
      eyebrow="Customers"
      title="Registered accounts."
      lead="Customers who registered or checked out online. Guests who order without an account still appear in Orders with their contact details."
      actions={
        <button type="button" className="btn btn--outline btn--sm" onClick={reload}>
          <Icon name="arrow" size={14} /> Refresh
        </button>
      }
    >
      <div className="admin-toolbar">
        <label className="search-field">
          <Icon name="users" size={16} />
          <input
            type="search"
            placeholder="Search name, email or phone"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <span className="tiny">{rows.length} shown</span>
      </div>

      {error && <ErrorPanel message={error} onRetry={reload} />}
      {loading && !data && <LoadingBlock label="Reading customers…" />}

      <AdminTable
        head={
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Phone</th>
            <th>Orders</th>
            <th>Paid spend</th>
            <th>Joined</th>
          </tr>
        }
        empty={data && rows.length === 0 ? 'No customer accounts match this view.' : undefined}
      >
        {rows.map((row) => (
          <tr key={row.id}>
            <td><strong>{row.fullName}</strong></td>
            <td className="tiny">{row.email}</td>
            <td className="tiny">
              {row.phone ? (
                <a className="admin-link" href={whatsappLink(row.phone, 'Assalam-o-Alaikum from Legacy Leather House.')} target="_blank" rel="noreferrer noopener">
                  {row.phone}
                </a>
              ) : (
                '—'
              )}
            </td>
            <td>
              {row.orderCount > 0 ? (
                <Link
                  className="admin-link"
                  to={`/admin/orders?q=${encodeURIComponent(row.phone ?? row.fullName)}`}
                  title="Open this customer's orders"
                >
                  {row.orderCount}
                </Link>
              ) : (
                row.orderCount
              )}
            </td>
            <td>{pkr(row.spendPkr)}</td>
            <td className="tiny">{date(row.createdAt)}</td>
          </tr>
        ))}
      </AdminTable>
    </AdminPage>
  );
}
