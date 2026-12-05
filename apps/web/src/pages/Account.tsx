import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { sendPasswordResetEmail } from 'firebase/auth';
import { firebaseAuth } from '../lib/firebase';
import { api, errorMessage } from '../lib/api';
import { useApi } from '../lib/useApi';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { BespokeSummary, Order, PublicProduct } from '../lib/types';
import { isStaff, ROLE_LABELS } from '../lib/types';
import { BESPOKE_STATUS_LABELS, date, humanise, ORDER_STATUS_LABELS, pkr } from '../lib/format';
import { ProductCard } from '../components/ProductCard';
import { EmptyState, LoadingBlock, StatusChip, WhatsAppLink } from '../components/ui';
import { Icon } from '../components/Icons';

type Tab = 'orders' | 'bespoke' | 'wishlist' | 'profile';

function AuthGate({ next }: { next: string }) {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);
  const navigate = useNavigate();

  async function resetPassword() {
    if (!email.trim()) {
      setError('Enter your email address first, then choose Forgot password.');
      return;
    }
    setError(null);
    setNotice(null);
    setResetting(true);
    try {
      await sendPasswordResetEmail(firebaseAuth, email.trim());
      setNotice('If that email has an account, a reset link is on its way. Check spam too.');
    } catch (err) {
      // Do not reveal whether an address is registered.
      if (err instanceof Error && 'code' in err && err.code === 'auth/user-not-found') {
        setNotice('If that email has an account, a reset link is on its way. Check spam too.');
      } else {
        setError(errorMessage(err));
      }
    } finally {
      setResetting(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        const user = await login(email, password);
        navigate(isStaff(user.role) ? '/admin' : next, { replace: true });
      } else {
        await register({ fullName, email, password, phone: phone || undefined });
        navigate(next, { replace: true });
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section">
      <div className="wrap auth-layout">
        <div className="auth-copy">
          <span className="eyebrow">Your atelier account</span>
          <h1 className="display-2" style={{ marginTop: '0.9rem' }}>
            Keep your orders,
            <br />
            <span className="italic">requests and saved pieces</span>
            <br />
            in one place.
          </h1>
          <p className="lead" style={{ marginTop: '1.4rem' }}>
            An account is optional for browsing. It is required to save pieces, follow orders and
            review your bespoke commissions.
          </p>
          <ul className="feature-list" style={{ marginTop: '1.8rem' }}>
            <li>Order history and live status.</li>
            <li>Bespoke references and quotations.</li>
            <li>A private wishlist across devices.</li>
            <li>No marketing emails unless you ask.</li>
          </ul>
        </div>
        <form className="panel panel--pad stack" onSubmit={submit}>
          <div className="tabs tabs--sm">
            <button type="button" className={mode === 'login' ? 'tab is-on' : 'tab'} onClick={() => setMode('login')}>
              Sign in
            </button>
            <button type="button" className={mode === 'register' ? 'tab is-on' : 'tab'} onClick={() => setMode('register')}>
              Create account
            </button>
          </div>

          {mode === 'register' && (
            <div className="field">
              <label htmlFor="a-name">Full name</label>
              <input id="a-name" className="input" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
          )}
          <div className="field">
            <label htmlFor="a-email">Email</label>
            <input id="a-email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {mode === 'register' && (
            <div className="field">
              <label htmlFor="a-phone">Phone (optional)</label>
              <input id="a-phone" className="input" placeholder="03xx xxxxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          )}
          <div className="field">
            <label htmlFor="a-password">Password</label>
            <input
              id="a-password"
              className="input"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
              minLength={mode === 'register' ? 10 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {mode === 'register' && <span className="hint">At least 10 characters. Sign-in is secured by Firebase Authentication.</span>}
          </div>
          {mode === 'login' && (
            <div className="between" style={{ alignItems: 'center' }}>
              <span className="hint">Secured by Firebase Authentication.</span>
              <button type="button" className="link" onClick={resetPassword} disabled={resetting}>
                {resetting ? 'Sending…' : 'Forgot password?'}
              </button>
            </div>
          )}

          {notice && <div className="notice">{notice}</div>}
          {error && <div className="notice notice--error">{error}</div>}
          <button type="submit" className="btn btn--gold btn--block" disabled={busy}>
            {busy ? 'Working…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
          <p className="hint">
            Staff accounts are created by the super admin. If you are staff, sign in here to reach the
            atelier console.
          </p>
        </form>
      </div>
    </section>
  );
}

export function AccountPage() {
  const { user, loading, logout, refresh, changePassword } = useAuth();
  const { notify } = useToast();
  const [params, setParams] = useSearchParams();
  const next = params.get('next') ?? '/account';
  const tab = (params.get('tab') as Tab | null) ?? 'orders';

  const orders = useApi<{ orders: Order[] }>(user ? '/api/account/orders' : null, [user?.id]);
  const bespoke = useApi<{ requests: BespokeSummary[] }>(user ? '/api/account/bespoke' : null, [user?.id]);
  const wishlist = useApi<{ items: PublicProduct[] }>(user ? '/api/account/wishlist' : null, [user?.id]);

  const [profileName, setProfileName] = useState(user?.fullName ?? '');
  const [profilePhone, setProfilePhone] = useState(user?.phone ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  if (loading) {
    return (
      <div className="wrap section">
        <h1 className="sr-only">Your atelier account</h1>
        <LoadingBlock label="Checking your session…" />
      </div>
    );
  }

  if (!user) {
    return <AuthGate next={next} />;
  }

  const setTab = (value: Tab) => {
    const nextParams = new URLSearchParams(params);
    nextParams.set('tab', value);
    nextParams.delete('next');
    setParams(nextParams, { replace: true });
  };

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setSavingProfile(true);
    try {
      await api('/api/auth/profile', {
        method: 'PATCH',
        body: { fullName: profileName, phone: profilePhone || undefined }
      });
      await refresh();
      notify('Profile updated.');
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      notify('The new passwords do not match.', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      notify('Password updated.');
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setSavingPassword(false);
    }
  }

  async function removeSaved(productId: string) {
    try {
      await api(`/api/account/wishlist/${productId}`, { method: 'DELETE' });
      wishlist.reload();
      notify('Removed from your list.');
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  }

  return (
    <>
      <section className="page-head grain">
        <div className="wrap page-head__inner">
          <span className="eyebrow">{ROLE_LABELS[user.role]}</span>
          <h1>Assalam-o-Alaikum, {user.fullName.split(' ')[0]}</h1>
          <p>{user.email}{user.phone ? ` · ${user.phone}` : ''}</p>
        </div>
      </section>

      <section className="section section--tight">
        <div className="wrap account-layout">
          <aside className="account-nav panel panel--flat">
            {(
              [
                ['orders', 'Orders', 'cart'],
                ['bespoke', 'Bespoke', 'scissors'],
                ['wishlist', 'Wishlist', 'heart'],
                ['profile', 'Profile', 'user']
              ] as const
            ).map(([key, label, icon]) => (
              <button key={key} type="button" className={tab === key ? 'account-nav__item is-on' : 'account-nav__item'} onClick={() => setTab(key)}>
                <Icon name={icon} size={17} />
                {label}
                {key === 'wishlist' && wishlist.data ? <span className="account-nav__count">{wishlist.data.items.length}</span> : null}
                {key === 'orders' && orders.data ? <span className="account-nav__count">{orders.data.orders.length}</span> : null}
              </button>
            ))}
            {isStaff(user.role) && (
              <Link to="/admin" className="account-nav__item account-nav__item--link">
                <Icon name="grid" size={17} /> Atelier console
              </Link>
            )}
            <button
              type="button"
              className="account-nav__item account-nav__item--muted"
              onClick={async () => {
                await logout();
                navigateOut();
              }}
            >
              <Icon name="logout" size={17} /> Sign out
            </button>
          </aside>

          <div className="account-main">
            {tab === 'orders' && (
              <div className="stack" style={{ gap: '1.2rem' }}>
                <div className="between">
                  <h2 style={{ fontSize: 'var(--fs-xl)' }}>Orders</h2>
                  <Link to="/track" className="link">
                    Track by number
                    <Icon name="arrow" size={14} />
                  </Link>
                </div>
                {orders.loading && <LoadingBlock />}
                {orders.error && <div className="notice notice--error">{orders.error}</div>}
                {orders.data && orders.data.orders.length === 0 && (
                  <EmptyState
                    title="No orders yet."
                    action={
                      <Link to="/shop" className="btn btn--gold">
                        Browse the collection
                      </Link>
                    }
                  >
                    Catalogue pieces are currently priced on request; bespoke commissions are logged under
                    the Bespoke tab.
                  </EmptyState>
                )}
                {(orders.data?.orders ?? []).map((order) => (
                  <div key={order.id} className="panel panel--pad stack">
                    <div className="between">
                      <div>
                        <span className="eyebrow eyebrow--bare">{order.orderNumber}</span>
                        <p className="tiny" style={{ marginTop: '0.3rem' }}>
                          {date(order.createdAt)} · {pkr(order.totals.totalPkr)}
                        </p>
                      </div>
                      <StatusChip status={order.status} label={ORDER_STATUS_LABELS[order.status] ?? humanise(order.status)} />
                    </div>
                    <ul className="mini-list">
                      {order.items.map((item) => (
                        <li key={item.id}>
                          <span>
                            {item.name} × {item.quantity}
                          </span>
                          <span>{pkr(item.lineTotalPkr)}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="row">
                      <Link to={`/track?number=${order.orderNumber}`} className="btn btn--outline btn--sm">
                        Full timeline
                      </Link>
                      <WhatsAppLink
                        className="btn btn--ghost btn--sm"
                        label="Ask about this order"
                        message={`Assalam-o-Alaikum, I have a question about order ${order.orderNumber}.`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {tab === 'bespoke' && (
              <div className="stack" style={{ gap: '1.2rem' }}>
                <div className="between">
                  <h2 style={{ fontSize: 'var(--fs-xl)' }}>Bespoke requests</h2>
                  <Link to="/bespoke" className="link">
                    New request
                    <Icon name="arrow" size={14} />
                  </Link>
                </div>
                {bespoke.loading && <LoadingBlock />}
                {bespoke.data && bespoke.data.requests.length === 0 && (
                  <EmptyState
                    title="No commissions yet."
                    action={
                      <Link to="/bespoke" className="btn btn--gold">
                        Start a bespoke request
                      </Link>
                    }
                  >
                    Send a style, measurements and reference — the atelier replies with a written
                    quotation.
                  </EmptyState>
                )}
                {(bespoke.data?.requests ?? []).map((request) => (
                  <div key={request.id} className="panel panel--pad between">
                    <div>
                      <span className="eyebrow eyebrow--bare">{request.reference}</span>
                      <p style={{ marginTop: '0.4rem', fontWeight: 500 }}>{request.productType}</p>
                      <p className="tiny" style={{ marginTop: '0.3rem' }}>
                        Requested {date(request.createdAt)}
                        {request.quotePkr !== null ? ` · Quote ${pkr(request.quotePkr)}` : ''}
                      </p>
                    </div>
                    <StatusChip status={request.status} label={BESPOKE_STATUS_LABELS[request.status] ?? humanise(request.status)} />
                  </div>
                ))}
              </div>
            )}

            {tab === 'wishlist' && (
              <div className="stack" style={{ gap: '1.2rem' }}>
                <h2 style={{ fontSize: 'var(--fs-xl)' }}>Saved pieces</h2>
                {wishlist.loading && <LoadingBlock />}
                {wishlist.data && wishlist.data.items.length === 0 && (
                  <EmptyState
                    title="Nothing saved yet."
                    action={
                      <Link to="/shop" className="btn btn--gold">
                        Find a piece
                      </Link>
                    }
                  >
                    Use the save button on any piece to keep it here.
                  </EmptyState>
                )}
                <div className="grid-products">
                  {(wishlist.data?.items ?? []).map((product, index) => (
                    <div key={product.id} className="stack" style={{ gap: '0.6rem' }}>
                      <ProductCard product={product} index={index} />
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => removeSaved(product.id)}>
                        <Icon name="trash" size={14} /> Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'profile' && (
              <div className="stack" style={{ gap: '1.2rem' }}>
                <h2 style={{ fontSize: 'var(--fs-xl)' }}>Profile</h2>
                <form className="panel panel--pad stack" onSubmit={saveProfile}>
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="p-name">Full name</label>
                      <input id="p-name" className="input" value={profileName} onChange={(e) => setProfileName(e.target.value)} />
                    </div>
                    <div className="field">
                      <label htmlFor="p-phone">Phone</label>
                      <input id="p-phone" className="input" value={profilePhone} onChange={(e) => setProfilePhone(e.target.value)} />
                    </div>
                    <div className="field">
                      <label>Email</label>
                      <input className="input" value={user.email} readOnly style={{ opacity: 0.7 }} />
                    </div>
                    <div className="field">
                      <label>Role</label>
                      <input className="input" value={ROLE_LABELS[user.role]} readOnly style={{ opacity: 0.7 }} />
                    </div>
                  </div>
                  <div>
                    <button type="submit" className="btn btn--ink" disabled={savingProfile}>
                      {savingProfile ? 'Saving…' : 'Save profile'}
                    </button>
                  </div>
                </form>
                <form className="panel panel--pad stack" onSubmit={savePassword}>
                  <h3 style={{ fontSize: 'var(--fs-md)' }}>Change password</h3>
                  <p className="hint">At least 10 characters with a letter and a number. Changing it signs out every other device.</p>
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="p-current">Current password</label>
                      <input
                        id="p-current"
                        className="input"
                        type="password"
                        autoComplete="current-password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="p-new">New password</label>
                      <input
                        id="p-new"
                        className="input"
                        type="password"
                        autoComplete="new-password"
                        minLength={10}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="p-confirm">Confirm new password</label>
                      <input
                        id="p-confirm"
                        className="input"
                        type="password"
                        autoComplete="new-password"
                        minLength={10}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <button type="submit" className="btn btn--ink" disabled={savingPassword}>
                      {savingPassword ? 'Updating…' : 'Update password'}
                    </button>
                  </div>
                </form>
                <div className="notice notice--info">
                  Need your data removed? Message the atelier and the account and associated requests will
                  be reviewed for deletion, subject to order records required for accounting.
                  <WhatsAppLink
                    className="btn btn--ghost btn--sm"
                    label="Request deletion"
                    message="Assalam-o-Alaikum, I would like to request deletion of my account data."
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}

function navigateOut() {
  window.location.assign('/');
}
