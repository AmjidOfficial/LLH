import { useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApi } from '../../lib/useApi';
import type { Overview } from '../../lib/types';
import { can, type Permission } from '../../lib/types';
import { useAuth } from '../../context/AuthContext';
import { dateTime, humanise, ORDER_STATUS_LABELS, pkr, relative } from '../../lib/format';
import { ErrorPanel, LoadingBlock, StatusChip } from '../../components/ui';
import { Icon } from '../../components/Icons';
import { AdminPage, AdminTable, PanelTitle, StatCard } from './AdminUI';
import { CashFlowChart, RevenueMixDonut } from './ExecutiveCharts';

const PIPELINE: { key: string; label: string }[] = [
  { key: 'placed', label: 'Placed' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'in_production', label: 'In production' },
  { key: 'quality_check', label: 'Quality check' },
  { key: 'dispatched', label: 'Dispatched' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'cancelled', label: 'Cancelled' }
];

interface Department {
  to: string;
  label: string;
  icon: string;
  permission: Permission;
  metric: string;
}

const PERIODS = [7, 30, 90] as const;

export function AdminOverview() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedDays = Number(searchParams.get('days'));
  const days = (PERIODS as readonly number[]).includes(requestedDays) ? requestedDays : 30;
  const { data, loading, error, reload } = useApi<Overview>(`/api/admin/overview?days=${days}`, [days]);

  const chooseDays = (value: number) => {
    const next = new URLSearchParams(searchParams);
    if (value === 30) next.delete('days');
    else next.set('days', String(value));
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') reload();
    }, 60000);
    return () => window.clearInterval(timer);
  }, [reload]);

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
  const statusCounts = data.orderStatus ?? {};
  const maxStatus = Math.max(1, ...Object.values(statusCounts));
  const alerts: { label: string; to: string; show: boolean }[] = [
    { label: `${data.catalogue.withoutPhotos} active style(s) without a photograph`, to: '/admin/products', show: data.catalogue.withoutPhotos > 0 },
    { label: `${data.catalogue.awaitingPrice} style(s) awaiting a fixed price`, to: '/admin/products', show: data.catalogue.awaitingPrice > 0 },
    { label: `${data.stock.outOfStock} style(s) marked out of stock`, to: '/admin/products', show: data.stock.outOfStock > 0 },
    { label: `${data.reviews.pending} review(s) waiting for moderation`, to: '/admin/reviews', show: data.reviews.pending > 0 }
  ].filter((alert) => alert.show);

  const allDepartments: Department[] = [
    { to: '/admin/products', label: 'Catalogue', icon: 'box', permission: 'catalog:read', metric: `${data.catalogue.active} active · ${data.catalogue.awaitingPrice} awaiting price` },
    { to: '/admin/pos', label: 'Point of sale', icon: 'card', permission: 'orders:write', metric: pos ? `${pkr(pos.last30DaysRevenuePkr)} · 30 days` : 'Counter sales' },
    { to: '/admin/finance', label: 'Finance', icon: 'bag', permission: 'finance:read', metric: data.finance ? `Net ${pkr(data.finance.netPkr)} · 30 days` : 'Ledger' },
    { to: '/admin/orders', label: 'Orders', icon: 'cart', permission: 'orders:read', metric: `${data.orders.open} open · ${data.orders.total} total` },
    { to: '/admin/bespoke', label: 'Bespoke', icon: 'scissors', permission: 'bespoke:read', metric: `${data.bespoke.open} open · ${data.bespoke.total} total` },
    { to: '/admin/content', label: 'Content', icon: 'article', permission: 'content:write', metric: 'Storefront copy & media' },
    { to: '/admin/reviews', label: 'Reviews', icon: 'star', permission: 'reviews:moderate', metric: `${data.reviews.pending} pending · ${data.reviews.approved} approved` },
    { to: '/admin/customers', label: 'Customers', icon: 'users', permission: 'orders:read', metric: `${data.customers} registered` },
    { to: '/admin/team', label: 'Team', icon: 'shield', permission: 'settings:write', metric: data.staff !== undefined ? `${data.staff} staff accounts` : 'Roles & access' },
    { to: '/admin/settings', label: 'Store settings', icon: 'settings', permission: 'settings:write', metric: 'Brand, delivery & contact' },
    { to: '/admin/audit', label: 'Audit log', icon: 'list', permission: 'audit:read', metric: data.activityCount !== undefined ? `${data.activityCount} recorded actions` : 'Staff activity' }
  ];
  const departments = allDepartments.filter((department) => can(user?.role, department.permission));

  const canOrders = can(user?.role, 'orders:read');
  const canCatalog = can(user?.role, 'catalog:read');
  const canAudit = can(user?.role, 'audit:read');
  const online30 = data.orders.last30Days.revenuePkr;
  const counter30 = pos?.last30DaysRevenuePkr ?? 0;

  return (
    <AdminPage
      eyebrow={`${user?.fullName.split(' ')[0] ?? 'Atelier'} · ${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`}
      title="The house at a glance."
      lead="Live figures from the atelier database — no placeholder analytics. Online revenue counts only orders marked paid; counter figures come from completed POS tickets."
      actions={
        <div className="row">
          <div className="period-switch" role="group" aria-label="Overview period">
            {PERIODS.map((value) => (
              <button
                key={value}
                type="button"
                className={days === value ? 'is-on' : undefined}
                aria-pressed={days === value}
                onClick={() => chooseDays(value)}
              >
                {value}d
              </button>
            ))}
          </div>
          <span className="exec-live">
            <span className="exec-live__dot" aria-hidden="true" />
            Live · refreshes every minute
          </span>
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
          to={canOrders ? '/admin/orders' : undefined}
        />
        <StatCard
          label={`Paid revenue · ${days} days`}
          value={pkr(online30)}
          note={`${data.orders.last30Days.orders} orders · all-time ${pkr(data.orders.paidRevenuePkr)}`}
          tone="ok"
          to={canOrders ? '/admin/orders' : undefined}
        />
        <StatCard
          label="Active styles"
          value={data.catalogue.active}
          note={`${data.catalogue.archived} archived · ${data.catalogue.awaitingPrice} awaiting price`}
          to={canCatalog ? '/admin/products' : undefined}
        />
        <StatCard
          label="Registered customers"
          value={data.customers}
          note={`${data.bespoke.open} open bespoke request(s)`}
          to={canOrders ? '/admin/customers' : undefined}
        />
        {pos && (
          <StatCard
            label={`Counter sales · ${days} days`}
            value={pkr(counter30)}
            note={`${pos.sales} tickets · all-time ${pkr(pos.revenuePkr)}`}
            tone={pos.sales > 0 ? 'ok' : 'plain'}
            to={can(user?.role, 'finance:read') ? '/admin/finance' : '/admin/pos'}
          />
        )}
        {data.finance && (
          <>
            <StatCard
              label={`Purchases · ${days} days`}
              value={pkr(data.finance.purchasesPkr)}
              note={`Expenses ${pkr(data.finance.expensesPkr)}`}
              tone={data.finance.purchasesPkr > 0 ? 'warn' : 'plain'}
              to="/admin/finance"
            />
            <StatCard
              label={`Net cash · ${days} days`}
              value={pkr(data.finance.netPkr)}
              note="Sales − purchases − expenses"
              tone={data.finance.netPkr < 0 ? 'danger' : data.finance.netPkr > 0 ? 'ok' : 'plain'}
              to="/admin/finance"
            />
          </>
        )}
        <StatCard
          label="Reviews"
          value={data.reviews.pending}
          note={`${data.reviews.approved} approved · pending shown first`}
          tone={data.reviews.pending > 0 ? 'warn' : 'plain'}
          to={can(user?.role, 'reviews:moderate') ? '/admin/reviews' : undefined}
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

      {data.series && data.series.length > 0 && (
        <div className="admin-columns admin-columns--exec">
          <section className="panel panel--pad admin-panel">
            <PanelTitle
              title={data.finance ? 'Cash flow · last 6 months' : 'Sales trend · last 6 months'}
              side={
                can(user?.role, 'finance:read') ? (
                  <Link to="/admin/finance" className="link">
                    Open finance
                  </Link>
                ) : (
                  <span className="tiny">Amounts in PKR</span>
                )
              }
            />
            <CashFlowChart
              series={data.series}
              showCosts={!!data.finance}
              onMonth={
                can(user?.role, 'finance:read')
                  ? (month) => navigate(`/admin/finance?month=${month}`)
                  : undefined
              }
            />
          </section>
          <section className="panel panel--pad admin-panel">
            <PanelTitle
              title={`Revenue mix · ${days} days`}
              side={
                canOrders ? (
                  <Link to="/admin/orders" className="link">
                    Orders
                  </Link>
                ) : undefined
              }
            />
            <RevenueMixDonut
              onlinePkr={online30}
              counterPkr={counter30}
              caption={`PKR · ${days} days`}
              onOnline={canOrders ? () => navigate('/admin/orders') : undefined}
              onCounter={can(user?.role, 'finance:read') ? () => navigate('/admin/finance') : undefined}
            />
          </section>
        </div>
      )}

      <section className="panel panel--pad admin-panel">
        <PanelTitle title="Departments" side={<span className="tiny">Every console section, one click away</span>} />
        <div className="dept-grid">
          {departments.map((department) => (
            <Link key={department.to} to={department.to} className="dept-card">
              <span className="dept-card__icon">
                <Icon name={department.icon} size={18} />
              </span>
              <span className="dept-card__body">
                <strong>{department.label}</strong>
                <small>{department.metric}</small>
              </span>
              <Icon name="arrow" size={15} className="dept-card__arrow" />
            </Link>
          ))}
        </div>
      </section>

      {(canOrders || data.bestSellers.length > 0) && (
        <div className="admin-columns">
          {canOrders && (
            <section className="panel panel--pad admin-panel">
              <PanelTitle
                title="Order pipeline"
                side={
                  <Link to="/admin/orders" className="link">
                    All orders
                  </Link>
                }
              />
              {data.orders.total === 0 ? (
                <p className="muted small">No orders have been placed yet.</p>
              ) : (
                <ul className="bar-list pipeline">
                  {PIPELINE.map((stage) => {
                    const count = statusCounts[stage.key] ?? 0;
                    return (
                      <li key={stage.key}>
                        <div className="between" style={{ gap: '0.6rem' }}>
                          <Link to={`/admin/orders?status=${stage.key}`} className="admin-link">
                            {stage.label}
                          </Link>
                          <span className="tiny">{count}</span>
                        </div>
                        <span className="bar-list__track">
                          <span
                            className={`bar-list__fill bar-list__fill--${stage.key}`}
                            style={{ width: count > 0 ? `${Math.max(4, (count / maxStatus) * 100)}%` : '0%' }}
                          />
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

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
      )}

      <div className="admin-columns">
        {canOrders && (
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
        )}

        {canCatalog && (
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
        )}
      </div>

      {canAudit && (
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
      )}
    </AdminPage>
  );
}
