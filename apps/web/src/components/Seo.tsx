import { useEffect } from 'react';

export const SITE_ORIGIN = 'https://legacy-leathers.web.app';
export const DEFAULT_TITLE = 'Legacy Leather House — Timeless Leather for a Bolder Tomorrow';
export const DEFAULT_DESCRIPTION =
  'Premium leather jackets and bags, custom designs, retail and wholesale — Legacy Leather House, Zaryab Colony, Peshawar, Pakistan. Men’s and women’s collections made to order since 1998, delivered to UAE, Saudi Arabia, Qatar and worldwide.';
const DEFAULT_IMAGE = `${SITE_ORIGIN}/brand/og-legacy-leathers.jpg`;

function upsertMeta(attribute: 'name' | 'property', key: string, content: string | null) {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!content) {
    element?.remove();
    return;
  }
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'canonical';
    document.head.appendChild(link);
  }
  link.href = href;
}

export interface PageMeta {
  title: string;
  description: string;
  path: string;
  image?: string;
  type?: string;
}

export function usePageMeta({ title, description, path, image, type = 'website' }: PageMeta) {
  useEffect(() => {
    const url = `${SITE_ORIGIN}${path}`;
    document.title = title;
    upsertMeta('name', 'description', description);
    upsertCanonical(url);
    upsertMeta('property', 'og:type', type);
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', description);
    upsertMeta('property', 'og:url', url);
    upsertMeta('property', 'og:image', image ?? DEFAULT_IMAGE);
    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', description);
    upsertMeta('name', 'twitter:image', image ?? DEFAULT_IMAGE);
    upsertMeta('name', 'robots', 'index, follow');
  }, [title, description, path, image, type]);
}

export function JsonLd({ id, data }: { id: string; data: unknown }) {
  const json = JSON.stringify(data);
  useEffect(() => {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.id = id;
    script.textContent = json;
    document.head.appendChild(script);
    return () => {
      script.remove();
    };
  }, [id, json]);
  return null;
}
