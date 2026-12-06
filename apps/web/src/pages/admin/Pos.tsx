import { useMemo, useState } from 'react';
import { api, errorMessage } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { can } from '../../lib/types';
import type { AdminProduct, AdminVariant, PublicProduct } from '../../lib/types';
import { humanise, pkr, dateTime } from '../../lib/format';
import { ErrorPanel, LoadingBlock } from '../../components/ui';
import { Icon } from '../../components/Icons';
import { AdminPage } from './AdminUI';
import { Link, useSearchParams } from 'react-router-dom';

interface CartLine {
  key: string;
  productId: string;
  variantId: string | null;
  title: string;
  sku: string | null;
  size: string | null;
  colour: string | null;
  unitPrice: number;
  quantity: number;
  available: number;
  tracked: boolean;
  image: string | null;
}

interface SaleItemSnapshot {
  productId: string;
  name: string;
  sku: string | null;
  variantId: string | null;
  size: string | null;
  colour: string | null;
  quantity: number;
  unitPricePkr: number;
  lineTotalPkr: number;
}

interface SaleReceipt {
  id: string;
  saleNumber: string;
  createdAt: string;
  items: SaleItemSnapshot[];
  totals: { subtotalPkr: number; discountPkr: number; taxPkr: number; totalPkr: number };
  paymentMethod: string;
  cashierEmail: string | null;
  note: string | null;
}

const PAYMENT_LABELS: Record<string, string> = {
  cash: 'Cash',
  card: 'Card',
  bank_transfer: 'Bank transfer'
};

const inInventory = (product: AdminProduct) =>
  product.origin === 'inventory' && product.status === 'active';

// Untracked pieces are still sellable — the sale is recorded, only stock is left alone.
const tracksStock = (product: AdminProduct) => product.stock.isPublic;

const priced = (product: AdminProduct) =>
  product.price.status === 'fixed' && product.price.amountPkr !== null;

// Server clamps a line to 20; use the same ceiling when stock is not tracked.
const OPEN_AVAILABILITY = 20;

function variantsOf(product: AdminProduct): AdminVariant[] {
  return product.variants ?? [];
}

function stockNote(product: PublicProduct): string {
  return `${product.stock.quantity} · ${product.stock.label}`;
}

