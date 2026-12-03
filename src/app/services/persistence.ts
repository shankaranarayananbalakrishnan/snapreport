export const TICKETS_KEY = 'snapreport.tickets';
export const STATS_KEY = 'snapreport.stats';
export const SESSION_KEY = 'snapreport.session';
export const NOTIFICATIONS_KEY = 'snapreport.notifications';
export const KB_KEY = 'snapreport.kb';

/**
 * Calls `reload` when another tab changes `key` (window 'storage' event; a cleared storage has a null key).
 * Handlers must only update in-memory state and never write back.
 */
export function onStorageChange(key: string, reload: () => void): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.addEventListener('storage', (e: StorageEvent) => {
    if (e.key === key || e.key === null) {
      reload();
    }
  });
}

/**
 * Reads JSON from localStorage. Returns `fallback` when storage is unavailable,
 * the key is missing, or the stored data cannot be parsed. Never throws.
 */
export function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) {
      return fallback;
    }
    return JSON.parse(raw) as T;
  } catch (err) {
    console.warn(`[SnapReport] Could not load "${key}" from localStorage; using fallback.`, err);
    return fallback;
  }
}

/**
 * Writes JSON to localStorage. Failures (unavailable, over quota, circular data)
 * only produce a console warning; the caller continues with in-memory state.
 */
export function saveJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`[SnapReport] Could not save "${key}" to localStorage; continuing in memory.`, err);
  }
}
