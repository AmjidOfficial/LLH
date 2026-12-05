import { useEffect, useState } from 'react';
import { useStorefront } from '../context/StorefrontContext';
import { whatsappLink } from '../lib/format';
import { BRAND } from '../data/catalogue';
import { Icon } from './Icons';

function telHref(display: string) {
  return `tel:${display.replace(/[^\d+]/g, '')}`;
}

export function ContactDock() {
  const { storefront } = useStorefront();
  const [open, setOpen] = useState(false);
  const phone = storefront?.contact.phone ?? BRAND.phoneDisplay;
  const phoneAlt = storefront?.contact.phoneAlt ?? BRAND.phoneAltDisplay;
  const whatsapp = storefront?.contact.whatsapp ?? BRAND.whatsapp;
  const phoneUae = storefront?.contact.phoneUae ?? BRAND.uaePhoneDisplay;
  const whatsappUae = storefront?.contact.whatsappUae ?? BRAND.uaeWhatsapp;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className={`contact-dock${open ? ' is-open' : ''}`}>
      {open && (
        <div className="contact-dock__menu" id="contact-dock-menu">
          <a
            className="contact-dock__action contact-dock__action--wa"
            href={whatsappLink(whatsapp, 'Assalam-o-Alaikum, I would like to enquire about a leather jacket.')}
            target="_blank"
            rel="noreferrer noopener"
          >
            <Icon name="whatsapp" size={20} />
            <span>
              <strong>WhatsApp</strong>
              <small>{phone}</small>
            </span>
          </a>
          <a
            className="contact-dock__action contact-dock__action--wa"
            href={whatsappLink(whatsappUae, 'Assalam-o-Alaikum, I would like to enquire about a leather jacket.')}
            target="_blank"
            rel="noreferrer noopener"
          >
            <Icon name="whatsapp" size={20} />
            <span>
              <strong>WhatsApp UAE</strong>
              <small>{phoneUae}</small>
            </span>
          </a>
          <a className="contact-dock__action" href={telHref(phone)}>
            <Icon name="phone" size={20} />
            <span>
              <strong>Call</strong>
              <small>{phone}</small>
            </span>
          </a>
          <a className="contact-dock__alt" href={telHref(phoneAlt)}>
            Call {phoneAlt}
          </a>
          <a className="contact-dock__alt" href={telHref(phoneUae)}>
            UAE call {phoneUae}
          </a>
        </div>
      )}
      <button
        type="button"
        className="contact-dock__toggle"
        aria-expanded={open}
        aria-controls="contact-dock-menu"
        aria-label={open ? 'Close contact options' : 'Contact us on WhatsApp or by phone'}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name={open ? 'close' : 'whatsapp'} size={24} />
      </button>
    </div>
  );
}