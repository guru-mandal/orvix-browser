import {
  SitePermissions,
  UserAgentProfile,
} from '../types/browser';
import {
  USER_AGENT_PROFILES,
  getActiveUserAgentString,
} from '../constants/browser';
import {
  AD_TRACKER_NETWORK_DOMAINS,
  AD_TRACKER_URL_TOKENS,
  COSMETIC_ADBLOCK_CSS,
  SUSPICIOUS_REDIRECT_DOMAINS,
  buildShieldInjectionScript,
  normalizeDomainToken,
} from './adBlockEngine';

/**
 * Capacitor Android Native & WebView Bridge
 *
 * Keeps Orvix Browser 100% functional in standard web preview while cleanly
 * wiring `@capacitor/app` hardware back button, external intent deep-links,
 * native downloads, user-agent switching, force-dark CSS injection, site
 * permissions, and cookie/cache clearing when packaged as an Android APK.
 */

interface CapacitorListenerHandle {
  remove: () => Promise<void> | void;
}

interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    Plugins?: {
      App?: {
        addListener: {
          (
            eventName: 'backButton',
            callback: (event: { canGoBack?: boolean }) => void
          ): Promise<CapacitorListenerHandle> | CapacitorListenerHandle;
          (
            eventName: 'appStateChange',
            callback: (event: { isActive: boolean }) => void
          ): Promise<CapacitorListenerHandle> | CapacitorListenerHandle;
          (
            eventName: 'pause',
            callback: () => void
          ): Promise<CapacitorListenerHandle> | CapacitorListenerHandle;
          (
            eventName: 'appUrlOpen',
            callback: (event: { url: string }) => void
          ): Promise<CapacitorListenerHandle> | CapacitorListenerHandle;
        };
        exitApp: () => Promise<void> | void;
      };
      AppLauncher?: {
        openUrl: (options: { url: string }) => Promise<{ completed?: boolean }>;
      };
      Browser?: {
        open: (options: {
          url: string;
          presentationStyle?: string;
          toolbarColor?: string;
        }) => Promise<void>;
        close: () => Promise<void>;
      };
      Share?: {
        share: (options: {
          title?: string;
          text?: string;
          url?: string;
        }) => Promise<void>;
      };
      OrvixWebView?: {
        openOrNavigate?: (options: {
          tabId: string;
          url: string;
          isIncognito: boolean;
          x: number;
          y: number;
          width: number;
          height: number;
          visible: boolean;
          shouldLoad?: boolean;
          forceReload?: boolean;
          userAgent?: string;
          referer?: string;
        }) => Promise<void>;
        setBounds?: (options: {
          x: number;
          y: number;
          width: number;
          height: number;
        }) => Promise<void>;
        setVisible?: (options: { visible: boolean }) => Promise<void>;
        setOverlayOpen?: (options: { open: boolean }) => Promise<void>;
        goBack?: (options: { tabId: string }) => Promise<{ handled?: boolean }>;
        goForward?: (options: { tabId: string }) => Promise<{ handled?: boolean }>;
        reload?: (options: { tabId: string }) => Promise<void>;
        stopLoading?: (options: { tabId: string }) => Promise<void>;
        closeTab?: (options: { tabId: string }) => Promise<void>;
        closeAllIncognitoTabs?: () => Promise<void>;
        setUserAgent: (options: {
          profile: UserAgentProfile;
          userAgent: string;
          desktopMode: boolean;
        }) => Promise<void>;
        setTabDesktopMode?: (options: {
          tabId: string;
          desktopMode: boolean;
          reload?: boolean;
        }) => Promise<void>;
        setStreamSnifferEnabled?: (options: {
          enabled: boolean;
        }) => Promise<void>;
        clearDetectedMedia?: (options: { tabId: string }) => Promise<void>;
        removeDetectedMedia?: (options: {
          tabId: string;
          url: string;
        }) => Promise<void>;
        createPreviewProxyUrl?: (options: {
          url: string;
          referer?: string;
          userAgent?: string;
          cookies?: string;
          mimeType?: string;
          format?: string;
        }) => Promise<{ proxyUrl?: string }>;
        mergeDashToMp4?: (options: {
          url: string;
          filename: string;
          referer?: string;
          userAgent?: string;
          cookies?: string;
        }) => Promise<{ success?: boolean; filename?: string; uri?: string; sizeBytes?: number }>;
        releasePreviewProxyUrl?: (options: {
          proxyUrl: string;
        }) => Promise<void>;
        fetchSearchSuggestions?: (options: {
          query: string;
        }) => Promise<{ suggestions?: string[] }>;
        setAdBlockEnabled: (options: {
          enabled: boolean;
          blockPopups?: boolean;
          antiFingerprint?: boolean;
          redirectLock?: boolean;
          antiAdblockDefuser?: boolean;
          videoAdSkipper?: boolean;
          blockedDomains?: string[];
          redirectDomains?: string[];
          customBlockedDomains?: string[];
          whitelistedDomains?: string[];
          urlTokens?: string[];
          cosmeticCss?: string;
          shieldScript?: string;
        }) => Promise<void>;
        addListener?: (
          eventName:
            | 'shieldBlocked'
            | 'pageStarted'
            | 'pageFinished'
            | 'urlUpdated'
            | 'titleChanged'
            | 'downloadRequested'
            | 'downloadProgress'
            | 'contextMenu'
            | 'externalUrl'
            | 'hardwareBack'
            | 'videoDetected'
            | 'videoFabClicked'
            | 'scrollDirection',
          callback: (event: {
            kind?: 'ad' | 'redirect' | 'image' | 'link';
            id?: string;
            tabId?: string;
            url?: string;
            imageUrl?: string;
            linkUrl?: string;
            pageUrl?: string;
            title?: string;
            filename?: string;
            mediaType?: 'audio' | 'video';
            format?: string;
            quality?: string;
            mimeType?: string;
            sizeBytes?: number;
            referer?: string;
            userAgent?: string;
            cookies?: string;
            contentLength?: number;
            downloadedBytes?: number;
            totalBytes?: number;
            speedBps?: number;
            progress?: number;
            status?: 'active' | 'paused' | 'completed' | 'canceled' | 'failed';
            nativeHandled?: boolean;
            canGoBack?: boolean;
            canGoForward?: boolean;
            mimetype?: string;
            localUri?: string;
            hidden?: boolean;
            scrollY?: number;
            maxScrollY?: number;
          }) => void
        ) => Promise<CapacitorListenerHandle> | CapacitorListenerHandle;
        setForceDarkMode: (options: {
          enabled: boolean;
          css: string;
        }) => Promise<void>;
        setSitePermissions: (options: SitePermissions) => Promise<void>;
        clearBrowsingData: (options: {
          cookies: boolean;
          cache: boolean;
        }) => Promise<void>;
        downloadFile: (options: {
          id?: string;
          url: string;
          filename: string;
          referer?: string;
          mimeType?: string;
          userAgent?: string;
          cookies?: string;
        }) => Promise<void>;
        pauseDownload?: (options: { id: string }) => Promise<void>;
        resumeDownload?: (options: { id: string }) => Promise<void>;
        cancelDownload?: (options: { id: string }) => Promise<void>;
        openDownloadedFile?: (options: {
          localUri?: string;
          filename: string;
          mimeType?: string;
        }) => Promise<{ opened?: boolean }>;
        pinHomeScreenShortcut?: (options: {
          title: string;
          url: string;
          faviconUrl?: string;
        }) => Promise<{ pinned?: boolean; supported?: boolean }>;
        readDownloadedFileForViewer?: (options: {
          localUri?: string;
          filename: string;
          mimeType?: string;
        }) => Promise<{ dataUrl?: string; mimeType?: string; size?: number; filename?: string }>;
        installApkFromBase64?: (options: { base64: string; filename: string }) => Promise<{ opened?: boolean }>;
        openSelectedFileFromBase64?: (options: { base64: string; filename: string; mimeType: string }) => Promise<{ opened?: boolean }>;
        findInPage: (options: { query: string }) => Promise<void>;
        savePageOffline: (options: {
          url: string;
          title: string;
        }) => Promise<void>;
        setCustomHeaders: (options: {
          referer: string;
          origin: string;
        }) => Promise<void>;
        consumePendingExternalUrl?: () => Promise<{ url?: string }>;
        shareContent?: (options: {
          url: string;
          title?: string;
        }) => Promise<void>;
        copyToClipboard?: (options: { text: string }) => Promise<void>;
        copyImageToClipboard?: (options: {
          imageUrl: string;
          referer?: string;
        }) => Promise<{ copied?: boolean }>;
        shareImage?: (options: {
          imageUrl: string;
          referer?: string;
          title?: string;
        }) => Promise<{ shared?: boolean }>;
        requestMicrophonePermission?: () => Promise<{ granted?: boolean }>;
        startVoiceSearch?: () => Promise<{
          transcript?: string;
          error?: string;
        }>;
      };
    };
  };
}

