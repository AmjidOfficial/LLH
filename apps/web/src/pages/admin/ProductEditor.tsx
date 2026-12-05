import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useAuth } from '../../context/AuthContext';
import { useStorefront } from '../../context/StorefrontContext';
import { useToast } from '../../context/ToastContext';
import { can } from '../../lib/types';
import type { AdminProduct, AdminVariant, InventoryMovement, StockStatus } from '../../lib/types';
import { date, dateTime, humanise, pkr } from '../../lib/format';
import { ErrorPanel, FieldError, LoadingBlock, StatusChip } from '../../components/ui';
import { Icon } from '../../components/Icons';
import { AdminPage } from './AdminUI';
import { PhotoAssistant, type AssistantPatch } from './PhotoAssistant';

const PRICE_STATUSES = [
  ['quotation_required', 'Price on request'],
  ['fixed', 'Fixed price'],
  ['sold', 'Sold / withdrawn']
] as const;

const STOCK_STATUSES: StockStatus[] = ['in_stock', 'low_stock', 'out_of_stock', 'availability_to_confirm', 'sold'];

type Tab = 'details' | 'pricing' | 'images' | 'variants' | 'history';

interface FormState {
  title: string;
  subtitle: string;
  description: string;
  gender: 'men' | 'women' | 'unisex';
  categoryId: string;
  leatherType: string;
  material: string;
  colour: string;
  sizes: string;
  priceStatus: 'fixed' | 'quotation_required' | 'sold';
  pricePkr: string;
  salePricePkr: string;
  stockStatus: StockStatus;
  quantityOnHand: string;
  manufacturingDays: string;
  tryonEnabled: boolean;
  featured: boolean;
}

const EMPTY_FORM: FormState = {
  title: '',
  subtitle: '',
  description: '',
  gender: 'men',
  categoryId: '',
  leatherType: '',
  material: '',
  colour: '',
  sizes: '',
  priceStatus: 'quotation_required',
  pricePkr: '',
  salePricePkr: '',
  stockStatus: 'availability_to_confirm',
  quantityOnHand: '0',
  manufacturingDays: '',
  tryonEnabled: false,
  featured: false
};

function toForm(product: AdminProduct): FormState {
  return {
    title: product.title,
    subtitle: product.subtitle ?? '',
    description: product.description,
    gender: product.gender,
    categoryId: product.categoryId ?? '',
    leatherType: product.leatherType ?? '',
    material: product.material ?? '',
    colour: product.colour ?? '',
    sizes: product.sizes.join(', '),
    priceStatus: product.price.status,
    pricePkr: product.price.listPkr !== null ? String(product.price.listPkr) : '',
    salePricePkr: product.price.salePkr !== null ? String(product.price.salePkr) : '',
    stockStatus: product.stock.status,
    quantityOnHand: String(product.stock.quantity),
    manufacturingDays: product.manufacturingDays !== null ? String(product.manufacturingDays) : '',
    tryonEnabled: product.tryonEnabled,
    featured: product.featured
  };
}

function payload(form: FormState) {
  return {
    title: form.title,
    subtitle: form.subtitle.trim() ? form.subtitle : null,
    description: form.description,
    gender: form.gender,
    categoryId: form.categoryId || null,
    leatherType: form.leatherType.trim() ? form.leatherType : null,
    material: form.material.trim() ? form.material : null,
    colour: form.colour.trim() ? form.colour : null,
    sizes: form.sizes
      .split(',')
      .map((size) => size.trim())
      .filter(Boolean),
    priceStatus: form.priceStatus,
    pricePkr: form.pricePkr.trim() ? Number(form.pricePkr) : null,
    salePricePkr: form.salePricePkr.trim() ? Number(form.salePricePkr) : null,
    stockStatus: form.stockStatus,
    quantityOnHand: Number(form.quantityOnHand) || 0,
    manufacturingDays: form.manufacturingDays.trim() ? Number(form.manufacturingDays) : null,
    tryonEnabled: form.tryonEnabled,
    featured: form.featured
  };
}

interface VariantRow {
  key: string;
  size: string;
  colour: string;
  pricePkr: string;
  stockQuantity: string;
  stockStatus: StockStatus;
}

function variantRows(variants: AdminVariant[] | undefined): VariantRow[] {
  return (variants ?? []).map((variant) => ({
    key: variant.id,
    size: variant.size ?? '',
    colour: variant.colour ?? '',
    pricePkr: variant.pricePkr !== null ? String(variant.pricePkr) : '',
    stockQuantity: String(variant.stockQuantity),
    stockStatus: variant.stockStatus
  }));
}

