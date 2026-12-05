import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../../lib/api';
import { useApi, useDebounced } from '../../lib/useApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { can } from '../../lib/types';
import type { AdminProduct } from '../../lib/types';
import { humanise, pkr, relative } from '../../lib/format';
import { downloadCsv, downloadJson } from '../../lib/download';
import { ErrorPanel, LoadingBlock, StatusChip } from '../../components/ui';
import { Icon } from '../../components/Icons';
import { AdminPage, AdminTable } from './AdminUI';

const FILTERS = [
  ['all', 'All'],
  ['active', 'Active'],
  ['archived', 'Archived']
] as const;

export function AdminProducts() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'archived'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const debounced = useDebounced(query, 300);

  const params = new URLSearchParams();
  if (status !== 'all') params.set('status', status);
  if (debounced.trim()) params.set('q', debounced.trim());
  const suffix = params.toString();

  const { data, loading, error, reload } = useApi<{ items: AdminProduct[] }>(
    `/api/admin/products${suffix ? `?${suffix}` : ''}`,
    [suffix]
  );

  const writable = can(user?.role, 'catalog:write');

  function downloadSpec(product: AdminProduct) {
    downloadJson(`${product.sku}-spec-sheet.json`, {
      store: 'legacy-leathers',
      exportedAt: new Date().toISOString(),
      product
    });
    notify('Spec sheet downloaded.');
  }

  async function act(product: AdminProduct, action: 'archive' | 'restore' | 'delete') {
    if (action === 'delete' && !window.confirm(`Delete ${product.title}? This cannot be undone.`)) return;
    if (action === 'archive' && !window.confirm(`Archive ${product.title}? It will leave the storefront.`)) return;
    setBusyId(product.id);
    try {
      if (action === 'delete') {
        await api(`/api/admin/products/${product.id}`, { method: 'DELETE' });
        notify('Piece deleted.');
      } else {
        await api(`/api/admin/products/${product.id}/${action}`, { method: 'POST' });
        notify(action === 'archive' ? 'Piece archived.' : 'Piece restored to the storefront.');
      }
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function importCatalogue() {
    if (
      !window.confirm(
        'Create Firestore inventory records for the bundled catalogue pieces? Prices stay "on request" and stock starts at zero — set both before selling them at the counter.'
      )
    ) {
      return;
    }
    setImporting(true);
    try {
      const result = await api<{ imported: number; skipped: number; titles: string[] }>(
        '/api/admin/catalogue/import',
        { method: 'POST' }
      );
      notify(
        result.imported > 0
          ? `${result.imported} catalogue ${result.imported === 1 ? 'piece' : 'pieces'} added to inventory. Set price and stock to sell them.`
          : 'Every catalogue piece is already in inventory.'
      );
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setImporting(false);
    }
  }

  return (
    <AdminPage
      eyebrow="Catalogue"
      title="Pieces in the ledger."
      lead="Every style, its price posture and its real stock. Archive instead of deleting pieces that appear in past orders."
      actions={
        writable ? (
          <div className="row">
            <button
              type="button"
              className="btn btn--outline btn--sm"
              disabled={importing}
              onClick={importCatalogue}
            >
              {importing ? 'Importing…' : 'Import catalogue pieces'}
            </button>
            <Link to="/admin/products/new" className="btn btn--gold btn--sm">
              <Icon name="arrow" size={15} /> New piece
            </Link>
          </div>
        ) : null
      }
    >
      <div className="admin-toolbar">
        <div className="admin-tabs">
          {FILTERS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={status === value ? 'admin-tab is-on' : 'admin-tab'}
              onClick={() => setStatus(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="search-field">
          <span className="sr-only">Search products</span>
          <input
            className="input"
            type="search"
            placeholder="Search title or SKU"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div className="admin-toolbar__exports">
          <button
            type="button"
            className="btn btn--outline btn--sm"
            disabled={!data || data.items.length === 0}
            onClick={() =>
              data &&
              downloadCsv(
                `catalogue-${new Date().toISOString().slice(0, 10)}.csv`,
                ['Title', 'SKU', 'Gender', 'Category', 'Price PKR', 'Price status', 'Stock', 'Stock status', 'Status', 'Updated'],
                data.items.map((product) => [
                  product.title,
                  product.sku,
                  product.gender,
                  product.category?.name ?? '',
                  product.price.amountPkr,
                  product.price.status,
                  product.stock.quantity,
                  product.stock.status,
                  product.status,
                  product.updatedAt
                ])
              )
            }
          >
            <Icon name="download" size={14} /> Catalogue CSV
          </button>
          <button
            type="button"
            className="btn btn--outline btn--sm"
            disabled={!data || data.items.length === 0}
            onClick={() => {
              if (!data) return;
              downloadJson(`catalogue-backup-${new Date().toISOString().slice(0, 10)}.json`, {
                store: 'legacy-leathers',
                exportedAt: new Date().toISOString(),
                count: data.items.length,
                items: data.items
              });
              notify('Backup downloaded.');
            }}
          >
            <Icon name="download" size={14} /> Backup JSON
          </button>
        </div>
      </div>

      {error && <ErrorPanel message={error} onRetry={reload} />}
      {loading && !data && <LoadingBlock label="Reading the catalogue…" />}

      {data && (
        <AdminTable
          head={['Piece', 'Type', 'Price', 'Stock', 'Status', 'Updated', '']}
          empty="No pieces match this filter."
        >
          {data.items.length > 0
            ? data.items.map((product) => (
                <tr key={product.id}>
                  <td>
                    <div className="admin-product-cell">
                      <span className="admin-thumb">
                        {product.images[0] ? (
                          <img src={product.images[0].url} alt="" />
                        ) : (
                          <span className="tiny">No image</span>
                        )}
                      </span>
                      <span>
                        <Link to={`/admin/products/${product.id}`} className="admin-link">
                          {product.title}
                        </Link>
                        <span className="admin-table-sub mono">{product.sku}</span>
                        <span className="admin-piece-links">
                          <button type="button" onClick={() => downloadSpec(product)}>
                            Spec sheet
                          </button>
                          {product.images[0] && (
                            <a
                              href={product.images[0].url}
                              download={`${product.sku}-image${/\.(jpe?g|png|webp)/i.exec(product.images[0].url)?.[0] ?? '.jpg'}`}
                            >
                              Image
                            </a>
                          )}
                        </span>
                      </span>
                    </div>
                  </td>
                  <td className="muted">{humanise(product.gender)}{product.category ? ` · ${product.category.name}` : ''}</td>
                  <td>
                    <span className={`chip chip--${product.price.isPublic ? 'plain' : 'gold'}`}>
                      {product.price.isPublic ? pkr(product.price.amountPkr) : product.price.label}
                    </span>
                  </td>
                  <td>
                    <span className={`chip chip--${product.stock.status === 'in_stock' ? 'ok' : product.stock.status === 'low_stock' ? 'warn' : 'danger'}`}>
                      {product.stock.quantity} · {product.stock.label}
                    </span>
                  </td>
                  <td>
                    <StatusChip status={product.status} />
                  </td>
                  <td className="muted">{relative(product.updatedAt)}</td>
                  <td>
                    <div className="actions">
                      <Link to={`/admin/products/${product.id}`} className="btn btn--outline btn--sm">
                        Open
                      </Link>
                      {writable && product.status === 'active' && (
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          disabled={busyId === product.id}
                          onClick={() => act(product, 'archive')}
                        >
                          Archive
                        </button>
                      )}
                      {writable && product.status === 'archived' && (
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          disabled={busyId === product.id}
                          onClick={() => act(product, 'restore')}
                        >
                          Restore
                        </button>
                      )}
                      {writable && (
                        <button
                          type="button"
                          className="btn btn--danger btn--sm"
                          aria-label={`Delete ${product.title}`}
                          disabled={busyId === product.id}
                          onClick={() => act(product, 'delete')}
                        >
                          <Icon name="trash" size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            : null}
        </AdminTable>
      )}
    </AdminPage>
  );
}