export const DESKTOP_USER_AGENT =
  USER_AGENT_PROFILES['desktop-windows'].userAgent;

export const MOBILE_USER_AGENT =
  USER_AGENT_PROFILES['android-mobile'].userAgent;

export const FORCE_DARK_INJECTION_CSS = `
  html {
    filter: invert(0.9) hue-rotate(180deg) !important;
    background: #121516 !important;
  }
  img, video, picture, canvas, svg image, [style*="background-image"] {
    filter: invert(1) hue-rotate(180deg) !important;
  }
`;

export function isCapacitorNative(): boolean {
  const win = window as CapacitorWindow;
  return Boolean(win.Capacitor?.isNativePlatform?.());
}

export function hasNativeOrvixWebView(): boolean {
  const win = window as CapacitorWindow;
  return Boolean(
    isCapacitorNative() && win.Capacitor?.Plugins?.OrvixWebView?.openOrNavigate
  );
}

export function getRuntimePlatform(): 'android' | 'ios' | 'web' {
  const win = window as CapacitorWindow;
  const platform = win.Capacitor?.getPlatform?.();
  if (platform === 'android' || platform === 'ios') return platform;
  return 'web';
}

export interface NativeWebViewBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export async function openNativeWebView(options: {
  tabId: string;
  url: string;
  isIncognito: boolean;
  bounds: NativeWebViewBounds;
  visible: boolean;
  shouldLoad?: boolean;
  forceReload?: boolean;
  userAgent?: string;
  referer?: string;
}): Promise<boolean> {
  const win = window as CapacitorWindow;
  const plugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (!plugin?.openOrNavigate) return false;
  try {
    await plugin.openOrNavigate({
      tabId: options.tabId,
      url: options.url,
      isIncognito: options.isIncognito,
      x: options.bounds.x,
      y: options.bounds.y,
      width: options.bounds.width,
      height: options.bounds.height,
      visible: options.visible,
      shouldLoad: options.shouldLoad,
      forceReload: options.forceReload,
      userAgent: options.userAgent,
      referer: options.referer,
    });
    return true;
  } catch {
    return false;
  }
}

export async function updateNativeWebViewBounds(
  bounds: NativeWebViewBounds
): Promise<void> {
  const win = window as CapacitorWindow;
  const plugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (plugin?.setBounds) {
    try {
      await plugin.setBounds(bounds);
    } catch {
      // Ignore layout sync errors
    }
  }
}

export async function setNativeWebViewVisible(visible: boolean): Promise<void> {
  const win = window as CapacitorWindow;
  const plugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (plugin?.setVisible) {
    try {
      await plugin.setVisible({ visible });
    } catch {
      // Ignore visibility sync errors
    }
  }
}

export async function syncNativeOverlayState(open: boolean): Promise<void> {
  const win = window as CapacitorWindow;
  const plugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (plugin?.setOverlayOpen) {
    try {
      await plugin.setOverlayOpen({ open });
    } catch {
      // Ignore overlay state sync errors
    }
  }
}

