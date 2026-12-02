import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  ActiveSheet,
  BookmarkItem,
  BrowserSettings,
  BrowserTab,
  ClosedTabEntry,
  DetectedMediaFormat,
  DetectedMediaItem,
  DownloadItem,
  HistoryItem,
  SearchEngineId,
  ShieldStats,
  SpeedDialShortcut,
  TranslateLanguage,
  UserAgentProfile,
} from './types/browser';
import {
  DEFAULT_SHORTCUTS,
  TRANSLATE_LANGUAGES,
  USER_AGENT_PROFILES,
  categorizeExtension,
  deriveTitleFromUrl,
  estimateBytesForExtension,
  extractDomain,
  extractDownloadMetadata,
  extractValidClipboardUrl,
  getExternalSchemeLabel,
  getGoogleTranslateUrl,
  isDownloadableUrl,
  isDownloadsInternalUrl,
  isExternalAppScheme,
  isInternalBrowserUrl,
  resolveInputToUrl,
  upgradeToHttpsIfNeeded,
} from './constants/browser';
import {
  STORAGE_KEYS,
  loadInitialBrowserState,
  persistRegularTabsSync,
  readSyncSettings,
  setStoredValue,
} from './services/storage';
import {
  cancelNativeDownload,
  clearBrowserCookiesAndCache,
  clearNativeDetectedMedia,
  closeAllNativeIncognitoTabs,
  closeNativeWebViewTab,
  copyImageNative,
  copyTextNative,
  exitNativeApp,
  hasNativeOrvixWebView,
  nativeWebViewGoBack,
  nativeWebViewGoForward,
  nativeWebViewReload,
  nativeWebViewStop,
  openExternalAppIntent,
  openNativeDownloadedFile,
  pinNativeHomeScreenShortcut,
  installNativeApkFromDataUrl,
  openNativeFileFromDataUrl,
  readNativeDownloadedFileForViewer,
  pauseNativeDownload,
  registerAppLifecycleCleanup,
  registerExternalUrlIntentListener,
  registerHardwareBackButton,
  registerNativeImageDragEvents,
  registerNativeWebViewEvents,
  registerShieldEventListener,
  removeNativeDetectedMedia,
  resumeNativeDownload,
  savePageOfflineSnapshot,
  shareImageNative,
  shareUrlNative,
  syncNativeAdBlock,
  syncNativeCustomHeaders,
  syncNativeForceDarkMode,
  syncNativeFindInPage,
  syncNativeOverlayState,
  syncNativeSitePermissions,
  syncNativeStreamSniffer,
  syncNativeUserAgent,
  triggerFileDownload,
} from './services/capacitorBridge';
import {
  classifyBlockedUrl,
  isDomainWhitelisted,
  normalizeDomainToken,
} from './services/adBlockEngine';
import { AddressBar } from './components/AddressBar';
import { TabStrip } from './components/TabStrip';
import { HomePage } from './components/HomePage';
import { DownloadsPage } from './components/DownloadsPage';
import { DownloadPromptDialog } from './components/DownloadPromptDialog';
import { FileViewerModal, FileViewerSource } from './components/FileViewerModal';
import { WebViewport } from './components/WebViewport';
import { TabSwitcher } from './components/TabSwitcher';
import { BrowserMenu } from './components/BrowserMenu';
import { BookmarksSheet } from './components/BookmarksSheet';
import { HistorySheet } from './components/HistorySheet';
import { PinLockModal } from './components/PinLockModal';
import { SettingsAndShieldSheet } from './components/SettingsAndShieldSheet';
import { AddShortcutModal } from './components/AddShortcutModal';
import { AddToHomeScreenModal } from './components/AddToHomeScreenModal';
import { DetectedMediaDialog } from './components/DetectedMediaDialog';
import { FindInPageModal } from './components/FindInPageModal';
import {
  ContextMenuModal,
  ContextMenuPayload,
  ImagePreviewModal,
} from './components/ContextMenuModal';
import {
  ImageDragAction,
  ImageDragActionBar,
  ImageDragSession,
  computeImageDragHitAction,
} from './components/ImageDragActionBar';
import { Toast } from './components/Toast';

interface PendingDownloadPrompt {
  id: string;
  url: string;
  filename: string;
  contentLength: number;
  referer?: string;
  mimeType?: string;
  userAgent?: string;
  cookies?: string;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const TAB_SLEEP_MS = 5 * 60 * 1000; // 5 minutes

interface PinModalState {
  mode: 'verify' | 'setup';
  title: string;
  subtitle: string;
  onSuccess: (pin: string) => void;
}

function createTab(isIncognito = false, initialUrl = ''): BrowserTab {
  const now = Date.now();
  return {
    id: `tab-${now}-${Math.random().toString(36).slice(2, 7)}`,
    title: initialUrl ? deriveTitleFromUrl(initialUrl) : 'New tab',
    url: initialUrl,
    historyStack: [initialUrl],
    historyIndex: 0,
    isIncognito,
    isPinned: false,
    isLoading: false,
    isSuspended: false,
    lastVisitedAt: now,
    lastActiveAt: now,
    forceIframe: false,
    reloadKey: 0,
    pageBlockedCount: 0,
  };
}

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [settings, setSettings] = useState<BrowserSettings>(() => readSyncSettings());
  const [shortcuts, setShortcuts] = useState<SpeedDialShortcut[]>(DEFAULT_SHORTCUTS);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [downloads, setDownloads] = useState<DownloadItem[]>([]);
  const [pendingDownloadPrompt, setPendingDownloadPrompt] = useState<PendingDownloadPrompt | null>(null);
  const [shieldStats, setShieldStats] = useState<ShieldStats>({
    adsBlocked: 0,
    trackersBlocked: 0,
    lastResetAt: Date.now(),
  });

