import {
  BrowserSettings,
  DownloadCategory,
  SearchEngine,
  SearchEngineId,
  SpeedDialShortcut,
  TranslateLanguage,
  UserAgentProfile,
} from '../types/browser';
import {
  AD_TRACKER_NETWORK_DOMAINS,
  classifyBlockedUrl,
} from '../services/adBlockEngine';

export const ORVIX_APP_ICON =
  '/assets/aistudio/file_000000007d50821191278ad41d16df48_e487c870.png';

export const SEARCH_ENGINES: Record<SearchEngineId, SearchEngine> = {
  google: {
    id: 'google',
    name: 'Google',
    searchUrl: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
    placeholder: 'Search Google or type URL',
    accentColor: '#4285F4',
    shortLabel: 'G',
  },
  duckduckgo: {
    id: 'duckduckgo',
    name: 'DuckDuckGo',
    searchUrl: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}`,
    placeholder: 'Search DuckDuckGo or type URL',
    accentColor: '#DE5833',
    shortLabel: 'D',
  },
  bing: {
    id: 'bing',
    name: 'Bing',
    searchUrl: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}`,
    placeholder: 'Search Bing or type URL',
    accentColor: '#008373',
    shortLabel: 'B',
  },
  youtube: {
    id: 'youtube',
    name: 'YouTube',
    searchUrl: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
    placeholder: 'Search YouTube or type URL',
    accentColor: '#FF0000',
    shortLabel: 'YT',
  },
};

export const SEARCH_ENGINE_LIST: SearchEngine[] = [
  SEARCH_ENGINES.google,
  SEARCH_ENGINES.duckduckgo,
  SEARCH_ENGINES.bing,
  SEARCH_ENGINES.youtube,
];

export const USER_AGENT_PROFILES: Record<
  UserAgentProfile,
  { id: UserAgentProfile; label: string; shortLabel: string; userAgent: string }