export async function nativeWebViewGoBack(tabId: string): Promise<boolean> {
  const win = window as CapacitorWindow;
  const plugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (!plugin?.goBack) return false;
  try {
    const res = await plugin.goBack({ tabId });
    return Boolean(res?.handled);
  } catch {
    return false;
  }
}

export async function nativeWebViewGoForward(tabId: string): Promise<boolean> {
  const win = window as CapacitorWindow;
  const plugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (!plugin?.goForward) return false;
  try {
    const res = await plugin.goForward({ tabId });
    return Boolean(res?.handled);
  } catch {
    return false;
  }
}

export async function nativeWebViewReload(tabId: string): Promise<boolean> {
  const win = window as CapacitorWindow;
  const plugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (!plugin?.reload) return false;
  try {
    await plugin.reload({ tabId });
    return true;
  } catch {
    return false;
  }
}

export async function nativeWebViewStop(tabId: string): Promise<boolean> {
  const win = window as CapacitorWindow;
  const plugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (!plugin?.stopLoading) return false;
  try {
    await plugin.stopLoading({ tabId });
    return true;
  } catch {
    return false;
  }
}

export async function closeNativeWebViewTab(tabId: string): Promise<void> {
  const win = window as CapacitorWindow;
  const plugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (plugin?.closeTab) {
    try {
      await plugin.closeTab({ tabId });
    } catch {
      // Ignore cleanup errors
    }
  }
}

export async function closeAllNativeIncognitoTabs(): Promise<void> {
  const win = window as CapacitorWindow;
  const plugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (plugin?.closeAllIncognitoTabs) {
    try {
      await plugin.closeAllIncognitoTabs();
    } catch {
      // Ignore cleanup errors
    }
  }
}

export interface NativeWebViewEventHandlers {
  onPageStarted?: (evt: {
    tabId: string;
    url: string;
    canGoBack: boolean;
    canGoForward: boolean;
  }) => void;
  onPageFinished?: (evt: {
    tabId: string;
    url: string;
    title: string;
    canGoBack: boolean;
    canGoForward: boolean;
  }) => void;
  onUrlUpdated?: (evt: {
    tabId: string;
    url: string;
    canGoBack: boolean;
    canGoForward: boolean;
  }) => void;
  onTitleChanged?: (evt: { tabId: string; title: string; url: string }) => void;
  onDownloadRequested?: (evt: {
    id?: string;
    tabId: string;
    url: string;
    filename?: string;
    contentLength?: number;
    nativeHandled?: boolean;
    referer?: string;
    mimetype?: string;
    userAgent?: string;
    cookies?: string;
  }) => void;
  onDownloadProgress?: (evt: {
    id: string;
    url: string;
    filename: string;
    mimetype?: string;
    status: 'active' | 'paused' | 'completed' | 'canceled' | 'failed';
    downloadedBytes: number;
    totalBytes: number;
    speedBps: number;
    progress: number;
    localUri?: string;
  }) => void;
  onContextMenu?: (evt: {
    tabId: string;
    kind: 'image' | 'link';
    imageUrl?: string;
    linkUrl?: string;
    title?: string;
    pageUrl?: string;
  }) => void;
  onVideoDetected?: (evt: {
    tabId: string;
    url: string;
    pageUrl: string;
    title?: string;
    filename?: string;
    mediaType?: 'audio' | 'video';
    format: string;
    quality?: string;
    mimeType?: string;
    sizeBytes?: number;
    referer?: string;
    userAgent?: string;
    cookies?: string;
  }) => void;
  onVideoFabClicked?: (evt: {
    tabId: string;
    pageUrl: string;
  }) => void;
  onScrollDirection?: (evt: {
    tabId: string;
    hidden: boolean;
    scrollY: number;
    maxScrollY: number;
  }) => void;
}

