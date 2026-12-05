import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApi, useDebounced } from '../../lib/useApi';
import { date, humanise, ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, pkr } from '../../lib/format';
import { ErrorPanel, LoadingBlock, StatusChip } from '../../components/ui';
import { Icon } from '../../components/Icons';
import { AdminPage, AdminTable } from './AdminUI';
import { downloadCsv } from '../../lib/download';

interface AdminOrderRow {
  id: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  total_pkr: number;
  status: string;
  payment_status: string;
  payment_method: string;
  created_at: string;
  item_count: number;
}

const STATUSES = ['placed', 'confirmed', 'in_production', 'quality_check', 'dispatched', 'delivered', 'cancelled'];

export function AdminOrders() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState(() => searchParams.get('q') ?? '');
  const requestedStatus = searchParams.get('status') ?? 'all';
  const status = STATUSES.includes(requestedStatus) ? requestedStatus : 'all';
  const debounced = useDebounced(query, 300);
  const params = new URLSearchParams();
  if (status !== 'all') params.set('status', status);
  if (debounced.trim()) params.set('q', debounced.trim());
  const suffix = params.toString();
  const { data, loading, error, reload } = useApi<{ items: AdminOrderRow[] }>(
    `/api/admin/orders${suffix ? `?${suffix}` : ''}`,
    [suffix]
  );

  const changeStatus = (value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value === 'all') next.delete('status');
    else next.set('status', value);
    setSearchParams(next, { replace: true });
  };

  return (
    <AdminPage
      eyebrow="Orders"
      title="The order book."
      lead="Only the next allowed status is accepted by the server. Cancelling an order returns its stock to the ledger."
    >
      <div className="admin-toolbar">
        <label className="sort-field">
          <span className="sr-only">Filter by status</span>
          <select className="select" value={status} onChange={(event) => changeStatus(event.target.value)}>
            <option value="all">All statuses</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {ORDER_STATUS_LABELS[value] ?? humanise(value)}
              </option>
            ))}
          </select>
        </label>
        <label className="search-field">
          <span className="sr-only">Search orders</span>
          <input
            className="input"
            type="search"
            placeholder="Order number, customer or phone"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <button type="button" className="btn btn--outline btn--sm" onClick={reload}>
          Refresh
        </button>
        <button
          type="button"
          className="btn btn--outline btn--sm"
          disabled={!data || data.items.length === 0}
          onClick={() =>
            data &&
            downloadCsv(
              `orders-${new Date().toISOString().slice(0, 10)}.csv`,
              ['Order', 'Customer', 'Phone', 'Items', 'Total PKR', 'Payment', 'Status', 'Placed'],
              data.items.map((order) => [
                order.order_number,
                order.customer_name,
                order.customer_phone,
                order.item_count,
                order.total_pkr,
                order.payment_status,
                order.status,
                order.created_at
              ])
            )
          }
        >
          <Icon name="download" size={14} /> Orders CSV
        </button>
      </div>

      {error && <ErrorPanel message={error} onRetry={reload} />}
      {loading && !data && <LoadingBlock label="Reading the order book…" />}

      {data && (
        <AdminTable head={['Order', 'Customer', 'Items', 'Value', 'Payment', 'Status', 'Placed']} empty="No orders match this filter.">
          {data.items.length > 0
            ? data.items.map((order) => (
                <tr key={order.id}>
                  <td>
                    <Link to={`/admin/orders/${order.id}`} className="admin-link mono">
                      {order.order_number}
                    </Link>
                  </td>
                  <td>
                    {order.customer_name}
                    <span className="admin-table-sub">{order.customer_phone}</span>
                  </td>
                  <td>{order.item_count}</td>
                  <td>{pkr(order.total_pkr)}</td>
                  <td>
                    <span className={`chip chip--${order.payment_status === 'paid' ? 'ok' : order.payment_status === 'refunded' ? 'plain' : 'warn'}`}>
                      {PAYMENT_STATUS_LABELS[order.payment_status] ?? humanise(order.payment_status)}
                    </span>
                  </td>
                  <td>
                    <StatusChip status={order.status} label={ORDER_STATUS_LABELS[order.status] ?? humanise(order.status)} />
                  </td>
                  <td className="muted">{date(order.created_at)}</td>
                </tr>
              ))
            : null}
        </AdminTable>
      )}
    </AdminPage>
  );
}