> = {
  'android-mobile': {
    id: 'android-mobile',
    label: 'Android Mobile (Default)',
    shortLabel: 'Android Mobile',
    userAgent:
      'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  },
  'desktop-windows': {
    id: 'desktop-windows',
    label: 'Desktop Windows (Chrome)',
    shortLabel: 'Desktop Windows',
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  },
  'iphone-safari': {
    id: 'iphone-safari',
    label: 'iPhone Safari',
    shortLabel: 'iPhone Safari',
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  },
  custom: {
    id: 'custom',
    label: 'Custom Mozilla/5.0',
    shortLabel: 'Custom UA',
    userAgent:
      'Mozilla/5.0 (Linux; Android 15; Pixel 9 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  },
};

export function getActiveUserAgentString(
  profile: UserAgentProfile,
  customUserAgent: string
): string {
  if (profile === 'custom' && customUserAgent.trim()) {
    return customUserAgent.trim();
  }
  return USER_AGENT_PROFILES[profile].userAgent;
}

export const DEFAULT_SHORTCUTS: SpeedDialShortcut[] = [
  {
    id: 'shortcut-youtube',
    title: 'YouTube',
    url: 'https://www.youtube.com',
    accent: '#E11D48',
    shortCode: 'YT',
    isDefault: true,
  },
  {
    id: 'shortcut-github',
    title: 'GitHub',
    url: 'https://github.com',
    accent: '#334155',
    shortCode: 'GH',
    isDefault: true,
  },
  {
    id: 'shortcut-cricbuzz',
    title: 'Cricbuzz',
    url: 'https://www.cricbuzz.com',
    accent: '#059669',
    shortCode: 'CB',
    isDefault: true,
  },
  {
    id: 'shortcut-google',
    title: 'Google',
    url: 'https://www.google.com',
    accent: '#2563EB',
    shortCode: 'G',
    isDefault: true,
  },
  {
    id: 'shortcut-video-downloader',
    title: 'Video Downloader',
    url: 'orvix://video-downloader',
    accent: '#10B981',
    shortCode: 'VD',
    isDefault: true,
  },
  {
    id: 'shortcut-telegram',
    title: 'Telegram',
    url: 'https://web.telegram.org',
    accent: '#0284C7',
    shortCode: 'TG',
    isDefault: true,
  },
];

export const FALLBACK_VIDEO_RESOLVER_ENDPOINTS: string[] = [
  'https://cobalt-api.kwiatekmiki.com/',
  'https://cobalt.canine.tools/',
  'https://capi.3kh0.net/',
];

export const DEFAULT_VIDEO_RESOLVER_ENDPOINT = '';

export function normalizeCobaltEndpoint(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  const withoutLegacyPath = withScheme.replace(/\/api\/json\/?$/i, '');
  try {
    const parsed = new URL(withoutLegacyPath);
    const cleanedPath = parsed.pathname.replace(/\/api\/json\/?$/i, '');
    parsed.pathname = cleanedPath.endsWith('/') ? cleanedPath : `${cleanedPath}/`;
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return withoutLegacyPath.endsWith('/')
      ? withoutLegacyPath
      : `${withoutLegacyPath}/`;
  }
}

export function isLegacyCobaltDefault(raw: string): boolean {
  return /^https?:\/\/api\.cobalt\.tools(\/api\/json)?\/?$/i.test(
    (raw || '').trim()
  );
}

export const DEFAULT_SETTINGS: BrowserSettings = {
  theme: 'dark',
  searchEngine: 'google',
  userAgent: 'android-mobile',
  customUserAgent:
    'Mozilla/5.0 (Linux; Android 15; Pixel 9 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  customReferer: '',
  desktopSite: false,
  forceDarkMode: false,
  adBlockEnabled: true,
  blockPopupsAndRedirects: true,
  blockTrackers: true,
  blockCookiePrompts: true,
  antiFingerprint: true,
  customBlockedDomains: [],
  whitelistedDomains: [],
  httpsOnlyMode: false,
  tabSleepEnabled: true,
  pinLockEnabled: false,
  pinCode: '',
  alwaysShowTabBar: true,
  bottomAddressBar: false,
  closeTabOnBack: false,
  swipeGestures: true,
  showSpeedDialOnNewTab: true,
  pageZoom: 100,
  downloadLocation: '/storage/emulated/0/Download/OrvixBrowser',
  downloadWifiOnly: false,
  downloadThreads: 8,
  askBeforeDownload: false,
  developerMode: false,
  streamSnifferEnabled: true,
  videoResolverEndpoint: DEFAULT_VIDEO_RESOLVER_ENDPOINT,
  videoResolverApiKey: '',
  sitePermissions: {
    location: false,
    camera: false,
    microphone: false,
  },
};

export const INTERNAL_DOWNLOADS_URL = 'orvix://downloads/';
export const INTERNAL_VIDEO_DOWNLOADER_URL = 'orvix://video-downloader';

export function isDownloadsInternalUrl(url: string): boolean {
  return /^(orvix|mandal|chrome):\/\/downloads\/?$/i.test(url.trim());
}

export function isVideoDownloaderInternalUrl(url: string): boolean {
  return /^(orvix|mandal):\/\/video-downloader\/?$/i.test(url.trim());
}

export function isInternalBrowserUrl(url: string): boolean {
  return isDownloadsInternalUrl(url) || isVideoDownloaderInternalUrl(url);
}

const SUPPORTED_VIDEO_PLATFORM_HOSTS = [
  'youtube.com',
  'youtu.be',
  'instagram.com',
  'facebook.com',
  'fb.watch',
  'x.com',
  'twitter.com',
];

export function isSupportedVideoPlatformUrl(url: string): boolean {
  if (!url || !/^https?:\/\//i.test(url.trim())) return false;
  try {
    const host = new URL(url.trim()).hostname.toLowerCase().replace(/^www\./, '');
    return SUPPORTED_VIDEO_PLATFORM_HOSTS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
  } catch {
    return false;
  }
}

export const POPULAR_SUGGESTION_SITES: { title: string; domain: string; url: string }[] = [
  { title: 'YouTube', domain: 'youtube.com', url: 'https://www.youtube.com' },
  { title: 'Google', domain: 'google.com', url: 'https://www.google.com' },
  { title: 'GitHub', domain: 'github.com', url: 'https://github.com' },
  { title: 'Wikipedia', domain: 'en.m.wikipedia.org', url: 'https://en.m.wikipedia.org' },
  { title: 'Cricbuzz', domain: 'cricbuzz.com', url: 'https://www.cricbuzz.com' },
  { title: 'Telegram Web', domain: 'web.telegram.org', url: 'https://web.telegram.org' },
  { title: 'Google Translate', domain: 'translate.google.com', url: 'https://translate.google.com' },
  { title: 'Reddit', domain: 'reddit.com', url: 'https://www.reddit.com' },
  { title: 'Internet Archive', domain: 'archive.org', url: 'https://archive.org' },
  { title: 'Video Downloader', domain: 'orvix://video-downloader', url: 'orvix://video-downloader' },
  { title: 'Orvix Downloads', domain: 'orvix://downloads/', url: 'orvix://downloads/' },
];

export const IFRAME_RESTRICTED_HOSTS = [
  'google.com',
  'www.google.com',
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'github.com',
  'www.github.com',
  'cricbuzz.com',
  'www.cricbuzz.com',
  'm.cricbuzz.com',
  'web.telegram.org',
  'telegram.org',
  't.me',
  'duckduckgo.com',
  'bing.com',
  'www.bing.com',
  'x.com',
  'twitter.com',
  'instagram.com',
  'facebook.com',
  'reddit.com',
  'linkedin.com',
  'whatsapp.com',
  'web.whatsapp.com',
  'amazon.com',
  'amazon.in',
  'netflix.com',
  'spotify.com',
];

export const KNOWN_AD_TRACKER_DOMAINS = AD_TRACKER_NETWORK_DOMAINS;

export const EMBED_FRIENDLY_SAMPLES = [
  { title: 'Wikipedia', url: 'https://en.m.wikipedia.org/wiki/Main_Page' },
  { title: 'Internet Archive', url: 'https://archive.org' },
  { title: 'Example.com', url: 'https://example.com' },
];

const EXTERNAL_SCHEME_LABELS: Record<string, string> = {
  'tg:': 'Telegram',
  'upi:': 'UPI Payment App',
  'intent:': 'Android App Intent',
  'mailto:': 'Email Client',
  'tel:': 'Phone Dialer',
  'whatsapp:': 'WhatsApp',
};

const DOWNLOADABLE_EXTENSIONS = [
  '.apk',
  '.pdf',
  '.doc',
  '.docx',
  '.zip',
  '.rar',
  '.7z',
  '.tar',
  '.gz',
  '.mp4',
  '.m3u8',
  '.mpd',
  '.webm',
  '.mkv',
  '.mp3',
  '.wav',
  '.flac',
  '.aac',
  '.m4a',
  '.ogg',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
];

export function isExternalAppScheme(input: string): boolean {
  const trimmed = input.trim().toLowerCase();
  return /^(tg|upi|intent|mailto|tel|whatsapp):/.test(trimmed);
}

export function getExternalSchemeLabel(url: string): string {
  const match = url.trim().toLowerCase().match(/^([a-z]+:)/);
  if (!match) return 'External App';
  return EXTERNAL_SCHEME_LABELS[match[1]] || 'External App';
}

export function isDownloadableUrl(url: string): boolean {
  if (!url) return false;
  if (url.trim().toLowerCase().startsWith('magnet:?')) return true;
  if (!isSafeHttpUrl(url)) return false;
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname.toLowerCase();
    return DOWNLOADABLE_EXTENSIONS.some((ext) => pathname.endsWith(ext));
  } catch {
    return false;
  }
}

export function categorizeExtension(
  ext: string
): Exclude<DownloadCategory, 'all'> {
  const e = ext.toLowerCase();
  if (['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg'].includes(e)) {
    return 'audio';
  }
  if (['mp4', 'm3u8', 'mpd', 'webm', 'mkv', 'magnet'].includes(e)) {
    return 'videos';
  }
  if (e === 'apk') return 'apks';
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg'].includes(e)) return 'images';
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(e)) return 'archives';
  return 'documents';
}

export function estimateBytesForExtension(ext: string): number {
  const e = ext.toLowerCase();
  if (['mp4', 'mkv', 'webm'].includes(e)) return 48 * 1024 * 1024;
  if (['m3u8', 'mpd'].includes(e)) return 32 * 1024 * 1024;
  if (e === 'apk') return 26 * 1024 * 1024;
  if (['zip', 'rar', '7z'].includes(e)) return 18 * 1024 * 1024;
  if (['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg'].includes(e))
    return 7.4 * 1024 * 1024;
  if (e === 'pdf') return 4.2 * 1024 * 1024;
  if (['jpg', 'jpeg', 'png', 'webp'].includes(e)) return 2.1 * 1024 * 1024;
  return 6.5 * 1024 * 1024;
}

export function formatStorageUsed(bytes: number): string {
  if (bytes <= 0) return '0.00 KB';
  if (bytes < 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  const units = ['KB', 'MB', 'GB'];
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(2)} ${units[0]}`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} ${units[1]}`;
  return `${(mb / 1024).toFixed(2)} ${units[2]}`;
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, i);
  return `${val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[i]}`;
}

