import { useState, type FormEvent } from 'react';
import { api, errorMessage } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { can, ROLE_LABELS, type Role } from '../../lib/types';
import { date } from '../../lib/format';
import { ErrorPanel, LoadingBlock, StatusChip } from '../../components/ui';
import { Icon } from '../../components/Icons';
import { AdminPage, AdminTable } from './AdminUI';

interface StaffRow {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: Role;
  status: string;
  createdAt: string;
  orderCount: number;
}

const CREATABLE_ROLES: Role[] = ['admin', 'inventory_manager', 'content_manager', 'order_manager'];
const MANAGEABLE_ROLES: Role[] = ['admin', 'inventory_manager', 'content_manager', 'order_manager', 'customer', 'super_admin'];

export function AdminTeam() {
  const { user } = useAuth();
  const { notify } = useToast();
  const { data, loading, error, reload } = useApi<{ items: StaffRow[] }>('/api/admin/users');
  const [form, setForm] = useState({ email: '', fullName: '', password: '', role: 'admin' as Role });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const manage = can(user?.role, 'users:manage');

  async function createStaff(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await api('/api/admin/users', { method: 'POST', body: form });
      notify('Staff account created.');
      setForm({ email: '', fullName: '', password: '', role: 'admin' });
      setOpen(false);
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function update(row: StaffRow, patch: { role?: Role; status?: 'active' | 'disabled' }) {
    if (patch.role && !window.confirm(`Change ${row.fullName}'s role to ${ROLE_LABELS[patch.role]}?`)) return;
    if (patch.status === 'disabled' && !window.confirm(`Disable ${row.fullName}? Their active sessions are ended immediately.`)) return;
    setBusy(true);
    try {
      await api(`/api/admin/users/${row.id}`, { method: 'PATCH', body: patch });
      notify('Account updated.');
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminPage
      eyebrow="Team"
      title="Staff access and roles."
      lead="Roles map to fixed permissions on the API. Disabling an account ends its sessions at once; a disabled account cannot sign in again until re-enabled."
      actions={
        manage ? (
          <button type="button" className="btn btn--gold btn--sm" onClick={() => setOpen((value) => !value)}>
            <Icon name="users" size={15} /> {open ? 'Close form' : 'Add staff'}
          </button>
        ) : null
      }
    >
      {!manage && (
        <div className="notice notice--info" style={{ marginBottom: '1.4rem' }}>
          Your role can view accounts but only a super admin can create staff or change roles.
        </div>
      )}

      {open && manage && (
        <form className="panel panel--pad stack" onSubmit={createStaff} style={{ marginBottom: '1.6rem' }}>
          <h2 style={{ fontSize: 'var(--fs-lg)' }}>New staff account</h2>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="s-name">Full name</label>
              <input id="s-name" className="input" required value={form.fullName} onChange={(e) => setForm((c) => ({ ...c, fullName: e.target.value }))} />
            </div>
            <div className="field">
              <label htmlFor="s-email">Email</label>
              <input id="s-email" className="input" type="email" required value={form.email} onChange={(e) => setForm((c) => ({ ...c, email: e.target.value }))} />
            </div>
            <div className="field">
              <label htmlFor="s-password">Temporary password</label>
              <input id="s-password" className="input" type="password" required minLength={10} value={form.password} onChange={(e) => setForm((c) => ({ ...c, password: e.target.value }))} />
              <span className="hint">At least 10 characters with a mix of letters, numbers and a symbol.</span>
            </div>
            <div className="field">
              <label htmlFor="s-role">Role</label>
              <select id="s-role" className="select" value={form.role} onChange={(e) => setForm((c) => ({ ...c, role: e.target.value as Role }))}>
                {CREATABLE_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <button type="submit" className="btn btn--gold" disabled={busy}>
            {busy ? 'Creating…' : 'Create account'}
          </button>
          <p className="hint">Share the password privately and ask the team member to change it after first sign-in.</p>
        </form>
      )}

      {error && <ErrorPanel message={error} onRetry={reload} />}
      {loading && !data && <LoadingBlock label="Reading team accounts…" />}

      <AdminTable
        head={
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Role</th>
            <th>Status</th>
            <th>Joined</th>
            {manage && <th />}
          </tr>
        }
      >
        {(data?.items ?? []).map((row) => (
          <tr key={row.id}>
            <td>
              <strong>{row.fullName}</strong>
              {row.id === user?.id && <span className="chip chip--gold" style={{ marginLeft: '0.5rem' }}>You</span>}
            </td>
            <td className="tiny">{row.email}</td>
            <td>
              {manage ? (
                <select
                  className="select"
                  aria-label={`Role for ${row.fullName}`}
                  style={{ padding: '0.35rem 0.6rem', fontSize: 'var(--fs-sm)' }}
                  value={row.role}
                  disabled={busy || row.id === user?.id}
                  onChange={(e) => update(row, { role: e.target.value as Role })}
                >
                  {MANAGEABLE_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </option>
                  ))}
                </select>
              ) : (
                ROLE_LABELS[row.role]
              )}
            </td>
            <td><StatusChip status={row.status} /></td>
            <td className="tiny">{date(row.createdAt)}</td>
            {manage && (
              <td>
                {row.id !== user?.id && (
                  <button
                    type="button"
                    className={`btn btn--sm ${row.status === 'active' ? 'btn--outline' : 'btn--gold'}`}
                    disabled={busy}
                    onClick={() => update(row, { status: row.status === 'active' ? 'disabled' : 'active' })}
                  >
                    {row.status === 'active' ? 'Disable' : 'Enable'}
                  </button>
                )}
              </td>
            )}
          </tr>
        ))}
      </AdminTable>
    </AdminPage>
  );
}