export function registerNativeWebViewEvents(
  handlers: NativeWebViewEventHandlers
): () => void {
  const win = window as CapacitorWindow;
  const plugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (!plugin?.addListener) {
    return () => {};
  }

  let removed = false;
  const handles: CapacitorListenerHandle[] = [];

  const attach = (
    maybePromise: Promise<CapacitorListenerHandle> | CapacitorListenerHandle
  ) => {
    if (
      maybePromise &&
      typeof (maybePromise as Promise<CapacitorListenerHandle>).then ===
        'function'
    ) {
      void (maybePromise as Promise<CapacitorListenerHandle>).then((handle) => {
        if (removed) {
          void handle.remove();
        } else {
          handles.push(handle);
        }
      });
    } else if (maybePromise) {
      handles.push(maybePromise as CapacitorListenerHandle);
    }
  };

  try {
    if (handlers.onPageStarted) {
      attach(
        plugin.addListener('pageStarted', (evt) => {
          if (removed) return;
          handlers.onPageStarted?.({
            tabId: evt.tabId || '',
            url: evt.url || '',
            canGoBack: Boolean(evt.canGoBack),
            canGoForward: Boolean(evt.canGoForward),
          });
        })
      );
    }
    if (handlers.onPageFinished) {
      attach(
        plugin.addListener('pageFinished', (evt) => {
          if (removed) return;
          handlers.onPageFinished?.({
            tabId: evt.tabId || '',
            url: evt.url || '',
            title: evt.title || '',
            canGoBack: Boolean(evt.canGoBack),
            canGoForward: Boolean(evt.canGoForward),
          });
        })
      );
    }
    if (handlers.onUrlUpdated) {
      attach(
        plugin.addListener('urlUpdated', (evt) => {
          if (removed) return;
          handlers.onUrlUpdated?.({
            tabId: evt.tabId || '',
            url: evt.url || '',
            canGoBack: Boolean(evt.canGoBack),
            canGoForward: Boolean(evt.canGoForward),
          });
        })
      );
    }
    if (handlers.onTitleChanged) {
      attach(
        plugin.addListener('titleChanged', (evt) => {
          if (removed) return;
          handlers.onTitleChanged?.({
            tabId: evt.tabId || '',
            title: evt.title || '',
            url: evt.url || '',
          });
        })
      );
    }
    if (handlers.onDownloadRequested) {
      attach(
        plugin.addListener('downloadRequested', (evt) => {
          if (removed || !evt.url) return;
          handlers.onDownloadRequested?.({
            id: evt.id || undefined,
            tabId: evt.tabId || '',
            url: evt.url,
            filename: evt.filename || undefined,
            referer: evt.referer || undefined,
            mimetype: evt.mimetype || undefined,
            userAgent: evt.userAgent || undefined,
            cookies: evt.cookies || undefined,
            contentLength:
              typeof evt.contentLength === 'number' && evt.contentLength > 0
                ? evt.contentLength
                : undefined,
            nativeHandled: Boolean(evt.nativeHandled),
          });
        })
      );
    }
    if (handlers.onDownloadProgress) {
      attach(
        plugin.addListener('downloadProgress', (evt) => {
          if (removed || !evt.id) return;
          handlers.onDownloadProgress?.({
            id: evt.id,
            url: evt.url || '',
            filename: evt.filename || '',
            mimetype: evt.mimetype || undefined,
            status: evt.status || 'active',
            downloadedBytes:
              typeof evt.downloadedBytes === 'number' ? evt.downloadedBytes : 0,
            totalBytes:
              typeof evt.totalBytes === 'number' ? evt.totalBytes : 0,
            speedBps: typeof evt.speedBps === 'number' ? evt.speedBps : 0,
            progress: typeof evt.progress === 'number' ? evt.progress : 0,
            localUri: evt.localUri || undefined,
          });
        })
      );
    }
    if (handlers.onContextMenu) {
      attach(
        plugin.addListener('contextMenu', (evt) => {
          if (removed) return;
          const kind = evt.kind === 'image' ? 'image' : 'link';
          handlers.onContextMenu?.({
            tabId: evt.tabId || '',
            kind,
            imageUrl: evt.imageUrl || undefined,
            linkUrl: evt.linkUrl || undefined,
            title: evt.title || undefined,
            pageUrl: evt.pageUrl || undefined,
          });
        })
      );
    }
    if (handlers.onVideoDetected) {
      attach(
        plugin.addListener('videoDetected', (evt) => {
          if (removed || !evt.url) return;
          handlers.onVideoDetected?.({
            tabId: evt.tabId || '',
            url: evt.url,
            pageUrl: evt.pageUrl || '',
            title: evt.title || undefined,
            filename: evt.filename || undefined,
            mediaType: evt.mediaType === 'audio' ? 'audio' : 'video',
            format: evt.format || 'MP4',
            quality: evt.quality || undefined,
            mimeType: evt.mimeType || undefined,
            sizeBytes:
              typeof evt.sizeBytes === 'number' && evt.sizeBytes > 0
                ? evt.sizeBytes
                : undefined,
            referer: evt.referer || undefined,
            userAgent: evt.userAgent || undefined,
            cookies: evt.cookies || undefined,
          });
        })
      );
    }
    if (handlers.onVideoFabClicked) {
      attach(
        plugin.addListener('videoFabClicked', (evt) => {
          if (removed) return;
          handlers.onVideoFabClicked?.({
            tabId: evt.tabId || '',
            pageUrl: evt.pageUrl || '',
          });
        })
      );
    }
    if (handlers.onScrollDirection) {
      attach(
        plugin.addListener('scrollDirection', (evt) => {
          if (removed) return;
          handlers.onScrollDirection?.({
            tabId: evt.tabId || '',
            hidden: Boolean(evt.hidden),
            scrollY: typeof evt.scrollY === 'number' ? evt.scrollY : 0,
            maxScrollY: typeof evt.maxScrollY === 'number' ? evt.maxScrollY : 0,
          });
        })
      );
    }
  } catch {
    // Safe fallback
  }

  return () => {
    removed = true;
    for (const handle of handles) {
      void handle.remove();
    }
  };
}

export interface NativeImageDragEvent {
  phase: 'start' | 'move' | 'end';
  imageUrl?: string;
  title?: string;
  pageUrl?: string;
  x: number;
  y: number;
  commit?: boolean;
}

export function registerNativeImageDragEvents(handlers: {
  onImageDragStart?: (evt: {
    imageUrl: string;
    title?: string;
    pageUrl?: string;
    x: number;
    y: number;
  }) => void;
  onImageDragMove?: (x: number, y: number) => void;
  onImageDragEnd?: (
    x: number,
    y: number,
    imageUrl?: string,
    commit?: boolean
  ) => void;
}): () => void {
  if (typeof window === 'undefined') return () => {};
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<NativeImageDragEvent>).detail;
    if (!detail) return;
    const x =
      typeof detail.x === 'number' && Number.isFinite(detail.x) ? detail.x : 0;
    const y =
      typeof detail.y === 'number' && Number.isFinite(detail.y) ? detail.y : 0;

    if (detail.phase === 'start') {
      if (!detail.imageUrl) return;
      handlers.onImageDragStart?.({
        imageUrl: detail.imageUrl,
        title: detail.title || undefined,
        pageUrl: detail.pageUrl || undefined,
        x,
        y,
      });
    } else if (detail.phase === 'move') {
      handlers.onImageDragMove?.(x, y);
    } else if (detail.phase === 'end') {
      handlers.onImageDragEnd?.(
        x,
        y,
        detail.imageUrl || undefined,
        detail.commit !== false
      );
    }
  };
  window.addEventListener('orvix:imageDrag', listener);
  return () => {
    window.removeEventListener('orvix:imageDrag', listener);
  };
}

/**
 * Listens for incoming default-browser intents (`ACTION_VIEW` / `ACTION_WEB_SEARCH`)
 * captured by Android `MainActivity.onCreate` / `onNewIntent` and `@capacitor/app`
 * `appUrlOpen`, deduplicating rapid duplicate deliveries.
 */
