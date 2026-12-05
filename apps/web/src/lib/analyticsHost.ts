const DEFAULT_HOSTS = 'legacy-leathers.web.app';

export function analyticsHostAllowed() {
  if (!import.meta.env.PROD) return false;
  if (navigator.doNotTrack === '1') return false;
  const hosts = (import.meta.env.VITE_FIREBASE_ANALYTICS_HOSTS ?? DEFAULT_HOSTS)
    .split(',')
    .map((host) => host.trim())
    .filter(Boolean);
  return hosts.includes(window.location.hostname);
}