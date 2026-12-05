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
  const adminLabel = staff ? 'Admin panel' : user ? 'Your account' : 'Owner login';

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
            className={`footer__admin${staff ? ' is-on' : ''}`}
            aria-label={staff ? 'Open the admin panel' : 'Owner login'}
          >
            <span className="footer__dot" aria-hidden="true" />
            {adminLabel}
          </Link>
          <span className="footer__copy">
            © {year} {brandName}
          </span>
        </div>
      </div>
      <div className="wrap footer__contact">
        <span className="footer__contact-note">Made in Pakistan · Delivering worldwide</span>
        <div className="footer__contact-links">
          <a href={telHref(phone)}>PK {phone}</a>
          <a href={telHref(phoneAlt)}>{phoneAlt}</a>
          <a href={telHref(phoneUae)}>UAE {phoneUae}</a>
          <a href={whatsappLink(whatsappUae)} target="_blank" rel="noreferrer noopener">
            UAE WhatsApp
          </a>
          <a href={`mailto:${email}`}>{email}</a>
          <a href={facebook} target="_blank" rel="noreferrer noopener">
            <Icon name="facebook" size={14} /> Facebook
          </a>
        </div>
      </div>
    </footer>
  );
}