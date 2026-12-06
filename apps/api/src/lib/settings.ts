import { get, all, run } from '../db/index.js';

export interface BrandSettings {
  name: string;
  shortName: string;
  tagline: string;
  supporting: string;
  established: number | null;
  logoUrl: string;
  monogramUrl: string;
}

export interface ContactSettings {
  phone: string;
  phoneAlt: string;
  whatsapp: string;
  phoneUae: string;
  whatsappUae: string;
  email: string;
  address: string;
  mapUrl: string;
}

export interface SocialSettings {
  facebook: string;
  instagram: string;
  tiktok: string;
}

export interface CommerceSettings {
  currency: string;
  codEnabled: boolean;
  bankTransferEnabled: boolean;
  bankDetails: string;
  madeToOrderDays: number;
  showEstimates: boolean;
}

export interface PolicySettings {
  shipping: string;
  returns: string;
  privacy: string;
  terms: string;
}

export interface SettingsMap {
  brand: BrandSettings;
  contact: ContactSettings;
  social: SocialSettings;
  commerce: CommerceSettings;
  policies: PolicySettings;
}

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

function normalizeLegacySettings(settings: SettingsMap): SettingsMap {
  const next = structuredClone(settings);
  if (next.brand.name.trim().toLowerCase() === 'legacy leathers') next.brand.name = DEFAULT_SETTINGS.brand.name;
  if (next.brand.shortName.trim().toUpperCase() === 'LL') next.brand.shortName = DEFAULT_SETTINGS.brand.shortName;
  if (next.contact.address.toLowerCase().includes('afghan colony')) {
    next.contact.address = DEFAULT_SETTINGS.contact.address;
    next.contact.mapUrl = DEFAULT_SETTINGS.contact.mapUrl;
  }
  if (next.policies.terms.includes('Legacy Leathers')) {
    next.policies.terms = next.policies.terms.replace(/Legacy Leathers/g, 'Legacy Leather House');
  }
  return next;
}

export function getSetting<K extends keyof SettingsMap>(key: K): SettingsMap[K] {
  const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  let value: SettingsMap[K] = DEFAULT_SETTINGS[key];
  if (row) {
    try {
      value = { ...DEFAULT_SETTINGS[key], ...(JSON.parse(row.value) as Partial<SettingsMap[K]>) };
    } catch {
      value = DEFAULT_SETTINGS[key];
    }
  }
  const merged = { ...DEFAULT_SETTINGS, [key]: value } as SettingsMap;
  return normalizeLegacySettings(merged)[key];
}

export function setSetting<K extends keyof SettingsMap>(key: K, value: SettingsMap[K]): void {
  run(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [key, JSON.stringify(value), new Date().toISOString()]
  );
}

export function allSettings(): SettingsMap {
  const rows = all<{ key: keyof SettingsMap; value: string }>('SELECT key, value FROM settings');
  const result = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, Record<string, unknown>>;
  const defaults = DEFAULT_SETTINGS as unknown as Record<string, Record<string, unknown>>;
  for (const row of rows) {
    if (row.key in result) {
      try {
        result[row.key] = {
          ...defaults[row.key],
          ...(JSON.parse(row.value) as Record<string, unknown>)
        };
      } catch {
        // keep defaults when a stored value is malformed
      }
    }
  }
  return normalizeLegacySettings(result as unknown as SettingsMap);
}

export function publicSettings() {
  const { policies, ...rest } = allSettings();
  return { ...rest, policySummaries: policies };
}