export function registerExternalUrlIntentListener(
  onIncomingUrl: (url: string) => void
): () => void {
  const win = window as CapacitorWindow;
  let removed = false;
  const handles: CapacitorListenerHandle[] = [];
  let lastUrl = '';
  let lastTimestamp = 0;

  const deliver = (rawUrl?: string) => {
    if (removed || !rawUrl) return;
    const trimmed = rawUrl.trim();
    if (!trimmed) return;
    const now = Date.now();
    if (trimmed === lastUrl && now - lastTimestamp < 1500) {
      return;
    }
    lastUrl = trimmed;
    lastTimestamp = now;
    onIncomingUrl(trimmed);
  };

  const attach = (
    maybePromise: Promise<CapacitorListenerHandle> | CapacitorListenerHandle
  ) => {
    if (
      maybePromise &&
      typeof (maybePromise as Promise<CapacitorListenerHandle>).then ===
        'function'
    ) {
      void (maybePromise as Promise<CapacitorListenerHandle>).then((handle) => {
        if (removed) {
          void handle.remove();
        } else {
          handles.push(handle);
        }
      });
    } else if (maybePromise) {
      handles.push(maybePromise as CapacitorListenerHandle);
    }
  };

  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.addListener) {
    try {
      attach(
        webViewPlugin.addListener('externalUrl', (evt) => {
          deliver(evt?.url);
        })
      );
    } catch {
      // Safe fallback
    }
  }

  const appPlugin = win.Capacitor?.Plugins?.App;
  if (appPlugin?.addListener) {
    try {
      attach(
        appPlugin.addListener('appUrlOpen', (evt) => {
          deliver(evt?.url);
        })
      );
    } catch {
      // Safe fallback
    }
  }

  if (webViewPlugin?.consumePendingExternalUrl) {
    void webViewPlugin
      .consumePendingExternalUrl()
      .then((res) => {
        deliver(res?.url);
      })
      .catch(() => {
        // Ignore
      });
  }

  return () => {
    removed = true;
    for (const handle of handles) {
      void handle.remove();
    }
  };
}

/**
 * Registers the Android hardware/gesture Back button listener.
 * When `OrvixWebView` is active (native Android APK), `MainActivity`'s
 * `OnBackPressedCallback` handles fullscreen exit and single-step
 * `webView.goBack()` synchronously and emits `OrvixWebView.hardwareBack`
 * ONLY when an overlay must be closed or `!webView.canGoBack()`, ensuring
 * zero duplicate triggers with `@capacitor/app`'s `backButton` listener.
 */
export function registerHardwareBackButton(
  onBackPress: () => void
): () => void {
  const win = window as CapacitorWindow;
  let removed = false;
  let listenerHandle: CapacitorListenerHandle | null = null;

  const attachHandle = (
    maybePromise: Promise<CapacitorListenerHandle> | CapacitorListenerHandle
  ) => {
    if (
      maybePromise &&
      typeof (maybePromise as Promise<CapacitorListenerHandle>).then === 'function'
    ) {
      void (maybePromise as Promise<CapacitorListenerHandle>).then((handle) => {
        if (removed) {
          void handle.remove();
        } else {
          listenerHandle = handle;
        }
      });
    } else if (maybePromise) {
      listenerHandle = maybePromise as CapacitorListenerHandle;
    }
  };

  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (hasNativeOrvixWebView() && webViewPlugin?.addListener) {
    try {
      attachHandle(
        webViewPlugin.addListener('hardwareBack', () => {
          if (!removed) onBackPress();
        })
      );
    } catch {
      // Safe fallback
    }
    return () => {
      removed = true;
      if (listenerHandle) {
        void listenerHandle.remove();
      }
    };
  }

  const appPlugin = win.Capacitor?.Plugins?.App;
  if (appPlugin?.addListener) {
    try {
      attachHandle(
        appPlugin.addListener('backButton', () => {
          if (!removed) onBackPress();
        })
      );
    } catch {
      // Safe fallback in web preview
    }
  }

  const handleDocumentBack = (e: Event) => {
    e.preventDefault();
    onBackPress();
  };
  document.addEventListener('backbutton', handleDocumentBack, false);

  return () => {
    removed = true;
    document.removeEventListener('backbutton', handleDocumentBack, false);
    if (listenerHandle) {
      void listenerHandle.remove();
    }
  };
}

export async function exitNativeApp(): Promise<boolean> {
  const win = window as CapacitorWindow;
  if (win.Capacitor?.Plugins?.App?.exitApp) {
    await win.Capacitor.Plugins.App.exitApp();
    return true;
  }
  return false;
}

/**
 * Registers cross-platform app close / background / exit cleanup hooks
 * (`beforeunload`, `pagehide`, `visibilitychange` when hidden, and Capacitor
 * `@capacitor/app` `appStateChange` / `pause` events) so Incognito tabs and
 * session data are immediately closed and wiped whenever the user leaves Orvix.
 */
export function registerAppLifecycleCleanup(
  onAppClose: () => void
): () => void {
  const win = window as CapacitorWindow;
  let removed = false;
  const handles: CapacitorListenerHandle[] = [];

  const triggerCleanup = () => {
    if (!removed) {
      onAppClose();
    }
  };

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      triggerCleanup();
    }
  };

  window.addEventListener('beforeunload', triggerCleanup);
  window.addEventListener('pagehide', triggerCleanup);
  document.addEventListener('visibilitychange', handleVisibilityChange);

  const attachNativeHandle = (
    maybePromise: Promise<CapacitorListenerHandle> | CapacitorListenerHandle
  ) => {
    if (
      maybePromise &&
      typeof (maybePromise as Promise<CapacitorListenerHandle>).then ===
        'function'
    ) {
      void (maybePromise as Promise<CapacitorListenerHandle>).then((handle) => {
        if (removed) {
          void handle.remove();
        } else {
          handles.push(handle);
        }
      });
    } else if (maybePromise) {
      handles.push(maybePromise as CapacitorListenerHandle);
    }
  };

  const appPlugin = win.Capacitor?.Plugins?.App;
  if (appPlugin?.addListener) {
    try {
      attachNativeHandle(
        appPlugin.addListener('appStateChange', (state) => {
          if (!state.isActive) {
            triggerCleanup();
          }
        })
      );
      attachNativeHandle(
        appPlugin.addListener('pause', () => {
          triggerCleanup();
        })
      );
    } catch {
      // Safe fallback in web preview
    }
  }

  return () => {
    removed = true;
    window.removeEventListener('beforeunload', triggerCleanup);
    window.removeEventListener('pagehide', triggerCleanup);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    for (const handle of handles) {
      void handle.remove();
    }
  };
}

