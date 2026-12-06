import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, errorMessage } from '../lib/api';
import type { Order } from '../lib/types';
import { date, dateTime, maskEmail, ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, pkr, humanise } from '../lib/format';
import { StatusChip, WhatsAppLink } from '../components/ui';

const STAGES = ['placed', 'confirmed', 'in_production', 'quality_check', 'dispatched', 'delivered'];

export function TrackPage() {
  const [params] = useSearchParams();
  const [number, setNumber] = useState(params.get('number') ?? '');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<Order | null>(null);

  useEffect(() => {
    setNumber(params.get('number') ?? '');
    const token = params.get('token');
    if (!token) return;
    setError(null);
    setLoading(true);
    api<{ order: Order }>(`/api/orders/track?token=${encodeURIComponent(token)}`)
      .then((data) => setOrder(data.order))
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [params]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setOrder(null);
    setLoading(true);
    try {
      const query = new URLSearchParams({ number: number.trim(), phone: phone.trim() });
      const data = await api<{ order: Order }>(`/api/orders/track?${query.toString()}`);
      setOrder(data.order);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  const currentIndex = order ? STAGES.indexOf(order.status) : -1;

  return (
    <>
      <section className="page-head grain">
        <div className="wrap page-head__inner">
          <span className="eyebrow">Order tracking</span>
          <h1>Follow your piece</h1>
          <p>Open the private tracking link from your order confirmation to view its latest status.</p>
        </div>
      </section>

      <section className="section section--tight">
        <div className="wrap" style={{ maxWidth: '920px' }}>
          {!params.get('token') && <form className="panel panel--pad stack" onSubmit={submit}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="t-number">Order number</label>
                <input id="t-number" className="input" placeholder="LLH-XXXXX-XXXXX" value={number} onChange={(e) => setNumber(e.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="t-phone">Phone</label>
                <input id="t-phone" className="input" placeholder="03xx xxxxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} required />
              </div>
            </div>
            {error && <div className="notice notice--error">{error}</div>}
            <div>
              <button type="submit" className="btn btn--ink" disabled={loading}>
                {loading ? 'Checking…' : 'Track order'}
              </button>
            </div>
          </form>}
          {loading && <div className="notice notice--info" style={{ marginTop: '1rem' }}>Loading your private order details…</div>}
          {error && params.get('token') && <div className="notice notice--error" style={{ marginTop: '1rem' }}>{error}</div>}

          {order && (
            <div className="panel panel--pad stack" style={{ marginTop: '1.6rem' }}>
              <div className="between">
                <div>
                  <span className="eyebrow eyebrow--bare">{order.orderNumber}</span>
                  <h2 style={{ fontSize: 'var(--fs-xl)', marginTop: '0.4rem' }}>{ORDER_STATUS_LABELS[order.status] ?? humanise(order.status)}</h2>
                  <p className="tiny" style={{ marginTop: '0.35rem' }}>
                    Placed {dateTime(order.createdAt)} · {order.items.length} {order.items.length === 1 ? 'piece' : 'pieces'}
                  </p>
                </div>
                <div className="row">
                  <StatusChip status={order.status} label={ORDER_STATUS_LABELS[order.status] ?? humanise(order.status)} />
                  <span className={`chip ${order.payment.status === 'paid' ? 'chip--ok' : 'chip--warn'}`}>
                    {PAYMENT_STATUS_LABELS[order.payment.status] ?? humanise(order.payment.status)}
                  </span>
                </div>
              </div>

              {order.status === 'cancelled' ? (
                <div className="notice notice--error">
                  This order was cancelled. If anything is unclear, contact the atelier on WhatsApp with
                  the order number.
                </div>
              ) : (
                <ol className="pipeline">
                  {STAGES.map((stage, index) => (
                    <li
                      key={stage}
                      className={`pipeline__step ${index < currentIndex ? 'is-done' : index === currentIndex ? 'is-now' : 'is-off'}`}
                    >
                      <span />
                      {ORDER_STATUS_LABELS[stage]}
                    </li>
                  ))}
                </ol>
              )}

              <div className="order-grid">
                <div>
                  <span className="label">Delivery to</span>
                  <p className="small" style={{ marginTop: '0.4rem', lineHeight: 1.6 }}>
                    {order.customer.name}
                    <br />
                    {[order.address.line1, order.address.line2, order.address.city, order.address.region, order.address.postalCode]
                      .filter(Boolean)
                      .join(', ')}
                    <br />
                    {order.address.country}
                  </p>
                </div>
                <div>
                  <span className="label">Contact</span>
                  <p className="small" style={{ marginTop: '0.4rem' }}>
                    {order.customer.phone}
                    <br />
                    {maskEmail(order.customer.email)}
                  </p>
                </div>
                <div>
                  <span className="label">Payment</span>
                  <p className="small" style={{ marginTop: '0.4rem' }}>
                    {order.payment.method === 'cod' ? 'Cash on delivery' : 'Bank transfer'}
                  </p>
                </div>
              </div>

              <div className="summary">
                {order.items.map((item) => (
                  <div key={item.id} className="summary-row">
                    <span>
                      {item.name}
                      {item.options.size ? ` · ${item.options.size}` : ''} × {item.quantity}
                    </span>
                    <span>{pkr(item.lineTotalPkr)}</span>
                  </div>
                ))}
                <div className="summary-row">
                  <span>Delivery</span>
                  <span>{pkr(order.totals.shippingPkr)}</span>
                </div>
                <div className="summary-row summary-row--total">
                  <span>Total</span>
                  <span>{pkr(order.totals.totalPkr)}</span>
                </div>
              </div>

              {order.timeline.length > 0 && (
                <div>
                  <span className="label">History</span>
                  <ul className="timeline">
                    {order.timeline.map((event, index) => (
                      <li key={`${event.status}-${index}`}>
                        <span className="timeline__dot" />
                        <div>
                          <strong>{ORDER_STATUS_LABELS[event.status] ?? humanise(event.status)}</strong>
                          <small>
                            {date(event.at)}
                            {event.note ? ` — ${event.note}` : ''}
                          </small>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="row">
                <WhatsAppLink
                  className="btn btn--outline btn--sm"
                  label="Ask about this order"
                  message={`Assalam-o-Alaikum, I would like an update on order ${order.orderNumber}.`}
                />
                <Link to="/shop" className="btn btn--ghost btn--sm">
                  Continue browsing
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
