import { useEffect, useState } from 'react';
import { api, errorMessage } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { can } from '../../lib/types';
import type { AdminBespoke as BespokeRequest } from '../../lib/types';
import {
  BESPOKE_STATUS_LABELS,
  date,
  dateTime,
  humanise,
  pkr,
  whatsappLink
} from '../../lib/format';
import { ErrorPanel, LoadingBlock, StatusChip } from '../../components/ui';
import { Icon } from '../../components/Icons';
import { AdminPage, AdminTable } from './AdminUI';

const STATUSES = ['requested', 'under_review', 'quotation', 'approved', 'production', 'quality_check', 'dispatched', 'delivered', 'rejected'];
const MEASUREMENT_LABELS: Record<string, string> = {
  chestCm: 'Chest',
  shoulderCm: 'Shoulder',
  sleeveCm: 'Sleeve',
  waistCm: 'Waist',
  lengthCm: 'Length'
};

export function AdminBespoke() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [status, setStatus] = useState('all');
  const { data, loading, error, reload } = useApi<{ items: BespokeRequest[] }>(
    `/api/admin/bespoke${status !== 'all' ? `?status=${status}` : ''}`,
    [status]
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState({ status: 'requested', quotePkr: '', quoteNotes: '', adminNotes: '' });
  const [saving, setSaving] = useState(false);
  const writable = can(user?.role, 'bespoke:write');

  const selected = data?.items.find((item) => item.id === selectedId) ?? null;

  useEffect(() => {
    if (!selected) return;
    setForm({
      status: selected.status,
      quotePkr: selected.quotePkr !== null ? String(selected.quotePkr) : '',
      quoteNotes: selected.quoteNotes ?? '',
      adminNotes: selected.adminNotes ?? ''
    });
  }, [selected?.id, selected?.updatedAt]);

  async function save() {
    if (!selected) return;
    setSaving(true);
    try {
      await api(`/api/admin/bespoke/${selected.id}`, {
        method: 'PATCH',
        body: {
          status: form.status,
          quotePkr: form.quotePkr.trim() ? Number(form.quotePkr) : null,
          quoteNotes: form.quoteNotes,
          adminNotes: form.adminNotes
        }
      });
      notify('Bespoke request updated.');
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminPage
      eyebrow="Bespoke"
      title="Commissions in hand."
      lead="Each request is reviewed personally. A quotation is written in the console; the customer sees it when they track the reference."
      actions={
        <label className="sort-field">
          <span className="sr-only">Filter by status</span>
          <select className="select" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="all">All requests</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {BESPOKE_STATUS_LABELS[value] ?? humanise(value)}
              </option>
            ))}
          </select>
        </label>
      }
    >
      {error && <ErrorPanel message={error} onRetry={reload} />}
      {loading && !data && <LoadingBlock label="Reading bespoke requests…" />}

      {data && (
        <AdminTable head={['Reference', 'Customer', 'Piece', 'Quote', 'Status', 'Received', '']} empty="No bespoke requests match this filter.">
          {data.items.length > 0
            ? data.items.map((request) => (
                <tr key={request.id}>
                  <td className="mono">{request.reference}</td>
                  <td>
                    {request.fullName}
                    <span className="admin-table-sub">{request.phone}</span>
                  </td>
                  <td>{request.productType}</td>
                  <td>{request.quotePkr !== null ? pkr(request.quotePkr) : <span className="muted">Not quoted</span>}</td>
                  <td>
                    <StatusChip status={request.status} label={BESPOKE_STATUS_LABELS[request.status] ?? humanise(request.status)} />
                  </td>
                  <td className="muted">{date(request.createdAt)}</td>
                  <td>
                    <button type="button" className="btn btn--outline btn--sm" onClick={() => setSelectedId(request.id)}>
                      Open
                    </button>
                  </td>
                </tr>
              ))
            : null}
        </AdminTable>
      )}

      {selected && (
        <div className="admin-detail">
          <section className="panel panel--pad stack">
            <div className="between">
              <div>
                <span className="eyebrow eyebrow--bare">{selected.reference}</span>
                <h2 style={{ fontSize: 'var(--fs-xl)', marginTop: '0.4rem' }}>{selected.productType}</h2>
                <p className="tiny" style={{ marginTop: '0.3rem' }}>
                  {selected.fullName} · {selected.phone}
                  {selected.email ? ` · ${selected.email}` : ''}
                </p>
              </div>
              <div className="row">
                <StatusChip status={selected.status} label={BESPOKE_STATUS_LABELS[selected.status] ?? humanise(selected.status)} />
                <a
                  href={whatsappLink(selected.phone, `Assalam-o-Alaikum, regarding bespoke request ${selected.reference}.`)}
                  className="btn btn--outline btn--sm"
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  <Icon name="whatsapp" size={15} /> WhatsApp
                </a>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSelectedId(null)}>
                  Close
                </button>
              </div>
            </div>

            <dl className="spec-list">
              {selected.size && (
                <div>
                  <dt>Size / fit</dt>
                  <dd>{selected.size}</dd>
                </div>
              )}
              {selected.leather && (
                <div>
                  <dt>Leather</dt>
                  <dd>{selected.leather}</dd>
                </div>
              )}
              {selected.colour && (
                <div>
                  <dt>Colour / finish</dt>
                  <dd>{selected.colour}</dd>
                </div>
              )}
              {selected.budgetNote && (
                <div>
                  <dt>Budget note</dt>
                  <dd>{selected.budgetNote}</dd>
                </div>
              )}
              <div>
                <dt>Received</dt>
                <dd>{dateTime(selected.createdAt)}</dd>
              </div>
              <div>
                <dt>Updated</dt>
                <dd>{dateTime(selected.updatedAt)}</dd>
              </div>
            </dl>

            {Object.keys(selected.measurements).length > 0 && (
              <div>
                <span className="label">Measurements</span>
                <div className="admin-measures">
                  {Object.entries(selected.measurements).map(([key, value]) => (
                    <span key={key} className="chip chip--plain">
                      {MEASUREMENT_LABELS[key] ?? humanise(key)}: {value} cm
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div>
              <span className="label">Design notes</span>
              <p className="admin-prose">{selected.instructions}</p>
            </div>

            {selected.designImageUrl && (
              <figure className="admin-reference">
                <img src={selected.designImageUrl} alt="Customer reference" />
                <figcaption className="tiny">Customer reference · private signed link</figcaption>
              </figure>
            )}
          </section>

          <form
            className="panel panel--pad stack"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <h2 style={{ fontSize: 'var(--fs-lg)' }}>Atelier reply</h2>
            {writable ? (
              <>
                <div className="field">
                  <label htmlFor="b-status">Pipeline status</label>
                  <select id="b-status" className="select" value={form.status} onChange={(event) => setForm((current) => ({ ...current, status: event.target.value }))}>
                    {STATUSES.map((value) => (
                      <option key={value} value={value}>
                        {BESPOKE_STATUS_LABELS[value] ?? humanise(value)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="b-quote">Quotation (PKR)</label>
                  <input
                    id="b-quote"
                    className="input"
                    type="number"
                    min={0}
                    value={form.quotePkr}
                    onChange={(event) => setForm((current) => ({ ...current, quotePkr: event.target.value }))}
                    placeholder="Leave empty until priced"
                  />
                  <span className="hint">Saving a quotation with no explicit status marks it as “Quotation”.</span>
                </div>
                <div className="field">
                  <label htmlFor="b-quote-notes">Quotation notes</label>
                  <textarea
                    id="b-quote-notes"
                    className="textarea"
                    value={form.quoteNotes}
                    onChange={(event) => setForm((current) => ({ ...current, quoteNotes: event.target.value }))}
                    placeholder="Leather, lining, timing, payment terms…"
                  />
                </div>
                <div className="field">
                  <label htmlFor="b-admin-notes">Message shown to the customer</label>
                  <textarea
                    id="b-admin-notes"
                    className="textarea"
                    value={form.adminNotes}
                    onChange={(event) => setForm((current) => ({ ...current, adminNotes: event.target.value }))}
                  />
                </div>
                <button type="submit" className="btn btn--gold" disabled={saving}>
                  {saving ? 'Saving…' : 'Save reply'}
                </button>
              </>
            ) : (
              <p className="hint">Your role can read bespoke requests but not update them.</p>
            )}
          </form>
        </div>
      )}
    </AdminPage>
  );
}
