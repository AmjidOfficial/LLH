import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useStorefront } from '../context/StorefrontContext';
import { isStaff } from '../lib/types';
import { whatsappLink } from '../lib/format';
import { BRAND } from '../data/catalogue';
import { Icon } from './Icons';

const NAV_LINKS = [
  { to: '/shop', label: 'Collections' },
  { to: '/men', label: 'Men' },
  { to: '/women', label: 'Women' },
  { to: '/heritage', label: 'Heritage' },
  { to: '/contact', label: 'Contact' }
];

export function Header() {
  const { storefront } = useStorefront();
  const { user } = useAuth();
  const { count, openCart, isOpen: cartOpen } = useCart();
  const [open, setOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setOpen(false);
    setSearchOpen(false);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const brandName = storefront?.brand.name ?? BRAND.name;
  const whatsapp = storefront?.contact.whatsapp ?? BRAND.whatsapp;
  const accountTo = user && isStaff(user.role) ? '/admin' : '/account';

  return (
    <header className="site-header">
      <div className="topline">
        <div className="wrap topline__inner">
          <span className="topline__note">Made in Pakistan · Delivering to UAE, Saudi Arabia, Qatar &amp; worldwide</span>
          <Link to="/contact" className="topline__contact">
            Contact the atelier
          </Link>
        </div>
      </div>
      <div className="nav">
        <div className="wrap nav__inner">
          <Link to="/" className="brand brand--llh" aria-label={`${brandName} — home`}>
            <img
              className="brand__mark"
              src="/brand/legacy-leathers-mark-128.jpg"
              alt=""
              width={42}
              height={42}
            />
            <span className="brand__lockup">
              <span className="brand__name">{brandName}</span>
              <span className="brand__est">Since 1998</span>
            </span>
          </Link>
          <nav className="nav__links" aria-label="Primary">
            {NAV_LINKS.slice(0, 3).map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) => (isActive ? 'nav__link is-active' : 'nav__link')}
              >
                {link.label}
              </NavLink>
            ))}
            <Link to="/#custom" className="nav__link">
              Custom
            </Link>
            {NAV_LINKS.slice(3).map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) => (isActive ? 'nav__link is-active' : 'nav__link')}
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
          <div className="nav__actions">
            {user && isStaff(user.role) && (
              <Link to="/admin" className="btn btn--ghost btn--sm" style={{ marginRight: '0.3rem' }}>
                Admin
              </Link>
            )}
            <button
              type="button"
              className="icon-btn"
              aria-label="Search the catalogue"
              aria-expanded={searchOpen}
              onClick={() => setSearchOpen((value) => !value)}
            >
              <Icon name="search" />
            </button>
            <Link to={accountTo} className="icon-btn" aria-label={user ? 'Your account' : 'Sign in'}>
              <Icon name="user" />
            </Link>
            <Link to="/account?tab=wishlist" className="icon-btn nav__wishlist" aria-label="Wishlist">
              <Icon name="heart" />
            </Link>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Open bag (${count} ${count === 1 ? 'item' : 'items'})`}
              aria-haspopup="dialog"
              aria-controls="cart-drawer"
              aria-expanded={cartOpen}
              onClick={openCart}
            >
              <Icon name="bag" />
              {count > 0 && <span className="icon-btn__count">{count}</span>}
            </button>
            <button
              type="button"
              className="icon-btn nav__toggle"
              aria-label="Open menu"
              aria-expanded={open}
              onClick={() => setOpen(true)}
            >
              <Icon name="menu" />
            </button>
          </div>
        </div>
      </div>

      {searchOpen && (
        <form
          className="nav-search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            const term = searchTerm.trim();
            setSearchOpen(false);
            navigate(term ? `/shop?q=${encodeURIComponent(term)}` : '/shop');
          }}
        >
          <div className="wrap nav-search__inner">
            <label htmlFor="header-search" className="sr-only">
              Search the catalogue
            </label>
            <input
              id="header-search"
              className="input"
              type="search"
              placeholder="Search pieces by name or SKU"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              autoFocus
            />
            <button type="submit" className="btn btn--gold btn--sm">
              Search
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Close search"
              onClick={() => setSearchOpen(false)}
            >
              <Icon name="close" />
            </button>
          </div>
        </form>
      )}

      {open && (
        <div className="mobile-menu" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="mobile-menu__top">
            <div className="mobile-menu__brand">
              <img
                className="brand__mark"
                src="/brand/legacy-leathers-mark-128.jpg"
                alt=""
                width={36}
                height={36}
              />
              <span className="brand__lockup">
                <span className="brand__name">{brandName}</span>
                <span className="brand__est">Since 1998</span>
              </span>
            </div>
            <button
              type="button"
              className="icon-btn"
              style={{ color: 'var(--cream)' }}
              aria-label="Close menu"
              onClick={() => setOpen(false)}
              autoFocus
            >
              <Icon name="close" />
            </button>
          </div>
          <nav aria-label="Mobile">
            <Link to="/shop">Collections</Link>
            <Link to="/men">Men</Link>
            <Link to="/women">Women</Link>
            <Link to="/#custom">Custom</Link>
            <Link to="/heritage">Heritage</Link>
            <Link to="/contact">Contact</Link>
          </nav>
          <div className="mobile-menu__foot">
            <Link to={accountTo}>{user ? 'Your account' : 'Sign in / Create account'}</Link>
            <button
              type="button"
              className="mobile-menu__bag"
              onClick={() => {
                setOpen(false);
                openCart();
              }}
            >
              Bag ({count})
            </button>
            <Link to="/bespoke">Bespoke studio</Link>
            {user && isStaff(user.role) && <Link to="/admin">Atelier admin</Link>}
            <a href={whatsappLink(whatsapp)} target="_blank" rel="noreferrer noopener">
              WhatsApp the atelier
            </a>
            <Link to="/contact">Contact &amp; orders</Link>
          </div>
        </div>
      )}
    </header>
  );
}