/**
 * Triggers native Android intent / external app opening for non-HTTP schemes
 * (`tg://`, `upi://`, `intent://`, `mailto:`, `tel:`, `whatsapp://`).
 */
export async function openExternalAppIntent(url: string): Promise<boolean> {
  const win = window as CapacitorWindow;
  const launcher = win.Capacitor?.Plugins?.AppLauncher;
  if (launcher?.openUrl) {
    try {
      await launcher.openUrl({ url });
      return true;
    } catch {
      // Fall through to anchor dispatch
    }
  }

  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    return true;
  } catch {
    return false;
  }
}

/**
 * Triggers Orvix's built-in ForegroundService download engine in Capacitor Android
 * or browser save anchor in web preview.
 */
export async function triggerFileDownload(
  url: string,
  filename: string,
  referer?: string,
  id?: string,
  extraHeaders?: {
    mimeType?: string;
    userAgent?: string;
    cookies?: string;
  }
): Promise<void> {
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.downloadFile) {
    await webViewPlugin.downloadFile({
      id,
      url,
      filename,
      referer,
      mimeType: extraHeaders?.mimeType,
      userAgent: extraHeaders?.userAgent,
      cookies: extraHeaders?.cookies,
    });
    return;
  }

  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } catch {
    // Fallback handled by Downloads drawer record
  }
}

export async function pauseNativeDownload(id: string): Promise<void> {
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.pauseDownload) {
    try {
      await webViewPlugin.pauseDownload({ id });
    } catch {
      // Ignore
    }
  }
}

export async function resumeNativeDownload(id: string): Promise<void> {
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.resumeDownload) {
    try {
      await webViewPlugin.resumeDownload({ id });
    } catch {
      // Ignore
    }
  }
}

export async function cancelNativeDownload(id: string): Promise<void> {
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.cancelDownload) {
    try {
      await webViewPlugin.cancelDownload({ id });
    } catch {
      // Ignore
    }
  }
}

export async function openInNativeBrowser(
  url: string,
  toolbarColor = '#1e2124'
): Promise<boolean> {
  const win = window as CapacitorWindow;
  const browserPlugin = win.Capacitor?.Plugins?.Browser;
  if (browserPlugin?.open) {
    await browserPlugin.open({
      url,
      toolbarColor,
      presentationStyle: 'fullscreen',
    });
    return true;
  }
  return false;
}

export async function copyTextNative(text: string): Promise<boolean> {
  if (!text) return false;
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.copyToClipboard) {
    try {
      await webViewPlugin.copyToClipboard({ text });
      return true;
    } catch {
      // Fall through to Web Clipboard API
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export async function copyImageNative(
  imageUrl: string,
  referer?: string
): Promise<boolean> {
  if (!imageUrl) return false;
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.copyImageToClipboard) {
    try {
      const res = await webViewPlugin.copyImageToClipboard({
        imageUrl,
        referer,
      });
      return Boolean(res?.copied);
    } catch {
      return false;
    }
  }
  return false;
}

export async function shareImageNative(
  imageUrl: string,
  referer?: string,
  title?: string
): Promise<boolean> {
  if (!imageUrl) return false;
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.shareImage) {
    try {
      const res = await webViewPlugin.shareImage({
        imageUrl,
        referer,
        title,
      });
      return Boolean(res?.shared);
    } catch {
      return false;
    }
  }
  return false;
}

export async function openNativeDownloadedFile(options: {
  localUri?: string;
  filename: string;
  mimeType?: string;
}): Promise<boolean> {
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.openDownloadedFile) {
    try {
      const res = await webViewPlugin.openDownloadedFile(options);
      return Boolean(res?.opened);
    } catch {
      return false;
    }
  }
  return false;
}

export async function openNativeFileFromDataUrl(dataUrl: string, filename: string, mimeType: string): Promise<boolean> {
  const win = window as CapacitorWindow;
  const plugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (!plugin?.openSelectedFileFromBase64) return false;
  const base64 = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : dataUrl;
  try {
    const result = await plugin.openSelectedFileFromBase64({ base64, filename, mimeType: mimeType || 'application/octet-stream' });
    return Boolean(result?.opened);
  } catch {
    return false;
  }
}

export async function installNativeApkFromDataUrl(dataUrl: string, filename: string): Promise<boolean> {
  const win = window as CapacitorWindow;
  const plugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (!plugin?.installApkFromBase64) return false;
  const base64 = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : dataUrl;
  try {
    const result = await plugin.installApkFromBase64({ base64, filename });
    return Boolean(result?.opened);
  } catch {
    return false;
  }
}

export async function readNativeDownloadedFileForViewer(options: {
  localUri?: string;
  filename: string;
  mimeType?: string;
}): Promise<{ dataUrl: string; mimeType?: string; size?: number; filename?: string } | null> {
  const win = window as CapacitorWindow;
  const plugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (!plugin?.readDownloadedFileForViewer) return null;
  try {
    const result = await plugin.readDownloadedFileForViewer(options);
    return result?.dataUrl ? result as { dataUrl: string; mimeType?: string; size?: number; filename?: string } : null;
  } catch {
    return null;
  }
}

export async function requestNativeMicrophonePermission(): Promise<boolean> {
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.requestMicrophonePermission) {
    try {
      const res = await webViewPlugin.requestMicrophonePermission();
      return Boolean(res?.granted);
    } catch {
      return false;
    }
  }
  return true;
}

