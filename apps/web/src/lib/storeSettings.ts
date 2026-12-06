import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { firebaseAuth, firebaseDb } from './firebase';
import { CATALOGUE } from '../data/catalogue';
import { localCategories } from '../data/staticCatalogue';
import type { SettingsMap, ShippingZone, Storefront } from './types';

// Mirrors apps/api/src/lib/settings.ts so the storefront reads the same
// defaults whether the atelier API or Firestore answers.
export const DEFAULT_SETTINGS: SettingsMap = {
  brand: {
    name: 'Legacy Leather House',
    shortName: 'LLH',
    tagline: 'Timeless Leather for a Bolder Tomorrow',
    supporting: 'Confidence. Craftsmanship. Character.',
    established: 1998,
    logoUrl: '/brand/legacy-leathers-logo.svg',
    monogramUrl: '/brand/llh-monogram.svg'
  },
  contact: {
    phone: '+92 315 5573792',
    phoneAlt: '+92 332 8884141',
    whatsapp: '923155573792',
    phoneUae: '+971 52 886 2114',
    whatsappUae: '971528862114',
    email: 'khalidjalil09@gmail.com',
    address: 'Zaryab Colony, Peshawar, Pakistan',
    mapUrl:
      'https://www.google.com/maps/search/?api=1&query=Zaryab%20Colony%2C%20Peshawar%2C%20Pakistan'
  },
  social: {
    facebook: 'https://www.facebook.com/share/1EMJqqWFPs/',
    instagram: '',
    tiktok: ''
  },
  commerce: {
    currency: 'PKR',
    codEnabled: true,
    bankTransferEnabled: false,
    bankDetails: '',
    madeToOrderDays: 21,
    showEstimates: false
  },
  policies: {
    shipping:
      'We confirm sizing and the dispatch window with every order before production begins. Delivery timelines and charges depend on your city and are agreed at the time of order. International orders are quoted individually.',
    returns:
      'Made-to-order pieces are cut for you and cannot be returned for a change of mind. If a garment arrives with a manufacturing fault, contact the atelier within seven days with photographs and we will repair or replace it. Nothing in this policy removes rights you may have under applicable consumer law.',
    privacy:
      'We collect only the details needed to answer your enquiry, produce your piece and deliver your order. Try-on photographs are stored privately, are never published, and are deleted after the retention period unless you ask us to keep them. We do not use customer photographs to train models without separate, explicit consent. You may request deletion at any time.',
    terms:
      'All designs, illustrations and photography on this site belong to Legacy Leather House. Pieces are made to order, with size, material and delivery agreed with the atelier before production. AI try-on previews are visual estimates, not measurements.'
  }
};

const SETTINGS_REF = doc(firebaseDb, 'store_settings', 'app');

function group<T extends object>(defaults: T, stored: unknown): T {
  if (!stored || typeof stored !== 'object') return defaults;
  return { ...defaults, ...(stored as Partial<T>) };
}

export function mergeSettings(raw: unknown): SettingsMap {
  const data = (raw ?? {}) as Partial<SettingsMap>;
  const brand = group(DEFAULT_SETTINGS.brand, data.brand);
  const contact = group(DEFAULT_SETTINGS.contact, data.contact);
  const social = group(DEFAULT_SETTINGS.social, data.social);
  const commerce = group(DEFAULT_SETTINGS.commerce, data.commerce);
  const policies = group(DEFAULT_SETTINGS.policies, data.policies);

  // Migrate known display-only legacy values in old Firestore settings without
  // overwriting custom contact details or unrelated owner-managed settings.
  if (brand.name.trim().toLowerCase() === 'legacy leathers') brand.name = DEFAULT_SETTINGS.brand.name;
  if (brand.shortName.trim().toUpperCase() === 'LL') brand.shortName = DEFAULT_SETTINGS.brand.shortName;
  if (contact.address.toLowerCase().includes('afghan colony')) {
    contact.address = DEFAULT_SETTINGS.contact.address;
    contact.mapUrl = DEFAULT_SETTINGS.contact.mapUrl;
  }
  if (policies.terms.includes('Legacy Leathers')) {
    policies.terms = policies.terms.replace(/Legacy Leathers/g, 'Legacy Leather House');
  }

  return { brand, contact, social, commerce, policies };
}

export function firestoreMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  switch (code) {
    case 'permission-denied':
      return 'Firestore refused this change. Sign in as the owner (owner@legacyleatherhouse.pk) or an admin.';
    case 'unavailable':
      return 'Firestore could not be reached. Check your connection and try again.';
    case 'unauthenticated':
      return 'Your session has expired. Sign in again to save store settings.';
    default:
      return error instanceof Error ? error.message : 'Could not reach Firestore.';
  }
}

export async function loadSettings(): Promise<SettingsMap> {
  try {
    const snapshot = await getDoc(SETTINGS_REF);
    return mergeSettings(snapshot.exists() ? snapshot.data() : null);
  } catch (error) {
    console.error('[store-settings] Firestore read failed:', error);
    throw error;
  }
}

export async function saveSettingsGroup<K extends keyof SettingsMap>(
  key: K,
  value: SettingsMap[K]
): Promise<SettingsMap> {
  const user = firebaseAuth.currentUser;
  if (!user) throw new Error('Sign in as the owner to save store settings.');
  try {
    await setDoc(
      SETTINGS_REF,
      {
        [key]: value,
        updatedAt: serverTimestamp(),
        updatedBy: user.email ?? user.uid
      },
      { merge: true }
    );
    return await loadSettings();
  } catch (error) {
    console.error('[store-settings] Firestore write failed:', error);
    throw new Error(firestoreMessage(error));
  }
}

export const STATIC_ZONES: ShippingZone[] = [
  {
    id: 'static-peshawar',
    name: 'Atelier collection — Peshawar',
    region: 'Peshawar',
    rate_pkr: 0,
    free_over_pkr: null,
    note: 'Collect your finished piece from the atelier in Zaryab Colony.'
  },
  {
    id: 'static-pakistan',
    name: 'Pakistan — courier delivery',
    region: 'Pakistan',
    rate_pkr: 500,
    free_over_pkr: 50000,
    note: 'Charges and timelines are reconfirmed by the atelier for every order.'
  }
];

export function composeStorefront(settings: SettingsMap): Storefront {
  const categories = localCategories();
  return {
    ...settings,
    policySummaries: settings.policies,
    categories,
    zones: STATIC_ZONES,
    stats: {
      styles: CATALOGUE.length,
      collections: new Set(categories.map((category) => category.slug)).size
    }
  };
}
