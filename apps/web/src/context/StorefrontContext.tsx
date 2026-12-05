import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import { composeStorefront, loadSettings } from '../lib/storeSettings';
import type { SettingsMap, Storefront } from '../lib/types';

interface StorefrontValue {
  storefront: Storefront | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

const StorefrontContext = createContext<StorefrontValue | null>(null);

function isStorefront(value: unknown): value is Storefront {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  const isObject = (item: unknown) => Boolean(item) && typeof item === 'object';
  return (
    isObject(candidate.brand) &&
    isObject(candidate.contact) &&
    isObject(candidate.social) &&
    isObject(candidate.commerce) &&
    isObject(candidate.policySummaries) &&
    Array.isArray(candidate.categories) &&
    Array.isArray(candidate.zones)
  );
}

export function StorefrontProvider({ children }: { children: ReactNode }) {
  const [storefront, setStorefront] = useState<Storefront | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    // Firestore is the source of truth for brand, contact, social, commerce and
    // policy text. The atelier API (when it exists) only adds live catalogue
    // categories, shipping zones and counts.
    let settings: SettingsMap | null = null;
    try {
      settings = await loadSettings();
    } catch (err) {
      console.error('[storefront] Firestore settings read failed:', err);
    }

    let apiPayload: unknown = null;
    try {
      apiPayload = await api<unknown>('/api/storefront');
    } catch (err) {
      // Static Hosting has no atelier API; this is expected, not an error the
      // customer should see. Keep the detail in the console for diagnostics.
      console.info(
        '[storefront] atelier API unavailable; composing from Firestore settings and the bundled catalogue.',
        err
      );
    }

    if (isStorefront(apiPayload)) {
      setStorefront(
        settings ? { ...apiPayload, ...settings, policySummaries: settings.policies } : apiPayload
      );
      setError(null);
    } else if (settings) {
      setStorefront(composeStorefront(settings));
      setError(null);
    } else {
      setStorefront(null);
      setError('The storefront could not read its settings from Firestore.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const value = useMemo(() => ({ storefront, loading, error, reload }), [storefront, loading, error, reload]);
  return <StorefrontContext.Provider value={value}>{children}</StorefrontContext.Provider>;
}

export function useStorefront(): StorefrontValue {
  const value = useContext(StorefrontContext);
  if (!value) throw new Error('useStorefront must be used inside StorefrontProvider');
  return value;
}
