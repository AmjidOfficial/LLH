import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { errorMessage } from '../../lib/api';
import { firestoreMessage, loadSettings, saveSettingsGroup } from '../../lib/storeSettings';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { can } from '../../lib/types';
import type { SettingsMap } from '../../lib/types';
import { ErrorPanel, LoadingBlock } from '../../components/ui';
import { AdminPage } from './AdminUI';

type GroupKey = keyof SettingsMap;

const GROUPS: { key: GroupKey; label: string; lead: string }[] = [
  { key: 'brand', label: 'Brand', lead: 'Names and taglines shown across the storefront and invoices.' },
  { key: 'contact', label: 'Contact', lead: 'The WhatsApp number, email and atelier address used by contact points and order confirmations.' },
  { key: 'social', label: 'Social', lead: 'Public profile links. Leave blank to hide the link on the contact page.' },
  { key: 'commerce', label: 'Commerce', lead: 'Payment methods offered at checkout and default production estimates.' },
  { key: 'policies', label: 'Policies', lead: 'The policy text published on the storefront policy pages.' }
];

export function AdminSettings() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [group, setGroup] = useState<GroupKey>('brand');
  const [form, setForm] = useState<SettingsMap | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const writable = can(user?.role, 'settings:write');

  const reload = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    loadSettings()
      .then((settings) => {
        if (!active) return;
        setForm(settings);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(`Could not read store settings from Firestore. ${firestoreMessage(err)}`);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tick]);

  function patch<K extends GroupKey>(key: K, value: SettingsMap[K]) {
    setForm((current) => (current ? { ...current, [key]: value } : current));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    setBusy(true);
    try {
      const settings = await saveSettingsGroup(group, form[group]);
      setForm(settings);
      notify(`${GROUPS.find((item) => item.key === group)?.label ?? 'Settings'} saved.`);
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  const active = GROUPS.find((item) => item.key === group)!;

  return (
    <AdminPage
      eyebrow="Store settings"
      title="The details customers actually read."
      lead="Changes here are written to Firestore and update the public storefront on the next load. Nothing is cached to a build, so the WhatsApp number, address and policies are always the ones in this database."
    >
      {loadError && <ErrorPanel message={loadError} onRetry={reload} />}
      {loading && !form && <LoadingBlock label="Reading settings from Firestore…" />}

      {form && (
        <>
          <div className="admin-tabs" style={{ marginBottom: '1.2rem' }}>
            {GROUPS.map((item) => (
              <button
                key={item.key}
                type="button"
                className={`admin-tab ${group === item.key ? 'is-on' : ''}`}
                onClick={() => setGroup(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <form className="panel panel--pad stack" onSubmit={save}>
            <div>
              <h2 style={{ fontSize: 'var(--fs-lg)' }}>{active.label}</h2>
              <p className="muted small" style={{ marginTop: '0.3rem' }}>{active.lead}</p>
            </div>

            {!writable && (
              <div className="notice notice--info">Read-only for your role. Only admins with settings write access can save changes.</div>
            )}

            {group === 'brand' && (
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="b-name">House name</label>
                  <input id="b-name" className="input" required minLength={2} value={form.brand.name} onChange={(e) => patch('brand', { ...form.brand, name: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="b-short">Short name / monogram text</label>
                  <input id="b-short" className="input" required minLength={2} maxLength={8} value={form.brand.shortName} onChange={(e) => patch('brand', { ...form.brand, shortName: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="b-tagline">Tagline</label>
                  <input id="b-tagline" className="input" value={form.brand.tagline} onChange={(e) => patch('brand', { ...form.brand, tagline: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="b-supporting">Supporting line</label>
                  <input id="b-supporting" className="input" value={form.brand.supporting} onChange={(e) => patch('brand', { ...form.brand, supporting: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="b-established">Established year</label>
                  <input
                    id="b-established"
                    className="input"
                    type="number"
                    min={1800}
                    max={2100}
                    value={form.brand.established ?? ''}
                    onChange={(e) => patch('brand', { ...form.brand, established: e.target.value === '' ? null : Number(e.target.value) })}
                  />
                  <span className="hint">Leave blank if the house does not publish a founding year.</span>
                </div>
                <div className="field">
                  <label htmlFor="b-logo">Wordmark URL</label>
                  <input id="b-logo" className="input" value={form.brand.logoUrl} onChange={(e) => patch('brand', { ...form.brand, logoUrl: e.target.value })} />
                  <span className="hint">Shown on the light header. The dark footer always uses the cream wordmark.</span>
                </div>
                <div className="field span-2">
                  <label htmlFor="b-monogram">Monogram URL</label>
                  <input id="b-monogram" className="input" value={form.brand.monogramUrl} onChange={(e) => patch('brand', { ...form.brand, monogramUrl: e.target.value })} />
                </div>
              </div>
            )}

            {group === 'contact' && (
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="c-phone">Phone (display)</label>
                  <input id="c-phone" className="input" value={form.contact.phone} onChange={(e) => patch('contact', { ...form.contact, phone: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="c-phone-alt">Second phone (display)</label>
                  <input id="c-phone-alt" className="input" value={form.contact.phoneAlt} onChange={(e) => patch('contact', { ...form.contact, phoneAlt: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="c-whatsapp">WhatsApp number (digits only)</label>
                  <input id="c-whatsapp" className="input" value={form.contact.whatsapp} onChange={(e) => patch('contact', { ...form.contact, whatsapp: e.target.value })} />
                  <span className="hint">Include the country code without + or spaces, e.g. 923155573792.</span>
                </div>
                <div className="field">
                  <label htmlFor="c-phone-uae">UAE phone (display)</label>
                  <input id="c-phone-uae" className="input" value={form.contact.phoneUae ?? ''} onChange={(e) => patch('contact', { ...form.contact, phoneUae: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="c-whatsapp-uae">UAE WhatsApp (digits only)</label>
                  <input id="c-whatsapp-uae" className="input" value={form.contact.whatsappUae ?? ''} onChange={(e) => patch('contact', { ...form.contact, whatsappUae: e.target.value })} />
                  <span className="hint">e.g. 971528862114. Leave blank to hide the UAE line.</span>
                </div>
                <div className="field">
                  <label htmlFor="c-email">Email</label>
                  <input id="c-email" className="input" type="email" value={form.contact.email} onChange={(e) => patch('contact', { ...form.contact, email: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="c-address">Atelier address</label>
                  <input id="c-address" className="input" value={form.contact.address} onChange={(e) => patch('contact', { ...form.contact, address: e.target.value })} />
                </div>
                <div className="field span-2">
                  <label htmlFor="c-map">Map URL</label>
                  <input id="c-map" className="input" value={form.contact.mapUrl} onChange={(e) => patch('contact', { ...form.contact, mapUrl: e.target.value })} />
                </div>
              </div>
            )}

            {group === 'social' && (
              <div className="form-grid">
                <div className="field span-2">
                  <label htmlFor="so-fb">Facebook</label>
                  <input id="so-fb" className="input" value={form.social.facebook} onChange={(e) => patch('social', { ...form.social, facebook: e.target.value })} />
                </div>
                <div className="field span-2">
                  <label htmlFor="so-ig">Instagram</label>
                  <input id="so-ig" className="input" value={form.social.instagram} onChange={(e) => patch('social', { ...form.social, instagram: e.target.value })} />
                </div>
                <div className="field span-2">
                  <label htmlFor="so-tt">TikTok</label>
                  <input id="so-tt" className="input" value={form.social.tiktok} onChange={(e) => patch('social', { ...form.social, tiktok: e.target.value })} />
                </div>
              </div>
            )}

            {group === 'commerce' && (
              <>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="co-currency">Currency code</label>
                    <input id="co-currency" className="input" required minLength={2} maxLength={6} value={form.commerce.currency} onChange={(e) => patch('commerce', { ...form.commerce, currency: e.target.value.toUpperCase() })} />
                  </div>
                  <div className="field">
                    <label htmlFor="co-days">Default made-to-order days</label>
                    <input
                      id="co-days"
                      className="input"
                      type="number"
                      min={1}
                      max={365}
                      value={form.commerce.madeToOrderDays}
                      onChange={(e) => patch('commerce', { ...form.commerce, madeToOrderDays: Number(e.target.value) || 1 })}
                    />
                  </div>
                  <div className="field span-2">
                    <label htmlFor="co-bank">Bank details shown at checkout</label>
                    <textarea id="co-bank" className="textarea" value={form.commerce.bankDetails} onChange={(e) => patch('commerce', { ...form.commerce, bankDetails: e.target.value })} />
                    <span className="hint">Only displayed when bank transfer is enabled.</span>
                  </div>
                </div>
                <label className="check">
                  <input type="checkbox" checked={form.commerce.codEnabled} onChange={(e) => patch('commerce', { ...form.commerce, codEnabled: e.target.checked })} />
                  <span>Offer cash on delivery at checkout</span>
                </label>
                <label className="check">
                  <input type="checkbox" checked={form.commerce.bankTransferEnabled} onChange={(e) => patch('commerce', { ...form.commerce, bankTransferEnabled: e.target.checked })} />
                  <span>Offer bank transfer at checkout</span>
                </label>
                <label className="check">
                  <input type="checkbox" checked={form.commerce.showEstimates} onChange={(e) => patch('commerce', { ...form.commerce, showEstimates: e.target.checked })} />
                  <span>Show price estimates on quotation-required pieces</span>
                </label>
              </>
            )}

            {group === 'policies' && (
              <div className="stack">
                {(
                  [
                    ['shipping', 'Shipping'],
                    ['returns', 'Returns'],
                    ['privacy', 'Privacy'],
                    ['terms', 'Terms']
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="field">
                    <label htmlFor={`p-${key}`}>{label}</label>
                    <textarea
                      id={`p-${key}`}
                      className="textarea"
                      required
                      minLength={20}
                      style={{ minHeight: '9rem' }}
                      value={form.policies[key]}
                      onChange={(e) => patch('policies', { ...form.policies, [key]: e.target.value })}
                    />
                  </div>
                ))}
              </div>
            )}

            {writable && (
              <button type="submit" className="btn btn--gold" disabled={busy}>
                {busy ? 'Saving…' : `Save ${active.label.toLowerCase()} settings`}
              </button>
            )}
          </form>
        </>
      )}
    </AdminPage>
  );
}
