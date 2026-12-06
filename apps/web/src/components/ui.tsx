import { type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useStorefront } from '../context/StorefrontContext';
import { statusTone, humanise, whatsappLink } from '../lib/format';
import { Icon } from './Icons';
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, JsonLd, SITE_ORIGIN, usePageMeta } from './Seo';

export function StatusChip({ status, label }: { status: string; label?: string }) {
  const tone = statusTone(status);
  return <span className={`chip chip--${tone}`}>{label ?? humanise(status)}</span>;
}

export function Stars({ rating, count }: { rating: number | null; count?: number }) {
  const value = rating ?? 0;
  return (
    <span className="stars" aria-label={rating ? `${rating} out of 5 stars` : 'No rating yet'}>
      {[1, 2, 3, 4, 5].map((star) => (
        <span key={star} className={star <= Math.round(value) ? 'star is-on' : 'star'}>
          <Icon name="star" size={14} filled />
        </span>
      ))}
      {count !== undefined && <span className="stars__count">({count})</span>}
    </span>
  );
}

export function LoadingBlock({ label = 'Loading from the atelier…' }: { label?: string }) {
  return (
    <div className="loading-block">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorPanel({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="notice notice--error" role="alert">
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="link" onClick={onRetry} style={{ marginLeft: 'auto' }}>
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="eyebrow eyebrow--bare">Atelier note</span>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function FieldError({ message }: { message?: string | null }) {
  if (!message) return null;
  return <span className="field-error">{message}</span>;
}

export function WhatsAppLink({
  message,
  label = 'Ask on WhatsApp',
  className = 'btn btn--outline',
  showIcon = true
}: {
  message?: string;
  label?: string;
  className?: string;
  showIcon?: boolean;
}) {
  const { storefront } = useStorefront();
  const number = storefront?.contact.whatsapp ?? '923155573792';
  return (
    <a
      className={className}
      href={whatsappLink(number, message)}
      target="_blank"
      rel="noreferrer noopener"
    >
      {showIcon && <Icon name="whatsapp" size={17} />}
      {label}
    </a>
  );
}

export function SectionHead({
  eyebrow,
  title,
  lead,
  side
}: {
  eyebrow: string;
  title: ReactNode;
  lead?: string;
  side?: ReactNode;
}) {
  return (
    <div className="section-head">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h2>{title}</h2>
      </div>
      {(lead || side) && (
        <div className="section-head__side">
          {lead && <p className="lead measure-narrow">{lead}</p>}
          {side}
        </div>
      )}
    </div>
  );
}

export function PageHead({
  eyebrow,
  title,
  lead,
  breadcrumb,
  children
}: {
  eyebrow: string;
  title: ReactNode;
  lead?: string;
  breadcrumb?: { label: string; to?: string }[];
  children?: ReactNode;
}) {
  const location = useLocation();
  const path = location.pathname;
  const pageTitle = typeof title === 'string' ? `${title} — Legacy Leather House` : DEFAULT_TITLE;
  usePageMeta({ title: pageTitle, description: lead ?? DEFAULT_DESCRIPTION, path });

  const items = breadcrumb ?? [];
  const breadcrumbJson = items.length
    ? {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          ...items.map((crumb, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: crumb.label,
            item: `${SITE_ORIGIN}${crumb.to ?? path}`
          }))
        ]
      }
    : null;

  return (
    <header className="page-head grain">
      {breadcrumbJson && <JsonLd id="breadcrumb-jsonld" data={breadcrumbJson} />}
      <div className="wrap page-head__inner">
        {breadcrumb && (
          <nav className="breadcrumb breadcrumb--light" aria-label="Breadcrumb">
            {breadcrumb.map((crumb, index) => (
              <span key={`${crumb.label}-${index}`} className="row" style={{ gap: '0.5rem' }}>
                {crumb.to ? <Link to={crumb.to}>{crumb.label}</Link> : <span>{crumb.label}</span>}
                {index < breadcrumb.length - 1 && <span>/</span>}
              </span>
            ))}
          </nav>
        )}
        <span className="eyebrow" style={{ marginTop: breadcrumb ? '1.4rem' : 0 }}>
          {eyebrow}
        </span>
        <h1>{title}</h1>
        {lead && <p>{lead}</p>}
        {children}
      </div>
    </header>
  );
}