export function formatSpeed(bps: number): string {
  if (bps <= 0) return '0 KB/s';
  if (bps >= 1024 * 1024) {
    return `${(bps / (1024 * 1024)).toFixed(2)} MB/s`;
  }
  return `${Math.max(1, Math.round(bps / 1024))} KB/s`;
}

export function extractDownloadMetadata(url: string): {
  filename: string;
  extension: string;
  category: Exclude<DownloadCategory, 'all'>;
} {
  if (url.trim().toLowerCase().startsWith('magnet:?')) {
    try {
      const params = new URLSearchParams(url.slice(8));
      const dn = params.get('dn');
      const filename = dn ? `${dn}.magnet` : 'stream.magnet';
      return { filename, extension: 'magnet', category: 'videos' };
    } catch {
      return { filename: 'stream.magnet', extension: 'magnet', category: 'videos' };
    }
  }
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const rawName = decodeURIComponent(segments[segments.length - 1] || 'download');
    const dotIndex = rawName.lastIndexOf('.');
    const ext =
      dotIndex >= 0 ? rawName.slice(dotIndex + 1).toLowerCase() : 'file';
    return {
      filename: rawName,
      extension: ext,
      category: categorizeExtension(ext),
    };
  } catch {
    return { filename: 'download', extension: 'file', category: 'documents' };
  }
}