  const [tabs, setTabs] = useState<BrowserTab[]>(() => []);
  const [activeTabId, setActiveTabId] = useState<string>(() => '');
  const [homeIncognitoMode, setHomeIncognitoMode] = useState<boolean>(false);
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Pro features state: Closed tabs stack, Clipboard Link Detector, PIN Lock, Add to Home Screen / PWA
  const [closedTabs, setClosedTabs] = useState<ClosedTabEntry[]>([]);
  const [clipboardUrl, setClipboardUrl] = useState<string | null>(null);
  const [pinModal, setPinModal] = useState<PinModalState | null>(null);
  const [addToHomeOpen, setAddToHomeOpen] = useState(false);
  const [findInPageOpen, setFindInPageOpen] = useState(false);
  const [downloadsOverlayOpen, setDownloadsOverlayOpen] = useState(false);
  const [fileViewerSource, setFileViewerSource] = useState<FileViewerSource | null>(null);
  const [detectedMediaByTab, setDetectedMediaByTab] = useState<
    Record<string, DetectedMediaItem[]>
  >({});
  const [detectedMediaOpen, setDetectedMediaOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuPayload | null>(null);
  const [previewImage, setPreviewImage] = useState<{
    url: string;
    title?: string;
    referer?: string;
    downloadItem?: DownloadItem;
  } | null>(null);
  const [addressBarOverlayOpen, setAddressBarOverlayOpen] = useState(false);
  const [addressBarDismissSignal, setAddressBarDismissSignal] = useState(0);
  const [scrollBarHidden, setScrollBarHidden] = useState(false);
  const [topBarHeight, setTopBarHeight] = useState(93);
  const [imageDragSession, setImageDragSession] = useState<ImageDragSession | null>(null);
  const [imageDragHoveredAction, setImageDragHoveredAction] = useState<ImageDragAction | null>(null);
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  const topBarRef = useRef<HTMLDivElement | null>(null);
  const imageDragZoneRefs = useRef<Record<ImageDragAction, HTMLDivElement | null>>({
    copy: null,
    download: null,
    share: null,
  });
  const imageDragSessionRef = useRef<ImageDragSession | null>(null);
  const imageDragHoveredRef = useRef<ImageDragAction | null>(null);
  const downloadsBackRef = useRef<(() => boolean) | null>(null);
  const detectedMediaBackRef = useRef<(() => boolean) | null>(null);
  const tabsRef = useRef<BrowserTab[]>(tabs);
  tabsRef.current = tabs;

  const activeTabIdRef = useRef<string>(activeTabId);
  // Prevent late native progress events from resurrecting deleted downloads.
  const deletedDownloadIdsRef = useRef<Set<string>>(new Set());
  activeTabIdRef.current = activeTabId;

  const dismissedClipboardUrlRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const exitConfirmTimestampRef = useRef<number>(0);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2200);
  }, []);

  const activeTab = useMemo(() => {
    return tabs.find((t) => t.id === activeTabId) || tabs[0];
  }, [tabs, activeTabId]);

  const effectiveIncognito = activeTab ? activeTab.isIncognito : homeIncognitoMode;

  useEffect(() => {
    if (!activeTabId && tabs[0]) {
      setActiveTabId(tabs[0].id);
    }
  }, [activeTabId, tabs]);

  // Hydrate persisted state from IndexedDB / localStorage
  useEffect(() => {
    let mounted = true;
    void loadInitialBrowserState().then((data) => {
      if (!mounted) return;
      const cleanedShortcuts = data.shortcuts.filter(
        (s) =>
          s.id !== 'shortcut-video-downloader' &&
          !/^orvix:\/\/video-downloader/i.test(s.url)
      );
      setShortcuts(cleanedShortcuts);
      setBookmarks(data.bookmarks);
      setHistory(data.history);
      setDownloads(data.downloads);
      setSettings(data.settings);
      setShieldStats(data.shieldStats);

      if (data.tabs && data.tabs.length > 0) {
        const sanitized = data.tabs
          .filter((t) => !t.isIncognito && (Boolean(t.url) || t.isPinned))
          .map((t) => ({
            ...t,
            isLoading: false,
            forceIframe: false,
            pageBlockedCount: 0,
          }));
        if (sanitized.length > 0) {
          setTabs(sanitized);
          setActiveTabId(sanitized[0].id);
        }
      }
      setHydrated(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Sync theme class on <html> and browser theme-color meta tag
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      const color = effectiveIncognito
        ? '#0C0818'
        : settings.theme === 'dark'
        ? '#000000'
        : '#E2E8F0';
      metaTheme.setAttribute('content', color);
    }
  }, [settings.theme, effectiveIncognito]);

  // Persist & sync settings with Capacitor native WebView hooks
  useEffect(() => {
    if (!hydrated) return;
    void setStoredValue(STORAGE_KEYS.SETTINGS, settings);
    void syncNativeUserAgent(settings.userAgent, settings.customUserAgent);
    void syncNativeCustomHeaders(settings.customReferer);
    void syncNativeForceDarkMode(settings.forceDarkMode);
    void syncNativeAdBlock(settings.adBlockEnabled, {
      blockPopups: settings.blockPopupsAndRedirects,
      antiFingerprint: settings.antiFingerprint,
      customBlockedDomains: settings.customBlockedDomains,
      whitelistedDomains: settings.whitelistedDomains,
    });
    void syncNativeSitePermissions(settings.sitePermissions);
    void syncNativeStreamSniffer(settings.streamSnifferEnabled);
  }, [settings, hydrated]);

  // Listen for live AdBlocker interception events (ad networks, trackers, miners, popups, redirects)
  useEffect(() => {
    if (!settings.adBlockEnabled) return;
    return registerShieldEventListener((kind, _url, eventTabId) => {
      const targetTabId = eventTabId || activeTabIdRef.current;
      setShieldStats((prev) => ({
        ...prev,
        adsBlocked: prev.adsBlocked + 1,
      }));
      if (targetTabId) {
        setTabs((prev) =>
          prev.map((t) =>
            t.id === targetTabId
              ? { ...t, pageBlockedCount: (t.pageBlockedCount ?? 0) + 1 }
              : t
          )
        );
      }
      if (kind === 'redirect') {
        showToast('Blocked redirect');
      }
    });
  }, [settings.adBlockEnabled, showToast]);

  useEffect(() => {
    if (!hydrated) return;
    void setStoredValue(STORAGE_KEYS.SHORTCUTS, shortcuts);
  }, [shortcuts, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void setStoredValue(STORAGE_KEYS.BOOKMARKS, bookmarks);
  }, [bookmarks, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void setStoredValue(STORAGE_KEYS.HISTORY, history);
  }, [history, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void setStoredValue(STORAGE_KEYS.DOWNLOADS, downloads);
  }, [downloads, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void setStoredValue(STORAGE_KEYS.SHIELD_STATS, shieldStats);
  }, [shieldStats, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    // Never persist Incognito tabs to disk
    const regularTabs = tabs.filter((t) => !t.isIncognito);
    void setStoredValue(STORAGE_KEYS.TABS, regularTabs);
  }, [tabs, hydrated]);

  // Strict Auto-Close & Wipe for Incognito Tabs on App Close / Exit / Background
  const wipeAllIncognitoSessions = useCallback(() => {
    const currentTabs = tabsRef.current;
    const hasIncognito = currentTabs.some((t) => t.isIncognito);
    setHomeIncognitoMode(false);
    if (!hasIncognito) return;

    const regularOnly = currentTabs.filter((t) => !t.isIncognito);
    // Synchronously flush regular-only tabs to storage so reopening never restores Incognito
    persistRegularTabsSync(regularOnly);
    void closeAllNativeIncognitoTabs();
    void clearBrowserCookiesAndCache({ cookies: true, cache: true });

    if (regularOnly.length > 0) {
      setTabs(regularOnly);
      setActiveTabId((prevId) =>
        regularOnly.some((t) => t.id === prevId) ? prevId : regularOnly[0].id
      );
    } else {
      setTabs([]);
      setActiveTabId('');
    }
  }, []);

  useEffect(() => {
    return registerAppLifecycleCleanup(wipeAllIncognitoSessions);
  }, [wipeAllIncognitoSessions]);

  // Capture native PWA installation prompt (`beforeinstallprompt`) when supported
  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setDeferredInstallPrompt(null);
      showToast('Orvix installed to Home screen');
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [showToast]);

  // Keyboard shortcuts (Escape)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewImage) setPreviewImage(null);
        else if (contextMenu) setContextMenu(null);
        else if (detectedMediaOpen) {
          if (!detectedMediaBackRef.current?.()) {
            setDetectedMediaOpen(false);
          }
        } else if (pinModal) setPinModal(null);
        else if (addToHomeOpen) setAddToHomeOpen(false);
        else if (downloadsOverlayOpen) {
          if (!downloadsBackRef.current?.()) {
            setDownloadsOverlayOpen(false);
          }
        } else if (activeSheet) setActiveSheet(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    previewImage,
    contextMenu,
    detectedMediaOpen,
    pinModal,
    addToHomeOpen,
    downloadsOverlayOpen,
    activeSheet,
  ]);

  // Tab Sleep / Memory Saver: suspend inactive background tabs after 5 minutes
  useEffect(() => {
    if (!settings.tabSleepEnabled) return;
    const interval = window.setInterval(() => {
      const now = Date.now();
      setTabs((prev) => {
        let changed = false;
        const next = prev.map((t) => {
          if (t.id === activeTabId || !t.url || t.isSuspended) return t;
          const lastUsed = t.lastActiveAt ?? t.lastVisitedAt;
          if (now - lastUsed >= TAB_SLEEP_MS) {
            changed = true;
            return { ...t, isSuspended: true, isLoading: false };
          }
          return t;
        });
        return changed ? next : prev;
      });
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [settings.tabSleepEnabled, activeTabId]);

  // Smart Clipboard Link Detector: reads clipboard safely on URL bar focus or New Tab
  const checkClipboardForUrl = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) {
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      const valid = extractValidClipboardUrl(text);
      if (valid && valid !== dismissedClipboardUrlRef.current) {
        setClipboardUrl(valid);
      }
    } catch {
      // Clipboard read permission denied or unsupported in current context;
      // retain any link copied within Orvix Browser
    }
  }, []);

  useEffect(() => {
    if (!activeTab || activeTab.url === '') {
      void checkClipboardForUrl();
    }
  }, [activeTab?.id, activeTab?.url, checkClipboardForUrl]);

  // Web preview fallback download progress loop (on Android native, OrvixDownloadService streams real bytes/speed)
  const hasActiveDownloads = useMemo(
    () => downloads.some((d) => d.status === 'active'),
    [downloads]
  );

  useEffect(() => {
    if (!hasActiveDownloads || hasNativeOrvixWebView()) return;
    const timer = window.setInterval(() => {
      setDownloads((prev) =>
        prev.map((item) => {
          if (item.status !== 'active') return item;
          const speedBps = Math.round(
            (1.4 + Math.random() * 3.1) * 1024 * 1024
          );
          const chunk = Math.round(speedBps * 0.6);
          const nextBytes = Math.min(item.totalBytes, item.downloadedBytes + chunk);
          const nextProgress = Math.min(
            100,
            Math.round((nextBytes / Math.max(1, item.totalBytes)) * 100)
          );
          const finished = nextBytes >= item.totalBytes;
          return {
            ...item,
            downloadedBytes: nextBytes,
            progress: finished ? 100 : nextProgress,
            speedBps: finished ? 0 : speedBps,
            status: finished ? 'completed' : 'active',
          };
        })
      );
    }, 600);
    return () => window.clearInterval(timer);
  }, [hasActiveDownloads]);

  const updateSettings = useCallback((patch: Partial<BrowserSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSelectUserAgent = useCallback(
    (profile: UserAgentProfile) => {
      updateSettings({
        userAgent: profile,
        desktopSite: profile === 'desktop-windows',
      });
      showToast(`User-Agent: ${USER_AGENT_PROFILES[profile].shortLabel}`);
    },
    [updateSettings, showToast]
  );

  const handleSaveCustomUserAgent = useCallback(
    (customUa: string) => {
      updateSettings({
        userAgent: 'custom',
        customUserAgent: customUa,
        desktopSite: false,
      });
      showToast('Custom Mozilla/5.0 User-Agent saved');
    },
    [updateSettings, showToast]
  );

  const handleSaveCustomReferer = useCallback(
    (referer: string) => {
      updateSettings({ customReferer: referer });
      showToast(
        referer ? 'Custom Referer / Origin applied' : 'Custom Referer cleared'
      );
    },
    [updateSettings, showToast]
  );

  const requirePinIfLocked = useCallback(
    (title: string, subtitle: string, action: () => void) => {
      if (settings.pinLockEnabled && settings.pinCode.length === 4) {
        setPinModal({
          mode: 'verify',
          title,
          subtitle,
          onSuccess: () => {
            setPinModal(null);
            action();
          },
        });
        return;
      }
      action();
    },
    [settings.pinLockEnabled, settings.pinCode]
  );

  const handleTogglePinLock = useCallback(() => {
    if (settings.pinLockEnabled && settings.pinCode.length === 4) {
      setPinModal({
        mode: 'verify',
        title: 'Disable PIN Lock',
        subtitle: 'Enter your current 4-digit PIN to turn off protection.',
        onSuccess: () => {
          setPinModal(null);
          updateSettings({ pinLockEnabled: false });
          showToast('PIN Lock disabled');
        },
      });
    } else {
      setPinModal({
        mode: 'setup',
        title: 'Set 4-Digit PIN',
        subtitle: 'Protects Incognito tabs and saved Bookmarks.',
        onSuccess: (pin) => {
          setPinModal(null);
          updateSettings({ pinLockEnabled: true, pinCode: pin });
          showToast('4-digit PIN Lock enabled');
        },
      });
    }
  }, [settings.pinLockEnabled, settings.pinCode, updateSettings, showToast]);

  const handleChangePinCode = useCallback(() => {
    setPinModal({
      mode: 'verify',
      title: 'Verify Current PIN',
      subtitle: 'Enter your existing 4-digit PIN before setting a new one.',
      onSuccess: () => {
        setPinModal({
          mode: 'setup',
          title: 'Set New 4-Digit PIN',
          subtitle: 'Choose a new 4-digit security PIN.',
          onSuccess: (newPin) => {
            setPinModal(null);
            updateSettings({ pinLockEnabled: true, pinCode: newPin });
            showToast('Security PIN updated');
          },
        });
      },
    });
  }, [updateSettings, showToast]);

  const handleToggleDesktopSite = useCallback(() => {
    const currentTab = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
    const currentDesktop = currentTab
      ? Boolean(currentTab.desktopSite ?? settings.desktopSite)
      : settings.desktopSite;
    const nextDesktop = !currentDesktop;

    if (currentTab) {
      setTabs((prev) =>
        prev.map((t) =>
          t.id === currentTab.id
            ? {
                ...t,
                desktopSite: nextDesktop,
                // Native WebView applies the per-tab User-Agent and viewport, then
                // calls WebView.reload(). The preview iframe still needs reloadKey.
                reloadKey: hasNativeOrvixWebView()
                  ? t.reloadKey
                  : t.reloadKey + 1,
              }
            : t
        )
      );
    }

    setSettings((prev) => ({
      ...prev,
      desktopSite: nextDesktop,
      userAgent: nextDesktop ? 'desktop-windows' : 'android-mobile',
    }));

    showToast(
      nextDesktop
        ? 'Desktop site enabled (reloading...)'
        : 'Mobile site restored (reloading...)'
    );
  }, [settings.desktopSite, showToast]);

  const recordShieldHit = useCallback(
    (url: string, targetTabId?: string) => {
      if (!settings.adBlockEnabled || !url) return;
      // On native Android Capacitor WebView, real-time subresource blocks arrive via shieldBlocked events.
      if (hasNativeOrvixWebView()) return;
      let hash = 0;
      for (let i = 0; i < url.length; i++) {
        hash = (hash * 31 + url.charCodeAt(i)) % 97;
      }
      const adsIncrement = 1 + (hash % 3);
      const trackersIncrement = settings.blockTrackers ? 1 + (hash % 4) : 0;
      const totalPageBlocked = adsIncrement + trackersIncrement;
      setShieldStats((prev) => ({
        ...prev,
        adsBlocked: prev.adsBlocked + adsIncrement,
        trackersBlocked: prev.trackersBlocked + trackersIncrement,
      }));
      if (targetTabId) {
        setTabs((prev) =>
          prev.map((t) =>
            t.id === targetTabId
              ? { ...t, pageBlockedCount: (t.pageBlockedCount ?? 0) + totalPageBlocked }
              : t
          )
        );
      }
    },
    [settings.adBlockEnabled, settings.blockTrackers]
  );

  const recordHistoryVisit = useCallback(
    (url: string, title: string, isIncognito: boolean) => {
      if (!url || isIncognito) return;
      setHistory((prev) => {
        const entry: HistoryItem = {
          id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title,
          url,
          visitedAt: Date.now(),
        };
        if (
          prev[0] &&
          prev[0].url === url &&
          entry.visitedAt - prev[0].visitedAt < 5000
        ) {
          return prev;
        }
        return [entry, ...prev].slice(0, 300);
      });
    },
    []
  );

  const startFileDownload = useCallback(
    (
      fileUrl: string,
      schedule = false,
      options?: {
        id?: string;
        filename?: string;
        totalBytes?: number;
        skipNativeTrigger?: boolean;
        referer?: string;
        mimeType?: string;
        userAgent?: string;
        cookies?: string;
      }
    ) => {
      const meta = extractDownloadMetadata(fileUrl);
      const filename = options?.filename?.trim() || meta.filename;
      const dotIdx = filename.lastIndexOf('.');
      const extension =
        dotIdx >= 0 ? filename.slice(dotIdx + 1).toLowerCase() : meta.extension;
      const totalBytes =
        options?.totalBytes && options.totalBytes > 0
          ? options.totalBytes
          : hasNativeOrvixWebView()
          ? 0
          : estimateBytesForExtension(extension);
      const id =
        options?.id?.trim() ||
        `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      deletedDownloadIdsRef.current.delete(id);
      const threads = Math.max(1, settings.downloadThreads || 8);
      const entry: DownloadItem = {
        id,
        filename,
        url: fileUrl,
        extension,
        category: categorizeExtension(extension),
        timestamp: Date.now(),
        status: schedule ? 'scheduled' : 'active',
        progress: 0,
        totalBytes,
        downloadedBytes: 0,
        speedBps: schedule || hasNativeOrvixWebView() ? 0 : 2.1 * 1024 * 1024,
        threads,
        scheduledFor: schedule ? Date.now() + 3600 * 1000 : undefined,
        mimeType: options?.mimeType,
      };

      setDownloads((prev) => {
        if (prev.some((d) => d.id === id)) {
          return prev.map((d) => (d.id === id ? { ...d, ...entry } : d));
        }
        return [entry, ...prev].slice(0, 150);
      });
      if (schedule) {
        showToast(`Scheduled ${filename}`);
      } else {
        showToast(`Downloading ${filename}`);
        if (!options?.skipNativeTrigger) {
          const currentTab = tabsRef.current.find(
            (t) => t.id === activeTabIdRef.current
          );
          const referer =
            options?.referer ||
            settings.customReferer ||
            (currentTab?.url && /^https?:\/\//i.test(currentTab.url)
              ? currentTab.url
              : undefined);
          void triggerFileDownload(fileUrl, filename, referer, id, {
            mimeType: options?.mimeType,
            userAgent: options?.userAgent,
            cookies: options?.cookies,
          });
        }
      }
    },
    [settings.downloadThreads, settings.customReferer, showToast]
  );

  // Sync native Android WebView navigation, redirects, title, loading, and download events back to Orvix tabs
  // Strictly update URL bar and nativeCanGoBack/nativeCanGoForward from Chromium events without
  // overwriting or mutating custom JS historyStack/reloadKey (which would wipe native WebView history).
  useEffect(() => {
    return registerNativeWebViewEvents({
      onScrollDirection: ({ tabId, hidden }) => {
        if (!tabId || tabId !== activeTabIdRef.current) return;
        setScrollBarHidden(hidden);
      },
      onPageStarted: ({ tabId, url, canGoBack: nativeBack, canGoForward: nativeForward }) => {
        if (!tabId) return;
        if (tabId === activeTabIdRef.current) {
          setScrollBarHidden(false);
        }
        const cleanUrl = url && url !== 'about:blank' ? url : '';
        if (cleanUrl) {
          setDetectedMediaByTab((prev) => {
            if (!prev[tabId] || prev[tabId].length === 0) return prev;
            const first = prev[tabId][0];
            if (
              first &&
              first.pageUrl &&
              extractDomain(first.pageUrl) === extractDomain(cleanUrl)
            ) {
              return prev;
            }
            const next = { ...prev };
            delete next[tabId];
            return next;
          });
        }
        setTabs((prev) =>
          prev.map((t) => {
            if (t.id !== tabId) return t;
            const nextUrl = cleanUrl || t.url;
            const hostChanged =
              Boolean(cleanUrl) &&
              extractDomain(cleanUrl) !== extractDomain(t.url);
            return {
              ...t,
              url: nextUrl,
              title: hostChanged ? deriveTitleFromUrl(nextUrl) : t.title,
              isLoading: true,
              nativeCanGoBack: nativeBack,
              nativeCanGoForward: nativeForward,
              pageBlockedCount: hostChanged ? 0 : t.pageBlockedCount ?? 0,
            };
          })
        );
      },
      onUrlUpdated: ({ tabId, url, canGoBack: nativeBack, canGoForward: nativeForward }) => {
        if (!tabId || !url || url === 'about:blank') return;
        setTabs((prev) =>
          prev.map((t) => {
            if (t.id !== tabId) return t;
            if (
              t.url === url &&
              t.nativeCanGoBack === nativeBack &&
              t.nativeCanGoForward === nativeForward
            ) {
              return t;
            }
            const hostChanged = extractDomain(url) !== extractDomain(t.url);
            return {
              ...t,
              url,
              title: hostChanged ? deriveTitleFromUrl(url) : t.title,
              nativeCanGoBack: nativeBack,
              nativeCanGoForward: nativeForward,
            };
          })
        );
      },
      onPageFinished: ({ tabId, url, title, canGoBack: nativeBack, canGoForward: nativeForward }) => {
        if (!tabId) return;
        const cleanUrl = url && url !== 'about:blank' ? url : '';
        setTabs((prev) =>
          prev.map((t) => {
            if (t.id !== tabId) return t;
            const nextUrl = cleanUrl || t.url;
            const nextTitle =
              title || (nextUrl ? deriveTitleFromUrl(nextUrl) : t.title);
            return {
              ...t,
              url: nextUrl,
              title: nextTitle,
              nativeCanGoBack: nativeBack,
              nativeCanGoForward: nativeForward,
              isLoading: false,
            };
          })
        );
        const matchingTab = tabsRef.current.find((t) => t.id === tabId);
        if (cleanUrl && matchingTab && !matchingTab.isIncognito) {
          recordHistoryVisit(
            cleanUrl,
            title || deriveTitleFromUrl(cleanUrl),
            false
          );
        }
      },
      onTitleChanged: ({ tabId, title }) => {
        if (!tabId || !title) return;
        setTabs((prev) =>
          prev.map((t) => (t.id === tabId ? { ...t, title } : t))
        );
      },
      onDownloadRequested: ({
        id,
        url,
        filename,
        contentLength,
        nativeHandled,
        referer,
        mimetype,
        userAgent,
        cookies,
      }) => {
        if (!url) return;
        if (!nativeHandled) {
          setPendingDownloadPrompt({
            id: id || `dl-${Date.now()}`,
            url,
            filename: filename || extractDownloadMetadata(url).filename,
            contentLength: contentLength || 0,
            referer,
            mimeType: mimetype,
            userAgent,
            cookies,
          });
          return;
        }
        startFileDownload(url, false, {
          id,
          filename,
          totalBytes: contentLength,
          skipNativeTrigger: true,
          referer,
          mimeType: mimetype,
          userAgent,
          cookies,
        });
      },
      onDownloadProgress: ({
        id,
        url,
        filename,
        mimetype,
        status,
        downloadedBytes,
        totalBytes,
        speedBps,
        progress,
        localUri,
      }) => {
        if (!id || deletedDownloadIdsRef.current.has(id)) return;
        setDownloads((prev) => {
          const exists = prev.some((d) => d.id === id);
          if (exists) {
            return prev.map((d) => {
              if (d.id !== id) return d;
              const resolvedTotal =
                totalBytes > 0
                  ? totalBytes
                  : status === 'completed'
                  ? Math.max(downloadedBytes, d.totalBytes)
                  : d.totalBytes;
              return {
                ...d,
                url: url || d.url,
                filename: filename || d.filename,
                mimeType: mimetype || d.mimeType,
                localUri: localUri || d.localUri,
                status,
                downloadedBytes:
                  status === 'completed'
                    ? resolvedTotal
                    : Math.max(0, downloadedBytes),
                totalBytes: resolvedTotal,
                speedBps: status === 'active' ? Math.max(0, speedBps) : 0,
                progress:
                  status === 'completed'
                    ? 100
                    : Math.max(0, Math.min(100, progress)),
              };
            });
          }

          const meta = extractDownloadMetadata(url || filename);
          const resolvedName = filename || meta.filename;
          const dotIdx = resolvedName.lastIndexOf('.');
          const extension =
            dotIdx >= 0
              ? resolvedName.slice(dotIdx + 1).toLowerCase()
              : meta.extension;
          const resolvedTotal =
            totalBytes > 0 ? totalBytes : Math.max(0, downloadedBytes);
          const nextItem: DownloadItem = {
            id,
            filename: resolvedName,
            url: url || `downloads://${resolvedName}`,
            extension,
            category: categorizeExtension(extension),
            timestamp: Date.now(),
            status,
            progress:
              status === 'completed'
                ? 100
                : Math.max(0, Math.min(100, progress)),
            totalBytes: resolvedTotal,
            downloadedBytes:
              status === 'completed'
                ? resolvedTotal
                : Math.max(0, downloadedBytes),
            speedBps: status === 'active' ? Math.max(0, speedBps) : 0,
            threads: Math.max(1, settings.downloadThreads || 8),
            localUri: localUri || undefined,
            mimeType: mimetype || undefined,
          };
          return [nextItem, ...prev].slice(0, 150);
        });
      },
      onContextMenu: ({ kind, imageUrl, linkUrl, title, pageUrl }) => {
        if (kind === 'image' && imageUrl) {
          setContextMenu({
            kind: 'image',
            imageUrl,
            linkUrl,
            title,
            pageUrl,
          });
        } else if (linkUrl) {
          setContextMenu({
            kind: 'link',
            linkUrl,
            title,
            pageUrl,
          });
        }
      },
      onVideoDetected: ({
        tabId,
        url,
        pageUrl,
        title,
        filename,
        mediaType,
        format,
        quality,
        mimeType,
        sizeBytes,
        referer,
        userAgent,
        cookies,
      }) => {
        if (!tabId || !url) return;
        setDetectedMediaByTab((prev) => {
          const existing = prev[tabId] || [];
          const matchIdx = existing.findIndex((s) => s.url === url);
          const lowerMime = (mimeType || '').toLowerCase();
          const upperFmt = (format || '').toUpperCase().trim();
          const normalizedFormat: DetectedMediaFormat =
            upperFmt === 'M4A'
              ? 'M4A'
              : upperFmt === 'MP3'
                ? 'MP3'
                : upperFmt === 'AAC'
                  ? 'AAC'
                  : upperFmt === 'M3U8' || upperFmt === 'HLS/M3U8' || upperFmt === 'HLS'
                    ? 'M3U8'
                    : upperFmt === 'WEBM'
                      ? 'WEBM'
                      : upperFmt === 'OGG' || upperFmt === 'OPUS'
                        ? 'OGG'
                        : upperFmt === 'MKV'
                          ? 'MKV'
                          : upperFmt === 'AUDIO' || upperFmt === 'AUDIO STREAM'
                            ? 'AUDIO'
                            : upperFmt === 'VIDEO'
                              ? 'VIDEO'
                              : upperFmt === 'MP4' || upperFmt === 'MP4 VIDEO'
                                ? 'MP4'
                                : lowerMime.startsWith('audio/')
                                  ? 'AUDIO'
                                  : 'MP4';
          const resolvedMediaType: 'audio' | 'video' =
            mediaType === 'audio' ||
            normalizedFormat === 'M4A' ||
            normalizedFormat === 'MP3' ||
            normalizedFormat === 'AAC' ||
            normalizedFormat === 'OGG' ||
            normalizedFormat === 'AUDIO' ||
            lowerMime.startsWith('audio/')
              ? 'audio'
              : 'video';
          const fallbackExt =
            normalizedFormat === 'M3U8'
              ? 'm3u8'
              : normalizedFormat === 'M4A'
                ? 'm4a'
                : normalizedFormat === 'MP3'
                  ? 'mp3'
                  : normalizedFormat === 'AAC'
                    ? 'aac'
                    : normalizedFormat === 'WEBM'
                      ? 'webm'
                      : normalizedFormat === 'OGG'
                        ? 'ogg'
                        : normalizedFormat === 'MKV'
                          ? 'mkv'
                          : resolvedMediaType === 'audio'
                            ? 'm4a'
                            : 'mp4';
          const resolvedFilename =
            filename?.trim() ||
            extractDownloadMetadata(url).filename ||
            `${(title || 'orvix_media').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60)}.${fallbackExt}`;

          if (matchIdx >= 0) {
            const current = existing[matchIdx];
            const updated: DetectedMediaItem = {
              ...current,
              title: title || current.title,
              filename: filename?.trim() || current.filename,
              mediaType: resolvedMediaType,
              format: normalizedFormat,
              quality: quality || current.quality,
              mimeType: mimeType || current.mimeType,
              sizeBytes:
                sizeBytes && sizeBytes > 0 ? sizeBytes : current.sizeBytes,
              referer: referer || current.referer,
              userAgent: userAgent || current.userAgent,
              cookies: cookies || current.cookies,
            };
            const clone = [...existing];
            clone[matchIdx] = updated;
            return { ...prev, [tabId]: clone };
          }

          const nextItem: DetectedMediaItem = {
            id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            tabId,
            url,
            pageUrl,
            title,
            filename: resolvedFilename,
            mediaType: resolvedMediaType,
            format: normalizedFormat,
            quality,
            mimeType,
            sizeBytes,
            referer: referer || pageUrl,
            userAgent,
            cookies,
            detectedAt: Date.now(),
          };
          return {
            ...prev,
            [tabId]: [nextItem, ...existing].slice(0, 40),
          };
        });
      },
      onVideoFabClicked: () => {
        setActiveSheet(null);
        setDetectedMediaOpen(true);
      },
    });
  }, [recordHistoryVisit, startFileDownload, settings.downloadThreads]);

  const handlePauseDownload = useCallback((id: string) => {
    setDownloads((prev) =>
      prev.map((d) =>
        d.id === id ? { ...d, status: 'paused', speedBps: 0 } : d
      )
    );
    void pauseNativeDownload(id);
  }, []);

  const handleResumeDownload = useCallback(
    (id: string) => {
      const target = downloads.find((d) => d.id === id);
      if (!target) return;

      if (
        target.status === 'scheduled' ||
        target.status === 'canceled' ||
        target.status === 'failed'
      ) {
        // Use a fresh task ID: the previous worker may still be closing/deleting
        // its partial file after cancellation.
        setDownloads((prev) => prev.filter((d) => d.id !== id));
        startFileDownload(target.url, false, {
          filename: target.filename,
          mimeType: target.mimeType,
        });
        return;
      }

      setDownloads((prev) =>
        prev.map((d) =>
          d.id === id
            ? {
                ...d,
                status: 'active',
                speedBps: hasNativeOrvixWebView() ? 0 : 2.2 * 1024 * 1024,
              }
            : d
        )
      );
      void resumeNativeDownload(id);
    },
    [downloads, startFileDownload]
  );

  const handleCancelDownload = useCallback(
    (id: string) => {
      setDownloads((prev) =>
        prev.map((d) =>
          d.id === id ? { ...d, status: 'canceled', speedBps: 0 } : d
        )
      );
      void cancelNativeDownload(id);
      showToast('Download canceled');
    },
    [showToast]
  );

  const handleDeleteDownload = useCallback((id: string) => {
    deletedDownloadIdsRef.current.add(id);
    void cancelNativeDownload(id);
    setDownloads((prev) => prev.filter((item) => item.id !== id));
    showToast('Download removed from manager');
  }, [showToast]);

  const handleAddBlockedDomain = useCallback(
    (domain: string) => {
      const cleaned = domain
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .split('/')[0];
      if (!cleaned) return;
      setSettings((prev) => {
        if (prev.customBlockedDomains.includes(cleaned)) return prev;
        return {
          ...prev,
          customBlockedDomains: [cleaned, ...prev.customBlockedDomains],
        };
      });
      showToast(`Blocked ${cleaned}`);
    },
    [showToast]
  );

  const handleRemoveBlockedDomain = useCallback(
    (domain: string) => {
      setSettings((prev) => ({
        ...prev,
        customBlockedDomains: prev.customBlockedDomains.filter(
          (d) => d !== domain
        ),
      }));
      showToast(`Unblocked ${domain}`);
    },
    [showToast]
  );

  const navigateActiveTab = useCallback(
    (rawInput: string) => {
      const resolvedUrl = resolveInputToUrl(rawInput, settings.searchEngine);
      if (!resolvedUrl) return;

      // 0. Open internal Downloads URL (`orvix://downloads/`) as a full-screen standalone overlay
      if (isDownloadsInternalUrl(resolvedUrl)) {
        setActiveSheet(null);
        setDetectedMediaOpen(false);
        setDownloadsOverlayOpen(true);
        return;
      }

      // 1. Smart External App & Deep-Link Interceptor (tg://, upi://, intent://, mailto:, tel:, whatsapp://)
      if (isExternalAppScheme(resolvedUrl)) {
        const appName = getExternalSchemeLabel(resolvedUrl);
        void openExternalAppIntent(resolvedUrl);
        showToast(`Opening in ${appName}...`);
        return;
      }

      // 1b. HTTPS-Only Mode automatic upgrade
      const { url: targetUrl, upgraded } = upgradeToHttpsIfNeeded(
        resolvedUrl,
        settings.httpsOnlyMode
      );
      if (upgraded) {
        showToast('Upgraded to HTTPS (HTTPS-Only Mode)');
      }

      // 2. Zero-Ads Network Blocker & Auto-Redirect / Scam Chain Lock
      if (settings.adBlockEnabled) {
        const blockReason = classifyBlockedUrl(
          targetUrl,
          settings.customBlockedDomains,
          settings.whitelistedDomains
        );
        if (blockReason) {
          setShieldStats((prev) => ({
            ...prev,
            adsBlocked: prev.adsBlocked + 1,
          }));
          if (activeTab) {
            setTabs((prev) =>
              prev.map((t) =>
                t.id === activeTab.id
                  ? { ...t, pageBlockedCount: (t.pageBlockedCount ?? 0) + 1 }
                  : t
              )
            );
          }
          showToast(
            blockReason === 'redirect'
              ? 'Blocked redirect'
              : 'Blocked ad / tracker'
          );
          return;
        }
      }

      // 3. Built-in Download Manager Interceptor (.apk, .pdf, .zip, .mp4, .m3u8, .mpd, .webm, .mkv, .mp3, .jpg, .png, magnet:?)
      if (isDownloadableUrl(targetUrl)) {
        startFileDownload(targetUrl, false);
        return;
      }

      const title = deriveTitleFromUrl(targetUrl);
      const now = Date.now();

      // If starting from the Home Screen with zero open tabs, create the first tab on demand
      if (!activeTab) {
        const nextTab: BrowserTab = {
          ...createTab(effectiveIncognito, targetUrl),
          title,
          lastVisitedAt: now,
          lastActiveAt: now,
        };
        setTabs([nextTab]);
        setActiveTabId(nextTab.id);
        recordHistoryVisit(targetUrl, title, nextTab.isIncognito);
        if (
          !isInternalBrowserUrl(targetUrl) &&
          !isDomainWhitelisted(targetUrl, settings.whitelistedDomains)
        ) {
          recordShieldHit(targetUrl, nextTab.id);
        }
        return;
      }

      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== activeTab.id) return tab;
          const nextStack = [
            ...tab.historyStack.slice(0, tab.historyIndex + 1),
            targetUrl,
          ];
          return {
            ...tab,
            url: targetUrl,
            title,
            historyStack: nextStack,
            historyIndex: nextStack.length - 1,
            lastVisitedAt: now,
            lastActiveAt: now,
            isSuspended: false,
            forceIframe: false,
            reloadKey: tab.reloadKey + 1,
            pageBlockedCount: 0,
          };
        })
      );

      recordHistoryVisit(targetUrl, title, activeTab.isIncognito);
      if (!isInternalBrowserUrl(targetUrl) && !isDomainWhitelisted(targetUrl, settings.whitelistedDomains)) {
        recordShieldHit(targetUrl, activeTab.id);
      }
    },
    [
      activeTab,
      effectiveIncognito,
      settings.searchEngine,
      settings.httpsOnlyMode,
      settings.adBlockEnabled,
      settings.customBlockedDomains,
      settings.whitelistedDomains,
      startFileDownload,
      recordHistoryVisit,
      recordShieldHit,
      showToast,
    ]
  );

  const openUrlInTab = useCallback(
    (
      rawUrl: string,
      openInNewTab = false,
      forceIncognito?: boolean,
      skipDownloadIntercept = false
    ) => {
      if (isDownloadsInternalUrl(rawUrl)) {
        setActiveSheet(null);
        setDetectedMediaOpen(false);
        setDownloadsOverlayOpen(true);
        return;
      }
      if (!openInNewTab) {
        navigateActiveTab(rawUrl);
        return;
      }
      if (isExternalAppScheme(rawUrl)) {
        const appName = getExternalSchemeLabel(rawUrl);
        void openExternalAppIntent(rawUrl);
        showToast(`Opening in ${appName}...`);
        return;
      }
      const { url } = upgradeToHttpsIfNeeded(rawUrl, settings.httpsOnlyMode);
      if (settings.adBlockEnabled) {
        const blockReason = classifyBlockedUrl(
          url,
          settings.customBlockedDomains,
          settings.whitelistedDomains
        );
        if (blockReason) {
          setShieldStats((prev) => ({
            ...prev,
            adsBlocked: prev.adsBlocked + 1,
          }));
          showToast(
            blockReason === 'redirect'
              ? 'Blocked redirect'
              : 'Blocked ad / tracker'
          );
          return;
        }
      }
      if (!skipDownloadIntercept && isDownloadableUrl(url)) {
        startFileDownload(url);
        return;
      }

      const targetIncognito =
        typeof forceIncognito === 'boolean'
          ? forceIncognito
          : effectiveIncognito;

      const launchTab = () => {
        const nextTab = createTab(targetIncognito, url);
        setTabs((prev) => [...prev, nextTab]);
        setActiveTabId(nextTab.id);
        recordHistoryVisit(url, nextTab.title, nextTab.isIncognito);
        if (
          !isInternalBrowserUrl(url) &&
          !isDomainWhitelisted(url, settings.whitelistedDomains)
        ) {
          recordShieldHit(url, nextTab.id);
        }
        if (targetIncognito) {
          showToast('Opened in Incognito tab');
        }
      };

      if (targetIncognito && !effectiveIncognito) {
        requirePinIfLocked(
          'Unlock Incognito Mode',
          'Enter your 4-digit PIN to open this link in an Incognito tab.',
          launchTab
        );
        return;
      }

      launchTab();
    },
    [
      effectiveIncognito,
      settings.httpsOnlyMode,
      settings.adBlockEnabled,
      settings.customBlockedDomains,
      settings.whitelistedDomains,
      navigateActiveTab,
      startFileDownload,
      recordHistoryVisit,
      recordShieldHit,
      requirePinIfLocked,
      showToast,
    ]
  );

  // Capture incoming Android system default-browser intents (ACTION_VIEW / ACTION_WEB_SEARCH)
  useEffect(() => {
    if (!hydrated) return;
    return registerExternalUrlIntentListener((incoming) => {
      const resolvedUrl = resolveInputToUrl(incoming, settings.searchEngine);
      if (!resolvedUrl) return;
      setDownloadsOverlayOpen(false);
      setDetectedMediaOpen(false);
      setActiveSheet(null);
      setContextMenu(null);
      setPreviewImage(null);
      if (isDownloadsInternalUrl(resolvedUrl)) {
        setDownloadsOverlayOpen(true);
        return;
      }
      openUrlInTab(resolvedUrl, true, false);
    });
  }, [hydrated, settings.searchEngine, openUrlInTab]);

  const handleSelectTab = useCallback(
    (id: string) => {
      const target = tabs.find((t) => t.id === id);
      if (!target) return;

      const performSelect = () => {
        const now = Date.now();
        setTabs((prev) =>
          prev.map((t) =>
            t.id === id
              ? { ...t, lastActiveAt: now, isSuspended: false }
              : t.id === activeTabId
              ? { ...t, lastActiveAt: now }
              : t
          )
        );
        setActiveTabId(id);
        if (target.isSuspended) {
          showToast(`Woke sleeping tab: ${target.title}`);
        }
      };

      // Protect switching into an Incognito tab when PIN Lock is enabled
      if (target.isIncognito && !activeTab?.isIncognito) {
        requirePinIfLocked(
          'Unlock Incognito Tab',
          'Enter your 4-digit PIN to view Incognito tabs.',
          performSelect
        );
        return;
      }

      performSelect();
    },
    [tabs, activeTabId, activeTab?.isIncognito, requirePinIfLocked, showToast]
  );

  const handleCloseTab = useCallback(
    (id: string) => {
      const closingTab = tabs.find((t) => t.id === id);
      if (!closingTab) return;

      // Protect pinned tabs from accidental closure
      if (closingTab.isPinned) {
        showToast('Unpin tab first to close it');
        return;
      }

      // Push non-incognito tabs with a URL onto the Reopen Closed Tab stack
      if (!closingTab.isIncognito && closingTab.url) {
        setClosedTabs((prev) =>
          [
            {
              title: closingTab.title,
              url: closingTab.url,
              historyStack: closingTab.historyStack,
              historyIndex: closingTab.historyIndex,
              closedAt: Date.now(),
            },
            ...prev,
          ].slice(0, 25)
        );
      }

      const remainingIncognitoCount = tabs.filter(
        (t) => t.isIncognito && t.id !== id
      ).length;

      setTabs((prev) => {
        const remaining = prev.filter((t) => t.id !== id);
        if (remaining.length === 0) {
          setActiveTabId('');
          setHomeIncognitoMode(false);
          return [];
        }
        if (activeTabId === id) {
          const closedIndex = prev.findIndex((t) => t.id === id);
          const nextActive =
            remaining[Math.min(closedIndex, remaining.length - 1)] || remaining[0];
          setActiveTabId(nextActive.id);
        }
        return remaining;
      });

      void closeNativeWebViewTab(id);
      setDetectedMediaByTab((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });

      // Auto-wipe Incognito cookies & cache when Incognito tab(s) close
      if (closingTab.isIncognito) {
        void clearBrowserCookiesAndCache({ cookies: true, cache: true });
        if (remainingIncognitoCount === 0) {
          showToast('Incognito session cookies & cache wiped');
        }
      }
    },
    [tabs, activeTabId, showToast]
  );

  const handleReopenClosedTab = useCallback(() => {
    if (closedTabs.length === 0) return;
    const [latest, ...rest] = closedTabs;
    setClosedTabs(rest);
    const restored: BrowserTab = {
      ...createTab(false, latest.url),
      title: latest.title,
      historyStack:
        latest.historyStack.length > 0 ? latest.historyStack : [latest.url],
      historyIndex: Math.max(
        0,
        Math.min(latest.historyIndex, latest.historyStack.length - 1)
      ),
    };
    setTabs((prev) => [...prev, restored]);
    setActiveTabId(restored.id);
    showToast(`Reopened ${latest.title}`);
  }, [closedTabs, showToast]);

  const handleBack = useCallback(() => {
    if (!activeTab) return;
    // On native Android, rely strictly on Chromium WebView's real step-by-step history stack —
    // never pop a custom JS historyStack or call loadUrl(previousUrl).
    if (hasNativeOrvixWebView() && activeTab.url && !isInternalBrowserUrl(activeTab.url)) {
      void nativeWebViewGoBack(activeTab.id).then((handled) => {
        if (handled) return;
        if (tabs.length > 1 && !activeTab.isPinned) {
          handleCloseTab(activeTab.id);
          showToast('Closed tab on back');
        }
      });
      return;
    }

    if (activeTab.historyIndex > 0) {
      const nextIndex = activeTab.historyIndex - 1;
      const nextUrl = activeTab.historyStack[nextIndex] || '';
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTab.id
            ? {
                ...t,
                historyIndex: nextIndex,
                url: nextUrl,
                title: nextUrl ? deriveTitleFromUrl(nextUrl) : 'New tab',
                forceIframe: false,
                reloadKey: t.reloadKey + 1,
              }
            : t
        )
      );
    } else if (settings.closeTabOnBack && tabs.length > 1) {
      handleCloseTab(activeTab.id);
      showToast('Closed tab on back');
    }
  }, [activeTab, settings.closeTabOnBack, tabs.length, handleCloseTab, showToast]);

  const handleForward = useCallback(() => {
    if (!activeTab) return;
    if (hasNativeOrvixWebView() && activeTab.url && !isInternalBrowserUrl(activeTab.url)) {
      void nativeWebViewGoForward(activeTab.id);
      return;
    }

    if (activeTab.historyIndex < activeTab.historyStack.length - 1) {
      const nextIndex = activeTab.historyIndex + 1;
      const nextUrl = activeTab.historyStack[nextIndex] || '';
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTab.id
            ? {
                ...t,
                historyIndex: nextIndex,
                url: nextUrl,
                title: nextUrl ? deriveTitleFromUrl(nextUrl) : 'New tab',
                forceIframe: false,
                reloadKey: t.reloadKey + 1,
              }
            : t
        )
      );
    }
  }, [activeTab]);

  const handleHome = useCallback(() => {
    if (!activeTab || activeTab.url === '') return;
    setTabs((prev) =>
      prev.map((t) => {
        if (t.id !== activeTab.id) return t;
        const nextStack = [...t.historyStack.slice(0, t.historyIndex + 1), ''];
        return {
          ...t,
          url: '',
          title: 'New tab',
          historyStack: nextStack,
          historyIndex: nextStack.length - 1,
          isLoading: false,
          forceIframe: false,
          pageBlockedCount: 0,
        };
      })
    );
  }, [activeTab]);

  const isDownloadsOpen =
    downloadsOverlayOpen || Boolean(activeTab && isDownloadsInternalUrl(activeTab.url));

  const handleCloseDownloadsOverlay = useCallback(() => {
    setDownloadsOverlayOpen(false);
    if (activeTab && isDownloadsInternalUrl(activeTab.url)) {
      if (tabs.length > 1 && !activeTab.isPinned) {
        handleCloseTab(activeTab.id);
      } else {
        handleHome();
      }
    }
  }, [activeTab, tabs.length, handleCloseTab, handleHome]);

  const hasOverlayOpen = Boolean(
    activeSheet ||
      isDownloadsOpen ||
      detectedMediaOpen ||
      contextMenu ||
      previewImage ||
      addToHomeOpen ||
      pinModal ||
      addressBarOverlayOpen
  );

  const isWebViewportActive = Boolean(
    activeTab && activeTab.url !== '' && !isDownloadsInternalUrl(activeTab.url)
  );
  const isTopBarCollapsed =
    scrollBarHidden && isWebViewportActive && !hasOverlayOpen && !addressBarOverlayOpen;

  // Measure the top bar (TabStrip + AddressBar) height so it collapses pixel-for-pixel cleanly
  useEffect(() => {
    const el = topBarRef.current;
    if (!el) return;
    const measure = () => {
      const h = el.offsetHeight;
      if (h > 40) {
        setTopBarHeight(h);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Reveal top bar immediately when switching tabs, returning Home, reloading, or opening address bar
  useEffect(() => {
    setScrollBarHidden(false);
  }, [activeTab?.id, activeTab?.reloadKey, isWebViewportActive, addressBarOverlayOpen]);

  // Inform Android MainActivity's OnBackPressedCallback whenever any overlay/modal is open
  // so hardware/gesture Back closes the overlay without navigating the underlying WebView.
  useEffect(() => {
    void syncNativeOverlayState(hasOverlayOpen);
  }, [hasOverlayOpen]);

  // Android Hardware / Gesture Back Button Listener
  // Checks and closes any open Image Viewer, Context Menu, Detected Media dialog,
  // Downloads 3-dot dropdown/settings, Downloads overlay, Browser Menu/Sheets, or Address Bar focus first.
  useEffect(() => {
    const unregister = registerHardwareBackButton(() => {
      if (previewImage) {
        setPreviewImage(null);
        return;
      }
      if (contextMenu) {
        setContextMenu(null);
        return;
      }
      if (detectedMediaOpen) {
        if (detectedMediaBackRef.current?.()) {
          return;
        }
        setDetectedMediaOpen(false);
        return;
      }
      if (pinModal) {
        setPinModal(null);
        return;
      }
      if (addToHomeOpen) {
        setAddToHomeOpen(false);
        return;
      }
      if (isDownloadsOpen) {
        if (downloadsBackRef.current?.()) {
          return;
        }
        handleCloseDownloadsOverlay();
        return;
      }
      if (activeSheet) {
        setActiveSheet(null);
        return;
      }
      if (addressBarOverlayOpen) {
        setAddressBarDismissSignal((n) => n + 1);
        setAddressBarOverlayOpen(false);
        return;
      }

      if (hasNativeOrvixWebView()) {
        // Self-heal native overlay flag if an overlay just closed before this tick
        void syncNativeOverlayState(false);
        if (activeTab?.url && !isInternalBrowserUrl(activeTab.url)) {
          void nativeWebViewGoBack(activeTab.id).then((handled) => {
            if (handled) return;
            if (tabs.length > 1 && !activeTab.isPinned) {
              handleCloseTab(activeTab.id);
              return;
            }
            const now = Date.now();
            if (now - exitConfirmTimestampRef.current < 2000) {
              wipeAllIncognitoSessions();
              void exitNativeApp();
            } else {
              exitConfirmTimestampRef.current = now;
              showToast('Press Back again to exit Orvix Browser');
            }
          });
          return;
        }
        if (tabs.length > 1 && activeTab && !activeTab.isPinned) {
          handleCloseTab(activeTab.id);
          return;
        }
        const now = Date.now();
        if (now - exitConfirmTimestampRef.current < 2000) {
          wipeAllIncognitoSessions();
          void exitNativeApp();
        } else {
          exitConfirmTimestampRef.current = now;
          showToast('Press Back again to exit Orvix Browser');
        }
        return;
      }

      if (activeTab && activeTab.historyIndex > 0) {
        handleBack();
        return;
      }
      if (
        settings.closeTabOnBack &&
        tabs.length > 1 &&
        activeTab &&
        !activeTab.isPinned
      ) {
        handleCloseTab(activeTab.id);
        return;
      }
      // On root New Tab screen: wipe Incognito & double-back to exit Android app
      const now = Date.now();
      if (now - exitConfirmTimestampRef.current < 2000) {
        wipeAllIncognitoSessions();
        void exitNativeApp();
      } else {
        exitConfirmTimestampRef.current = now;
        showToast('Press Back again to exit Orvix Browser');
      }
    });

    return unregister;
  }, [
    previewImage,
    contextMenu,
    detectedMediaOpen,
    pinModal,
    addToHomeOpen,
    isDownloadsOpen,
    handleCloseDownloadsOverlay,
    activeSheet,
    addressBarOverlayOpen,
    activeTab,
    settings.closeTabOnBack,
    tabs.length,
    handleBack,
    handleCloseTab,
    wipeAllIncognitoSessions,
    showToast,
  ]);

  const handleNewTab = useCallback(
    (incognito: boolean) => {
      const openTab = () => {
        const nextTab = createTab(incognito);
        setTabs((prev) => [...prev, nextTab]);
        setActiveTabId(nextTab.id);
        if (incognito) {
          showToast('Incognito tab opened');
        }
      };

      if (incognito && !effectiveIncognito) {
        requirePinIfLocked(
          'Unlock Incognito Mode',
          'Enter your 4-digit PIN to open an Incognito tab.',
          openTab
        );
        return;
      }

      openTab();
    },
    [effectiveIncognito, requirePinIfLocked, showToast]
  );

  const handleToggleIncognito = useCallback(() => {
    if (effectiveIncognito) {
      const closedIncognitoIds = tabs
        .filter((t) => t.isIncognito)
        .map((t) => t.id);

      setHomeIncognitoMode(false);
      setTabs((prev) => {
        const remainingRegular = prev.filter((t) => !t.isIncognito);
        if (remainingRegular.length > 0) {
          const mostRecentRegular = remainingRegular.reduce((best, cur) =>
            (cur.lastActiveAt ?? cur.lastVisitedAt) >
            (best.lastActiveAt ?? best.lastVisitedAt)
              ? cur
              : best
          );
          setActiveTabId(mostRecentRegular.id);
          return remainingRegular;
        }
        setActiveTabId('');
        return [];
      });

      if (closedIncognitoIds.length > 0) {
        setDetectedMediaByTab((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const id of closedIncognitoIds) {
            if (id in next) {
              delete next[id];
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      }

      void closeAllNativeIncognitoTabs();
      void clearBrowserCookiesAndCache({ cookies: true, cache: true });
      showToast('Exited Incognito & closed private tabs');
      setActiveSheet(null);
    } else {
      const enterIncognito = () => {
        const existingIncognito = tabs.find((t) => t.isIncognito);
        if (existingIncognito) {
          setActiveTabId(existingIncognito.id);
        } else if (tabs.length === 0) {
          setHomeIncognitoMode(true);
        } else {
          const fresh = createTab(true);
          setTabs((prev) => [...prev, fresh]);
          setActiveTabId(fresh.id);
        }
        showToast('Incognito mode enabled');
      };

      setActiveSheet(null);
      requirePinIfLocked(
        'Unlock Incognito Mode',
        'Enter your 4-digit PIN to access Incognito tabs.',
        enterIncognito
      );
    }
  }, [effectiveIncognito, tabs, requirePinIfLocked, showToast]);

  const handleTogglePinTab = useCallback(
    (id: string) => {
      const target = tabs.find((t) => t.id === id);
      setTabs((prev) =>
        prev.map((t) => (t.id === id ? { ...t, isPinned: !t.isPinned } : t))
      );
      if (target) {
        showToast(target.isPinned ? 'Tab unpinned' : 'Tab pinned to left');
      }
    },
    [tabs, showToast]
  );

  const handleReorderTabs = useCallback((sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    setTabs((prev) => {
      const fromIdx = prev.findIndex((t) => t.id === sourceId);
      const toIdx = prev.findIndex((t) => t.id === targetId);
      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return prev;
      if (Boolean(prev[fromIdx].isPinned) !== Boolean(prev[toIdx].isPinned)) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  const handleOpenDownloadsTab = useCallback(() => {
    setActiveSheet(null);
    setDownloadsOverlayOpen(true);
  }, []);

  const handleOpenSheet = useCallback(
    (sheet: ActiveSheet) => {
      if (sheet === 'bookmarks') {
        setActiveSheet(null);
        requirePinIfLocked(
          'Unlock Bookmarks',
          'Enter your 4-digit PIN to view saved Bookmarks.',
          () => setActiveSheet('bookmarks')
        );
        return;
      }
      setActiveSheet(sheet);
    },
    [requirePinIfLocked]
  );

  const handleCloseAllTabs = useCallback(
    (incognitoOnly: boolean) => {
      setTabs((prev) => {
        const remaining = prev.filter((t) => t.isIncognito !== incognitoOnly);
        if (remaining.length === 0) {
          setActiveTabId('');
          setHomeIncognitoMode(false);
          return [];
        }
        if (!remaining.some((t) => t.id === activeTabId)) {
          setActiveTabId(remaining[0].id);
        }
        return remaining;
      });
      if (incognitoOnly) {
        setHomeIncognitoMode(false);
        void closeAllNativeIncognitoTabs();
        void clearBrowserCookiesAndCache({ cookies: true, cache: true });
        showToast('Closed incognito tabs & wiped session');
      } else {
        tabs
          .filter((t) => !t.isIncognito)
          .forEach((t) => void closeNativeWebViewTab(t.id));
        showToast('Closed all regular tabs');
      }
    },
    [activeTabId, tabs, showToast]
  );

  const handleRefreshOrStop = useCallback(() => {
    if (!activeTab || !activeTab.url) return;
    if (hasNativeOrvixWebView() && !isInternalBrowserUrl(activeTab.url)) {
      if (activeTab.isLoading) {
        void nativeWebViewStop(activeTab.id);
        setTabs((prev) =>
          prev.map((t) => (t.id === activeTab.id ? { ...t, isLoading: false } : t))
        );
      } else {
        setTabs((prev) =>
          prev.map((t) =>
            t.id === activeTab.id
              ? { ...t, isLoading: true, pageBlockedCount: 0 }
              : t
          )
        );
        void nativeWebViewReload(activeTab.id);
      }
      return;
    }

    setTabs((prev) =>
      prev.map((t) => {
        if (t.id !== activeTab.id) return t;
        if (t.isLoading) {
          return { ...t, isLoading: false };
        }
        return {
          ...t,
          isLoading: true,
          reloadKey: t.reloadKey + 1,
          pageBlockedCount: 0,
        };
      })
    );
  }, [activeTab]);

  const isCurrentBookmarked = useMemo(() => {
    if (!activeTab?.url) return false;
    return bookmarks.some((b) => b.url === activeTab.url);
  }, [bookmarks, activeTab?.url]);

  const handleToggleBookmark = useCallback(() => {
    if (!activeTab?.url) return;
    const existing = bookmarks.find((b) => b.url === activeTab.url);
    if (existing) {
      setBookmarks((prev) => prev.filter((b) => b.id !== existing.id));
      showToast('Bookmark removed');
    } else {
      const domain = extractDomain(activeTab.url);
      const favicon = /^https?:\/\//i.test(activeTab.url)
        ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`
        : undefined;
      const next: BookmarkItem = {
        id: `bm-${Date.now()}`,
        title: activeTab.title || deriveTitleFromUrl(activeTab.url),
        url: activeTab.url,
        favicon,
        createdAt: Date.now(),
      };
      setBookmarks((prev) => [next, ...prev]);
      showToast('Bookmarked');
    }
  }, [activeTab, bookmarks, showToast]);

  const handleCopyText = useCallback(
    (text: string, label: string) => {
      if (!text) return;
      const validUrl = extractValidClipboardUrl(text);
      if (validUrl) {
        dismissedClipboardUrlRef.current = null;
        setClipboardUrl(validUrl);
      }
      void copyTextNative(text).then(() => {
        showToast(label);
      });
    },
    [showToast]
  );

  const handleCopyImage = useCallback(
    (imageUrl: string, referer?: string) => {
      if (!imageUrl) return;

      // On native Android, download & decode the actual image Bitmap and place a FileProvider
      // content:// image URI onto ClipboardManager via ClipData.newUri (never the URL text).
      if (hasNativeOrvixWebView()) {
        const effectiveReferer =
          referer ||
          (activeTab?.url && /^https?:\/\//i.test(activeTab.url)
            ? activeTab.url
            : undefined);
        void copyImageNative(imageUrl, effectiveReferer).then((copied) => {
          showToast(copied ? 'Image copied' : 'Unable to copy image');
        });
        return;
      }

      const copyFallback = () => {
        void copyTextNative(imageUrl).then(() => {
          showToast('Image copied');
        });
      };

      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard?.write &&
        typeof ClipboardItem !== 'undefined'
      ) {
        void fetch(imageUrl)
          .then((res) => (res.ok ? res.blob() : Promise.reject()))
          .then((blob) => {
            if (!blob.type.startsWith('image/')) {
              return Promise.reject();
            }
            return navigator.clipboard.write([
              new ClipboardItem({ [blob.type]: blob }),
            ]);
          })
          .then(() => {
            showToast('Image copied');
          })
          .catch(copyFallback);
        return;
      }

      copyFallback();
    },
    [activeTab?.url, showToast]
  );

  const handleShareDraggedImage = useCallback(
    (imageUrl: string, referer?: string, title?: string) => {
      if (!imageUrl) return;
      if (hasNativeOrvixWebView()) {
        void shareImageNative(imageUrl, referer, title).then((shared) => {
          if (!shared) {
            void shareUrlNative(imageUrl, title || 'Shared Image');
          }
        });
        return;
      }
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        void fetch(imageUrl)
          .then((res) => (res.ok ? res.blob() : Promise.reject()))
          .then((blob) => {
            if (!blob.type.startsWith('image/')) return Promise.reject();
            const ext = blob.type.split('/')[1]?.split(';')[0] || 'png';
            const file = new File([blob], `orvix-image.${ext}`, { type: blob.type });
            if (navigator.canShare && !navigator.canShare({ files: [file] })) {
              return Promise.reject();
            }
            return navigator.share({
              files: [file],
              title: title || 'Shared Image',
            });
          })
          .then(() => {
            showToast('Shared');
          })
          .catch(() => {
            void shareUrlNative(imageUrl, title || 'Shared Image').then((result) => {
              if (result === 'copied') showToast('Link copied');
              else if (result === 'shared') showToast('Shared');
            });
          });
        return;
      }
      void shareUrlNative(imageUrl, title || 'Shared Image').then((result) => {
        if (result === 'copied') showToast('Link copied');
        else if (result === 'shared') showToast('Shared');
      });
    },
    [showToast]
  );

  const handlePreviewImageDragStart = useCallback((session: ImageDragSession) => {
    imageDragSessionRef.current = session;
    imageDragHoveredRef.current = null;
    setImageDragSession(session);
    setImageDragHoveredAction(null);
  }, []);

  const handlePreviewImageDragMove = useCallback((clientX: number, clientY: number) => {
    const prev = imageDragSessionRef.current;
    if (!prev) return;
    const next: ImageDragSession = { ...prev, clientX, clientY };
    imageDragSessionRef.current = next;
    setImageDragSession(next);
    const hit = computeImageDragHitAction(clientX, clientY, imageDragZoneRefs.current);
    if (hit !== imageDragHoveredRef.current) {
      imageDragHoveredRef.current = hit;
      setImageDragHoveredAction(hit);
    }
  }, []);

  const executeImageDragAction = useCallback(
    (action: ImageDragAction, imageUrl: string, pageUrl?: string, title?: string) => {
      if (!imageUrl) return;
      if (action === 'copy') {
        handleCopyImage(imageUrl, pageUrl);
      } else if (action === 'download') {
        startFileDownload(imageUrl, false, { referer: pageUrl });
      } else if (action === 'share') {
        handleShareDraggedImage(imageUrl, pageUrl, title);
      }
    },
    [handleCopyImage, handleShareDraggedImage, startFileDownload]
  );

  const handlePreviewImageDragEnd = useCallback(
    (commit: boolean) => {
      const session = imageDragSessionRef.current;
      const action = commit ? imageDragHoveredRef.current : null;
      imageDragSessionRef.current = null;
      imageDragHoveredRef.current = null;
      setImageDragSession(null);
      setImageDragHoveredAction(null);
      if (!session || !action) return;
      executeImageDragAction(action, session.imageUrl, session.pageUrl, session.title);
    },
    [executeImageDragAction]
  );

  useEffect(() => {
    if (!imageDragSession && typeof document !== 'undefined') {
      document.documentElement.classList.remove('orvix-image-drag-active');
    }
  }, [imageDragSession]);

  useEffect(() => {
    return registerNativeImageDragEvents({
      onImageDragStart: ({ imageUrl, title, pageUrl, x, y }) => {
        if (typeof document !== 'undefined') {
          document.documentElement.classList.add('orvix-image-drag-active');
        }
        const session: ImageDragSession = {
          imageUrl,
          title,
          pageUrl:
            pageUrl ||
            tabsRef.current.find((t) => t.id === activeTabIdRef.current)?.url,
          clientX: x,
          clientY: y,
        };
        imageDragSessionRef.current = session;
        imageDragHoveredRef.current = null;
        setImageDragSession(session);
        setImageDragHoveredAction(null);
      },
      onImageDragMove: (x, y) => {
        handlePreviewImageDragMove(x, y);
      },
      onImageDragEnd: (x, y, imageUrl, commit = true) => {
        const session = imageDragSessionRef.current;
        const resolvedUrl = imageUrl || session?.imageUrl || '';
        const action = commit
          ? computeImageDragHitAction(x, y, imageDragZoneRefs.current) ??
            imageDragHoveredRef.current
          : null;
        imageDragSessionRef.current = null;
        imageDragHoveredRef.current = null;
        setImageDragSession(null);
        setImageDragHoveredAction(null);
        if (typeof document !== 'undefined') {
          document.documentElement.classList.remove('orvix-image-drag-active');
        }
        if (!action || !resolvedUrl) return;
        const fallbackPageUrl =
          session?.pageUrl ||
          tabsRef.current.find((t) => t.id === activeTabIdRef.current)?.url;
        executeImageDragAction(action, resolvedUrl, fallbackPageUrl, session?.title);
      },
    });
  }, [executeImageDragAction, handlePreviewImageDragMove]);

  const handleOpenDownload = useCallback(
    async (item: DownloadItem) => {
      const ext = item.extension.toLowerCase();
      if (hasNativeOrvixWebView() && item.localUri) {
        const file = await readNativeDownloadedFileForViewer({
          localUri: item.localUri,
          filename: item.filename,
          mimeType: item.mimeType,
        });
        if (file?.dataUrl) {
          setFileViewerSource({ name: item.filename, extension: ext, mimeType: file.mimeType || item.mimeType, dataUrl: file.dataUrl, size: file.size || item.totalBytes, isApk: ext === 'apk' });
          return;
        }
        if (ext === 'apk') {
          const opened = await openNativeDownloadedFile({ localUri: item.localUri, filename: item.filename, mimeType: item.mimeType || 'application/vnd.android.package-archive' });
          if (!opened) showToast('Unable to start APK installer');
          return;
        }
        showToast('File could not be previewed. Trying Android Open With.');
        void openNativeDownloadedFile({ localUri: item.localUri, filename: item.filename, mimeType: item.mimeType });
        return;
      }
      if (/^https?:\/\//i.test(item.url)) {
        setFileViewerSource({ name: item.filename, extension: ext, mimeType: item.mimeType, url: item.url, size: item.totalBytes, isApk: ext === 'apk' });
      } else {
        showToast('This download is not available for preview');
      }
    },
    [showToast]
  );

  const handleSelectLocalFile = useCallback((file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      setFileViewerSource({ name: file.name, extension: ext, mimeType: file.type || undefined, dataUrl, size: file.size, isApk: ext === 'apk' });
    };
    reader.onerror = () => showToast('Unable to read selected file');
    reader.readAsDataURL(file);
  }, [showToast]);

  const handleFindInPageSearch = useCallback((query: string) => {
    void syncNativeFindInPage(query);
  }, []);

  const handleCopyUrl = useCallback(() => {
    if (!activeTab?.url) return;
    handleCopyText(activeTab.url, 'Link copied');
  }, [activeTab?.url, handleCopyText]);

  const handleShareCustomUrl = useCallback(
    (targetUrl: string, title: string) => {
      if (!targetUrl) return;
      void shareUrlNative(targetUrl, title || 'Orvix Browser').then((result) => {
        if (result === 'copied') {
          const validUrl = extractValidClipboardUrl(targetUrl);
          if (validUrl) {
            dismissedClipboardUrlRef.current = null;
            setClipboardUrl(validUrl);
          }
          showToast('Link copied');
        } else if (result === 'shared') {
          showToast('Shared');
        }
      });
    },
    [showToast]
  );

  const handleShareUrl = useCallback(() => {
    if (!activeTab?.url) return;
    handleShareCustomUrl(activeTab.url, activeTab.title || 'Orvix Browser');
  }, [activeTab, handleShareCustomUrl]);

  const pinSiteToShortcuts = useCallback(
    (rawTitle: string) => {
      if (!activeTab?.url || isInternalBrowserUrl(activeTab.url)) return false;
      const cleanTitle =
        rawTitle.trim() || activeTab.title || extractDomain(activeTab.url);
      const accents = [
        '#059669',
        '#2563EB',
        '#7C3AED',
        '#E11D48',
        '#D97706',
        '#0284C7',
      ];
      const accent =
        accents[
          Math.abs(
            cleanTitle.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
          ) % accents.length
        ];
      const shortCode = cleanTitle.replace(/[^a-zA-Z0-9]/g, '').slice(0, 2) || 'OR';
      setShortcuts((prev) => {
        const existingIndex = prev.findIndex((s) => s.url === activeTab.url);
        if (existingIndex >= 0) {
          return prev.map((s, idx) =>
            idx === existingIndex ? { ...s, title: cleanTitle } : s
          );
        }
        return [
          ...prev,
          {
            id: `shortcut-${Date.now()}`,
            title: cleanTitle,
            url: activeTab.url,
            accent,
            shortCode: shortCode.toUpperCase(),
          },
        ];
      });
      return true;
    },
    [activeTab?.url, activeTab?.title]
  );

  const handleAddToHomeScreen = useCallback(
    (customTitle: string) => {
      if (!activeTab?.url || isInternalBrowserUrl(activeTab.url)) {
        showToast('Open a website before adding a shortcut');
        return;
      }

      // Add to Home Screen is an Android launcher action only.
      // In-browser Speed Dial tiles are created by the separate Add to Shortcut action.
      let faviconUrl = '';
      try {
        const hostname = new URL(activeTab.url).hostname;
        faviconUrl = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=128`;
      } catch {
        // Native shortcut will use the Orvix app icon.
      }

      void pinNativeHomeScreenShortcut({
        title: customTitle.trim() || activeTab.title || 'Website',
        url: activeTab.url,
        faviconUrl,
      }).then((launcherPinned) => {
        if (launcherPinned) {
          showToast(`Launcher shortcut request sent for "${customTitle}"`);
        } else {
          showToast('Android launcher shortcut is not supported on this device');
        }
      });
    },
    [activeTab?.url, activeTab?.title, pinSiteToShortcuts, showToast]
  );

  const handleInstallPwa = useCallback(
    (customTitle: string) => {
      pinSiteToShortcuts(customTitle);
      if (deferredInstallPrompt) {
        void deferredInstallPrompt.prompt().then(() => {
          void deferredInstallPrompt.userChoice.then((choice) => {
            if (choice.outcome === 'accepted') {
              setDeferredInstallPrompt(null);
              showToast(`Installing ${customTitle}...`);
            }
          });
        });
      } else {
        showToast(`Added "${customTitle}" to Home screen`);
      }
    },
    [deferredInstallPrompt, pinSiteToShortcuts, showToast]
  );

  const handleTranslatePage = useCallback(
    (lang: TranslateLanguage = 'en') => {
      if (!activeTab?.url) return;
      const translated = getGoogleTranslateUrl(activeTab.url, lang);
      const label =
        TRANSLATE_LANGUAGES.find((l) => l.code === lang)?.label || 'English';
      navigateActiveTab(translated);
      showToast(`Translating to ${label}`);
    },
    [activeTab?.url, navigateActiveTab, showToast]
  );

  const handleSavePageOffline = useCallback(() => {
    if (!activeTab?.url) return;
    const title = activeTab.title || deriveTitleFromUrl(activeTab.url);
    void savePageOfflineSnapshot(activeTab.url, title).then((filename) => {
      const entry: DownloadItem = {
        id: `dl-offline-${Date.now()}`,
        filename,
        url: activeTab.url,
        extension: 'html',
        category: 'documents',
        timestamp: Date.now(),
        status: 'completed',
        progress: 100,
        totalBytes: 42 * 1024,
        downloadedBytes: 42 * 1024,
        speedBps: 0,
        threads: 1,
      };
      setDownloads((prev) => [entry, ...prev].slice(0, 150));
      showToast(`Saved offline: ${filename}`);
    });
  }, [activeTab, showToast]);

  const handleExportBookmarks = useCallback(() => {
    const payload = JSON.stringify(
      {
        app: 'Orvix Browser',
        exportedAt: new Date().toISOString(),
        bookmarks,
      },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const blobUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = 'orvix-bookmarks-backup.json';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
    showToast(`Exported ${bookmarks.length} bookmarks`);
  }, [bookmarks, showToast]);

  const handleImportBookmarks = useCallback(
    (incoming: BookmarkItem[]) => {
      let addedCount = 0;
      setBookmarks((prev) => {
        const existingUrls = new Set(prev.map((b) => b.url));
        const fresh = incoming.filter((item) => !existingUrls.has(item.url));
        addedCount = fresh.length;
        return [...fresh, ...prev];
      });
      showToast(
        addedCount > 0
          ? `Imported ${addedCount} bookmarks`
          : 'Imported bookmarks (already up to date)'
      );
    },
    [showToast]
  );

  const handleClearBrowsingData = useCallback(
    (options: { history: boolean; cache: boolean; cookies: boolean }) => {
      if (options.history) {
        setHistory([]);
      }
      if (options.cache || options.cookies) {
        void clearBrowserCookiesAndCache({
          cache: options.cache,
          cookies: options.cookies,
        });
      }
      const clearedParts = [
        options.history ? 'History' : null,
        options.cache ? 'Cache' : null,
        options.cookies ? 'Cookies' : null,
      ].filter(Boolean);
      showToast(`Cleared ${clearedParts.join(', ')}`);
    },
    [showToast]
  );

  const isCurrentSiteWhitelisted = useMemo(() => {
    if (!activeTab?.url || isInternalBrowserUrl(activeTab.url)) return false;
    return isDomainWhitelisted(activeTab.url, settings.whitelistedDomains);
  }, [activeTab?.url, settings.whitelistedDomains]);

  const handleToggleWhitelistCurrentSite = useCallback(() => {
    if (!activeTab?.url || isInternalBrowserUrl(activeTab.url)) return;
    const host = normalizeDomainToken(activeTab.url).replace(/^www\./, '');
    if (!host) return;
    const currentlyBlockingThisSite =
      settings.adBlockEnabled &&
      !isDomainWhitelisted(host, settings.whitelistedDomains);

    const nextAdBlockEnabled = currentlyBlockingThisSite
      ? settings.adBlockEnabled
      : true;
    const nextWhitelist = currentlyBlockingThisSite
      ? Array.from(new Set([host, ...settings.whitelistedDomains]))
      : settings.whitelistedDomains.filter((d) => {
          const clean = normalizeDomainToken(d).replace(/^www\./, '');
          return clean !== host && !host.endsWith(`.${clean}`);
        });

    updateSettings({
      adBlockEnabled: nextAdBlockEnabled,
      whitelistedDomains: nextWhitelist,
    });
    void syncNativeAdBlock(nextAdBlockEnabled, {
      blockPopups: settings.blockPopupsAndRedirects,
      antiFingerprint: settings.antiFingerprint,
      customBlockedDomains: settings.customBlockedDomains,
      whitelistedDomains: nextWhitelist,
    }).then(() => {
      if (hasNativeOrvixWebView()) {
        void nativeWebViewReload(activeTab.id);
      }
    });

    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, pageBlockedCount: 0, reloadKey: t.reloadKey + 1 }
          : t
      )
    );
    showToast(
      currentlyBlockingThisSite
        ? `Ads allowed on ${host} — reloading`
        : `Blocking ads on ${host} — reloading`
    );
  }, [
    activeTab?.id,
    activeTab?.url,
    settings.adBlockEnabled,
    settings.blockPopupsAndRedirects,
    settings.antiFingerprint,
    settings.customBlockedDomains,
    settings.whitelistedDomains,
    updateSettings,
    showToast,
  ]);

  const isNativeWebTab = Boolean(
    hasNativeOrvixWebView() && activeTab?.url && !isInternalBrowserUrl(activeTab.url)
  );
  const canGoBack = isNativeWebTab
    ? Boolean(activeTab?.nativeCanGoBack)
    : Boolean(activeTab && activeTab.historyIndex > 0);
  const canGoForward = isNativeWebTab
    ? Boolean(activeTab?.nativeCanGoForward)
    : Boolean(
        activeTab && activeTab.historyIndex < activeTab.historyStack.length - 1
      );

  const activeDetectedMedia = useMemo(() => {
    if (!activeTab) return [];
    return detectedMediaByTab[activeTab.id] || [];
  }, [activeTab, detectedMediaByTab]);

  const handleOpenDetectedMedia = useCallback(() => {
    setActiveSheet(null);
    setDetectedMediaOpen(true);
  }, []);

  const handleDownloadDetectedMediaItem = useCallback(
    (item: DetectedMediaItem) => {
      const lowerMime = (item.mimeType || '').toLowerCase();
      const ext =
        item.format === 'M3U8' || lowerMime.includes('mpegurl')
          ? 'm3u8'
          : item.format === 'M4A' || lowerMime.includes('mp4a') || lowerMime.includes('m4a')
            ? 'm4a'
            : item.format === 'MP3' || lowerMime.includes('audio/mpeg')
              ? 'mp3'
              : item.format === 'AAC' || lowerMime.includes('audio/aac')
                ? 'aac'
                : item.format === 'WEBM' || lowerMime.includes('webm')
                  ? 'webm'
                  : item.format === 'OGG' || lowerMime.includes('ogg') || lowerMime.includes('opus')
                    ? 'ogg'
                    : item.format === 'MKV' || lowerMime.includes('matroska')
                      ? 'mkv'
                      : item.mediaType === 'audio'
                        ? 'm4a'
                        : 'mp4';

      let resolvedFilename = item.filename?.trim() || '';
      if (!resolvedFilename) {
        const cleanBase = (item.title || 'orvix_media')
          .replace(/[\\/:*?"<>|]+/g, '_')
          .replace(/\s+/g, '_')
          .slice(0, 64);
        const qualityPart = item.quality
          ? `_${item.quality.replace(/\s+/g, '_')}`
          : '';
        resolvedFilename = `${cleanBase}${qualityPart}.${ext}`;
      } else if (!/\.[a-z0-9]{2,5}$/i.test(resolvedFilename)) {
        resolvedFilename = `${resolvedFilename}.${ext}`;
      }

      // Open the same download confirmation dialog used by normal webpage downloads.
      // Do not enqueue immediately: the user must be able to review/edit the filename first.
      setPendingDownloadPrompt({
        id: item.id || `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        url: item.url,
        filename: resolvedFilename,
        contentLength: item.sizeBytes || 0,
        referer: item.referer || item.pageUrl || activeTab?.url,
        mimeType: item.mimeType,
        userAgent: item.userAgent,
        cookies: item.cookies,
      });
    },
    [activeTab?.url, startFileDownload]
  );

  const handleDownloadMultipleMedia = useCallback(
    (itemsToDownload: DetectedMediaItem[]) => {
      if (itemsToDownload.length === 0) return;
      itemsToDownload.forEach((item) => handleDownloadDetectedMediaItem(item));
      if (itemsToDownload.length > 1) {
        showToast(`Downloading ${itemsToDownload.length} files`);
      }
    },
    [handleDownloadDetectedMediaItem, showToast]
  );

  const handleRemoveDetectedMedia = useCallback(
    (item: DetectedMediaItem) => {
      const targetTabId = item.tabId || activeTab?.id;
      if (!targetTabId) return;
      setDetectedMediaByTab((prev) => {
        const current = prev[targetTabId];
        if (!current) return prev;
        const filtered = current.filter(
          (entry) => entry.id !== item.id && entry.url !== item.url
        );
        return { ...prev, [targetTabId]: filtered };
      });
      void removeNativeDetectedMedia(targetTabId, item.url);
      showToast('Removed link');
    },
    [activeTab?.id, showToast]
  );

  const handleClearDetectedMedia = useCallback(() => {
    if (!activeTab) return;
    setDetectedMediaByTab((prev) => {
      if (!(activeTab.id in prev)) return prev;
      const next = { ...prev };
      delete next[activeTab.id];
      return next;
    });
    void clearNativeDetectedMedia(activeTab.id);
    showToast('Cleared detected media');
  }, [activeTab, showToast]);

  const handleResetDetectedMedia = useCallback(() => {
    showToast('Filters reset');
  }, [showToast]);

  return (
    <div
      className={`orvix-native-viewport-surface h-dvh w-full flex flex-col overflow-hidden transition-colors duration-200 ${
        effectiveIncognito
          ? 'bg-[#140E24] text-violet-50'
          : 'bg-[#F8FAFC] dark:bg-[#121516] text-slate-900 dark:text-[#E8EAED]'
      }`}
    >
      {/* Chrome-style Smooth Scroll-to-Hide & Scroll-to-Show Top Chrome (TabStrip + AddressBar) */}
      <div
        ref={topBarRef}
        aria-hidden={isTopBarCollapsed}
        style={{
          marginTop: isTopBarCollapsed ? `-${topBarHeight}px` : '0px',
        }}
        className={`relative z-40 isolate shrink-0 transition-[margin-top,opacity] duration-200 ease-out will-change-[margin-top] ${
          isTopBarCollapsed ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        {/* Row 1: Pitch-Black Chrome/Kiwi Top Tab Strip */}
        {tabs.length > 0 && <TabStrip
          tabs={tabs}
          activeTabId={activeTab?.id ?? ''}
          isIncognito={effectiveIncognito}
          onSelectTab={handleSelectTab}
          onCloseTab={handleCloseTab}
          onTogglePinTab={handleTogglePinTab}
          onReorderTabs={handleReorderTabs}
          onNewTab={() => handleNewTab(effectiveIncognito)}
        />}

        {/* Row 2: Clean Minimal Wide-Pill Toolbar */}
        <AddressBar
          url={activeTab?.url ?? ''}
          pageTitle={activeTab?.title ?? 'New tab'}
          isLoading={Boolean(activeTab?.isLoading)}
          isIncognito={effectiveIncognito}
          isBookmarked={isCurrentBookmarked}
          searchEngineId={settings.searchEngine}
          bookmarks={bookmarks}
          history={history}
          shortcuts={shortcuts}
          clipboardUrl={clipboardUrl}
          detectedMediaCount={activeDetectedMedia.length}
          onOpenDetectedMedia={handleOpenDetectedMedia}
          onNavigate={navigateActiveTab}
          onSelectSearchEngine={(engine: SearchEngineId) =>
            updateSettings({ searchEngine: engine })
          }
          onToggleBookmark={handleToggleBookmark}
          onShareUrl={handleShareUrl}
          onCopyUrl={handleCopyUrl}
          onFocusAddressBar={() => void checkClipboardForUrl()}
          onOpenClipboardUrl={(copied) => {
            dismissedClipboardUrlRef.current = copied;
            setClipboardUrl(null);
            navigateActiveTab(copied);
          }}
          onDismissClipboardUrl={() => {
            dismissedClipboardUrlRef.current = clipboardUrl;
            setClipboardUrl(null);
          }}
          onVoiceStatus={showToast}
          onHome={handleHome}
          onRefreshOrStop={handleRefreshOrStop}
          onOpenMenu={() => setActiveSheet('menu')}
          onOverlayChange={setAddressBarOverlayOpen}
          dismissSignal={addressBarDismissSignal}
        />
      </div>

      {/* Full-Height Primary Viewport: Clean #121212 Home Screen Canvas OR Embedded Web Page */}
      {!activeTab ||
      activeTab.url === '' ||
      isDownloadsInternalUrl(activeTab.url) ? (
        <HomePage
          isIncognito={effectiveIncognito}
          showSpeedDial={settings.showSpeedDialOnNewTab}
          shortcuts={shortcuts}
          searchEngineId={settings.searchEngine}
          bookmarks={bookmarks}
          history={history}
          onNavigate={navigateActiveTab}
          onOpenAddShortcut={() => setActiveSheet('add-shortcut')}
          onToggleIncognito={handleToggleIncognito}
          onTriggerVoiceSearch={() => {
            const voiceBtn = document.querySelector<HTMLButtonElement>(
              'header button[title="Voice search"]'
            );
            voiceBtn?.click();
          }}
        />
      ) : (
        <WebViewport
          tabId={activeTab.id}
          url={activeTab.url}
          reloadKey={activeTab.reloadKey}
          isIncognito={activeTab.isIncognito}
          overlayHidden={hasOverlayOpen}
          desktopSite={activeTab.desktopSite ?? settings.desktopSite}
          userAgent={settings.userAgent}
          customUserAgent={settings.customUserAgent}
          customReferer={settings.customReferer}
          adBlockEnabled={settings.adBlockEnabled}
          whitelistedDomains={settings.whitelistedDomains}
          blockPopupsAndRedirects={settings.blockPopupsAndRedirects}
          antiFingerprint={settings.antiFingerprint}
          forceDarkMode={settings.forceDarkMode}
          forceIframe={Boolean(activeTab.forceIframe)}
          swipeGestures={settings.swipeGestures}
          pageZoom={settings.pageZoom}
          canGoBack={canGoBack}
          canGoForward={canGoForward}
          canCloseOnBack={settings.closeTabOnBack && tabs.length > 1}
          onLoadStart={() =>
            setTabs((prev) =>
              prev.map((t) => (t.id === activeTab.id ? { ...t, isLoading: true } : t))
            )
          }
          onLoadEnd={() => {
            setTabs((prev) =>
              prev.map((t) => (t.id === activeTab.id ? { ...t, isLoading: false } : t))
            );
          }}
          onForceIframe={() =>
            setTabs((prev) =>
              prev.map((t) =>
                t.id === activeTab.id
                  ? { ...t, forceIframe: true, reloadKey: t.reloadKey + 1 }
                  : t
              )
            )
          }
          onNavigate={navigateActiveTab}
          onCopyUrl={handleCopyUrl}
          onBack={handleBack}
          onForward={handleForward}
          onRefresh={() => {
            handleRefreshOrStop();
            showToast('Refreshing page...');
          }}
          onContextMenuRequest={(payload) => setContextMenu(payload)}
          onScrollBarVisibilityChange={setScrollBarHidden}
          onImageDragStart={handlePreviewImageDragStart}
          onImageDragMove={handlePreviewImageDragMove}
          onImageDragEnd={handlePreviewImageDragEnd}
        />
      )}

      {/* Overlays, Sheets & Modals */}
      <AnimatePresence>
        {activeSheet === 'tabs' && (
          <TabSwitcher
            tabs={tabs}
            activeTabId={activeTab?.id ?? ''}
            onSelectTab={handleSelectTab}
            onCloseTab={handleCloseTab}
            onTogglePinTab={handleTogglePinTab}
            onNewTab={handleNewTab}
            onCloseAll={handleCloseAllTabs}
            onClose={() => setActiveSheet(null)}
          />
        )}

        {activeSheet === 'menu' && (
          <BrowserMenu
            currentUrl={activeTab?.url ?? ''}
            isIncognito={effectiveIncognito}
            isPinned={Boolean(activeTab?.isPinned)}
            canGoBack={canGoBack}
            canGoForward={canGoForward}
            tabCount={tabs.length}
            closedTabCount={closedTabs.length}
            settings={settings}
            bookmarkCount={bookmarks.length}
            downloadCount={downloads.length}
            detectedMediaCount={activeDetectedMedia.length}
            historyCount={history.length}
            pageBlockedCount={activeTab?.pageBlockedCount ?? 0}
            isCurrentSiteWhitelisted={isCurrentSiteWhitelisted}
            canInstallPwa={Boolean(deferredInstallPrompt)}
            desktopSiteChecked={activeTab?.desktopSite ?? settings.desktopSite}
            onClose={() => setActiveSheet(null)}
            onBack={handleBack}
            onForward={handleForward}
            onTogglePinActiveTab={() => {
              if (activeTab) {
                handleTogglePinTab(activeTab.id);
              }
            }}
            onReopenClosedTab={handleReopenClosedTab}
            onNewTab={handleNewTab}
            onOpenAddToHomeScreen={() => setAddToHomeOpen(true)}
            onAddShortcut={() => {
              const added = pinSiteToShortcuts(activeTab?.title ?? '');
              if (added) {
                showToast('Added to Orvix Home shortcuts');
              } else {
                showToast('Open a website before adding a shortcut');
              }
            }}
            onFindInPage={() => setFindInPageOpen(true)}
            onToggleDesktopSite={handleToggleDesktopSite}
            onToggleAdBlock={() => {
              const next = !settings.adBlockEnabled;
              updateSettings({ adBlockEnabled: next });
              showToast(next ? 'AdBlocker enabled' : 'AdBlocker paused');
            }}
            onToggleWhitelistCurrentSite={handleToggleWhitelistCurrentSite}
            onToggleTheme={() =>
              updateSettings({
                theme: settings.theme === 'dark' ? 'light' : 'dark',
              })
            }
            onOpenDownloadsTab={handleOpenDownloadsTab}
            onOpenDetectedMedia={handleOpenDetectedMedia}
            onOpenSheet={handleOpenSheet}
            onTranslatePage={handleTranslatePage}
          />
        )}

        {activeSheet === 'bookmarks' && (
          <BookmarksSheet
            bookmarks={bookmarks}
            shortcuts={shortcuts}
            currentUrl={activeTab?.url ?? ''}
            currentTitle={activeTab?.title ?? ''}
            isCurrentBookmarked={isCurrentBookmarked}
            onOpenUrl={openUrlInTab}
            onEditBookmark={(id, title, url) => {
              setBookmarks((prev) =>
                prev.map((b) => (b.id === id ? { ...b, title, url } : b))
              );
              showToast('Bookmark updated');
            }}
            onDeleteBookmark={(id) => {
              setBookmarks((prev) => prev.filter((b) => b.id !== id));
              showToast('Bookmark deleted');
            }}
            onBookmarkCurrent={handleToggleBookmark}
            onExportBookmarks={handleExportBookmarks}
            onImportBookmarks={handleImportBookmarks}
            onOpenAddShortcut={() => setActiveSheet('add-shortcut')}
            onRemoveShortcut={(id) => {
              setShortcuts((prev) => prev.filter((s) => s.id !== id));
              showToast('Shortcut removed');
            }}
            onClose={() => setActiveSheet(null)}
          />
        )}

        {activeSheet === 'history' && (
          <HistorySheet
            history={history}
            onOpenUrl={(url) => openUrlInTab(url, false)}
            onDeleteItem={(id) =>
              setHistory((prev) => prev.filter((h) => h.id !== id))
            }
            onClearBrowsingData={handleClearBrowsingData}
            onClose={() => setActiveSheet(null)}
          />
        )}


        {(activeSheet === 'settings' || activeSheet === 'shield') && (
          <SettingsAndShieldSheet
            mode={activeSheet}
            settings={settings}
            shieldStats={shieldStats}
            onUpdateSettings={updateSettings}
            onToggleDesktopSite={handleToggleDesktopSite}
            onTogglePinLock={handleTogglePinLock}
            onChangePinCode={handleChangePinCode}
            onResetShieldStats={() => {
              setShieldStats({
                adsBlocked: 0,
                trackersBlocked: 0,
                lastResetAt: Date.now(),
              });
              showToast('Shield stats reset');
            }}
            onClose={() => setActiveSheet(null)}
          />
        )}

        {activeSheet === 'add-shortcut' && (
          <AddShortcutModal
            onAdd={(shortcut) => {
              setShortcuts((prev) => [...prev, shortcut]);
              showToast(`Added ${shortcut.title} to Speed Dial`);
            }}
            onClose={() => setActiveSheet(null)}
          />
        )}

        {findInPageOpen && (
          <FindInPageModal
            onSearch={handleFindInPageSearch}
            onClose={() => setFindInPageOpen(false)}
          />
        )}

        {addToHomeOpen && (
          <AddToHomeScreenModal
            currentUrl={activeTab?.url ?? ''}
            currentTitle={activeTab?.title ?? 'Orvix Browser'}
            canInstallPwa={Boolean(deferredInstallPrompt)}
            onAddShortcut={handleAddToHomeScreen}
            onInstallPwa={handleInstallPwa}
            onClose={() => setAddToHomeOpen(false)}
          />
        )}

        {pinModal && (
          <PinLockModal
            mode={pinModal.mode}
            title={pinModal.title}
            subtitle={pinModal.subtitle}
            expectedPin={settings.pinCode}
            onSuccess={pinModal.onSuccess}
            onCancel={() => setPinModal(null)}
          />
        )}

        {/* Full-Screen Standalone Downloads Overlay (covers Tab Strip & URL Bar) */}
        {isDownloadsOpen && (
          <DownloadsPage
            downloads={downloads}
            settings={settings}
            isIncognito={effectiveIncognito}
            onUpdateSettings={updateSettings}
            onStartDirectDownload={startFileDownload}
            onPauseDownload={handlePauseDownload}
            onResumeDownload={handleResumeDownload}
            onCancelDownload={handleCancelDownload}
            onOpenDownload={handleOpenDownload}
            onSelectLocalFile={handleSelectLocalFile}
            onShareDownload={(item) => {
              void shareUrlNative(item.url, item.filename).then((result) => {
                if (result === 'copied') showToast('Download link copied');
                else if (result === 'shared') showToast('Shared file link');
              });
            }}
            onCopyLink={(linkUrl) =>
              handleCopyText(linkUrl, 'Download link copied')
            }
            onDeleteDownload={handleDeleteDownload}
            onClearDownloads={() => {
              setDownloads([]);
              showToast('Downloads cleared');
            }}
            onClosePage={handleCloseDownloadsOverlay}
            backHandlerRef={downloadsBackRef}
          />
        )}

        {/* 1DM-Style Universal Detected Media Dialog ("File(s) detected!") */}
        {detectedMediaOpen && (
          <DetectedMediaDialog
            items={activeDetectedMedia}
            topOffsetPx={topBarHeight}
            onClose={() => setDetectedMediaOpen(false)}
            onDownloadItem={handleDownloadDetectedMediaItem}
            onDownloadMultiple={handleDownloadMultipleMedia}
            onCopyLink={(url) => handleCopyText(url, 'Download link copied')}
            onShareLink={(item) =>
              handleShareCustomUrl(item.url, item.filename || item.title || 'Media Link')
            }
            onRemoveItem={handleRemoveDetectedMedia}
            onClearAll={handleClearDetectedMedia}
            onReset={handleResetDetectedMedia}
            backHandlerRef={detectedMediaBackRef}
          />
        )}

        {/* Chrome-Style Long-Press Context Menu for Images & Links */}
        {contextMenu && (
          <ContextMenuModal
            payload={contextMenu}
            isIncognito={effectiveIncognito}
            onClose={() => setContextMenu(null)}
            onOpenInNewTab={(targetUrl) =>
              openUrlInTab(targetUrl, true, undefined, true)
            }
            onOpenInIncognitoTab={(targetUrl) =>
              openUrlInTab(targetUrl, true, true, true)
            }
            onPreviewImage={(imageUrl, title) =>
              setPreviewImage({
                url: imageUrl,
                title,
                referer: contextMenu.pageUrl,
              })
            }
            onCopyImage={handleCopyImage}
            onCopyLink={(linkUrl) => handleCopyText(linkUrl, 'Link copied')}
            onDownloadUrl={(targetUrl, referer) =>
              startFileDownload(targetUrl, false, { referer })
            }
            onShareUrl={handleShareCustomUrl}
          />
        )}

        {fileViewerSource && (
          <FileViewerModal
            source={fileViewerSource}
            onClose={() => setFileViewerSource(null)}
            onOpenExternal={() => {
              if (fileViewerSource.isApk && fileViewerSource.dataUrl) {
                void installNativeApkFromDataUrl(fileViewerSource.dataUrl, fileViewerSource.name).then((opened) => {
                  if (!opened) showToast('Unable to start APK installer');
                });
              } else if (fileViewerSource.dataUrl) {
                void openNativeFileFromDataUrl(
                  fileViewerSource.dataUrl,
                  fileViewerSource.name,
                  fileViewerSource.mimeType || 'application/octet-stream'
                ).then((opened) => {
                  if (!opened) {
                    const anchor = document.createElement('a');
                    anchor.href = fileViewerSource.dataUrl!;
                    anchor.download = fileViewerSource.name;
                    anchor.click();
                  }
                });
              } else if (fileViewerSource.url) {
                void openExternalAppIntent(fileViewerSource.url);
              }
            }}
          />
        )}

        {/* Full-Screen Image Preview Lightbox */}
        {previewImage && (
          <ImagePreviewModal
            imageUrl={previewImage.url}
            title={previewImage.title}
            referer={previewImage.referer}
            onClose={() => setPreviewImage(null)}
            onOpenInNewTab={(targetUrl) => {
              setDownloadsOverlayOpen(false);
              openUrlInTab(targetUrl, true, undefined, true);
            }}
            onOpenExternal={
              previewImage.downloadItem && hasNativeOrvixWebView()
                ? () => {
                    const dl = previewImage.downloadItem!;
                    void openNativeDownloadedFile({
                      localUri: dl.localUri,
                      filename: dl.filename,
                      mimeType: dl.mimeType || 'image/*',
                    }).then((opened) => {
                      if (!opened) {
                        showToast('Unable to open image in external app');
                      }
                    });
                  }
                : undefined
            }
            onCopyImage={handleCopyImage}
            onDownloadImage={
              previewImage.downloadItem
                ? undefined
                : (targetUrl) => startFileDownload(targetUrl, false)
            }
            onShareImage={handleShareCustomUrl}
          />
        )}

        {imageDragSession && (
          <ImageDragActionBar
            session={imageDragSession}
            hoveredAction={imageDragHoveredAction}
            topOffsetPx={(scrollBarHidden ? 0 : topBarHeight) + 18}
            zoneRefs={imageDragZoneRefs}
          />
        )}

        {pendingDownloadPrompt && (
          <DownloadPromptDialog
            filename={pendingDownloadPrompt.filename}
            topOffsetPx={topBarHeight}
            url={pendingDownloadPrompt.url}
            settings={settings}
            onClose={() => setPendingDownloadPrompt(null)}
            onOpenSettings={() => {
              setPendingDownloadPrompt(null);
              setDownloadsOverlayOpen(true);
            }}
            onStart={(confirmedFilename) => {
              const request = pendingDownloadPrompt;
              setPendingDownloadPrompt(null);
              startFileDownload(request.url, false, {
                id: request.id,
                filename: confirmedFilename,
                totalBytes: request.contentLength,
                referer: request.referer,
                mimeType: request.mimeType,
                userAgent: request.userAgent,
                cookies: request.cookies,
              });
            }}
          />
        )}

        {toastMessage && <Toast key={toastMessage} message={toastMessage} />}
      </AnimatePresence>
    </div>
  );
}