export async function startNativeVoiceSearch(): Promise<{
  supported: boolean;
  transcript?: string;
  error?: string;
}> {
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.startVoiceSearch) {
    try {
      const res = await webViewPlugin.startVoiceSearch();
      if (res?.error === 'unavailable') {
        return { supported: false, error: 'unavailable' };
      }
      return {
        supported: true,
        transcript: res?.transcript || '',
        error: res?.error,
      };
    } catch {
      return { supported: false, error: 'unavailable' };
    }
  }
  return { supported: false };
}

export async function shareUrlNative(
  url: string,
  title: string
): Promise<'shared' | 'copied' | 'failed'> {
  const win = window as CapacitorWindow;
  if (win.Capacitor?.Plugins?.OrvixWebView?.shareContent) {
    try {
      await win.Capacitor.Plugins.OrvixWebView.shareContent({ title, url });
      return 'shared';
    } catch {
      // Fall through
    }
  }

  if (win.Capacitor?.Plugins?.Share?.share) {
    try {
      await win.Capacitor.Plugins.Share.share({ title, url });
      return 'shared';
    } catch {
      // Fall through
    }
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, url });
      return 'shared';
    } catch {
      // User cancelled or unsupported; fallback to copy
    }
  }

  const copied = await copyTextNative(url);
  return copied ? 'copied' : 'failed';
}

export async function syncNativeUserAgent(
  profile: UserAgentProfile,
  customUserAgent = ''
): Promise<void> {
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.setUserAgent) {
    await webViewPlugin.setUserAgent({
      profile,
      userAgent: getActiveUserAgentString(profile, customUserAgent),
      desktopMode: profile === 'desktop-windows',
    });
  }
}

export async function setNativeTabDesktopMode(
  tabId: string,
  desktopMode: boolean,
  reload = true
): Promise<void> {
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.setTabDesktopMode) {
    try {
      await webViewPlugin.setTabDesktopMode({ tabId, desktopMode, reload });
    } catch {
      // Safe fallback in web preview
    }
  }
}

export async function syncNativeStreamSniffer(enabled: boolean): Promise<void> {
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.setStreamSnifferEnabled) {
    try {
      await webViewPlugin.setStreamSnifferEnabled({ enabled });
    } catch {
      // Safe fallback in web preview
    }
  }
}

export async function clearNativeDetectedMedia(tabId: string): Promise<void> {
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.clearDetectedMedia) {
    try {
      await webViewPlugin.clearDetectedMedia({ tabId });
    } catch {
      // Safe fallback in web preview
    }
  }
}

export async function removeNativeDetectedMedia(
  tabId: string,
  url: string
): Promise<void> {
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.removeDetectedMedia) {
    try {
      await webViewPlugin.removeDetectedMedia({ tabId, url });
    } catch {
      // Safe fallback in web preview
    }
  }
}

export async function mergeNativeDashToMp4(options: {
  url: string;
  filename: string;
  referer?: string;
  userAgent?: string;
  cookies?: string;
}): Promise<{ success: boolean; filename?: string; uri?: string; sizeBytes?: number; error?: string } | null> {
  const win = window as CapacitorWindow;
  const plugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (!plugin?.mergeDashToMp4) return null;
  try {
    const result = await plugin.mergeDashToMp4(options);
    if (result?.success === true) {
      return { success: true, filename: result.filename, uri: result.uri, sizeBytes: result.sizeBytes };
    }
    return { success: false, error: 'Export did not complete' };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'DASH export failed' };
  }
}

export async function createNativePreviewProxyUrl(options: {
  url: string;
  referer?: string;
  userAgent?: string;
  cookies?: string;
  mimeType?: string;
  format?: string;
}): Promise<string | null> {
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.createPreviewProxyUrl) {
    try {
      const res = await webViewPlugin.createPreviewProxyUrl(options);
      if (res?.proxyUrl && /^http:\/\/127\.0\.0\.1:\d+\//.test(res.proxyUrl)) {
        return res.proxyUrl;
      }
    } catch {
      // Fall back to direct URL if native proxy fails
    }
  }
  return null;
}

export async function releaseNativePreviewProxyUrl(
  proxyUrl: string
): Promise<void> {
  if (!proxyUrl) return;
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.releasePreviewProxyUrl) {
    try {
      await webViewPlugin.releasePreviewProxyUrl({ proxyUrl });
    } catch {
      // Ignore cleanup errors
    }
  }
}

export async function fetchSearchSuggestions(query: string): Promise<string[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (!webViewPlugin?.fetchSearchSuggestions) {
    return [];
  }

  try {
    const res = await webViewPlugin.fetchSearchSuggestions({ query: trimmed });
    const rawList = Array.isArray(res?.suggestions) ? res.suggestions : [];
    const seen = new Set<string>();
    const results: string[] = [];
    for (const item of rawList) {
      if (typeof item !== 'string') continue;
      const clean = item.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      results.push(clean);
    }
    return results;
  } catch {
    return [];
  }
}

