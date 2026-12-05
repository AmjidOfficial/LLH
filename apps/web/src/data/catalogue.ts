export const BRAND = {
  name: 'Legacy Leathers',
  established: 1998,
  tagline: 'Timeless Leather for a Bolder Tomorrow',
  supporting: 'Confidence. Craftsmanship. Character.',
  origin: 'Made in Pakistan',
  markets: 'From Pakistan to the World',
  marketsLine: 'We proudly serve customers in UAE, Saudi Arabia, Qatar and worldwide.',
  phoneDisplay: '+92 315 5573792',
  phoneTel: '+923155573792',
  phoneAltDisplay: '+92 332 8884141',
  phoneAltTel: '+923328884141',
  uaePhoneDisplay: '+971 52 886 2114',
  uaePhoneTel: '+971528862114',
  uaeWhatsapp: '971528862114',
  whatsapp: '923155573792',
  email: 'khalidjalil09@gmail.com',
  facebook: 'https://www.facebook.com/share/1EMJqqWFPs/',
  address: 'Afghan Colony Street #02, Opposite Master Snooker Club, Peshawar, Pakistan',
  intro: 'Premium leather jackets & bags | Custom designs | Retail & wholesale | Peshawar, Pakistan'
} as const;

// Mirrors DEFAULT_SETTINGS.policies in the API so policy pages still render
// when the static host cannot reach the atelier API.
export const DEFAULT_POLICY_SUMMARIES = {
  shipping:
    'We confirm sizing and the dispatch window with every order before production begins. Delivery timelines and charges depend on your city and are agreed at the time of order. International orders are quoted individually.',
  returns:
    'Made-to-order pieces are cut for you and cannot be returned for a change of mind. If a garment arrives with a manufacturing fault, contact the atelier within seven days with photographs and we will repair or replace it. Nothing in this policy removes rights you may have under applicable consumer law.',
  privacy:
    'We collect only the details needed to answer your enquiry, produce your piece and deliver your order. Try-on photographs are stored privately, are never published, and are deleted after the retention period unless you ask us to keep them. We do not use customer photographs to train models without separate, explicit consent. You may request deletion at any time.',
  terms:
    'All designs, illustrations and photography on this site belong to Legacy Leathers. Pieces are made to order, with size, material and delivery agreed with the atelier before production. AI try-on previews are visual estimates, not measurements.'
} as const;

export type Gender = 'men' | 'women';

export interface CatalogueJacket {
  slug: string;
  title: string;
  tagline: string;
  gender: Gender;
  style: string;
  image: string;
  alt: string;
  notes: string;
  tags: string[];
}

