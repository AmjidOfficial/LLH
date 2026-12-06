import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, api, errorMessage, fieldErrors } from '../lib/api';
import { useCart } from '../context/CartContext';
import { useStorefront } from '../context/StorefrontContext';
import { useAuth } from '../context/AuthContext';
import type { Order } from '../lib/types';
import { pkr, whatsappLink } from '../lib/format';
import { WhatsAppLink } from '../components/ui';
import { Icon } from '../components/Icons';

interface ConflictItem {
  productId: string;
  title: string;
  reason: string;
}

export function CheckoutPage() {
  const cart = useCart();
  const { storefront } = useStorefront();
  const { user } = useAuth();
  const navigate = useNavigate();
  const idempotencyKey = useRef(typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));

  const [form, setForm] = useState({
    name: user?.fullName ?? '',
    phone: user?.phone ?? '',
    email: user?.email ?? '',
    line1: '',
    line2: '',
    city: '',
    region: '',
    postalCode: '',
    country: 'Pakistan',
    note: ''
  });
  const [zoneId, setZoneId] = useState(storefront?.zones[0]?.id ?? '');
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'bank_transfer'>('cod');
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<ConflictItem[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [placed, setPlaced] = useState<Order | null>(null);

  const zone = useMemo(() => storefront?.zones.find((item) => item.id === zoneId) ?? null, [storefront, zoneId]);
  const shipping = useMemo(() => {
    if (!zone) return null;
    if (zone.free_over_pkr !== null && cart.subtotalPkr >= zone.free_over_pkr) return 0;
    return zone.rate_pkr;
  }, [zone, cart.subtotalPkr]);

  const commerce = storefront?.commerce;

  useEffect(() => {
    if (!zoneId && storefront?.zones[0]) setZoneId(storefront.zones[0].id);
  }, [storefront, zoneId]);

  useEffect(() => {
    if (!user) return;
    setForm((current) => ({
      ...current,
      name: current.name || user.fullName,
      phone: current.phone || user.phone || '',
      email: current.email || user.email
    }));
  }, [user]);

  function update(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setConflicts([]);
    setErrors({});
    if (!consent) {
      setError('Please confirm the order details and consent to proceed.');
      return;
    }
    if (!zoneId) {
      setError('Choose a delivery zone.');
      return;
    }
    setSubmitting(true);
    try {
      const data = await api<{ order: Order }>('/api/checkout', {
        method: 'POST',
        headers: { 'idempotency-key': idempotencyKey.current },
        body: {
          customer: { name: form.name, phone: form.phone, email: form.email || '' },
          address: {
            line1: form.line1,
            line2: form.line2 || undefined,
            city: form.city,
            region: form.region || undefined,
            postalCode: form.postalCode || undefined,
            country: form.country
          },
          items: cart.lines.map((line) => ({
            productId: line.productId,
            variantId: line.variantId ?? undefined,
            quantity: line.quantity
          })),
          zoneId,
          paymentMethod,
          note: form.note || undefined,
          consent: true
        }
      });
      setPlaced(data.order);
      cart.clear();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setErrors(fieldErrors(err));
      if (err instanceof ApiError && err.status === 409) {
        const details = err.details as { items?: ConflictItem[] } | null;
        if (details?.items?.length) setConflicts(details.items);
      }
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (placed) {
    const message = `Assalam-o-Alaikum, I placed order ${placed.orderNumber}.`;
    return (
      <section className="section">
        <div className="wrap" style={{ maxWidth: '820px' }}>
          <div className="panel panel--pad stack">
            <span className="eyebrow">Order placed</span>
            <h1 style={{ fontSize: 'var(--fs-h3)' }}>Thank you, {placed.customer.name.split(' ')[0]}.</h1>
            <p className="lead">
              Your order <strong className="mono">{placed.orderNumber}</strong> is with the atelier. The
              team will confirm delivery and payment on your phone number before dispatch.
            </p>
            <div className="summary">
              {placed.items.map((item) => (
                <div key={item.id} className="summary-row">
                  <span>
                    {item.name} × {item.quantity}
                  </span>
                  <span>{pkr(item.lineTotalPkr)}</span>
                </div>
              ))}
              <div className="summary-row">
                <span>Delivery</span>
                <span>{pkr(placed.totals.shippingPkr)}</span>
              </div>
              <div className="summary-row summary-row--total">
                <span>Total</span>
                <span>{pkr(placed.totals.totalPkr)}</span>
              </div>
            </div>
            <div className="notice notice--info">
              Cash on delivery orders are confirmed by phone. No card payment was taken on this page.
            </div>
            <div className="row">
              <a
                className="btn btn--gold"
                href={whatsappLink(storefront?.contact.whatsapp ?? '923155573792', message)}
                target="_blank"
                rel="noreferrer noopener"
              >
                <Icon name="whatsapp" size={16} /> Send order number on WhatsApp
              </a>
              <Link to={placed.trackingToken ? `/track?token=${placed.trackingToken}` : `/track?number=${placed.orderNumber}`} className="btn btn--outline">
                Track this order
              </Link>
              <Link to="/shop" className="btn btn--ghost">
                Continue browsing
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (cart.lines.length === 0) {
    return (
      <section className="section">
        <div className="wrap" style={{ maxWidth: '640px' }}>
          <div className="panel panel--pad stack">
            <h1 style={{ fontSize: 'var(--fs-xl)' }}>Your bag is empty.</h1>
            <p className="lead">Add a piece from the collection to begin checkout.</p>
            <div className="row">
              <button type="button" className="btn btn--gold" onClick={() => navigate('/shop')}>
                Browse the collection
              </button>
              <WhatsAppLink
                className="btn btn--outline"
                label="Request a quotation"
                message="Assalam-o-Alaikum, I would like a quotation for a leather piece."
              />
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="page-head grain">
        <div className="wrap page-head__inner">
          <span className="eyebrow">Checkout</span>
          <h1>Confirm your order</h1>
          <p>Cash on delivery is confirmed by phone before dispatch.</p>
        </div>
      </section>

      <section className="section section--tight">
        <div className="wrap checkout-layout">
          <form className="panel panel--pad stack" onSubmit={submit}>
            <div>
              <span className="eyebrow eyebrow--bare">01 · Contact</span>
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="c-name">Full name *</label>
                <input id="c-name" className="input" required value={form.name} onChange={(e) => update('name', e.target.value)} />
                {errors['customer.name'] && <span className="field-error">{errors['customer.name']}</span>}
              </div>
              <div className="field">
                <label htmlFor="c-phone">Phone *</label>
                <input id="c-phone" className="input" required value={form.phone} onChange={(e) => update('phone', e.target.value)} />
                {errors['customer.phone'] && <span className="field-error">{errors['customer.phone']}</span>}
              </div>
              <div className="field span-2">
                <label htmlFor="c-email">Email (optional)</label>
                <input id="c-email" className="input" type="email" value={form.email} onChange={(e) => update('email', e.target.value)} />
                {errors['customer.email'] && <span className="field-error">{errors['customer.email']}</span>}
              </div>
            </div>

            <div>
              <span className="eyebrow eyebrow--bare">02 · Delivery address</span>
            </div>
            <div className="form-grid">
              <div className="field span-2">
                <label htmlFor="c-line1">Address line *</label>
                <input id="c-line1" className="input" required value={form.line1} onChange={(e) => update('line1', e.target.value)} />
                {errors['address.line1'] && <span className="field-error">{errors['address.line1']}</span>}
              </div>
              <div className="field span-2">
                <label htmlFor="c-line2">Address line 2 (optional)</label>
                <input id="c-line2" className="input" value={form.line2} onChange={(e) => update('line2', e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="c-city">City *</label>
                <input id="c-city" className="input" required value={form.city} onChange={(e) => update('city', e.target.value)} />
                {errors['address.city'] && <span className="field-error">{errors['address.city']}</span>}
              </div>
              <div className="field">
                <label htmlFor="c-region">Province / region</label>
                <input id="c-region" className="input" value={form.region} onChange={(e) => update('region', e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="c-postal">Postal code</label>
                <input id="c-postal" className="input" value={form.postalCode} onChange={(e) => update('postalCode', e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="c-country">Country</label>
                <input id="c-country" className="input" value={form.country} onChange={(e) => update('country', e.target.value)} required />
              </div>
            </div>

            <div>
              <span className="eyebrow eyebrow--bare">03 · Delivery zone</span>
            </div>
            <div className="radio-list">
              {(storefront?.zones ?? []).map((item) => (
                <label key={item.id} className={`radio-card ${zoneId === item.id ? 'is-on' : ''}`}>
                  <input
                    type="radio"
                    name="zone"
                    value={item.id}
                    checked={zoneId === item.id}
                    onChange={() => setZoneId(item.id)}
                  />
                  <span>
                    <strong>{item.name}</strong>
                    <small>
                      {item.rate_pkr === 0
                        ? 'Collection from the atelier'
                        : item.free_over_pkr !== null
                          ? `${pkr(item.rate_pkr)} · free over ${pkr(item.free_over_pkr)}`
                          : pkr(item.rate_pkr)}
                      {item.note ? ` · ${item.note}` : ''}
                    </small>
                  </span>
                </label>
              ))}
              {(storefront?.zones ?? []).length === 0 && <p className="hint">No delivery zones are configured.</p>}
            </div>

            <div>
              <span className="eyebrow eyebrow--bare">04 · Payment</span>
            </div>
            <div className="radio-list">
              <label className={`radio-card ${paymentMethod === 'cod' ? 'is-on' : ''} ${!commerce?.codEnabled ? 'is-disabled' : ''}`}>
                <input
                  type="radio"
                  name="payment"
                  checked={paymentMethod === 'cod'}
                  disabled={!commerce?.codEnabled}
                  onChange={() => setPaymentMethod('cod')}
                />
                <span>
                  <strong>Cash on delivery</strong>
                  <small>{commerce?.codEnabled ? 'Confirmed by phone before dispatch.' : 'Not open at the moment.'}</small>
                </span>
              </label>
              <label className={`radio-card ${paymentMethod === 'bank_transfer' ? 'is-on' : ''} ${!commerce?.bankTransferEnabled ? 'is-disabled' : ''}`}>
                <input
                  type="radio"
                  name="payment"
                  checked={paymentMethod === 'bank_transfer'}
                  disabled={!commerce?.bankTransferEnabled}
                  onChange={() => setPaymentMethod('bank_transfer')}
                />
                <span>
                  <strong>Bank transfer</strong>
                  <small>{commerce?.bankTransferEnabled ? 'Account details confirmed by the atelier.' : 'Not configured yet — use cash on delivery or WhatsApp.'}</small>
                </span>
              </label>
            </div>

            <div className="field">
              <label htmlFor="c-note">Order note (optional)</label>
              <textarea id="c-note" className="textarea" value={form.note} onChange={(e) => update('note', e.target.value)} />
            </div>

            <label className="check">
              <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
              <span>
                I confirm the contact and delivery details are correct, and I agree to the{' '}
                <Link to="/terms" className="inline-link">
                  terms
                </Link>{' '}
                and{' '}
                <Link to="/shipping-returns" className="inline-link">
                  shipping policy
                </Link>
                .
              </span>
            </label>

            {error && <div className="notice notice--error">{error}</div>}
            {conflicts.length > 0 && (
              <ul className="conflict-list">
                {conflicts.map((item) => (
                  <li key={item.productId}>
                    <strong>{item.title}</strong> — {item.reason}
                  </li>
                ))}
              </ul>
            )}

            <button type="submit" className="btn btn--gold btn--block" disabled={submitting}>
              {submitting ? 'Placing order…' : `Place order · ${pkr(cart.subtotalPkr + (shipping ?? 0))}`}
            </button>
            <p className="hint">
              No card details are collected. If a piece needs a quotation, the atelier will reply on
              WhatsApp before any payment.
            </p>
          </form>

          <aside className="checkout-summary panel panel--pad">
            <span className="eyebrow eyebrow--bare">Your selection</span>
            {cart.lines.map((line) => (
              <div key={line.key} className="summary-item">
                <div className="summary-item__media">
                  {line.image ? <img src={line.image} alt="" /> : null}
                </div>
                <div>
                  <strong>{line.title}</strong>
                  <small>
                    {line.quantity} × {pkr(line.pricePkr)}
                    {line.size ? ` · ${line.size}` : ''}
                  </small>
                </div>
              </div>
            ))}
            <div className="summary">
              <div className="summary-row">
                <span>Subtotal</span>
                <span>{pkr(cart.subtotalPkr)}</span>
              </div>
              <div className="summary-row">
                <span>Delivery</span>
                <span>{shipping === null ? '—' : shipping === 0 ? 'Free' : pkr(shipping)}</span>
              </div>
              <div className="summary-row summary-row--total">
                <span>Total</span>
                <span>{pkr(cart.subtotalPkr + (shipping ?? 0))}</span>
              </div>
            </div>
            <p className="hint">
              Delivery and totals are recalculated on the server when the order is placed.
            </p>
            <WhatsAppLink
              className="btn btn--outline btn--block"
              label="Need help?"
              message="Assalam-o-Alaikum, I need help completing my order."
            />
          </aside>
        </div>
      </section>
    </>
  );
}
