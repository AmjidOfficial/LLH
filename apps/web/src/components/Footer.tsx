import { Link } from 'react-router-dom';
import { useStorefront } from '../context/StorefrontContext';
import { useAuth } from '../context/AuthContext';
import { isStaff } from '../lib/types';
import { whatsappLink } from '../lib/format';
import { BRAND } from '../data/catalogue';
import { Icon } from './Icons';

const FOOTER_LINKS = [
  { to: '/men', label: "Men’s jackets" },
  { to: '/women', label: 'Women’s jackets' },
  { to: '/shop?category=leather-bags', label: 'Bags' },
  { to: '/shop?category=belts', label: 'Belts' },
  { to: '/contact', label: 'Contact & orders' }
];

export function Footer() {
  const { storefront } = useStorefront();
  const { user } = useAuth();
  const brandName = storefront?.brand.name ?? BRAND.name;
  const phone = storefront?.contact.phone ?? BRAND.phoneDisplay;
  const phoneAlt = storefront?.contact.phoneAlt ?? BRAND.phoneAltDisplay;
  const phoneUae = storefront?.contact.phoneUae ?? BRAND.uaePhoneDisplay;
  const whatsappUae = storefront?.contact.whatsappUae ?? BRAND.uaeWhatsapp;
  const email = storefront?.contact.email ?? BRAND.email;
  const facebook = storefront?.social.facebook ?? BRAND.facebook;
  const telHref = (value: string) => `tel:${value.replace(/[^\d+]/g, '')}`;
  const year = new Date().getFullYear();
  const staff = !!user && isStaff(user.role);
  const adminTo = staff ? '/admin' : '/account';
  const adminLabel = staff ? 'Admin panel' : user ? 'Your account' : 'Staff sign in';

  return (
    <footer className="footer grain">
      <div className="wrap footer__bar">
        <div className="footer__identity">
          <Link to="/" className="footer__brand">
            <img src="/brand/legacy-leathers-mark-128.jpg" alt="" width={26} height={26} />
            <span>{brandName}</span>
          </Link>
          <p>Full-grain leather jackets &amp; accessories.</p>
        </div>

        <nav className="footer__links" aria-label="Footer">
          {FOOTER_LINKS.map((link) => (
            <Link key={link.to} to={link.to}>
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="footer__utility">
          <Link
            to={adminTo}
            className="footer__admin"
            aria-label={staff ? 'Open the admin panel' : 'Staff sign in'}
          >
            {adminLabel}
          </Link>
          <span className="footer__copy">
            © {year} {brandName}
          </span>
        </div>
      </div>
      <div className="wrap footer__contact">
        <div className="footer__contact-group">
          <span className="footer__contact-label">Pakistan</span>
          <a href={telHref(phone)}>{phone}</a>
          <a href={telHref(phoneAlt)}>{phoneAlt}</a>
        </div>
        <div className="footer__contact-group">
          <span className="footer__contact-label">UAE</span>
          <a href={telHref(phoneUae)}>{phoneUae}</a>
          <a href={whatsappLink(whatsappUae)} target="_blank" rel="noreferrer noopener">
            <Icon name="whatsapp" size={13} /> WhatsApp
          </a>
        </div>
        <div className="footer__contact-group">
          <span className="footer__contact-label">Email</span>
          <a href={`mailto:${email}`}>{email}</a>
        </div>
        <div className="footer__contact-group">
          <span className="footer__contact-label">Follow</span>
          <a href={facebook} target="_blank" rel="noreferrer noopener">
            <Icon name="facebook" size={13} /> Facebook
          </a>
        </div>
        <p className="footer__contact-note">Made in Pakistan · Delivering worldwide</p>
      </div>
    </footer>
  );
}