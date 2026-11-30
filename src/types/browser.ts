export type SearchEngineId = 'google' | 'duckduckgo' | 'bing' | 'youtube';

export type UserAgentProfile =
  | 'android-mobile'
  | 'desktop-windows'
  | 'iphone-safari'
  | 'custom';

export type TranslateLanguage = 'en' | 'hi' | 'bn';

export type DownloadCategory =
  | 'all'
  | 'audio'
  | 'images'
  | 'videos'
  | 'apks'
  | 'documents'
  | 'archives';

export type DownloadStatus =
  | 'active'
  | 'paused'
  | 'completed'
  | 'scheduled'
  | 'failed'
  | 'canceled';

export interface SearchEngine {
  id: SearchEngineId;
  name: string;
  searchUrl: (query: string) => string;
  placeholder: string;
  accentColor: string;
  shortLabel: string;
}

export interface SpeedDialShortcut {
  id: string;
  title: string;
  url: string;
  accent: string;
  shortCode: string;
  isDefault?: boolean;
}

export interface BrowserTab {
  id: string;
  title: string;
  url: string; // Empty string '' represents the Home / New Tab page
  historyStack: string[];
  historyIndex: number;
  isIncognito: boolean;
  isPinned: boolean;
  isLoading: boolean;
  isSuspended?: boolean;
  lastVisitedAt: number;
  lastActiveAt?: number;
  forceIframe?: boolean;
  reloadKey: number;
  pageBlockedCount?: number;
  nativeCanGoBack?: boolean;
  nativeCanGoForward?: boolean;
  desktopSite?: boolean;
}

export interface DetectedVideoStream {
  id: string;
  tabId: string;
  url: string;
  pageUrl: string;
  title?: string;
  format: 'MP4' | 'HLS/M3U8' | 'WEBM' | 'MKV' | 'DASH' | 'VIDEO';
  quality?: string;
  mimeType?: string;
  sizeBytes?: number;
  detectedAt: number;
}

export interface ClosedTabEntry {
  title: string;
  url: string;
  historyStack: string[];
  historyIndex: number;
  closedAt: number;
}

export interface BookmarkItem {
  id: string;
  title: string;
  url: string;
  favicon?: string;
  createdAt: number;
}

export interface HistoryItem {
  id: string;
  title: string;
  url: string;
  visitedAt: number;
}

export interface DownloadItem {
  id: string;
  filename: string;
  url: string;
  extension: string;
  category: Exclude<DownloadCategory, 'all'>;
  timestamp: number;
  status: DownloadStatus;
  progress: number; // 0..100
  totalBytes: number;
  downloadedBytes: number;
  speedBps: number;
  threads: number;
  scheduledFor?: number;
  localUri?: string;
  mimeType?: string;
}

export interface SitePermissions {
  location: boolean;
  camera: boolean;
  microphone: boolean;
}

export interface BrowserSettings {
  theme: 'dark' | 'light';
  searchEngine: SearchEngineId;
  userAgent: UserAgentProfile;
  customUserAgent: string;
  customReferer: string;
  desktopSite: boolean;
  forceDarkMode: boolean;
  adBlockEnabled: boolean;
  blockPopupsAndRedirects: boolean;
  blockTrackers: boolean;
  blockCookiePrompts: boolean;
  antiFingerprint: boolean;
  customBlockedDomains: string[];
  whitelistedDomains: string[];
  httpsOnlyMode: boolean;
  tabSleepEnabled: boolean;
  pinLockEnabled: boolean;
  pinCode: string;
  alwaysShowTabBar: boolean;
  bottomAddressBar: boolean;
  closeTabOnBack: boolean;
  swipeGestures: boolean;
  showSpeedDialOnNewTab: boolean;
  pageZoom: number; // 50..200
  downloadLocation: string;
  downloadWifiOnly: boolean;
  downloadThreads: number;
  askBeforeDownload: boolean;
  developerMode: boolean;
  streamSnifferEnabled: boolean;
  videoResolverEndpoint: string;
  videoResolverApiKey?: string;
  sitePermissions: SitePermissions;
}

export interface ShieldStats {
  adsBlocked: number;
  trackersBlocked: number;
  lastResetAt: number;
}

export type ActiveSheet =
  | null
  | 'menu'
  | 'tabs'
  | 'bookmarks'
  | 'history'
  | 'settings'
  | 'shield'
  | 'add-shortcut';
