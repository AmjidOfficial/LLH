import { Link } from 'react-router-dom';
import { useApi } from '../../lib/useApi';
import type { Overview } from '../../lib/types';
import { can } from '../../lib/types';
import { useAuth } from '../../context/AuthContext';
import { dateTime, humanise, ORDER_STATUS_LABELS, pkr, relative } from '../../lib/format';
import { ErrorPanel, LoadingBlock, StatusChip } from '../../components/ui';
import { Icon } from '../../components/Icons';
import { AdminPage, AdminTable, PanelTitle, StatCard } from './AdminUI';

export function AdminOverview() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useApi<Overview>('/api/admin/overview');

  if (loading && !data) {
    return (
      <AdminPage eyebrow="Console" title="The house at a glance.">
        <LoadingBlock label="Reading the ledger…" />
      </AdminPage>
    );
  }
  if (error || !data) {
    return (
      <AdminPage eyebrow="Console" title="The house at a glance.">
        <ErrorPanel message={error ?? 'The overview could not be loaded.'} onRetry={reload} />
      </AdminPage>
    );
  }

  const maxSeller = Math.max(1, ...data.bestSellers.map((seller) => seller.qty));
  const pos = data.pos;
  const alerts: { label: string; to: string; show: boolean }[] = [
    { label: `${data.catalogue.withoutPhotos} active style(s) without a photograph`, to: '/admin/products', show: data.catalogue.withoutPhotos > 0 },
    { label: `${data.catalogue.awaitingPrice} style(s) awaiting a fixed price`, to: '/admin/products', show: data.catalogue.awaitingPrice > 0 },
    { label: `${data.stock.outOfStock} style(s) marked out of stock`, to: '/admin/products', show: data.stock.outOfStock > 0 },
    { label: `${data.reviews.pending} review(s) waiting for moderation`, to: '/admin/reviews', show: data.reviews.pending > 0 }
  ].filter((alert) => alert.show);

  return (
    <AdminPage
      eyebrow={`${user?.fullName.split(' ')[0] ?? 'Atelier'} · ${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`}
      title="The house at a glance."
      lead="Live figures from the atelier database — no placeholder analytics. Online revenue counts only orders marked paid; counter figures come from completed POS tickets."
      actions={
        <div className="row">
          <button type="button" className="btn btn--outline btn--sm" onClick={reload}>
            Refresh
          </button>
          {can(user?.role, 'catalog:write') && (
            <Link to="/admin/products/new" className="btn btn--gold btn--sm">
              <Icon name="arrow" size={15} /> New piece
            </Link>
          )}
        </div>
      }
    >
      <div className="stat-grid">
        <StatCard
          label="Open orders"
          value={data.orders.open}
          note={`${data.orders.total} placed in total`}
          tone={data.orders.open > 0 ? 'warn' : 'plain'}
        />
        <StatCard
          label="Paid revenue · 30 days"
          value={pkr(data.orders.last30Days.revenuePkr)}
          note={`${data.orders.last30Days.orders} orders · all-time ${pkr(data.orders.paidRevenuePkr)}`}
          tone="ok"
        />
        <StatCard
          label="Active styles"
          value={data.catalogue.active}
          note={`${data.catalogue.archived} archived · ${data.catalogue.awaitingPrice} awaiting price`}
        />
        <StatCard label="Registered customers" value={data.customers} note={`${data.bespoke.open} open bespoke request(s)`} />
        {pos && (
          <StatCard
            label="Counter sales · 30 days"
            value={pkr(pos.last30DaysRevenuePkr)}
            note={`${pos.sales} tickets · all-time ${pkr(pos.revenuePkr)}`}
            tone={pos.sales > 0 ? 'ok' : 'plain'}
          />
        )}
        {data.finance && (
          <>
            <StatCard
              label="Purchases · 30 days"
              value={pkr(data.finance.purchasesPkr)}
              note={`Expenses ${pkr(data.finance.expensesPkr)}`}
              tone={data.finance.purchasesPkr > 0 ? 'warn' : 'plain'}
            />
            <StatCard
              label="Net cash · 30 days"
              value={pkr(data.finance.netPkr)}
              note="Sales − purchases − expenses"
              tone={data.finance.netPkr < 0 ? 'danger' : data.finance.netPkr > 0 ? 'ok' : 'plain'}
            />
          </>
        )}
        <StatCard
          label="Reviews"
          value={data.reviews.pending}
          note={`${data.reviews.approved} approved · pending shown first`}
          tone={data.reviews.pending > 0 ? 'warn' : 'plain'}
        />
      </div>

      {alerts.length > 0 && (
        <div className="admin-alerts">
          {alerts.map((alert) => (
            <Link key={alert.label} to={alert.to} className="admin-alert">
              <Icon name="clock" size={15} />
              {alert.label}
              <Icon name="arrow" size={14} />
            </Link>
          ))}
        </div>
      )}

      <div className="admin-columns">
        <section className="panel panel--pad admin-panel">
          <PanelTitle
            title="Recent orders"
            side={
              <Link to="/admin/orders" className="link">
                All orders
              </Link>
            }
          />
          <AdminTable head={['Order', 'Customer', 'Value', 'Status', 'Placed']} empty="No orders have been placed yet.">
            {data.recentOrders.length > 0
              ? data.recentOrders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <Link to={`/admin/orders/${order.id}`} className="mono admin-link">
                        {order.order_number}
                      </Link>
                    </td>
                    <td>{order.customer_name}</td>
                    <td>{pkr(order.total_pkr)}</td>
                    <td>
                      <StatusChip status={order.status} label={ORDER_STATUS_LABELS[order.status] ?? humanise(order.status)} />
                    </td>
                    <td className="muted">{relative(order.created_at)}</td>
                  </tr>
                ))
              : null}
          </AdminTable>
        </section>

        <section className="panel panel--pad admin-panel">
          <PanelTitle title="Best sellers" side={<span className="tiny">By units, all time</span>} />
          {data.bestSellers.length === 0 && <p className="muted small">No paid catalogue sales yet.</p>}
          <ul className="bar-list">
            {data.bestSellers.map((seller) => (
              <li key={seller.product_id ?? seller.title}>
                <div className="between" style={{ gap: '0.6rem' }}>
                  <span>{seller.title}</span>
                  <span className="tiny">{seller.qty} units · {pkr(seller.value)}</span>
                </div>
                <span className="bar-list__track">
                  <span className="bar-list__fill" style={{ width: `${Math.max(6, (seller.qty / maxSeller) * 100)}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="admin-columns">
        <section className="panel panel--pad admin-panel">
          <PanelTitle title="Stock attention" side={<span className="tiny">2 or fewer left</span>} />
          <AdminTable head={['Piece', 'Variant', 'Left']} empty="No variant is running low.">
            {data.stock.lowStock.length > 0
              ? data.stock.lowStock.map((row) => (
                  <tr key={`${row.product_id}-${row.size}-${row.colour}`}>
                    <td>
                      <Link to={`/admin/products/${row.product_id}`} className="admin-link">
                        {row.title}
                      </Link>
                      <span className="admin-table-sub mono">{row.sku}</span>
                    </td>
                    <td>{[row.size, row.colour].filter(Boolean).join(' · ') || 'One size'}</td>
                    <td>
                      <span className="chip chip--warn">{row.stock_quantity} left</span>
                    </td>
                  </tr>
                ))
              : null}
          </AdminTable>
        </section>

        <section className="panel panel--pad admin-panel">
          <PanelTitle
            title="Recent activity"
            side={
              <Link to="/admin/audit" className="link">
                Audit log
              </Link>
            }
          />
          {data.recentAudit.length === 0 ? (
            <p className="muted small">No staff activity has been recorded yet.</p>
          ) : (
            <ul className="admin-activity">
              {data.recentAudit.map((entry) => (
                <li key={entry.id}>
                  <span className="admin-activity__dot" />
                  <div>
                    <strong>{humanise(entry.action.replace(/\./g, ' '))}</strong>
                    <small>
                      {entry.actor_email ?? 'system'} · {entry.entity}
                      {entry.entity_id ? ` ${entry.entity_id.slice(0, 8)}` : ''} · {dateTime(entry.created_at)}
                    </small>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AdminPage>
  );
}