export async function syncNativeCustomHeaders(refererInput: string): Promise<void> {
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.setCustomHeaders) {
    const cleaned = refererInput.trim();
    let origin = '';
    if (cleaned) {
      try {
        origin = new URL(
          /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`
        ).origin;
      } catch {
        origin = cleaned;
      }
    }
    await webViewPlugin.setCustomHeaders({
      referer: cleaned,
      origin,
    });
  }
}

export async function syncNativeForceDarkMode(enabled: boolean): Promise<void> {
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.setForceDarkMode) {
    await webViewPlugin.setForceDarkMode({
      enabled,
      css: FORCE_DARK_INJECTION_CSS,
    });
  }
}

export async function syncNativeAdBlock(
  enabled: boolean,
  options?: {
    blockPopups?: boolean;
    antiFingerprint?: boolean;
    customBlockedDomains?: string[];
    whitelistedDomains?: string[];
  }
): Promise<void> {
  const customList = (options?.customBlockedDomains || [])
    .map(normalizeDomainToken)
    .filter(Boolean);
  const whitelistList = Array.from(
    new Set(
      (options?.whitelistedDomains || [])
        .map((d) => normalizeDomainToken(d).replace(/^www\./, ''))
        .filter(Boolean)
    )
  );
  const blockedDomains = Array.from(
    new Set([...AD_TRACKER_NETWORK_DOMAINS, ...SUSPICIOUS_REDIRECT_DOMAINS, ...customList])
  );
  const shieldScript = enabled
    ? buildShieldInjectionScript(customList, whitelistList)
    : '';

  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.setAdBlockEnabled) {
    await webViewPlugin.setAdBlockEnabled({
      enabled,
      blockPopups: enabled ? true : options?.blockPopups,
      antiFingerprint: options?.antiFingerprint,
      redirectLock: enabled,
      antiAdblockDefuser: enabled,
      videoAdSkipper: enabled,
      blockedDomains,
      redirectDomains: SUSPICIOUS_REDIRECT_DOMAINS,
      customBlockedDomains: customList,
      whitelistedDomains: whitelistList,
      urlTokens: AD_TRACKER_URL_TOKENS,
      cosmeticCss: enabled ? COSMETIC_ADBLOCK_CSS : '',
      shieldScript,
    });
  }
}

/**
 * Listens for live AdBlocker interception notifications from both embedded frames
 * (`ORVIX_SHIELD_EVENT` postMessage) and Capacitor native `OrvixWebView`.
 */
export function registerShieldEventListener(
  onShieldEvent: (kind: 'ad' | 'redirect', url: string, tabId?: string) => void
): () => void {
  const win = window as CapacitorWindow;
  let removed = false;
  let nativeHandle: CapacitorListenerHandle | null = null;

  const handleMessage = (event: MessageEvent) => {
    const data = event.data as
      | { type?: string; kind?: string; url?: string; tabId?: string }
      | undefined;
    if (!data || data.type !== 'ORVIX_SHIELD_EVENT') return;
    const kind = data.kind === 'redirect' ? 'redirect' : 'ad';
    onShieldEvent(
      kind,
      typeof data.url === 'string' ? data.url : '',
      typeof data.tabId === 'string' ? data.tabId : undefined
    );
  };
  window.addEventListener('message', handleMessage);

  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.addListener) {
    try {
      const maybePromise = webViewPlugin.addListener('shieldBlocked', (evt) => {
        if (removed) return;
        const kind = evt?.kind === 'redirect' ? 'redirect' : 'ad';
        onShieldEvent(kind, evt?.url || '', evt?.tabId || undefined);
      });
      if (
        maybePromise &&
        typeof (maybePromise as Promise<CapacitorListenerHandle>).then ===
          'function'
      ) {
        void (maybePromise as Promise<CapacitorListenerHandle>).then((handle) => {
          if (removed) {
            void handle.remove();
          } else {
            nativeHandle = handle;
          }
        });
      } else {
        nativeHandle = maybePromise as CapacitorListenerHandle;
      }
    } catch {
      // Safe fallback in web preview
    }
  }

  return () => {
    removed = true;
    window.removeEventListener('message', handleMessage);
    if (nativeHandle) {
      void nativeHandle.remove();
    }
  };
}

export async function syncNativeSitePermissions(
  permissions: SitePermissions
): Promise<void> {
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.setSitePermissions) {
    await webViewPlugin.setSitePermissions(permissions);
  }
}

export async function clearBrowserCookiesAndCache(options: {
  cookies: boolean;
  cache: boolean;
}): Promise<void> {
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.clearBrowsingData) {
    await webViewPlugin.clearBrowsingData(options);
  }

  if (options.cookies && typeof document !== 'undefined') {
    const cookies = document.cookie.split(';');
    for (const raw of cookies) {
      const eqPos = raw.indexOf('=');
      const name = (eqPos > -1 ? raw.slice(0, eqPos) : raw).trim();
      if (name) {
        document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/`;
      }
    }
  }

  if (options.cache && typeof window !== 'undefined' && 'caches' in window) {
    try {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    } catch {
      // Safe fallback when Cache API is unavailable
    }
  }
}

export async function syncNativeFindInPage(query: string): Promise<void> {
  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.findInPage) {
    await webViewPlugin.findInPage({ query });
  }
}

export async function savePageOfflineSnapshot(
  url: string,
  title: string
): Promise<string> {
  const safeBase = (title || 'orvix-page')
    .replace(/[^a-z0-9-_]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const filename = `${safeBase || 'saved_page'}.html`;

  const win = window as CapacitorWindow;
  const webViewPlugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (webViewPlugin?.savePageOffline) {
    await webViewPlugin.savePageOffline({ url, title });
    return filename;
  }

  const savedAt = new Date().toISOString();
  const escapedTitle = title.replace(/[<>&"]/g, '');
  const escapedUrl = url.replace(/[<>&"]/g, '');
  const snapshotHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapedTitle} — Saved Offline by Orvix Browser</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #121516; color: #e8eaed; max-width: 720px; margin: 40px auto; padding: 0 20px; line-height: 1.6; }
    a { color: #34d399; word-break: break-all; }
    .meta { color: #9aa0a6; font-size: 13px; margin-bottom: 24px; }
    .card { background: #1e2124; border: 1px solid rgba(255,255,255,0.1); border-radius: 16px; padding: 20px; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${escapedTitle}</h1>
    <p class="meta">Saved offline by Orvix Browser · ${savedAt}</p>
    <p>Original URL: <a href="${escapedUrl}">${escapedUrl}</a></p>
  </div>
</body>
</html>`;

  const blob = new Blob([snapshotHtml], { type: 'text/html;charset=utf-8' });
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);

  return filename;
}


/** Request an Android launcher-pinned shortcut for the current website. */
export async function pinNativeHomeScreenShortcut(options: {
  title: string;
  url: string;
  faviconUrl?: string;
}): Promise<boolean> {
  const win = window as CapacitorWindow;
  const plugin = win.Capacitor?.Plugins?.OrvixWebView;
  if (!plugin?.pinHomeScreenShortcut) return false;
  try {
    const result = await plugin.pinHomeScreenShortcut(options);
    return Boolean(result?.pinned);
  } catch {
    return false;
  }
}
