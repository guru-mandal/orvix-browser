import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Monitor,
  Shield,
  Copy,
  RefreshCw,
  Globe,
  Smartphone,
  ArrowLeft,
  ArrowRight,
  X,
} from 'lucide-react';
import {
  EMBED_FRIENDLY_SAMPLES,
  USER_AGENT_PROFILES,
  extractDomain,
  getActiveUserAgentString,
  isLikelyIframeBlocked,
} from '../constants/browser';
import {
  getRuntimePlatform,
  hasNativeOrvixWebView,
  isCapacitorNative,
  openInNativeBrowser,
  openNativeWebView,
  setNativeTabDesktopMode,
  setNativeWebViewVisible,
  updateNativeWebViewBounds,
} from '../services/capacitorBridge';
import {
  COSMETIC_ADBLOCK_CSS,
  buildShieldInjectionScript,
  isDomainWhitelisted,
} from '../services/adBlockEngine';
import { UserAgentProfile } from '../types/browser';
import { ContextMenuPayload } from './ContextMenuModal';
import { ImageDragSession } from './ImageDragActionBar';

interface WebViewportProps {
  tabId: string;
  url: string;
  reloadKey: number;
  isIncognito: boolean;
  overlayHidden: boolean;
  desktopSite: boolean;
  userAgent: UserAgentProfile;
  customUserAgent: string;
  customReferer?: string;
  adBlockEnabled: boolean;
  whitelistedDomains: string[];
  blockPopupsAndRedirects: boolean;
  antiFingerprint: boolean;
  forceDarkMode: boolean;
  forceIframe: boolean;
  swipeGestures: boolean;
  pageZoom: number;
  canGoBack: boolean;
  canGoForward: boolean;
  canCloseOnBack?: boolean;
  onLoadStart: () => void;
  onLoadEnd: () => void;
  onForceIframe: () => void;
  onNavigate: (url: string) => void;
  onCopyUrl: () => void;
  onBack: () => void;
  onForward: () => void;
  onRefresh: () => void;
  onContextMenuRequest?: (payload: ContextMenuPayload) => void;
  onScrollBarVisibilityChange?: (hidden: boolean) => void;
  onImageDragStart?: (session: ImageDragSession) => void;
  onImageDragMove?: (clientX: number, clientY: number) => void;
  onImageDragEnd?: (commit: boolean) => void;
}

type SwipeSide = 'left' | 'right';

interface ActiveSwipeState {
  side: SwipeSide;
  progress: number;
  pullPx: number;
  anchorY: number;
  ready: boolean;
}

interface GestureSession {
  pointerId: number;
  side: SwipeSide;
  startX: number;
  startY: number;
  lockedHorizontal: boolean;
  vibratedReady: boolean;
}

interface PullRefreshSession {
  pointerId: number;
  startX: number;
  startY: number;
  lockedVertical: boolean;
  vibratedReady: boolean;
}

const SWIPE_TRIGGER_PX = 72;
const SWIPE_MAX_VISUAL_PX = 96;
const HORIZONTAL_LOCK_PX = 10;
const EDGE_ZONE_PX = 36;
const PULL_REFRESH_TRIGGER_PX = 68;
const PULL_REFRESH_MAX_PX = 92;

function computeElasticPull(rawDistance: number): number {
  if (rawDistance <= 0) return 0;
  if (rawDistance <= SWIPE_TRIGGER_PX) {
    return rawDistance * 0.85;
  }
  const excess = rawDistance - SWIPE_TRIGGER_PX;
  const damped = SWIPE_TRIGGER_PX * 0.85 + Math.sqrt(excess) * 4.2;
  return Math.min(damped, SWIPE_MAX_VISUAL_PX);
}