export const MEN_COLLECTION: CatalogueJacket[] = [
  {
    slug: 'classic-biker-jacket',
    title: 'Classic Biker Jacket',
    tagline: 'Premium Leather',
    gender: 'men',
    style: 'Biker',
    image: '/catalogue/men-classic-biker.jpg',
    alt: 'Classic Biker Jacket in black leather — catalogue photograph',
    notes:
      'The original biker line: an asymmetric zip, notched lapel and a close, confident cut. A jacket that gathers character with every wear.',
    tags: ['Biker', 'Icon', 'Classic']
  },
  {
    slug: 'cafe-racer-jacket',
    title: 'Cafe Racer Jacket',
    tagline: 'Modern Fit',
    gender: 'men',
    style: 'Cafe Racer',
    image: '/catalogue/men-cafe-racer.jpg',
    alt: 'Cafe Racer Jacket in dark leather — catalogue photograph',
    notes:
      'A stripped-back racer with a stand collar and minimal hardware. Clean through the body for a sharp, modern line.',
    tags: ['Cafe Racer', 'Minimal', 'Modern']
  },
  {
    slug: 'bomber-jacket',
    title: 'Bomber Jacket',
    tagline: 'Timeless Style',
    gender: 'men',
    style: 'Bomber',
    image: '/catalogue/men-bomber.jpg',
    alt: 'Leather Bomber Jacket — catalogue photograph',
    notes:
      'Ribbed cuffs and hem, a clean front and an easy shape. Built for everyday wear over a tee or a knit.',
    tags: ['Bomber', 'Everyday', 'Classic']
  },
  {
    slug: 'vintage-leather-jacket',
    title: 'Vintage Leather Jacket',
    tagline: 'Rugged Look',
    gender: 'men',
    style: 'Vintage',
    image: '/catalogue/men-vintage.jpg',
    alt: 'Vintage Leather Jacket with a rugged finish — catalogue photograph',
    notes:
      'Lived-in character from the first wear: a heavier grain, a relaxed fit and honest hardware. Made to look better with age.',
    tags: ['Vintage', 'Rugged', 'Relaxed']
  },
  {
    slug: 'suede-jacket-men',
    title: 'Suede Jacket',
    tagline: 'Refined Casual',
    gender: 'men',
    style: 'Suede',
    image: '/catalogue/men-suede.jpg',
    alt: 'Men’s Suede Jacket in a warm tone — catalogue photograph',
    notes:
      'Soft suede in a relaxed cut. The quieter jacket in the wardrobe, and often the one reached for most.',
    tags: ['Suede', 'Casual', 'Refined']
  },
  {
    slug: 'hooded-leather-jacket',
    title: 'Hooded Leather Jacket',
    tagline: 'Urban Style',
    gender: 'men',
    style: 'Hooded',
    image: '/catalogue/men-hooded.jpg',
    alt: 'Hooded Leather Jacket — catalogue photograph',
    notes:
      'Leather outside, a soft hood inside. Utility pockets and a longer line for city weather and long evenings.',
    tags: ['Hooded', 'Urban', 'Utility']
  }
];

export const WOMEN_COLLECTION: CatalogueJacket[] = [
  {
    slug: 'womens-biker-jacket',
    title: 'Women’s Biker Jacket',
    tagline: 'Bold & Stylish',
    gender: 'women',
    style: 'Biker',
    image: '/catalogue/women-biker.jpg',
    alt: 'Women’s Biker Jacket in black leather — catalogue photograph',
    notes:
      'A shrunken biker with attitude: asymmetric zip, angled lapels and a close fit that sits at the waist.',
    tags: ['Biker', 'Bold', 'Fitted']
  },
  {
    slug: 'cropped-leather-jacket',
    title: 'Cropped Leather Jacket',
    tagline: 'Modern Fit',
    gender: 'women',
    style: 'Cropped',
    image: '/catalogue/women-cropped.jpg',
    alt: 'Cropped Leather Jacket — catalogue photograph',
    notes:
      'Cut to the waist with a clean front. Made to sit over high-rise denim or a slip dress without bulk.',
    tags: ['Cropped', 'Modern', 'Minimal']
  },
  {
    slug: 'classic-leather-jacket-women',
    title: 'Classic Leather Jacket',
    tagline: 'Timeless Elegance',
    gender: 'women',
    style: 'Classic',
    image: '/catalogue/women-classic.jpg',
    alt: 'Women’s Classic Leather Jacket — catalogue photograph',
    notes:
      'A refined everyday jacket with a soft shoulder and a straight zip. Quietly formal, endlessly useful.',
    tags: ['Classic', 'Elegant', 'Everyday']
  },
  {
    slug: 'long-leather-coat',
    title: 'Long Leather Coat',
    tagline: 'Chic & Sophisticated',
    gender: 'women',
    style: 'Long Coat',
    image: '/catalogue/women-long-coat.jpg',
    alt: 'Long Leather Coat — catalogue photograph',
    notes:
      'A longer line that moves with you. Belted or open, it is the outer layer for colder evenings and evening plans.',
    tags: ['Long Coat', 'Chic', 'Evening']
  },
  {
    slug: 'belted-leather-jacket',
    title: 'Belted Leather Jacket',
    tagline: 'Flattering Fit',
    gender: 'women',
    style: 'Belted',
    image: '/catalogue/women-belted.jpg',
    alt: 'Belted Leather Jacket with a defined waist — catalogue photograph',
    notes:
      'A defined waist, a clean collar and a softly structured body. Shape without stiffness.',
    tags: ['Belted', 'Flattering', 'Soft']
  },
  {
    slug: 'suede-jacket-women',
    title: 'Suede Jacket',
    tagline: 'Everyday Luxury',
    gender: 'women',
    style: 'Suede',
    image: '/catalogue/women-suede.jpg',
    alt: 'Women’s Suede Jacket in a warm tone — catalogue photograph',
    notes:
      'Supple suede, a relaxed shoulder and a warm hand. The jacket that finishes a simple outfit.',
    tags: ['Suede', 'Luxury', 'Everyday']
  }
];

