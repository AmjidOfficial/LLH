const MEASUREMENT_ID =
  import.meta.env.VITE_GA_MEASUREMENT_ID ?? import.meta.env.VITE_FIREBASE_MEASUREMENT_ID;

let started = false;

declare global {
  interface Window {
    dataLayer?: unknown[][];
    gtag?: (...args: unknown[]) => void;
  }
}

export function initAnalytics(): void {
  if (started || !MEASUREMENT_ID) return;
  started = true;

  window.dataLayer = window.dataLayer ?? [];
  // gtag.js only consumes Arguments objects from dataLayer; pushing arrays is silently ignored.
  window.gtag = function gtag() {
    window.dataLayer!.push(arguments as unknown as unknown[]);
  } as (...args: unknown[]) => void;
  window.gtag('js', new Date());
  window.gtag('config', MEASUREMENT_ID, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false
  });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(MEASUREMENT_ID)}`;
  document.head.appendChild(script);
}

// gtag sends the landing page view on config; this covers SPA route changes only.
export function trackPageView(path: string): void {
  if (!started || !window.gtag) return;
  window.gtag('event', 'page_view', {
    page_path: path,
    page_location: `${window.location.origin}${path}`
  });
}