export const WebViewport: React.FC<WebViewportProps> = ({
  tabId,
  url,
  reloadKey,
  isIncognito,
  overlayHidden,
  desktopSite,
  userAgent,
  customUserAgent,
  customReferer = '',
  adBlockEnabled,
  whitelistedDomains,
  blockPopupsAndRedirects,
  antiFingerprint,
  forceDarkMode,
  forceIframe,
  swipeGestures,
  pageZoom,
  canGoBack,
  canGoForward,
  canCloseOnBack = false,
  onLoadStart,
  onLoadEnd,
  onForceIframe,
  onNavigate,
  onCopyUrl,
  onBack,
  onForward,
  onRefresh,
  onContextMenuRequest,
  onScrollBarVisibilityChange,
  onImageDragStart,
  onImageDragMove,
  onImageDragEnd,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const gestureRef = useRef<GestureSession | null>(null);
  const pullSessionRef = useRef<PullRefreshSession | null>(null);
  const lastNavRef = useRef<{ tabId: string; reloadKey: number } | null>(null);
  const lastDesktopModeRef = useRef<{ tabId: string; desktopSite: boolean } | null>(null);
  const lastBoundsRef = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  const previewScrollRef = useRef<{
    downAccum: number;
    upAccum: number;
    hidden: boolean;
    ignoreUntil: number;
    lastBlockedScrollTop: number;
  }>({
    downAccum: 0,
    upAccum: 0,
    hidden: false,
    ignoreUntil: 0,
    lastBlockedScrollTop: 0,
  });
  const latestUrlRef = useRef<string>(url);
  latestUrlRef.current = url;
  const [containerWidth, setContainerWidth] = useState<number>(390);
  const [containerHeight, setContainerHeight] = useState<number>(640);
  const [activeSwipe, setActiveSwipe] = useState<ActiveSwipeState | null>(null);
  const [pullOffsetPx, setPullOffsetPx] = useState<number>(0);
  const [pullReady, setPullReady] = useState<boolean>(false);

  const isNative = isCapacitorNative();
  const useEmbeddedNativeWebView = hasNativeOrvixWebView();
  const runtimePlatform = getRuntimePlatform();
  const blockedInWebPreview = !isNative && !forceIframe && isLikelyIframeBlocked(url);

  const leftEdgeEnabled = swipeGestures && (canGoBack || canCloseOnBack);
  const rightEdgeEnabled = swipeGestures && canGoForward;
  const isClosingTabGesture = !canGoBack && canCloseOnBack;

  const activeUaInfo = USER_AGENT_PROFILES[userAgent];
  // Desktop mode must override the profile passed from general browser settings.
  // The native WebView only receives this User-Agent when it is created/reloaded.
  const activeUaString = desktopSite
    ? getActiveUserAgentString('desktop-windows', '')
    : getActiveUserAgentString(userAgent, customUserAgent);

  const handlePreviewScrollMetrics = useCallback(
    (scrollY: number, maxScrollY: number, deltaY: number) => {
      if (!onScrollBarVisibilityChange) return;
      const state = previewScrollRef.current;
      const now = performance.now();

      if (scrollY <= 10) {
        state.downAccum = 0;
        state.upAccum = 0;
        if (state.hidden) {
          state.hidden = false;
          state.ignoreUntil = now + 300;
          onScrollBarVisibilityChange(false);
        }
        return;
      }

      const tooShort = state.hidden ? maxScrollY <= 8 : maxScrollY <= 120;
      if (tooShort) {
        state.downAccum = 0;
        state.upAccum = 0;
        if (state.hidden) {
          state.hidden = false;
          state.ignoreUntil = now + 300;
          onScrollBarVisibilityChange(false);
        }
        return;
      }

      if (now < state.ignoreUntil) return;

      if (deltaY > 0) {
        state.downAccum += deltaY;
        state.upAccum = 0;
        if (!state.hidden && state.downAccum >= 12) {
          state.hidden = true;
          state.downAccum = 0;
          state.ignoreUntil = now + 300;
          onScrollBarVisibilityChange(true);
        }
      } else if (deltaY < 0) {
        state.upAccum += -deltaY;
        state.downAccum = 0;
        if (state.hidden && state.upAccum >= 4) {
          state.hidden = false;
          state.upAccum = 0;
          state.ignoreUntil = now + 300;
          onScrollBarVisibilityChange(false);
        }
      }
    },
    [onScrollBarVisibilityChange]
  );

  const measureViewportBounds = useCallback(() => {
    const el = containerRef.current;
    if (!el) {
      return { x: 0, y: 92, width: window.innerWidth, height: Math.max(200, window.innerHeight - 92) };
    }
    const rect = el.getBoundingClientRect();
    return {
      x: Math.max(0, Math.round(rect.left)),
      y: Math.max(0, Math.round(rect.top)),
      width: Math.max(1, Math.round(rect.width)),
      height: Math.max(1, Math.round(rect.height)),
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      setContainerWidth(el.clientWidth || 390);
      setContainerHeight(el.clientHeight || 640);
      if (useEmbeddedNativeWebView) {
        const nextBounds = measureViewportBounds();
        const prev = lastBoundsRef.current;
        if (
          !prev ||
          prev.x !== nextBounds.x ||
          prev.y !== nextBounds.y ||
          prev.width !== nextBounds.width ||
          prev.height !== nextBounds.height
        ) {
          lastBoundsRef.current = nextBounds;
          void updateNativeWebViewBounds(nextBounds);
        }
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [useEmbeddedNativeWebView, measureViewportBounds]);

  // Mount & navigate native Android WebView directly below the Orvix top bar (no iframe!).
  // IMPORTANT: Do NOT depend on `url` here — native redirects update `url` via onPageStarted /
  // doUpdateVisitedHistory / onPageFinished, and calling openNativeWebView back on every `url`
  // change would abort active HTTP 301/302 redirect chains and reset the URL bar.
  useEffect(() => {
    if (!isNative) return;
    const prev = lastNavRef.current;
    const isSameTab = prev?.tabId === tabId;
    const shouldLoad = !prev || (isSameTab && prev.reloadKey !== reloadKey);
    const forceReload = Boolean(isSameTab && prev && prev.reloadKey !== reloadKey);
    lastNavRef.current = { tabId, reloadKey };

    const targetUrl = latestUrlRef.current;
    if (useEmbeddedNativeWebView) {
      const bounds = measureViewportBounds();
      const previousDesktopMode = lastDesktopModeRef.current;
      const desktopModeChanged =
        !previousDesktopMode ||
        previousDesktopMode.tabId !== tabId ||
        previousDesktopMode.desktopSite !== desktopSite;
      lastDesktopModeRef.current = { tabId, desktopSite };
      void (async () => {
        if (desktopModeChanged) {
          await setNativeTabDesktopMode(
            tabId,
            desktopSite,
            Boolean(previousDesktopMode && previousDesktopMode.tabId === tabId)
          );
        }
        await openNativeWebView({
          tabId,
          url: targetUrl,
          isIncognito,
          bounds,
          visible: !overlayHidden,
          shouldLoad,
          forceReload,
          userAgent: activeUaString,
          referer: customReferer,
        });
      })();
    } else if (shouldLoad && targetUrl) {
      // Fallback when running in Capacitor without the custom Java plugin: use @capacitor/browser
      void openInNativeBrowser(targetUrl, isIncognito ? '#221A3B' : '#1e2124');
      onLoadEnd();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNative, useEmbeddedNativeWebView, tabId, reloadKey, isIncognito, desktopSite, activeUaString, customReferer]);

  // Hide native Android WebView whenever any Orvix overlay/menu/focus panel opens
  useEffect(() => {
    if (!useEmbeddedNativeWebView) return;
    void setNativeWebViewVisible(!overlayHidden);
    if (!overlayHidden) {
      void updateNativeWebViewBounds(measureViewportBounds());
    }
  }, [useEmbeddedNativeWebView, overlayHidden, measureViewportBounds]);

  // Hide native Android WebView whenever WebViewport unmounts (switching to Home or Downloads)
  useEffect(() => {
    if (!useEmbeddedNativeWebView) return;
    return () => {
      void setNativeWebViewVisible(false);
    };
  }, [useEmbeddedNativeWebView]);

  useEffect(() => {
    gestureRef.current = null;
    pullSessionRef.current = null;
    previewScrollRef.current = {
      downAccum: 0,
      upAccum: 0,
      hidden: false,
      ignoreUntil: 0,
      lastBlockedScrollTop: 0,
    };
    setActiveSwipe(null);
    setPullOffsetPx(0);
    setPullReady(false);

    if (isNative) {
      // Native WebView drives loading state strictly via onPageStarted / onPageFinished
      return;
    }

    if (!blockedInWebPreview) {
      onLoadStart();
      const fallbackTimer = window.setTimeout(() => {
        onLoadEnd();
      }, 4500);
      return () => window.clearTimeout(fallbackTimer);
    } else {
      onLoadEnd();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, reloadKey, blockedInWebPreview, isNative, useEmbeddedNativeWebView]);

  const cancelGesture = useCallback(() => {
    gestureRef.current = null;
    setActiveSwipe(null);
  }, []);

  const beginEdgeGesture = useCallback(
    (side: SwipeSide, e: React.PointerEvent<HTMLElement>) => {
      if (!swipeGestures) return;
      if (side === 'left' && !leftEdgeEnabled) return;
      if (side === 'right' && !rightEdgeEnabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const rect = containerRef.current?.getBoundingClientRect();
      const relY = rect ? e.clientY - rect.top : containerHeight / 2;
      const clampedY = Math.max(64, Math.min(containerHeight - 64, relY));

      gestureRef.current = {
        pointerId: e.pointerId,
        side,
        startX: e.clientX,
        startY: e.clientY,
        lockedHorizontal: false,
        vibratedReady: false,
      };

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture unsupported
      }

      setActiveSwipe({
        side,
        progress: 0,
        pullPx: 0,
        anchorY: clampedY,
        ready: false,
      });
    },
    [swipeGestures, leftEdgeEnabled, rightEdgeEnabled, containerHeight]
  );

  const handleContainerPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!swipeGestures || gestureRef.current) return;
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;

      const localX = e.clientX - rect.left;
      if (localX <= EDGE_ZONE_PX && leftEdgeEnabled) {
        beginEdgeGesture('left', e);
      } else if (localX >= rect.width - EDGE_ZONE_PX && rightEdgeEnabled) {
        beginEdgeGesture('right', e);
      }
    },
    [swipeGestures, leftEdgeEnabled, rightEdgeEnabled, beginEdgeGesture]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const session = gestureRef.current;
      if (!session || session.pointerId !== e.pointerId) return;

      const rawDx =
        session.side === 'left'
          ? e.clientX - session.startX
          : session.startX - e.clientX;
      const absDy = Math.abs(e.clientY - session.startY);

      if (!session.lockedHorizontal) {
        if (absDy > 14 && absDy > Math.max(0, rawDx) * 1.35) {
          cancelGesture();
          return;
        }
        if (rawDx >= HORIZONTAL_LOCK_PX) {
          session.lockedHorizontal = true;
        } else {
          return;
        }
      }

      const clampedDx = Math.max(0, rawDx);
      const progress = Math.min(1, clampedDx / SWIPE_TRIGGER_PX);
      const ready = clampedDx >= SWIPE_TRIGGER_PX;
      const pullPx = computeElasticPull(clampedDx);

      if (ready && !session.vibratedReady) {
        session.vibratedReady = true;
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          try {
            navigator.vibrate(10);
          } catch {
            // Haptics unavailable
          }
        }
      } else if (!ready && session.vibratedReady) {
        session.vibratedReady = false;
      }

      const rect = containerRef.current?.getBoundingClientRect();
      const relY = rect ? e.clientY - rect.top : containerHeight / 2;
      const clampedY = Math.max(64, Math.min(containerHeight - 64, relY));

      setActiveSwipe({
        side: session.side,
        progress,
        pullPx,
        anchorY: clampedY,
        ready,
      });
    },
    [cancelGesture, containerHeight]
  );

  const finishEdgeGesture = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const session = gestureRef.current;
      if (!session || session.pointerId !== e.pointerId) return;

      const rawDx =
        session.side === 'left'
          ? e.clientX - session.startX
          : session.startX - e.clientX;
      const shouldTrigger = session.lockedHorizontal && rawDx >= SWIPE_TRIGGER_PX;
      const side = session.side;

      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Safe cleanup
      }

      gestureRef.current = null;
      setActiveSwipe(null);

      if (shouldTrigger) {
        if (side === 'left') {
          onBack();
        } else {
          onForward();
        }
      }
    },
    [onBack, onForward]
  );

  // Pull-to-Refresh gesture handlers (works over cross-origin iframe via top edge rail + container top)
  const cancelPullRefresh = useCallback(() => {
    pullSessionRef.current = null;
    setPullOffsetPx(0);
    setPullReady(false);
  }, []);

  const beginPullRefresh = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (gestureRef.current) return;
    pullSessionRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lockedVertical: false,
      vibratedReady: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
  }, []);

  const movePullRefresh = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const session = pullSessionRef.current;
      if (!session || session.pointerId !== e.pointerId) return;

      const rawDy = e.clientY - session.startY;
      const absDx = Math.abs(e.clientX - session.startX);

      if (!session.lockedVertical) {
        if (absDx > 16 && absDx > Math.max(0, rawDy) * 1.25) {
          cancelPullRefresh();
          return;
        }
        if (rawDy >= 10) {
          session.lockedVertical = true;
        } else {
          return;
        }
      }

      const clampedDy = Math.max(0, rawDy);
      const damped =
        clampedDy <= PULL_REFRESH_TRIGGER_PX
          ? clampedDy * 0.85
          : Math.min(
              PULL_REFRESH_MAX_PX,
              PULL_REFRESH_TRIGGER_PX * 0.85 +
                Math.sqrt(clampedDy - PULL_REFRESH_TRIGGER_PX) * 4
            );
      const ready = clampedDy >= PULL_REFRESH_TRIGGER_PX;

      if (ready && !session.vibratedReady) {
        session.vibratedReady = true;
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          try {
            navigator.vibrate(10);
          } catch {
            // Haptics unavailable
          }
        }
      } else if (!ready && session.vibratedReady) {
        session.vibratedReady = false;
      }

      setPullOffsetPx(damped);
      setPullReady(ready);
    },
    [cancelPullRefresh]
  );

  const finishPullRefresh = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const session = pullSessionRef.current;
      if (!session || session.pointerId !== e.pointerId) return;
      const rawDy = e.clientY - session.startY;
      const shouldRefresh =
        session.lockedVertical && rawDy >= PULL_REFRESH_TRIGGER_PX;

      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Safe cleanup
      }

      pullSessionRef.current = null;
      setPullOffsetPx(0);
      setPullReady(false);

      if (shouldRefresh) {
        onRefresh();
      }
    },
    [onRefresh]
  );

  const handleNativeOpen = async () => {
    await openInNativeBrowser(url, isIncognito ? '#221A3B' : '#1e2124');
  };

  const domain = extractDomain(url);
  const desktopVirtualWidth = 1280;
  const desktopScale =
    desktopSite && containerWidth < desktopVirtualWidth
      ? containerWidth / desktopVirtualWidth
      : 1;
  const zoomScale = Math.max(0.5, Math.min(2, pageZoom / 100));
  const effectiveScale = desktopSite ? desktopScale * zoomScale : zoomScale;
  const isScaled = desktopSite || pageZoom !== 100;

  const isCurrentWhitelisted = isDomainWhitelisted(url, whitelistedDomains);
  const blockPopups =
    (adBlockEnabled && !isCurrentWhitelisted) || blockPopupsAndRedirects;
  const iframeSandbox = blockPopups
    ? 'allow-scripts allow-same-origin allow-forms allow-presentation'
    : 'allow-scripts allow-same-origin allow-forms allow-popups allow-presentation';

  const resolveContextTarget = useCallback(
    (target: EventTarget | null, pageUrl: string): ContextMenuPayload | null => {
      if (!(target instanceof Element)) return null;
      const img = target.closest('img') as HTMLImageElement | null;
      const anchor = target.closest('a[href]') as HTMLAnchorElement | null;

      const imageSrc = img?.currentSrc || img?.src || '';
      const anchorHref = anchor?.href || '';

      if (imageSrc) {
        return {
          kind: 'image',
          imageUrl: imageSrc,
          linkUrl: anchorHref || undefined,
          title:
            img?.alt?.trim() ||
            img?.title?.trim() ||
            anchor?.textContent?.trim() ||
            undefined,
          pageUrl,
        };
      }

      if (anchorHref && !anchorHref.startsWith('javascript:')) {
        return {
          kind: 'link',
          linkUrl: anchorHref,
          title:
            anchor?.title?.trim() ||
            anchor?.textContent?.trim().slice(0, 80) ||
            undefined,
          pageUrl,
        };
      }

      return null;
    },
    []
  );

  const handleDomContextMenu = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (!onContextMenuRequest) return;
      const payload = resolveContextTarget(e.target, url);
      if (payload) {
        e.preventDefault();
        onContextMenuRequest(payload);
      }
    },
    [onContextMenuRequest, resolveContextTarget, url]
  );

  const injectShieldIntoAccessibleFrame = useCallback(() => {
    const frame = iframeRef.current;
    if (!frame) return;
    try {
      const doc = frame.contentDocument;
      if (!doc) return;

      if (adBlockEnabled && !isCurrentWhitelisted) {
        if (!doc.getElementById('orvix-shield-css')) {
          const style = doc.createElement('style');
          style.id = 'orvix-shield-css';
          style.textContent = COSMETIC_ADBLOCK_CSS;
          (doc.head || doc.documentElement)?.appendChild(style);
        }
        if (!doc.getElementById('orvix-shield-script')) {
          const script = doc.createElement('script');
          script.id = 'orvix-shield-script';
          script.textContent = buildShieldInjectionScript([], whitelistedDomains);
          (doc.head || doc.documentElement)?.appendChild(script);
        }
      }

      const resolveDraggableImage = (
        target: EventTarget | null,
        win: Window
      ): { imageUrl: string; title?: string } | null => {
        if (!(target instanceof Element)) return null;
        let cur: Element | null = target;
        for (let depth = 0; depth < 5 && cur; depth += 1, cur = cur.parentElement) {
          if (cur.tagName === 'IMG') {
            const img = cur as HTMLImageElement;
            const src =
              img.currentSrc ||
              img.src ||
              img.getAttribute('data-src') ||
              img.getAttribute('src') ||
              '';
            const rect = img.getBoundingClientRect();
            if (src && !/^about:/i.test(src) && rect.width >= 16 && rect.height >= 16) {
              try {
                return {
                  imageUrl: new URL(src, win.location.href).href,
                  title: (img.alt || img.title || '').trim() || undefined,
                };
              } catch {
                return { imageUrl: src, title: (img.alt || img.title || '').trim() || undefined };
              }
            }
          }
          if (cur.tagName === 'PICTURE') {
            const picImg = cur.querySelector('img');
            if (picImg) {
              const psrc = picImg.currentSrc || picImg.src || picImg.getAttribute('src') || '';
              if (psrc) {
                try {
                  return {
                    imageUrl: new URL(psrc, win.location.href).href,
                    title: (picImg.alt || picImg.title || '').trim() || undefined,
                  };
                } catch {
                  return { imageUrl: psrc, title: (picImg.alt || picImg.title || '').trim() || undefined };
                }
              }
            }
          }
          try {
            const bg = win.getComputedStyle(cur).backgroundImage;
            if (bg && bg !== 'none' && bg.includes('url(')) {
              const match = bg.match(/url\(\s*(['"]?)(.*?)\1\s*\)/i);
              const rawBg = match?.[2];
              const rect = cur.getBoundingClientRect();
              if (rawBg && !/^about:/i.test(rawBg) && rect.width >= 24 && rect.height >= 24) {
                try {
                  return {
                    imageUrl: new URL(rawBg, win.location.href).href,
                    title:
                      (cur.getAttribute('aria-label') || cur.getAttribute('title') || '').trim() ||
                      undefined,
                  };
                } catch {
                  return { imageUrl: rawBg };
                }
              }
            }
          } catch {
            // Ignore computed style issues
          }
        }
        return null;
      };

      // Attach web contextmenu, 520ms stationary hold, and 300ms image drag-and-drop listeners inside accessible frames
      const frameDocAny = doc as Document & { __orvixCtxBound?: boolean };
      if (!frameDocAny.__orvixCtxBound && (onContextMenuRequest || onImageDragStart)) {
        frameDocAny.__orvixCtxBound = true;
        let holdTimer: number | null = null;
        let dragArmTimer: number | null = null;
        let dragArmed = false;
        let dragActive = false;
        let activeImage: { imageUrl: string; title?: string } | null = null;
        let startX = 0;
        let startY = 0;
        let activePointerId: number | null = null;

        const toTopCoords = (cx: number, cy: number) => {
          const rect = frame.getBoundingClientRect();
          const scaleX = frame.offsetWidth ? rect.width / frame.offsetWidth : 1;
          const scaleY = frame.offsetHeight ? rect.height / frame.offsetHeight : 1;
          return {
            x: rect.left + cx * scaleX,
            y: rect.top + cy * scaleY,
          };
        };

        const resetDragTimers = (commitDrag: boolean) => {
          if (holdTimer) {
            window.clearTimeout(holdTimer);
            holdTimer = null;
          }
          if (dragArmTimer) {
            window.clearTimeout(dragArmTimer);
            dragArmTimer = null;
          }
          if (dragActive) {
            onImageDragEnd?.(commitDrag);
          }
          dragArmed = false;
          dragActive = false;
          activeImage = null;
          activePointerId = null;
        };

        doc.addEventListener(
          'contextmenu',
          (ev: MouseEvent) => {
            if (dragArmed || dragActive) {
              ev.preventDefault();
              return;
            }
            if (!onContextMenuRequest) return;
            const payload = resolveContextTarget(ev.target, frame.contentWindow?.location?.href || url);
            if (payload) {
              ev.preventDefault();
              onContextMenuRequest(payload);
            }
          },
          true
        );

        doc.addEventListener(
          'dragstart',
          (ev: DragEvent) => {
            if (dragArmed || dragActive) {
              ev.preventDefault();
            }
          },
          true
        );

        doc.addEventListener(
          'touchstart',
          (ev: TouchEvent) => {
            if (ev.touches.length !== 1) return;
            const touch = ev.touches[0];
            const pageUrl = frame.contentWindow?.location?.href || url;
            startX = touch.clientX;
            startY = touch.clientY;
            dragArmed = false;
            dragActive = false;
            activeImage =
              onImageDragStart && frame.contentWindow
                ? resolveDraggableImage(ev.target, frame.contentWindow)
                : null;
            if (dragArmTimer) window.clearTimeout(dragArmTimer);
            if (activeImage && /^(https?:|data:|blob:)/i.test(activeImage.imageUrl)) {
              dragArmTimer = window.setTimeout(() => {
                dragArmTimer = null;
                dragArmed = true;
              }, 300);
            }

            const payload = resolveContextTarget(ev.target, pageUrl);
            if (holdTimer) window.clearTimeout(holdTimer);
            if (payload && onContextMenuRequest) {
              holdTimer = window.setTimeout(() => {
                holdTimer = null;
                if (!dragActive) {
                  onContextMenuRequest(payload);
                }
              }, 520);
            }
          },
          { passive: true, capture: true }
        );

        doc.addEventListener(
          'touchmove',
          (ev: TouchEvent) => {
            if (ev.touches.length !== 1) return;
            const touch = ev.touches[0];
            const dist = Math.hypot(touch.clientX - startX, touch.clientY - startY);

            if (holdTimer && dist > 12) {
              window.clearTimeout(holdTimer);
              holdTimer = null;
            }

            if (dragActive) {
              if (ev.cancelable) ev.preventDefault();
              const pt = toTopCoords(touch.clientX, touch.clientY);
              onImageDragMove?.(pt.x, pt.y);
              return;
            }

            if (!dragArmed) {
              if (dragArmTimer && dist > 10) {
                window.clearTimeout(dragArmTimer);
                dragArmTimer = null;
                activeImage = null;
              }
              return;
            }

            if (dist >= 4 && activeImage && onImageDragStart) {
              dragActive = true;
              if (holdTimer) {
                window.clearTimeout(holdTimer);
                holdTimer = null;
              }
              if (ev.cancelable) ev.preventDefault();
              const pt = toTopCoords(touch.clientX, touch.clientY);
              onImageDragStart({
                imageUrl: activeImage.imageUrl,
                title: activeImage.title,
                pageUrl: frame.contentWindow?.location?.href || url,
                clientX: pt.x,
                clientY: pt.y,
              });
            }
          },
          { passive: false, capture: true }
        );

        doc.addEventListener(
          'touchend',
          () => resetDragTimers(true),
          { passive: true, capture: true }
        );
        doc.addEventListener(
          'touchcancel',
          () => resetDragTimers(false),
          { passive: true, capture: true }
        );

        // Mouse pointer support for Web Preview desktop testing
        doc.addEventListener(
          'pointerdown',
          (ev: PointerEvent) => {
            if (ev.pointerType !== 'mouse' || ev.button !== 0 || !onImageDragStart) return;
            const imgInfo = frame.contentWindow
              ? resolveDraggableImage(ev.target, frame.contentWindow)
              : null;
            if (!imgInfo || !/^(https?:|data:|blob:)/i.test(imgInfo.imageUrl)) return;
            activePointerId = ev.pointerId;
            startX = ev.clientX;
            startY = ev.clientY;
            activeImage = imgInfo;
            dragArmed = false;
            dragActive = false;
            if (dragArmTimer) window.clearTimeout(dragArmTimer);
            dragArmTimer = window.setTimeout(() => {
              dragArmTimer = null;
              dragArmed = true;
            }, 300);
          },
          true
        );

        doc.addEventListener(
          'pointermove',
          (ev: PointerEvent) => {
            if (ev.pointerType !== 'mouse' || activePointerId !== ev.pointerId) return;
            const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
            if (dragActive) {
              ev.preventDefault();
              const pt = toTopCoords(ev.clientX, ev.clientY);
              onImageDragMove?.(pt.x, pt.y);
              return;
            }
            if (!dragArmed) {
              if (dragArmTimer && dist > 10) {
                window.clearTimeout(dragArmTimer);
                dragArmTimer = null;
                activeImage = null;
                activePointerId = null;
              }
              return;
            }
            if (dist >= 4 && activeImage && onImageDragStart) {
              dragActive = true;
              ev.preventDefault();
              const pt = toTopCoords(ev.clientX, ev.clientY);
              onImageDragStart({
                imageUrl: activeImage.imageUrl,
                title: activeImage.title,
                pageUrl: frame.contentWindow?.location?.href || url,
                clientX: pt.x,
                clientY: pt.y,
              });
            }
          },
          true
        );

        doc.addEventListener(
          'pointerup',
          (ev: PointerEvent) => {
            if (ev.pointerType === 'mouse' && activePointerId === ev.pointerId) {
              resetDragTimers(true);
            }
          },
          true
        );
        doc.addEventListener(
          'pointercancel',
          (ev: PointerEvent) => {
            if (ev.pointerType === 'mouse' && activePointerId === ev.pointerId) {
              resetDragTimers(false);
            }
          },
          true
        );
      }

      const frameScrollFlag = doc as Document & { __orvixScrollBound?: boolean };
      if (!frameScrollFlag.__orvixScrollBound && frame.contentWindow) {
        frameScrollFlag.__orvixScrollBound = true;
        const win = frame.contentWindow;
        let lastDocY = win.scrollY || doc.documentElement?.scrollTop || 0;
        const lastInnerY = new WeakMap<Element, number>();

        win.addEventListener(
          'scroll',
          () => {
            const currentY = win.scrollY || doc.documentElement?.scrollTop || doc.body?.scrollTop || 0;
            const maxY = Math.max(
              0,
              (doc.documentElement?.scrollHeight || doc.body?.scrollHeight || 0) - win.innerHeight
            );
            const dy = currentY - lastDocY;
            lastDocY = currentY;
            handlePreviewScrollMetrics(currentY, maxY, dy);
          },
          { passive: true }
        );

        doc.addEventListener(
          'scroll',
          (ev: Event) => {
            const target = ev.target;
            if (
              !(target instanceof Element) ||
              target === doc.documentElement ||
              target === doc.body
            ) {
              return;
            }
            if (target.clientHeight < win.innerHeight * 0.65 || target.scrollHeight - target.clientHeight <= 120) {
              return;
            }
            const currentY = target.scrollTop || 0;
            const prevY = lastInnerY.get(target) ?? currentY;
            lastInnerY.set(target, currentY);
            handlePreviewScrollMetrics(
              currentY,
              Math.max(0, target.scrollHeight - target.clientHeight),
              currentY - prevY
            );
          },
          { passive: true, capture: true }
        );
      }
    } catch {
      // Cross-origin frame: sandbox + native Capacitor WebView injection enforce full protection
    }
  }, [
    adBlockEnabled,
    isCurrentWhitelisted,
    whitelistedDomains,
    onContextMenuRequest,
    onImageDragStart,
    onImageDragMove,
    onImageDragEnd,
    resolveContextTarget,
    handlePreviewScrollMetrics,
    url,
  ]);

  const renderPullToRefreshLayer = () => (
    <>
      <div
        aria-hidden="true"
        onPointerDown={beginPullRefresh}
        onPointerMove={movePullRefresh}
        onPointerUp={finishPullRefresh}
        onPointerCancel={cancelPullRefresh}
        style={{ touchAction: 'pan-x' }}
        className="absolute inset-x-8 top-0 h-7 z-20 select-none"
      />

      {pullOffsetPx > 6 && (
        <div
          role="status"
          aria-live="polite"
          aria-label={pullReady ? 'Release to refresh page' : 'Pull down to refresh'}
          className={`pointer-events-none absolute top-0 left-1/2 z-30 flex items-center justify-center w-10 h-10 rounded-full border shadow-lg backdrop-blur-md transition-colors ${
            pullReady
              ? isIncognito
                ? 'bg-violet-600 text-white border-violet-300/60'
                : 'bg-emerald-600 text-white border-emerald-300/60'
              : 'bg-white/95 dark:bg-[#1e2124]/95 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/15'
          }`}
          style={{
            transform: `translate3d(-50%, ${pullOffsetPx - 28}px, 0) scale(${
              pullReady ? 1.05 : 0.92
            })`,
            opacity: Math.min(1, pullOffsetPx / 32),
          }}
        >
          <RefreshCw
            className="w-[18px] h-[18px]"
            style={{
              transform: `rotate(${Math.round(pullOffsetPx * 3.2)}deg)`,
            }}
          />
        </div>
      )}
    </>
  );

  const renderEdgeSwipeLayer = () => {
    if (!swipeGestures) return null;

    const ringRadius = 19;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const dashOffset = activeSwipe
      ? ringCircumference * (1 - activeSwipe.progress)
      : ringCircumference;

    const puckActiveClasses =
      activeSwipe?.side === 'left' && isClosingTabGesture
        ? 'bg-rose-600 text-white border-rose-400/60 shadow-rose-950/40'
        : isIncognito
        ? 'bg-violet-600 text-white border-violet-300/60 shadow-violet-950/50'
        : 'bg-emerald-600 text-white border-emerald-300/60 shadow-emerald-950/40';

    const puckIdleClasses = isIncognito
      ? 'bg-[#22193B]/95 text-violet-200 border-[#3B2D61] shadow-black/40'
      : 'bg-white/95 dark:bg-[#1e2124]/95 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/15 shadow-black/20';

    return (
      <>
        {activeSwipe && activeSwipe.pullPx > 0 && (
          <div
            aria-hidden="true"
            className="absolute inset-0 z-10 pointer-events-auto"
          />
        )}

        {leftEdgeEnabled && (
          <div
            aria-hidden="true"
            onPointerDown={(e) => beginEdgeGesture('left', e)}
            onPointerMove={handlePointerMove}
            onPointerUp={finishEdgeGesture}
            onPointerCancel={cancelGesture}
            style={{ touchAction: 'pan-y' }}
            className="absolute inset-y-0 left-0 w-6 sm:w-7 z-20 cursor-grab active:cursor-grabbing select-none"
          />
        )}

        {rightEdgeEnabled && (
          <div
            aria-hidden="true"
            onPointerDown={(e) => beginEdgeGesture('right', e)}
            onPointerMove={handlePointerMove}
            onPointerUp={finishEdgeGesture}
            onPointerCancel={cancelGesture}
            style={{ touchAction: 'pan-y' }}
            className="absolute inset-y-0 right-0 w-6 sm:w-7 z-20 cursor-grab active:cursor-grabbing select-none"
          />
        )}

        {activeSwipe && activeSwipe.pullPx > 4 && (
          <>
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0 z-20 w-16 transition-opacity duration-100 ${
                activeSwipe.side === 'left'
                  ? 'left-0 bg-gradient-to-r'
                  : 'right-0 bg-gradient-to-l'
              } ${
                activeSwipe.side === 'left' && isClosingTabGesture
                  ? 'from-rose-500/18 to-transparent'
                  : isIncognito
                  ? 'from-violet-500/20 to-transparent'
                  : 'from-emerald-500/18 to-transparent'
              }`}
              style={{ opacity: Math.min(1, activeSwipe.progress * 1.1) }}
            />

            <div
              role="status"
              aria-live="polite"
              aria-label={
                activeSwipe.side === 'left'
                  ? isClosingTabGesture
                    ? 'Release to close tab'
                    : 'Release to go back'
                  : 'Release to go forward'
              }
              className={`pointer-events-none absolute z-30 flex items-center justify-center w-11 h-11 rounded-full border shadow-lg backdrop-blur-md transition-colors duration-150 ${
                activeSwipe.ready ? puckActiveClasses : puckIdleClasses
              }`}
              style={{
                top: `${activeSwipe.anchorY - 22}px`,
                left: activeSwipe.side === 'left' ? '-22px' : undefined,
                right: activeSwipe.side === 'right' ? '-22px' : undefined,
                opacity: Math.min(1, 0.25 + activeSwipe.progress * 0.9),
                transform: `translate3d(${
                  activeSwipe.side === 'left'
                    ? activeSwipe.pullPx
                    : -activeSwipe.pullPx
                }px, 0, 0) scale(${
                  activeSwipe.ready ? 1.08 : 0.88 + activeSwipe.progress * 0.12
                })`,
              }}
            >
              <svg
                className="absolute inset-0 w-full h-full -rotate-90"
                viewBox="0 0 44 44"
                aria-hidden="true"
              >
                <circle
                  cx="22"
                  cy="22"
                  r={ringRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity={activeSwipe.ready ? 0.35 : 0.28}
                  strokeWidth="2.2"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="round"
                />
              </svg>

              {activeSwipe.side === 'left' ? (
                isClosingTabGesture ? (
                  <X className="w-[18px] h-[18px] relative z-10" />
                ) : (
                  <ArrowLeft className="w-[18px] h-[18px] relative z-10" />
                )
              ) : (
                <ArrowRight className="w-[18px] h-[18px] relative z-10" />
              )}
            </div>
          </>
        )}
      </>
    );
  };

  // Native Capacitor Android container: native Android WebView renders directly in this rect (never iframe)
  if (isNative) {
    return (
      <div
        ref={containerRef}
        className={`orvix-native-viewport-surface relative flex-1 flex flex-col items-center justify-center overflow-hidden ${
          isIncognito
            ? 'bg-[#140E24] text-violet-100'
            : 'bg-[#121516] text-[#E8EAED]'
        }`}
      >
        {!useEmbeddedNativeWebView ? (
          <div className="w-full max-w-sm mx-4 rounded-3xl border border-white/10 bg-[#1e2124] p-6 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <Globe className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold truncate">{domain}</h2>
              <p className="mt-1 text-xs font-mono text-[#9AA0A6] truncate">
                {url}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleNativeOpen()}
              className="w-full inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Open in In-App Browser</span>
            </button>
          </div>
        ) : (
          <div className="orvix-native-viewport-placeholder flex flex-col items-center gap-2.5 text-center px-6 opacity-60 select-none">
            <Globe className="w-7 h-7 text-emerald-400 animate-pulse" />
            <p className="text-xs font-mono truncate max-w-[260px]">{domain}</p>
          </div>
        )}
      </div>
    );
  }

  if (blockedInWebPreview) {
    return (
      <div
        ref={containerRef}
        onPointerDown={(e) => {
          handleContainerPointerDown(e);
          if (
            !gestureRef.current &&
            containerRef.current &&
            containerRef.current.scrollTop <= 0
          ) {
            beginPullRefresh(e);
          }
        }}
        onPointerMove={(e) => {
          handlePointerMove(e);
          movePullRefresh(e);
        }}
        onPointerUp={(e) => {
          finishEdgeGesture(e);
          finishPullRefresh(e);
        }}
        onPointerCancel={() => {
          cancelGesture();
          cancelPullRefresh();
        }}
        onContextMenu={handleDomContextMenu}
        onScroll={(e) => {
          const el = e.currentTarget;
          const st = el.scrollTop || 0;
          const maxY = Math.max(0, el.scrollHeight - el.clientHeight);
          const dy = st - previewScrollRef.current.lastBlockedScrollTop;
          previewScrollRef.current.lastBlockedScrollTop = st;
          handlePreviewScrollMetrics(st, maxY, dy);
        }}
        className={`relative flex-1 flex flex-col items-center justify-center p-5 sm:p-8 overflow-y-auto ${
          isIncognito
            ? 'bg-[#140E24] text-violet-50'
            : 'bg-[#F8FAFC] dark:bg-[#121516] text-slate-900 dark:text-[#E8EAED]'
        }`}
      >
        {renderPullToRefreshLayer()}
        {renderEdgeSwipeLayer()}

        <div
          className={`w-full max-w-lg rounded-3xl border p-6 sm:p-7 ${
            isIncognito
              ? 'bg-[#211938] border-[#382B5E]'
              : 'bg-white dark:bg-[#1e2124] border-slate-200 dark:border-white/10'
          }`}
          style={
            pageZoom !== 100
              ? {
                  transform: `scale(${zoomScale})`,
                  transformOrigin: 'center center',
                }
              : undefined
          }
        >
          <div className="flex items-start gap-3.5 mb-4">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                isIncognito
                  ? 'bg-violet-500/20 text-violet-300'
                  : 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              <Globe className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-lg font-bold tracking-tight truncate">
                {domain}
              </h2>
              <p className="font-mono text-xs text-slate-500 dark:text-[#9AA0A6] truncate mt-0.5">
                {url}
              </p>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-slate-600 dark:text-[#BDC1C6] mb-5">
            This site blocks embedded web iframes via X-Frame-Options or CSP headers in browser preview mode. When wrapped in Capacitor for Android APK, Orvix Browser loads it directly inside the native Android WebView without restriction.
          </p>

          {/* Clean unboxed runtime metadata */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-[#9AA0A6] pb-5 mb-5 border-b border-slate-200/80 dark:border-white/10">
            <span className="inline-flex items-center gap-1">
              {userAgent === 'desktop-windows' ? (
                <Monitor className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Smartphone className="w-3.5 h-3.5 text-slate-400" />
              )}
              {activeUaInfo.shortLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Shield className="w-3.5 h-3.5 text-emerald-500" />
              {adBlockEnabled ? 'AdBlocker On' : 'AdBlocker Off'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Runtime:{' '}
              {runtimePlatform === 'web' ? 'Web Preview' : 'Capacitor Native'}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                if (isNative) {
                  void handleNativeOpen();
                }
              }}
              className={`flex-1 inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl text-sm font-semibold text-white transition-all active:scale-[0.98] whitespace-nowrap ${
                isIncognito
                  ? 'bg-violet-600 hover:bg-violet-500'
                  : 'bg-emerald-600 hover:bg-emerald-500'
              }`}
            >
              <ExternalLink className="w-4 h-4" />
              <span>Open Externally</span>
            </a>

            <button
              type="button"
              onClick={onForceIframe}
              className={`inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl text-sm font-medium border transition-all active:scale-[0.98] whitespace-nowrap ${
                isIncognito
                  ? 'border-[#3E2F66] text-violet-200 hover:bg-white/5'
                  : 'border-slate-200 dark:border-white/15 text-slate-700 dark:text-[#E8EAED] hover:bg-slate-100 dark:hover:bg-white/10'
              }`}
            >
              <RefreshCw className="w-4 h-4" />
              <span>Try Embed</span>
            </button>

            <button
              type="button"
              onClick={onCopyUrl}
              aria-label="Copy URL"
              className={`inline-flex items-center justify-center h-11 w-full sm:w-11 rounded-xl border transition-all active:scale-[0.98] ${
                isIncognito
                  ? 'border-[#3E2F66] text-violet-200 hover:bg-white/5'
                  : 'border-slate-200 dark:border-white/15 text-slate-700 dark:text-[#E8EAED] hover:bg-slate-100 dark:hover:bg-white/10'
              }`}
            >
              <Copy className="w-4 h-4" />
              <span className="sm:hidden ml-2 text-sm font-medium">Copy URL</span>
            </button>
          </div>

          <p className="mt-4 font-mono text-[11px] text-slate-400 dark:text-[#9AA0A6]/75 truncate">
            UA: {activeUaString}
          </p>

          <div className="mt-5 pt-4 border-t border-slate-200/70 dark:border-white/10 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-[#9AA0A6]">
            <span>Or test live embed:</span>
            {EMBED_FRIENDLY_SAMPLES.map((sample, idx) => (
              <React.Fragment key={sample.url}>
                {idx > 0 && <span aria-hidden="true">·</span>}
                <button
                  type="button"
                  onClick={() => onNavigate(sample.url)}
                  className="font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  {sample.title}
                </button>
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onPointerDown={handleContainerPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishEdgeGesture}
      onPointerCancel={cancelGesture}
      className="relative flex-1 flex flex-col overflow-hidden bg-white dark:bg-[#121516]"
    >
      {renderPullToRefreshLayer()}
      {renderEdgeSwipeLayer()}

      <div className="relative flex-1 w-full overflow-auto">
        <iframe
          ref={iframeRef}
          key={`${url}-${reloadKey}-${blockPopups ? 'shield' : 'open'}-${
            antiFingerprint ? 'noref' : 'ref'
          }`}
          src={url}
          title={domain}
          onLoad={() => {
            injectShieldIntoAccessibleFrame();
            onLoadEnd();
          }}
          onError={() => {
            onLoadEnd();
          }}
          sandbox={iframeSandbox}
          referrerPolicy={
            antiFingerprint ? 'no-referrer' : 'strict-origin-when-cross-origin'
          }
          className="border-0 bg-white block"
          style={
            isScaled
              ? {
                  width: desktopSite
                    ? `${desktopVirtualWidth}px`
                    : `${Math.round(100 / zoomScale)}%`,
                  height: `${Math.round(100 / effectiveScale)}%`,
                  transform: `scale(${effectiveScale})`,
                  transformOrigin: 'top left',
                  filter: forceDarkMode
                    ? 'invert(0.9) hue-rotate(180deg)'
                    : undefined,
                }
              : {
                  width: '100%',
                  height: '100%',
                  filter: forceDarkMode
                    ? 'invert(0.9) hue-rotate(180deg)'
                    : undefined,
                }
          }
        />
      </div>
    </div>
  );
};
