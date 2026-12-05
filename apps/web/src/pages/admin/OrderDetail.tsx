import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, errorMessage } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { can } from '../../lib/types';
import type { Order } from '../../lib/types';
import {
  dateTime,
  humanise,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  pkr,
  whatsappLink
} from '../../lib/format';
import { ErrorPanel, LoadingBlock, StatusChip } from '../../components/ui';
import { Icon } from '../../components/Icons';
import { AdminPage } from './AdminUI';

const TRANSITIONS: Record<string, string[]> = {
  placed: ['confirmed', 'cancelled'],
  confirmed: ['in_production', 'cancelled'],
  in_production: ['quality_check', 'cancelled'],
  quality_check: ['dispatched', 'cancelled'],
  dispatched: ['delivered'],
  delivered: [],
  cancelled: []
};

const PAYMENT_STATUSES = ['pending', 'paid', 'refunded', 'failed'];

export function AdminOrderDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { notify } = useToast();
  const { data, loading, error, reload } = useApi<{ order: Order }>(id ? `/api/admin/orders/${id}` : null, [id]);
  const [nextStatus, setNextStatus] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const writable = can(user?.role, 'orders:write');

  const order = data?.order;

  async function changeStatus() {
    if (!order || !nextStatus) return;
    setBusy(true);
    try {
      await api(`/api/admin/orders/${order.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus, note: note.trim() ? note.trim() : undefined }
      });
      notify('Order status updated.');
      setNextStatus('');
      setNote('');
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function changePayment(status: string) {
    if (!order) return;
    setBusy(true);
    try {
      await api(`/api/admin/orders/${order.id}/payment`, { method: 'PATCH', body: { status } });
      notify('Payment status updated.');
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  if (loading && !order) {
    return (
      <AdminPage eyebrow="Orders" title="Opening the order…">
        <LoadingBlock />
      </AdminPage>
    );
  }
  if (error || !order) {
    return (
      <AdminPage eyebrow="Orders" title="Order unavailable.">
        <ErrorPanel message={error ?? 'That order could not be loaded.'} onRetry={reload} />
        <div style={{ marginTop: '1.2rem' }}>
          <Link to="/admin/orders" className="link">
            Back to the order book
          </Link>
        </div>
      </AdminPage>
    );
  }

  const options = TRANSITIONS[order.status] ?? [];
  const address = [order.address.line1, order.address.line2, order.address.city, order.address.region, order.address.postalCode]
    .filter(Boolean)
    .join(', ');

  return (
    <AdminPage
      eyebrow={`Order · ${dateTime(order.createdAt)}`}
      title={order.orderNumber}
      lead={`${order.customer.name} · ${order.customer.phone}`}
      actions={
        <div className="row">
          <Link to="/admin/orders" className="btn btn--ghost btn--sm">
            Back
          </Link>
          <a
            href={whatsappLink(order.customer.phone, `Assalam-o-Alaikum, regarding order ${order.orderNumber}.`)}
            target="_blank"
            rel="noreferrer noopener"
            className="btn btn--outline btn--sm"
          >
            <Icon name="whatsapp" size={15} /> Message customer
          </a>
        </div>
      }
    >
      <div className="admin-status-line">
        <StatusChip status={order.status} label={ORDER_STATUS_LABELS[order.status] ?? humanise(order.status)} />
        <span className={`chip chip--${order.payment.status === 'paid' ? 'ok' : 'warn'}`}>
          {PAYMENT_STATUS_LABELS[order.payment.status] ?? humanise(order.payment.status)}
        </span>
        <span className="chip chip--plain">{order.payment.method === 'cod' ? 'Cash on delivery' : 'Bank transfer'}</span>
        <span className="tiny">Placed {dateTime(order.createdAt)} · updated {dateTime(order.updatedAt)}</span>
      </div>

      <div className="admin-columns">
        <section className="panel panel--pad stack">
          <h2 style={{ fontSize: 'var(--fs-lg)' }}>Pieces</h2>
          <ul className="mini-list">
            {order.items.map((item) => (
              <li key={item.id}>
                <span>
                  {item.name}
                  {item.options.size ? ` · ${item.options.size}` : ''}
                  {item.options.colour ? ` · ${item.options.colour}` : ''} × {item.quantity}
                  {item.sku ? <small className="admin-table-sub mono">{item.sku}</small> : null}
                </span>
                <span>{pkr(item.lineTotalPkr)}</span>
              </li>
            ))}
          </ul>
          <div className="summary">
            <div className="summary-row">
              <span>Subtotal</span>
              <span>{pkr(order.totals.subtotalPkr)}</span>
            </div>
            <div className="summary-row">
              <span>Delivery</span>
              <span>{pkr(order.totals.shippingPkr)}</span>
            </div>
            <div className="summary-row summary-row--total">
              <span>Total</span>
              <span>{pkr(order.totals.totalPkr)}</span>
            </div>
          </div>
          {order.note && <div className="notice notice--info">{order.note}</div>}
        </section>

        <div className="stack" style={{ gap: '1.4rem' }}>
          <section className="panel panel--pad stack">
            <h2 style={{ fontSize: 'var(--fs-lg)' }}>Customer</h2>
            <p className="small">
              <strong>{order.customer.name}</strong>
              <br />
              {order.customer.phone}
              <br />
              {order.customer.email ?? 'No email supplied'}
            </p>
            <span className="label">Delivery address</span>
            <p className="small">
              {address || 'No address on record'}
              <br />
              {order.address.country}
            </p>
          </section>

          <section className="panel panel--pad stack">
            <h2 style={{ fontSize: 'var(--fs-lg)' }}>Payment</h2>
            <div className="row">
              {PAYMENT_STATUSES.map((status) => (
                <button
                  key={status}
                  type="button"
                  className={order.payment.status === status ? 'btn btn--gold btn--sm' : 'btn btn--outline btn--sm'}
                  disabled={!writable || busy}
                  onClick={() => changePayment(status)}
                >
                  {PAYMENT_STATUS_LABELS[status] ?? humanise(status)}
                </button>
              ))}
            </div>
            <p className="hint">Marking paid affects the revenue figures in the overview. It does not take a payment.</p>
          </section>
        </div>
      </div>

      <div className="admin-columns">
        <section className="panel panel--pad stack">
          <h2 style={{ fontSize: 'var(--fs-lg)' }}>Move the order</h2>
          {options.length === 0 ? (
            <p className="muted small">This order is {humanise(order.status).toLowerCase()} and cannot move further.</p>
          ) : (
            <>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="o-status">Next status</label>
                  <select id="o-status" className="select" value={nextStatus} onChange={(event) => setNextStatus(event.target.value)}>
                    <option value="">Choose…</option>
                    {options.map((status) => (
                      <option key={status} value={status}>
                        {ORDER_STATUS_LABELS[status] ?? humanise(status)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="o-note">Note for the history</label>
                  <input id="o-note" className="input" value={note} onChange={(event) => setNote(event.target.value)} maxLength={400} />
                </div>
              </div>
              {nextStatus === 'cancelled' && (
                <div className="notice notice--error">
                  Cancelling returns every ordered quantity to stock and writes movements to the ledger.
                </div>
              )}
              <div>
                <button type="button" className="btn btn--ink" disabled={!writable || busy || !nextStatus} onClick={changeStatus}>
                  {busy ? 'Updating…' : 'Update status'}
                </button>
              </div>
            </>
          )}
        </section>

        <section className="panel panel--pad stack">
          <h2 style={{ fontSize: 'var(--fs-lg)' }}>History</h2>
          <ul className="timeline">
            {order.timeline.map((event, index) => (
              <li key={`${event.status}-${index}`}>
                <span className="timeline__dot" />
                <div>
                  <strong>{ORDER_STATUS_LABELS[event.status] ?? humanise(event.status)}</strong>
                  <small>
                    {dateTime(event.at)}
                    {event.note ? ` — ${event.note}` : ''}
                  </small>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </AdminPage>
  );
}