export function isBlockedAdDomain(
  url: string,
  customDomains: string[] = []
): boolean {
  return classifyBlockedUrl(url, customDomains) !== null;
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function resolveInputToUrl(input: string, engineId: SearchEngineId): string {
  const trimmed = input.trim();
  if (!trimmed) return '';

  if (isDownloadsInternalUrl(trimmed)) {
    return trimmed.toLowerCase().startsWith('chrome://')
      ? 'chrome://downloads/'
      : INTERNAL_DOWNLOADS_URL;
  }

  if (isVideoDownloaderInternalUrl(trimmed)) {
    return INTERNAL_VIDEO_DOWNLOADER_URL;
  }

  if (isExternalAppScheme(trimmed) || trimmed.toLowerCase().startsWith('magnet:?')) {
    return trimmed;
  }

  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
    return SEARCH_ENGINES[engineId].searchUrl(trimmed);
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return isSafeHttpUrl(trimmed)
      ? trimmed
      : SEARCH_ENGINES[engineId].searchUrl(trimmed);
  }

  if (/^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/.*)?$/i.test(trimmed)) {
    return `http://${trimmed}`;
  }

  const looksLikeDomain =
    !trimmed.includes(' ') &&
    /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(\/.*)?$/.test(trimmed);

  if (looksLikeDomain) {
    return `https://${trimmed}`;
  }

  return SEARCH_ENGINES[engineId].searchUrl(trimmed);
}

export function extractDomain(url: string): string {
  if (!url) return 'Home';
  if (isInternalBrowserUrl(url)) {
    return url;
  }
  if (isExternalAppScheme(url)) {
    return getExternalSchemeLabel(url);
  }
  if (url.toLowerCase().startsWith('magnet:?')) return 'Magnet Link';
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function deriveTitleFromUrl(url: string): string {
  if (!url) return 'New tab';
  if (isDownloadsInternalUrl(url)) {
    return 'Downloads';
  }
  if (isVideoDownloaderInternalUrl(url)) {
    return 'Video Downloader';
  }
  if (isExternalAppScheme(url)) {
    return getExternalSchemeLabel(url);
  }
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^(www\.|m\.)/, '');
    const query =
      parsed.searchParams.get('q') || parsed.searchParams.get('search_query');
    if (query) {
      return `${query} · ${host.split('.')[0].charAt(0).toUpperCase() + host.split('.')[0].slice(1)}`;
    }
    const base = host.split('.')[0];
    return base.charAt(0).toUpperCase() + base.slice(1);
  } catch {
    return url;
  }
}

export function isLikelyIframeBlocked(url: string): boolean {
  if (!url) return false;
  try {
    const host = new URL(url).hostname.toLowerCase();
    return IFRAME_RESTRICTED_HOSTS.some(
      (restricted) => host === restricted || host.endsWith(`.${restricted}`)
    );
  } catch {
    return false;
  }
}

export const TRANSLATE_LANGUAGES: {
  code: TranslateLanguage;
  label: string;
  nativeLabel: string;
}[] = [
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिंदी' },
  { code: 'bn', label: 'Bengali', nativeLabel: 'বাংলা' },
  { code: 'en', label: 'English', nativeLabel: 'EN' },
];

export function getGoogleTranslateUrl(
  url: string,
  targetLang: TranslateLanguage = 'en'
): string {
  return `https://translate.google.com/translate?sl=auto&tl=${targetLang}&u=${encodeURIComponent(url)}`;
}

export function upgradeToHttpsIfNeeded(
  url: string,
  httpsOnlyMode: boolean
): { url: string; upgraded: boolean } {
  if (!httpsOnlyMode || !url.toLowerCase().startsWith('http://')) {
    return { url, upgraded: false };
  }
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    // Never break localhost or private LAN addresses
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('192.168.') ||
      host.startsWith('10.')
    ) {
      return { url, upgraded: false };
    }
    parsed.protocol = 'https:';
    return { url: parsed.toString(), upgraded: true };
  } catch {
    return { url, upgraded: false };
  }
}

export function extractValidClipboardUrl(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname.includes('.')
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
