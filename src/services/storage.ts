import {
  BookmarkItem,
  BrowserSettings,
  BrowserTab,
  DownloadItem,
  HistoryItem,
  ShieldStats,
  SpeedDialShortcut,
} from '../types/browser';
import {
  DEFAULT_SETTINGS,
  DEFAULT_SHORTCUTS,
  categorizeExtension,
  estimateBytesForExtension,
} from '../constants/browser';

const DB_NAME = 'orvix_browser_db';
const DB_VERSION = 1;
const STORE_KV = 'kv_store';

const LS_PREFIX = 'orvix_browser_v1_';

export const STORAGE_KEYS = {
  SHORTCUTS: 'shortcuts',
  BOOKMARKS: 'bookmarks',
  HISTORY: 'history',
  DOWNLOADS: 'downloads',
  SETTINGS: 'settings',
  SHIELD_STATS: 'shield_stats',
  TABS: 'tabs',
} as const;

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_KV)) {
          db.createObjectStore(STORE_KV);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function readLocalFallback<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(`${LS_PREFIX}${key}`);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalFallback<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(`${LS_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    // Storage quota or restricted context
  }
}

export async function getStoredValue<T>(key: string, fallback: T): Promise<T> {
  const db = await openDB();
  if (!db) {
    return readLocalFallback(key, fallback);
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_KV, 'readonly');
      const store = tx.objectStore(STORE_KV);
      const req = store.get(key);
      req.onsuccess = () => {
        if (req.result !== undefined) {
          resolve(req.result as T);
        } else {
          resolve(readLocalFallback(key, fallback));
        }
      };
      req.onerror = () => resolve(readLocalFallback(key, fallback));
    } catch {
      resolve(readLocalFallback(key, fallback));
    }
  });
}

export async function setStoredValue<T>(key: string, value: T): Promise<void> {
  writeLocalFallback(key, value);

  const db = await openDB();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_KV, 'readwrite');
      const store = tx.objectStore(STORE_KV);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Synchronously persists only non-incognito tabs so abrupt app closes
 * (`beforeunload`, `pagehide`, Android task swipe) never retain Incognito state.
 */
export function persistRegularTabsSync(tabs: BrowserTab[]): void {
  const regularOnly = tabs.filter((t) => !t.isIncognito);
  writeLocalFallback(STORAGE_KEYS.TABS, regularOnly);
  void setStoredValue(STORAGE_KEYS.TABS, regularOnly);
}

export function readSyncSettings(): BrowserSettings {
  const stored = readLocalFallback<Partial<BrowserSettings>>(
    STORAGE_KEYS.SETTINGS,
    {}
  );
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    customBlockedDomains: Array.isArray(stored.customBlockedDomains)
      ? stored.customBlockedDomains
      : DEFAULT_SETTINGS.customBlockedDomains,
    whitelistedDomains: Array.isArray(stored.whitelistedDomains)
      ? stored.whitelistedDomains
      : DEFAULT_SETTINGS.whitelistedDomains,
    sitePermissions: {
      ...DEFAULT_SETTINGS.sitePermissions,
      ...(stored.sitePermissions || {}),
    },
  };
}

function normalizeDownloadItem(raw: Partial<DownloadItem>): DownloadItem {
  const ext = raw.extension || 'file';
  const totalBytes = raw.totalBytes || estimateBytesForExtension(ext);
  const rawStatus = (raw.status as string) || 'completed';
  const normalizedStatus: DownloadItem['status'] =
    rawStatus === 'downloading'
      ? 'active'
      : rawStatus === 'active' ||
        rawStatus === 'paused' ||
        rawStatus === 'completed' ||
        rawStatus === 'scheduled' ||
        rawStatus === 'failed' ||
        rawStatus === 'canceled'
      ? rawStatus
      : 'completed';

  const progress =
    typeof raw.progress === 'number'
      ? raw.progress
      : normalizedStatus === 'completed'
      ? 100
      : 0;

  return {
    id: raw.id || `dl-${Date.now()}`,
    filename: raw.filename || 'download',
    url: raw.url || '',
    extension: ext,
    category: raw.category || categorizeExtension(ext),
    timestamp: raw.timestamp || Date.now(),
    status: normalizedStatus,
    progress,
    totalBytes,
    downloadedBytes:
      typeof raw.downloadedBytes === 'number'
        ? raw.downloadedBytes
        : Math.round((progress / 100) * totalBytes),
    speedBps: typeof raw.speedBps === 'number' ? raw.speedBps : 0,
    threads: typeof raw.threads === 'number' ? raw.threads : 8,
    scheduledFor: raw.scheduledFor,
  };
}

export async function loadInitialBrowserState(): Promise<{
  shortcuts: SpeedDialShortcut[];
  bookmarks: BookmarkItem[];
  history: HistoryItem[];
  downloads: DownloadItem[];
  settings: BrowserSettings;
  shieldStats: ShieldStats;
  tabs: BrowserTab[] | null;
}> {
  const [
    shortcuts,
    bookmarks,
    history,
    rawDownloads,
    settings,
    shieldStats,
    tabs,
  ] = await Promise.all([
    getStoredValue<SpeedDialShortcut[]>(STORAGE_KEYS.SHORTCUTS, DEFAULT_SHORTCUTS),
    getStoredValue<BookmarkItem[]>(STORAGE_KEYS.BOOKMARKS, []),
    getStoredValue<HistoryItem[]>(STORAGE_KEYS.HISTORY, []),
    getStoredValue<Partial<DownloadItem>[]>(STORAGE_KEYS.DOWNLOADS, []),
    getStoredValue<BrowserSettings>(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS),
    getStoredValue<ShieldStats>(STORAGE_KEYS.SHIELD_STATS, {
      adsBlocked: 0,
      trackersBlocked: 0,
      lastResetAt: Date.now(),
    }),
    getStoredValue<BrowserTab[] | null>(STORAGE_KEYS.TABS, null),
  ]);

  const mergedSettings: BrowserSettings = {
    ...DEFAULT_SETTINGS,
    ...settings,
    customBlockedDomains: Array.isArray(settings?.customBlockedDomains)
      ? settings.customBlockedDomains
      : DEFAULT_SETTINGS.customBlockedDomains,
    whitelistedDomains: Array.isArray(settings?.whitelistedDomains)
      ? settings.whitelistedDomains
      : DEFAULT_SETTINGS.whitelistedDomains,
    sitePermissions: {
      ...DEFAULT_SETTINGS.sitePermissions,
      ...(settings?.sitePermissions || {}),
    },
  };

  const visibleShortcuts = shortcuts.filter((shortcut) => shortcut.id !== 'shortcut-google');

  return {
    shortcuts: visibleShortcuts.length > 0 ? visibleShortcuts : DEFAULT_SHORTCUTS,
    bookmarks,
    history,
    downloads: Array.isArray(rawDownloads)
      ? rawDownloads.map(normalizeDownloadItem)
      : [],
    settings: mergedSettings,
    shieldStats,
    tabs,
  };
}
