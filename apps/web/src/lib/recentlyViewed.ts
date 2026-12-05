const KEY = 'llh-recently-viewed';
const LIMIT = 8;

export interface RecentItem {
  slug: string;
  title: string;
  gender: string;
  image: string | null;
}

export function readRecentlyViewed(): RecentItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as RecentItem[]) : [];
  } catch {
    return [];
  }
}

export function recordRecentlyViewed(item: RecentItem): void {
  try {
    const list = readRecentlyViewed().filter((entry) => entry.slug !== item.slug);
    list.unshift(item);
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, LIMIT)));
  } catch {
    /* private mode or quota — recents are a convenience only */
  }
}