export function AdminPos() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const [expanded, setExpanded] = useState<string | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState('');
  const [taxPct, setTaxPct] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<SaleReceipt | null>(null);

  const canPrice = can(user?.role, 'pos:price');

  const { data, loading, error, reload } = useApi<{ items: AdminProduct[] }>('/api/admin/products?status=active');

  const inventory = useMemo(
    () => (data?.items ?? []).filter(inInventory),
    [data]
  );

  const catalogueOnly = useMemo(
    () => (data?.items ?? []).filter((product) => product.origin === 'catalogue' && product.status === 'active'),
    [data]
  );

  const blocked = useMemo(
    () =>
      inventory.filter(
        (product) => product.price.status === 'sold' || (!priced(product) && !canPrice)
      ),
    [inventory, canPrice]
  );

  const products = useMemo(() => {
    const term = query.trim().toLowerCase();
    return inventory
      .filter((product) => product.price.status !== 'sold' && (priced(product) || canPrice))
      .filter((product) =>
        !term
          ? true
          : [product.title, product.sku, product.category?.name ?? '', product.colour ?? '']
              .join(' ')
              .toLowerCase()
              .includes(term)
      )
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [inventory, query, canPrice]);

  const blockedVisible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return blocked.filter((product) =>
      !term
        ? true
        : [product.title, product.sku, product.category?.name ?? '', product.colour ?? '']
            .join(' ')
            .toLowerCase()
            .includes(term)
    );
  }, [blocked, query]);

  const subtotal = cart.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const discountPkr = Math.max(0, Math.min(Math.floor(Number(discount) || 0), subtotal));
  const tax = Math.min(30, Math.max(0, Number(taxPct) || 0));
  const taxPkr = Math.round((subtotal - discountPkr) * tax) / 100;
  const totalPkr = subtotal - discountPkr + taxPkr;

  function setQuery(value: string) {
    const next = new URLSearchParams(params);
    if (value.trim()) next.set('q', value);
    else next.delete('q');
    setParams(next, { replace: true });
  }

  function addLine(product: AdminProduct, variant: AdminVariant | null) {
    if (product.price.status === 'sold') {
      notify('That piece is marked sold.', 'error');
      return;
    }
    if (!priced(product) && !canPrice) return;
    const trackedLine = tracksStock(product);
    const available = trackedLine
      ? variant
        ? variant.stockQuantity
        : product.stock.quantity
      : OPEN_AVAILABILITY;
    if (trackedLine && available <= 0) {
      notify(variant ? 'That size is out of stock.' : 'That piece is out of stock.', 'error');
      return;
    }
    const variantId = variant?.id ?? null;
    const key = `${product.id}:${variantId ?? 'default'}`;
    setCart((current) => {
      const existing = current.find((line) => line.key === key);
      if (existing) {
        if (existing.quantity >= existing.available) {
          notify(
            trackedLine
              ? `Only ${existing.available} in stock for this line.`
              : `That is the most one ticket can hold for this piece.`,
            'error'
          );
          return current;
        }
        return current.map((line) =>
          line.key === key ? { ...line, quantity: line.quantity + 1 } : line
        );
      }
      return [
        ...current,
        {
          key,
          productId: product.id,
          variantId,
          title: product.title,
          sku: variant?.sku ?? product.sku,
          size: variant?.size ?? null,
          colour: variant?.colour ?? product.colour,
          unitPrice: variant?.pricePkr ?? product.price.amountPkr ?? 0,
          quantity: 1,
          available,
          tracked: trackedLine,
          image: product.images[0]?.url ?? null
        }
      ];
    });
    setExpanded(null);
  }

  function changeQuantity(key: string, delta: number) {
    setCart((current) =>
      current
        .map((line) => {
          if (line.key !== key) return line;
          const next = Math.min(line.available, Math.max(0, line.quantity + delta));
          return { ...line, quantity: next };
        })
        .filter((line) => line.quantity > 0)
    );
  }

  function updateLinePrice(key: string, raw: string) {
    const value = Math.max(0, Math.floor(Number(raw.replace(/[^\d]/g, '')) || 0));
    setCart((current) => current.map((line) => (line.key === key ? { ...line, unitPrice: value } : line)));
  }

  function resetSale() {
    setCart([]);
    setDiscount('');
    setTaxPct('0');
    setPaymentMethod('cash');
    setNote('');
  }

  async function completeSale() {
    if (cart.length === 0) return;
    if (cart.some((line) => line.unitPrice <= 0)) {
      notify('Enter a selling price for every line before completing the sale.', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        items: cart.map((line) => ({
          productId: line.productId,
          variantId: line.variantId,
          quantity: line.quantity,
          ...(canPrice ? { unitPricePkr: line.unitPrice } : {})
        })),
        paymentMethod,
        discountPkr,
        taxPct: tax,
        note: note.trim() || undefined
      };
      const result = await api<{ sale: SaleReceipt }>('/api/pos/sales', { method: 'POST', body: payload });
      const touchedStock = cart.some((line) => line.tracked);
      setReceipt(result.sale);
      resetSale();
      reload();
      notify(`Sale ${result.sale.saleNumber} recorded.${touchedStock ? ' Stock updated.' : ''}`);
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  if (receipt) {
    return (
      <AdminPage
        eyebrow="Point of sale"
        title="Sale recorded."
        lead="The receipt below is the record saved in Firestore. Print it for the customer, then start the next ticket."
      >
        <div className="pos-receipt panel panel--pad">
          <div className="pos-receipt__head">
            <div>
              <span className="eyebrow eyebrow--bare">Legacy Leather House</span>
              <h2 className="mono">{receipt.saleNumber}</h2>
              <span className="hint">{dateTime(receipt.createdAt)}</span>
            </div>
            <div className="pos-receipt__meta">
              <span className="tiny">Cashier</span>
              <strong>{receipt.cashierEmail ?? user?.email}</strong>
              <span className="tiny">Tender</span>
              <strong>{PAYMENT_LABELS[receipt.paymentMethod] ?? humanise(receipt.paymentMethod)}</strong>
            </div>
          </div>
          <table className="data pos-receipt__table">
            <thead>
              <tr>
                <th>Piece</th>
                <th>Size</th>
                <th className="num">Qty</th>
                <th className="num">Price</th>
                <th className="num">Line</th>
              </tr>
            </thead>
            <tbody>
              {receipt.items.map((item, index) => (
                <tr key={`${item.productId}-${index}`}>
                  <td>
                    {item.name}
                    <span className="admin-table-sub mono">{item.sku}</span>
                  </td>
                  <td>{item.size ?? '—'}</td>
                  <td className="num">{item.quantity}</td>
                  <td className="num">{pkr(item.unitPricePkr)}</td>
                  <td className="num">{pkr(item.lineTotalPkr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="pos-totals">
            <div>
              <dt>Subtotal</dt>
              <dd>{pkr(receipt.totals.subtotalPkr)}</dd>
            </div>
            <div>
              <dt>Discount</dt>
              <dd>−{pkr(receipt.totals.discountPkr)}</dd>
            </div>
            <div>
              <dt>Tax</dt>
              <dd>{pkr(receipt.totals.taxPkr)}</dd>
            </div>
            <div className="pos-totals__grand">
              <dt>Total</dt>
              <dd>{pkr(receipt.totals.totalPkr)}</dd>
            </div>
          </dl>
          {receipt.note && <p className="hint">Note: {receipt.note}</p>}
          <div className="row pos-receipt__actions">
            <button type="button" className="btn btn--gold" onClick={() => window.print()}>
              Print receipt
            </button>
            <button type="button" className="btn btn--outline" onClick={() => setReceipt(null)}>
              New sale
            </button>
          </div>
        </div>
      </AdminPage>
    );
  }

  return (
    <AdminPage
      eyebrow="Point of sale"
      title="The counter."
      lead="Ring up anything sold in the boutique. Pieces with tracked stock are deducted atomically so the storefront and WhatsApp orders see the same ledger; untracked display pieces are still sellable and recorded."
    >
      {error && <ErrorPanel message={error} onRetry={reload} />}
      {loading && !data && <LoadingBlock label="Opening the register…" />}

      {data && (
        <div className="pos">
          <section className="pos-browse panel panel--pad" aria-label="Catalogue">
            <div className="pos-browse__head">
              <label className="search-field pos-search">
                <span className="sr-only">Search the catalogue</span>
                <Icon name="search" size={15} />
                <input
                  className="input"
                  type="search"
                  placeholder="Search piece, SKU or colour"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <span className="hint">{products.length} sellable</span>
            </div>

            {products.length === 0 ? (
              <div className="hint pos-empty">
                {inventory.length === 0 && catalogueOnly.length > 0 ? (
                  <>
                    <p>
                      The boutique inventory is empty. The storefront still shows {catalogueOnly.length}{' '}
                      catalogue pieces from bundled display data, which have no stock ledger to deduct from.
                    </p>
                    <p>
                      Import them in <Link to="/admin/products">Catalogue</Link> (button “Import catalogue
                      pieces”), then set each piece’s price and stock. Until then nothing can be rung up.
                    </p>
                  </>
                ) : query.trim() ? (
                  <p>No piece matches this search.</p>
                ) : blockedVisible.length > 0 ? (
                  <p>Nothing at this counter is sellable right now — see below.</p>
                ) : (
                  <p>No pieces in the boutique inventory yet.</p>
                )}
              </div>
            ) : (
              <ul className="pos-grid">
                {products.map((product) => {
                  const variants = variantsOf(product);
                  const open = expanded === product.id;
                  return (
                    <li key={product.id} className={open ? 'pos-card is-open' : 'pos-card'}>
                      <button
                        type="button"
                        className="pos-card__main"
                        onClick={() =>
                          variants.length > 0 ? setExpanded(open ? null : product.id) : addLine(product, null)
                        }
                        disabled={
                          tracksStock(product) &&
                          variants.length > 0 &&
                          variants.every((v) => v.stockQuantity <= 0)
                        }
                      >
                        <span className="admin-thumb">
                          {product.images[0] ? (
                            <img src={product.images[0].url} alt="" />
                          ) : (
                            <span className="tiny">No image</span>
                          )}
                        </span>
                        <span className="pos-card__body">
                          <strong>{product.title}</strong>
                          <span className="admin-table-sub mono">{product.sku}</span>
                          <span className="pos-card__meta">
                            <span>
                              {priced(product)
                                ? pkr(product.price.amountPkr)
                                : canPrice
                                  ? 'Enter price at till'
                                  : 'Price on request'}
                            </span>
                            <span
                              className={
                                tracksStock(product)
                                  ? `chip chip--${product.stock.status === 'in_stock' ? 'ok' : 'warn'}`
                                  : 'chip chip--plain'
                              }
                            >
                              {tracksStock(product) ? stockNote(product) : 'Untracked stock'}
                            </span>
                          </span>
                          {variants.length > 0 && (
                            <span className="hint">{variants.length} sizes — choose one</span>
                          )}
                        </span>
                      </button>
                      {open && variants.length > 0 && (
                        <div className="pos-sizes">
                          {variants.map((variant) => (
                            <button
                              key={variant.id}
                              type="button"
                              className="pos-size"
                              disabled={tracksStock(product) && variant.stockQuantity <= 0}
                              onClick={() => addLine(product, variant)}
                            >
                              <strong>{variant.size ?? variant.sku ?? 'Size'}</strong>
                              <span>
                                {tracksStock(product) ? `${variant.stockQuantity} left` : 'Tap to add'}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {blockedVisible.length > 0 && (
              <div className="pos-blocked">
                <p className="hint">Not sellable at this counter:</p>
                <ul className="pos-grid">
                  {blockedVisible.map((product) => (
                    <li key={product.id} className="pos-card is-blocked">
                      <div className="pos-card__main">
                        <span className="admin-thumb">
                          {product.images[0] ? (
                            <img src={product.images[0].url} alt="" />
                          ) : (
                            <span className="tiny">No image</span>
                          )}
                        </span>
                        <span className="pos-card__body">
                          <strong>{product.title}</strong>
                          <span className="admin-table-sub mono">{product.sku}</span>
                          <span className="pos-card__meta">
                            <span>{priced(product) ? pkr(product.price.amountPkr) : 'Price on request'}</span>
                            <span className="chip chip--warn">
                              {product.price.status === 'sold'
                                ? 'Marked sold'
                                : 'Quoted — owner or admin only'}
                            </span>
                          </span>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {catalogueOnly.length > 0 && (
              <p className="hint pos-setup">
                {catalogueOnly.length} catalogue piece{catalogueOnly.length === 1 ? '' : 's'} not in
                inventory yet. <Link to="/admin/products">Import them in Catalogue</Link>.
              </p>
            )}
          </section>

          <section className="pos-cart panel panel--pad" aria-label="Current sale">
            <div className="admin-panel-head">
              <h2>Current sale</h2>
              {cart.length > 0 && (
                <button type="button" className="btn btn--ghost btn--sm" onClick={resetSale}>
                  Clear
                </button>
              )}
            </div>

            {cart.length === 0 ? (
              <p className="hint pos-empty">Tap a piece to add it to the ticket.</p>
            ) : (
              <ul className="pos-lines">
                {cart.map((line) => (
                  <li key={line.key} className="pos-line">
                    <span className="admin-thumb pos-line__thumb">
                      {line.image ? <img src={line.image} alt="" /> : null}
                    </span>
                    <div className="pos-line__body">
                      <strong>{line.title}</strong>
                      <span className="admin-table-sub">
                        {[line.size, line.colour].filter(Boolean).join(' · ') || 'One size'}
                      </span>
                      {canPrice ? (
                        <label className="pos-price">
                          <span className="sr-only">Selling price for {line.title}</span>
                          <input
                            className="input mono"
                            inputMode="numeric"
                            min={0}
                            value={line.unitPrice || ''}
                            placeholder="Enter price"
                            onChange={(event) => updateLinePrice(line.key, event.target.value)}
                          />
                        </label>
                      ) : (
                        <span className="mono tiny">{pkr(line.unitPrice)}</span>
                      )}
                    </div>
                    <div className="pos-line__qty" aria-label={`Quantity for ${line.title}`}>
                      <button
                        type="button"
                        aria-label={`Remove one ${line.title}`}
                        onClick={() => changeQuantity(line.key, -1)}
                      >
                        −
                      </button>
                      <span>{line.quantity}</span>
                      <button
                        type="button"
                        aria-label={`Add one ${line.title}`}
                        disabled={line.quantity >= line.available}
                        onClick={() => changeQuantity(line.key, 1)}
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      className="pos-line__remove"
                      aria-label={`Remove ${line.title} from the sale`}
                      onClick={() => changeQuantity(line.key, -line.quantity)}
                    >
                      <Icon name="trash" size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="pos-fields">
              <label className="field">
                <span>Discount (PKR)</span>
                <input
                  className="input"
                  inputMode="numeric"
                  min={0}
                  placeholder="0"
                  value={discount}
                  onChange={(event) => setDiscount(event.target.value.replace(/[^\d]/g, ''))}
                />
              </label>
              <label className="field">
                <span>Tax %</span>
                <input
                  className="input"
                  inputMode="decimal"
                  min={0}
                  max={30}
                  placeholder="0"
                  value={taxPct}
                  onChange={(event) => setTaxPct(event.target.value.replace(/[^\d.]/g, ''))}
                />
              </label>
              <label className="field pos-field-wide">
                <span>Tender</span>
                <select className="select" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
                  {Object.entries(PAYMENT_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field pos-field-wide">
                <span>Note (optional)</span>
                <input
                  className="input"
                  placeholder="Customer name, alterations…"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
              </label>
            </div>

            <dl className="pos-totals">
              <div>
                <dt>Subtotal</dt>
                <dd>{pkr(subtotal)}</dd>
              </div>
              <div>
                <dt>Discount</dt>
                <dd>−{pkr(discountPkr)}</dd>
              </div>
              <div>
                <dt>Tax ({tax}%)</dt>
                <dd>{pkr(taxPkr)}</dd>
              </div>
              <div className="pos-totals__grand">
                <dt>Total</dt>
                <dd>{pkr(totalPkr)}</dd>
              </div>
            </dl>

            <button
              type="button"
              className="btn btn--gold btn--block"
              disabled={busy || cart.length === 0}
              onClick={completeSale}
            >
              <Icon name="check" size={16} /> {busy ? 'Recording sale…' : 'Complete sale'}
            </button>
            <p className="hint pos-cashier">
              Cashier: {user?.fullName} · {user?.email}
            </p>
          </section>
        </div>
      )}
    </AdminPage>
  );
}