export const CATALOGUE: CatalogueJacket[] = [...MEN_COLLECTION, ...WOMEN_COLLECTION];

export const STYLE_FILTERS = [
  'All styles',
  'Biker',
  'Cafe Racer',
  'Bomber',
  'Vintage',
  'Suede',
  'Hooded',
  'Classic',
  'Cropped',
  'Long Coat',
  'Belted'
];

export const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Custom'];
export const FITS = ['Slim', 'Regular', 'Relaxed', 'Oversized'];
export const MATERIALS = ['Smooth leather', 'Grained leather', 'Suede', 'Nubuck'];
export const COLOURS = ['Black', 'Espresso', 'Cognac', 'Tan', 'Oxblood', 'Sand', 'Olive'];
export const DESTINATIONS = ['UAE', 'Saudi Arabia', 'Qatar', 'Pakistan', 'Other / Worldwide'];

export const PILLARS = [
  { title: 'Premium Materials', note: 'Leather selected for hand, grain and character.' },
  { title: 'Experienced Craftsmanship', note: 'Cut and finished by people who know the bench.' },
  { title: 'Attention to Detail', note: 'Edges, hardware and stitching checked piece by piece.' },
  { title: 'Timeless Designs', note: 'Silhouettes that outlast the season.' },
  { title: 'Made to Last', note: 'Built to be worn, repaired and passed on.' }
];

export const CUSTOM_STEPS = [
  { no: '01', title: 'Choose Your Style', note: 'Start from a catalogue jacket or describe your own.' },
  { no: '02', title: 'Select Leather & Color', note: 'Choose the material, finish and shade with the atelier.' },
  { no: '03', title: 'Share Your Measurements', note: 'Chest, shoulder, sleeve and length — in centimetres.' },
  { no: '04', title: 'We Craft Your Jacket', note: 'The piece is cut and finished to your brief.' },
  { no: '05', title: 'Worldwide Delivery', note: 'Packed and dispatched to your destination.' }
];

export const MEASUREMENT_FIELDS = [
  { key: 'chest', label: 'Chest', hint: 'Around the fullest part' },
  { key: 'shoulder', label: 'Shoulder', hint: 'Seam to seam across the back' },
  { key: 'sleeve', label: 'Sleeve', hint: 'Shoulder seam to wrist' },
  { key: 'length', label: 'Length', hint: 'Base of collar to hem' }
] as const;

export type MeasurementKey = (typeof MEASUREMENT_FIELDS)[number]['key'];
export type Measurements = Partial<Record<MeasurementKey, string>>;

export function waLink(message?: string): string {
  const base = `https://wa.me/${BRAND.whatsapp}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

export function waLinkUae(message?: string): string {
  const base = `https://wa.me/${BRAND.uaeWhatsapp}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

export function telLinkUae(): string {
  return `tel:${BRAND.uaePhoneTel}`;
}

export function mailLink(subject: string, body: string): string {
  return `mailto:${BRAND.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function telLink(): string {
  return `tel:${BRAND.phoneTel}`;
}