export function AdminProductEditor() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const { user } = useAuth();
  const { storefront } = useStorefront();
  const { notify } = useToast();
  const writable = can(user?.role, 'catalog:write');

  const { data, loading, error, reload } = useApi<{ product: AdminProduct }>(
    isNew ? null : `/api/admin/products/${id}`,
    [id]
  );
  const product = data?.product;
  const [tab, setTab] = useState<Tab>('details');
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (product) setForm(toForm(product));
  }, [product?.id, product?.updatedAt]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  const TEXT_FIELDS = ['title', 'subtitle', 'description', 'categoryId', 'leatherType', 'material', 'colour', 'sizes'] as const;

  function applyAssistant(patch: AssistantPatch) {
    setForm((current) => {
      const next = { ...current };
      for (const key of TEXT_FIELDS) {
        if (patch[key] !== undefined) next[key] = patch[key];
      }
      if (patch.gender === 'men' || patch.gender === 'women' || patch.gender === 'unisex') {
        next.gender = patch.gender;
      }
      return next;
    });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setErrors({});
    setSaving(true);
    try {
      if (isNew) {
        const result = await api<{ product: AdminProduct }>('/api/admin/products', {
          method: 'POST',
          body: { ...payload(form), details: {} }
        });
        notify('Piece created. Add photographs and stock next.');
        navigate(`/admin/products/${result.product.id}`, { replace: true });
      } else {
        await api(`/api/admin/products/${id}`, { method: 'PATCH', body: payload(form) });
        notify('Catalogue changes saved.');
        reload();
      }
    } catch (err) {
      setErrors(fieldErrors(err));
      notify(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function archiveOrRestore(action: 'archive' | 'restore') {
    if (!product) return;
    if (action === 'archive' && !window.confirm(`Archive ${product.title}? It will leave the storefront.`)) return;
    setBusy(true);
    try {
      await api(`/api/admin/products/${product.id}/${action}`, { method: 'POST' });
      notify(action === 'archive' ? 'Piece archived.' : 'Piece restored.');
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function deleteProduct() {
    if (!product) return;
    if (!window.confirm(`Delete ${product.title}? This cannot be undone. Order history will block deletion.`)) return;
    setBusy(true);
    try {
      await api(`/api/admin/products/${product.id}`, { method: 'DELETE' });
      notify('Piece deleted.');
      navigate('/admin/products', { replace: true });
    } catch (err) {
      notify(errorMessage(err), 'error');
      setBusy(false);
    }
  }

  if (!isNew && loading && !product) {
    return (
      <AdminPage eyebrow="Catalogue" title="Opening the piece…">
        <LoadingBlock />
      </AdminPage>
    );
  }
  if (!isNew && (error || !product)) {
    return (
      <AdminPage eyebrow="Catalogue" title="Piece unavailable.">
        <ErrorPanel message={error ?? 'That piece could not be loaded.'} onRetry={reload} />
        <div style={{ marginTop: '1.2rem' }}>
          <Link to="/admin/products" className="link">
            Back to the catalogue
          </Link>
        </div>
      </AdminPage>
    );
  }

  const categories = storefront?.categories ?? [];

  return (
    <AdminPage
      eyebrow="Catalogue"
      title={isNew ? 'Add a piece.' : product!.title}
      lead={
        isNew
          ? 'New pieces start as active drafts with a generated SKU and slug. Set prices once the first stock count is entered.'
          : `${product!.sku} · ${humanise(product!.gender)}${product!.category ? ` · ${product!.category.name}` : ''}`
      }
      actions={
        <div className="row">
          <Link to="/admin/products" className="btn btn--ghost btn--sm">
            Back
          </Link>
          {product && (
            <>
              <Link to={`/product/${product.slug}`} className="btn btn--outline btn--sm">
                Storefront page
              </Link>
              {writable && (
                <button type="button" className="btn btn--outline btn--sm" disabled={busy} onClick={() => archiveOrRestore(product.status === 'active' ? 'archive' : 'restore')}>
                  {product.status === 'active' ? 'Archive' : 'Restore'}
                </button>
              )}
              {writable && (
                <button type="button" className="btn btn--danger btn--sm" disabled={busy} onClick={deleteProduct}>
                  <Icon name="trash" size={14} /> Delete
                </button>
              )}
            </>
          )}
        </div>
      }
    >
      {!isNew && product && (
        <>
          <div className="admin-status-line">
            <StatusChip status={product.status} />
            <span className={`chip chip--${product.price.isPublic ? 'plain' : 'gold'}`}>
              {product.price.isPublic ? pkr(product.price.amountPkr) : product.price.label}
            </span>
            <span className={`chip chip--${product.stock.status === 'in_stock' ? 'ok' : product.stock.status === 'low_stock' ? 'warn' : 'danger'}`}>
              {product.stock.quantity} in stock · {product.stock.label}
            </span>
            <span className="tiny">Updated {dateTime(product.updatedAt)}</span>
          </div>

          <div className="admin-tabs">
            {(
              [
                ['details', 'Details'],
                ['pricing', 'Pricing & stock'],
                ['images', 'Photographs'],
                ['variants', 'Variants'],
                ['history', 'Stock history']
              ] as const
            ).map(([value, label]) => (
              <button key={value} type="button" className={tab === value ? 'admin-tab is-on' : 'admin-tab'} onClick={() => setTab(value)}>
                {label}
              </button>
            ))}
          </div>
        </>
      )}

      {(isNew || tab === 'details' || tab === 'pricing') && (
        <form className="panel panel--pad stack" onSubmit={save}>
          {(isNew || tab === 'details') && (
            <>
              {isNew && writable && (
                <PhotoAssistant
                  onApply={applyAssistant}
                  notify={notify}
                  heading="Start from a photograph"
                  guidance="Choose a studio photograph of the piece and the assistant will draft the fields below. Every suggestion is editable; price and stock are never guessed."
                />
              )}
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="p-title">Title *</label>
                  <input id="p-title" className="input" required value={form.title} onChange={(e) => update('title', e.target.value)} />
                  <FieldError message={errors.title} />
                </div>
                <div className="field">
                  <label htmlFor="p-subtitle">Subtitle</label>
                  <input id="p-subtitle" className="input" value={form.subtitle} onChange={(e) => update('subtitle', e.target.value)} />
                </div>
                <div className="field span-2">
                  <label htmlFor="p-description">Description *</label>
                  <textarea
                    id="p-description"
                    className="textarea"
                    required
                    minLength={10}
                    value={form.description}
                    onChange={(e) => update('description', e.target.value)}
                  />
                  <FieldError message={errors.description} />
                </div>
                <div className="field">
                  <label htmlFor="p-gender">Wardrobe</label>
                  <select id="p-gender" className="select" value={form.gender} onChange={(e) => update('gender', e.target.value as FormState['gender'])}>
                    <option value="men">Men</option>
                    <option value="women">Women</option>
                    <option value="unisex">Unisex</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="p-category">Category</label>
                  <select id="p-category" className="select" value={form.categoryId} onChange={(e) => update('categoryId', e.target.value)}>
                    <option value="">Uncategorised</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name} ({humanise(category.gender)})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="p-leather">Leather type</label>
                  <input id="p-leather" className="input" value={form.leatherType} onChange={(e) => update('leatherType', e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="p-material">Material</label>
                  <input id="p-material" className="input" value={form.material} onChange={(e) => update('material', e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="p-colour">Colour / finish</label>
                  <input id="p-colour" className="input" value={form.colour} onChange={(e) => update('colour', e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="p-sizes">Sizes (comma separated)</label>
                  <input id="p-sizes" className="input" placeholder="XS, S, M, L, XL" value={form.sizes} onChange={(e) => update('sizes', e.target.value)} />
                  <span className="hint">Variant rows are generated from these sizes when the piece is created.</span>
                </div>
                <div className="field">
                  <label htmlFor="p-days">Making window (days)</label>
                  <input id="p-days" className="input" type="number" min={0} max={365} value={form.manufacturingDays} onChange={(e) => update('manufacturingDays', e.target.value)} />
                </div>
              </div>
              <div className="row" style={{ gap: '1.6rem' }}>
                <label className="check">
                  <input type="checkbox" checked={form.featured} onChange={(e) => update('featured', e.target.checked)} />
                  <span>Feature on the home page</span>
                </label>
              </div>
            </>
          )}

          {(isNew || tab === 'pricing') && (
            <>
              <hr className="hr" />
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="p-price-status">Price posture</label>
                  <select id="p-price-status" className="select" value={form.priceStatus} onChange={(e) => update('priceStatus', e.target.value as FormState['priceStatus'])}>
                    {PRICE_STATUSES.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="p-price">List price (PKR)</label>
                  <input id="p-price" className="input" type="number" min={0} value={form.pricePkr} onChange={(e) => update('pricePkr', e.target.value)} />
                  <FieldError message={errors.pricePkr} />
                </div>
                <div className="field">
                  <label htmlFor="p-sale">Sale price (PKR)</label>
                  <input id="p-sale" className="input" type="number" min={0} value={form.salePricePkr} onChange={(e) => update('salePricePkr', e.target.value)} />
                  <FieldError message={errors.salePricePkr} />
                </div>
                <div className="field">
                  <label htmlFor="p-stock-status">Stock posture</label>
                  <select id="p-stock-status" className="select" value={form.stockStatus} onChange={(e) => update('stockStatus', e.target.value as StockStatus)}>
                    {STOCK_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {humanise(status)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="p-qty">Quantity on hand</label>
                  <input id="p-qty" className="input" type="number" min={0} value={form.quantityOnHand} onChange={(e) => update('quantityOnHand', e.target.value)} />
                  <span className="hint">When variants exist, the variant editor recalculates this total.</span>
                </div>
              </div>
              <div className="notice notice--info">
                A fixed price without verified stock is still shown as a price. Checkout only opens for
                pieces marked in stock or low stock, and customers never see an invented availability.
              </div>
            </>
          )}

          {writable ? (
            <div>
              <button type="submit" className="btn btn--gold" disabled={saving}>
                {saving ? 'Saving…' : isNew ? 'Create piece' : 'Save changes'}
              </button>
            </div>
          ) : (
            <p className="hint">Your role can read the catalogue but cannot change it.</p>
          )}
        </form>
      )}

      {!isNew && product && tab === 'images' && (
        <ImagesPanel
          product={product}
          reload={reload}
          notify={notify}
          writable={writable}
          onApply={applyAssistant}
        />
      )}

      {!isNew && product && tab === 'variants' && (
        <VariantsPanel product={product} reload={reload} notify={notify} writable={writable} canAdjustStock={can(user?.role, 'inventory:write')} />
      )}

      {!isNew && product && tab === 'history' && <HistoryPanel productId={product.id} />}
    </AdminPage>
  );
}

function ImagesPanel({
  product,
  reload,
  notify,
  writable,
  onApply
}: {
  product: AdminProduct;
  reload: () => void;
  notify: (message: string, tone?: 'info' | 'error') => void;
  writable: boolean;
  onApply: (patch: AssistantPatch) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState('');
  const [kind, setKind] = useState<'photo' | 'illustration'>('photo');
  const [primary, setPrimary] = useState(false);
  const [busy, setBusy] = useState(false);

  async function upload(event: FormEvent) {
    event.preventDefault();
    if (!file) {
      notify('Choose an image first.', 'error');
      return;
    }
    setBusy(true);
    try {
      const body = new FormData();
      body.append('image', file);
      if (alt.trim()) body.append('alt', alt.trim());
      body.append('kind', kind);
      if (primary) body.append('primary', 'true');
      await api(`/api/admin/products/${product.id}/images`, { method: 'POST', body });
      notify('Photograph uploaded.');
      setFile(null);
      setAlt('');
      setPrimary(false);
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function makePrimary(imageId: string) {
    setBusy(true);
    try {
      await api(`/api/admin/products/${product.id}/images/${imageId}/primary`, { method: 'POST' });
      notify('Primary photograph updated.');
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function remove(imageId: string) {
    if (!window.confirm('Delete this photograph? Files are removed from private storage.')) return;
    setBusy(true);
    try {
      await api(`/api/admin/products/${product.id}/images/${imageId}`, { method: 'DELETE' });
      notify('Photograph deleted.');
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-columns">
      <section className="panel panel--pad stack">
        <h2 style={{ fontSize: 'var(--fs-lg)' }}>Gallery</h2>
        {product.images.length === 0 && <p className="muted small">No photographs yet. The storefront shows “photograph pending”.</p>}
        <div className="admin-gallery">
          {product.images.map((image, index) => (
            <figure key={image.id ?? `${image.url}-${index}`} className="admin-gallery__item">
              <img src={image.url} alt={image.alt} />
              <figcaption>
                <span className="tiny">{humanise(image.kind)}</span>
                {writable && image.id && (
                  <span className="row" style={{ gap: '0.3rem' }}>
                    <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => makePrimary(image.id!)}>
                      Make primary
                    </button>
                    <button type="button" className="btn btn--danger btn--sm" disabled={busy} onClick={() => remove(image.id!)}>
                      <Icon name="trash" size={13} />
                    </button>
                  </span>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {writable && (
        <form className="panel panel--pad stack" onSubmit={upload}>
          <h2 style={{ fontSize: 'var(--fs-lg)' }}>Upload a photograph</h2>
          <div className="field">
            <label htmlFor="i-file">Image (JPEG, PNG or WebP)</label>
            <input id="i-file" className="input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </div>
          <div className="field">
            <label htmlFor="i-alt">Alt text</label>
            <input id="i-alt" className="input" value={alt} onChange={(e) => setAlt(e.target.value)} placeholder="Describe the piece for screen readers" />
          </div>
          <div className="field">
            <label htmlFor="i-kind">Image type</label>
            <select id="i-kind" className="select" value={kind} onChange={(e) => setKind(e.target.value as 'photo' | 'illustration')}>
              <option value="photo">Photograph of the real piece</option>
              <option value="illustration">Catalogue illustration</option>
            </select>
          </div>
          <PhotoAssistant
            file={file}
            onApply={onApply}
            notify={notify}
            heading="Read the upload for suggestions"
            guidance="Optional. After choosing the image above, the assistant can draft the Details fields from it. Suggestions are applied to the Details tab for you to review; the upload itself is untouched."
          />
          <label className="check">
            <input type="checkbox" checked={primary} onChange={(e) => setPrimary(e.target.checked)} />
            <span>Use as the primary image</span>
          </label>
          <button type="submit" className="btn btn--gold" disabled={busy}>
            {busy ? 'Uploading…' : 'Upload'}
          </button>
          <p className="hint">
            Only real photographs can be used for try-on. Uploading an illustration never unlocks the
            try-on engine for this piece.
          </p>
        </form>
      )}
    </div>
  );
}

function VariantsPanel({
  product,
  reload,
  notify,
  writable,
  canAdjustStock
}: {
  product: AdminProduct;
  reload: () => void;
  notify: (message: string, tone?: 'info' | 'error') => void;
  writable: boolean;
  canAdjustStock: boolean;
}) {
  const [rows, setRows] = useState<VariantRow[]>(variantRows(product.variants));
  const [saving, setSaving] = useState(false);
  const [stockVariant, setStockVariant] = useState('');
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState<'restock' | 'correction' | 'sale' | 'return' | 'damage'>('restock');
  const [note, setNote] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  useEffect(() => {
    setRows(variantRows(product.variants));
  }, [product.updatedAt]);

  function updateRow(key: string, patch: Partial<VariantRow>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  async function save() {
    setSaving(true);
    try {
      await api(`/api/admin/products/${product.id}/variants`, {
        method: 'PUT',
        body: {
          variants: rows.map((row) => ({
            size: row.size,
            colour: row.colour.trim() ? row.colour : null,
            pricePkr: row.pricePkr.trim() ? Number(row.pricePkr) : null,
            stockQuantity: Number(row.stockQuantity) || 0,
            stockStatus: row.stockStatus
          }))
        }
      });
      notify('Variant matrix saved.');
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function adjust(event: FormEvent) {
    event.preventDefault();
    setAdjusting(true);
    try {
      await api(`/api/admin/products/${product.id}/stock`, {
        method: 'POST',
        body: {
          variantId: stockVariant || undefined,
          delta: Number(delta),
          reason,
          note: note || undefined
        }
      });
      notify('Stock adjusted and recorded in the movement ledger.');
      setDelta('');
      setNote('');
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setAdjusting(false);
    }
  }

  return (
    <div className="stack" style={{ gap: '1.4rem' }}>
      <section className="panel panel--pad stack">
        <div className="between">
          <h2 style={{ fontSize: 'var(--fs-lg)' }}>Size &amp; stock matrix</h2>
          <span className="tiny">Saving recalculates the piece total</span>
        </div>
        {rows.length === 0 && <p className="muted small">No variants yet. Add size rows below.</p>}
        {rows.map((row) => (
          <div key={row.key} className="admin-variant-row">
            <div className="field">
              <label>Size</label>
              <input className="input" value={row.size} onChange={(e) => updateRow(row.key, { size: e.target.value })} disabled={!writable} />
            </div>
            <div className="field">
              <label>Colour</label>
              <input className="input" value={row.colour} onChange={(e) => updateRow(row.key, { colour: e.target.value })} disabled={!writable} />
            </div>
            <div className="field">
              <label>Price override</label>
              <input className="input" type="number" min={0} value={row.pricePkr} onChange={(e) => updateRow(row.key, { pricePkr: e.target.value })} disabled={!writable} />
            </div>
            <div className="field">
              <label>Quantity</label>
              <input className="input" type="number" min={0} value={row.stockQuantity} onChange={(e) => updateRow(row.key, { stockQuantity: e.target.value })} disabled={!writable} />
            </div>
            <div className="field">
              <label>Status</label>
              <select className="select" value={row.stockStatus} onChange={(e) => updateRow(row.key, { stockStatus: e.target.value as StockStatus })} disabled={!writable}>
                {STOCK_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {humanise(status)}
                  </option>
                ))}
              </select>
            </div>
            {writable && (
              <button type="button" className="btn btn--danger btn--sm" onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}>
                <Icon name="trash" size={13} />
              </button>
            )}
          </div>
        ))}
        {writable && (
          <div className="row">
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={() =>
                setRows((current) => [
                  ...current,
                  { key: `new-${Date.now()}-${current.length}`, size: '', colour: '', pricePkr: '', stockQuantity: '0', stockStatus: 'out_of_stock' }
                ])
              }
            >
              Add row
            </button>
            <button type="button" className="btn btn--gold btn--sm" onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Save matrix'}
            </button>
          </div>
        )}
        <p className="hint">
          Removing a row deletes that variant. Sold orders keep their own item records, so history stays
          intact.
        </p>
      </section>

      {canAdjustStock && (
        <form className="panel panel--pad stack" onSubmit={adjust}>
          <h2 style={{ fontSize: 'var(--fs-lg)' }}>Stock adjustment</h2>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="s-variant">Variant</label>
              <select id="s-variant" className="select" value={stockVariant} onChange={(e) => setStockVariant(e.target.value)}>
                <option value="">Whole piece (legacy quantity)</option>
                {(product.variants ?? []).map((variant) => (
                  <option key={variant.id} value={variant.id}>
                    {[variant.size, variant.colour].filter(Boolean).join(' · ') || 'One size'} — {variant.stockQuantity} left
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="s-delta">Change (+ or −)</label>
              <input id="s-delta" className="input" type="number" required value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="e.g. 5 or -1" />
            </div>
            <div className="field">
              <label htmlFor="s-reason">Reason</label>
              <select id="s-reason" className="select" value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}>
                <option value="restock">Restock</option>
                <option value="correction">Correction</option>
                <option value="sale">Sale</option>
                <option value="return">Return</option>
                <option value="damage">Damage</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="s-note">Note</label>
              <input id="s-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
            </div>
          </div>
          <div>
            <button type="submit" className="btn btn--ink" disabled={adjusting}>
              {adjusting ? 'Recording…' : 'Record movement'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function HistoryPanel({ productId }: { productId: string }) {
  const { data, loading, error, reload } = useApi<{ items: InventoryMovement[] }>(`/api/admin/products/${productId}/movements`);

  if (loading && !data) return <LoadingBlock label="Reading stock movements…" />;
  if (error) return <ErrorPanel message={error} onRetry={reload} />;

  return (
    <section className="panel panel--pad stack">
      <div className="between">
        <h2 style={{ fontSize: 'var(--fs-lg)' }}>Movement ledger</h2>
        <button type="button" className="btn btn--outline btn--sm" onClick={reload}>
          Refresh
        </button>
      </div>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>When</th>
              <th>Change</th>
              <th>Reason</th>
              <th>Variant</th>
              <th>Note</th>
              <th>By</th>
            </tr>
          </thead>
          <tbody>
            {(data?.items ?? []).length === 0 && (
              <tr>
                <td colSpan={6} className="admin-table-empty">
                  No stock movements recorded for this piece.
                </td>
              </tr>
            )}
            {(data?.items ?? []).map((movement) => (
              <tr key={movement.id}>
                <td className="muted">{date(movement.created_at)}</td>
                <td>
                  <span className={`chip chip--${movement.delta > 0 ? 'ok' : 'danger'}`}>
                    {movement.delta > 0 ? `+${movement.delta}` : movement.delta}
                  </span>
                </td>
                <td>{humanise(movement.reason)}</td>
                <td>{[movement.size, movement.colour].filter(Boolean).join(' · ') || 'Whole piece'}</td>
                <td className="muted">{movement.note ?? '—'}</td>
                <td className="muted">{movement.actor_email ?? 'system'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
