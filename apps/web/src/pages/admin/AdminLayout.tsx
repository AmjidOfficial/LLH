import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useStorefront } from '../../context/StorefrontContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/api';
import { can, isStaff, ROLE_LABELS, type Permission } from '../../lib/types';
import { LoadingBlock } from '../../components/ui';
import { Icon } from '../../components/Icons';

interface NavItem {
  to: string;
  label: string;
  icon: string;
  permission: Permission;
  end?: boolean;
}

const NAV: NavItem[] = [
  { to: '/admin', label: 'Overview', icon: 'grid', permission: 'overview:read', end: true },
  { to: '/admin/products', label: 'Catalogue', icon: 'box', permission: 'catalog:read' },
  { to: '/admin/pos', label: 'Point of sale', icon: 'card', permission: 'orders:write' },
  { to: '/admin/finance', label: 'Finance', icon: 'bag', permission: 'finance:read' },
  { to: '/admin/orders', label: 'Orders', icon: 'cart', permission: 'orders:read' },
  { to: '/admin/bespoke', label: 'Bespoke', icon: 'scissors', permission: 'bespoke:read' },
  { to: '/admin/content', label: 'Content', icon: 'article', permission: 'content:write' },
  { to: '/admin/reviews', label: 'Reviews', icon: 'star', permission: 'reviews:moderate' },
  { to: '/admin/customers', label: 'Customers', icon: 'users', permission: 'orders:read' },
  { to: '/admin/team', label: 'Team', icon: 'shield', permission: 'settings:write' },
  { to: '/admin/settings', label: 'Store settings', icon: 'settings', permission: 'settings:write' },
  { to: '/admin/audit', label: 'Audit log', icon: 'list', permission: 'audit:read' }
];

const ROUTE_PERMISSIONS: { prefix: string; permission: Permission }[] = [
  { prefix: '/admin/products', permission: 'catalog:read' },
  { prefix: '/admin/pos', permission: 'orders:write' },
  { prefix: '/admin/finance', permission: 'finance:read' },
  { prefix: '/admin/orders', permission: 'orders:read' },
  { prefix: '/admin/bespoke', permission: 'bespoke:read' },
  { prefix: '/admin/content', permission: 'content:write' },
  { prefix: '/admin/reviews', permission: 'reviews:moderate' },
  { prefix: '/admin/customers', permission: 'orders:read' },
  { prefix: '/admin/team', permission: 'settings:write' },
  { prefix: '/admin/settings', permission: 'settings:write' },
  { prefix: '/admin/audit', permission: 'audit:read' }
];

function requiredPermission(pathname: string): Permission {
  const match = ROUTE_PERMISSIONS.find((entry) => pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`));
  return match?.permission ?? 'overview:read';
}

export function AdminLayout() {
  const { user, loading, logout } = useAuth();
  const { storefront } = useStorefront();
  const { notify } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  if (loading) {
    return (
      <div className="admin-gate">
        <LoadingBlock label="Checking your staff session…" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to={`/account?next=${encodeURIComponent(location.pathname)}`} replace />;
  }

  if (!isStaff(user.role)) {
    return (
      <div className="admin-gate">
        <div className="panel panel--pad stack admin-gate__card">
          <span className="eyebrow">Atelier console</span>
          <h1>Staff access only.</h1>
          <p className="lead">
            {user.email} is a customer account. The console is limited to staff roles. Ask the super
            admin to review your role, or return to the storefront.
          </p>
          <div className="row">
            <Link to="/" className="btn btn--gold">
              Return to the storefront
            </Link>
            <Link to="/account" className="btn btn--outline">
              Your account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const visibleNav = NAV.filter((item) => can(user.role, item.permission));
  const allowed = can(user.role, requiredPermission(location.pathname));

  async function signOut() {
    setSigningOut(true);
    try {
      await logout();
      navigate('/account', { replace: true });
    } catch (err) {
      notify(errorMessage(err), 'error');
      setSigningOut(false);
    }
  }

  return (
    <div className="admin">
      <aside className="admin-side">
        <Link to="/admin" className="admin-brand">
          <img src={storefront?.brand.monogramUrl ?? '/brand/llh-monogram.svg'} alt="" />
          <span>
            <strong>Atelier console</strong>
            <small>{storefront?.brand.name ?? 'Legacy Leather House'}</small>
          </span>
        </Link>

        <nav className="admin-nav" aria-label="Console sections">
          {visibleNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => (isActive ? 'admin-nav__item is-on' : 'admin-nav__item')}
            >
              <Icon name={item.icon} size={17} />
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="admin-side__foot">
          <span className="tiny">{ROLE_LABELS[user.role]}</span>
          <strong>{user.fullName}</strong>
          <span className="hint">{user.email}</span>
          <Link to="/" className="admin-nav__item">
            <Icon name="arrow" size={16} />
            View storefront
          </Link>
          <button type="button" className="admin-nav__item admin-nav__item--muted" onClick={signOut} disabled={signingOut}>
            <Icon name="logout" size={16} />
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </aside>

      <main className="admin-main">
        {allowed ? (
          <Outlet />
        ) : (
          <div className="admin-page">
            <div className="panel panel--pad stack admin-gate__card">
              <span className="eyebrow">Permission required</span>
              <h2>Your role does not open this section.</h2>
              <p className="lead">
                Signed in as {ROLE_LABELS[user.role]}. If you need access to this part of the console,
                ask the super admin to adjust your role. No request was sent.
              </p>
              <Link to="/admin" className="btn btn--outline">
                Back to overview
              </Link>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
