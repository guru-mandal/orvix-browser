import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Plus,
  X,
  Pin,
  PinOff,
  EyeOff,
  Moon,
  Download,
} from 'lucide-react';
import { BrowserTab } from '../types/browser';
import {
  ORVIX_APP_ICON,
  isDownloadsInternalUrl,
} from '../constants/browser';

interface TabStripProps {
  tabs: BrowserTab[];
  activeTabId: string;
  isIncognito: boolean;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onTogglePinTab: (id: string) => void;
  onReorderTabs: (sourceId: string, targetId: string) => void;
  onNewTab: () => void;
}

const LONG_PRESS_DRAG_MS = 250;
const MOVE_CANCEL_THRESHOLD_PX = 8;

export const TabStrip: React.FC<TabStripProps> = ({
  tabs,
  activeTabId,
  isIncognito,
  onSelectTab,
  onCloseTab,
  onTogglePinTab,
  onReorderTabs,
  onNewTab,
}) => {
  const [contextTabId, setContextTabId] = useState<string | null>(null);
  const [draggingTabId, setDraggingTabId] = useState<string | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const orderedTabsRef = useRef<BrowserTab[]>([]);

  const longPressTimerRef = useRef<number | null>(null);
  const pendingTabIdRef = useRef<string | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const pointerStartXRef = useRef<number>(0);
  const pointerStartYRef = useRef<number>(0);

  const isDraggingRef = useRef<boolean>(false);
  const draggingTabIdRef = useRef<string | null>(null);
  const dragAnchorClientXRef = useRef<number>(0);
  const lastPointerClientXRef = useRef<number>(0);
  const suppressNextClickRef = useRef<boolean>(false);

  // Keep pinned tabs compactly on the far left while preserving natural order
  const orderedTabs = [...tabs].sort(
    (a, b) => Number(b.isPinned) - Number(a.isPinned)
  );
  orderedTabsRef.current = orderedTabs;

  const activeIndex = orderedTabs.findIndex((t) => t.id === activeTabId);
  const contextTab = contextTabId
    ? tabs.find((t) => t.id === contextTabId) || null
    : null;

  useEffect(() => {
    if (!contextTabId) return;
    const closeMenu = () => setContextTabId(null);
    window.addEventListener('pointerdown', closeMenu);
    return () => window.removeEventListener('pointerdown', closeMenu);
  }, [contextTabId]);

  // Prevent native horizontal scroll conflicts while actively dragging a tab on touch devices
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const onTouchMove = (e: TouchEvent) => {
      if (isDraggingRef.current && e.cancelable) {
        e.preventDefault();
      }
    };
    container.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      container.removeEventListener('touchmove', onTouchMove);
    };
  }, []);

  // Automatically smooth-scroll the tab bar to the newly opened or selected active tab
  useEffect(() => {
    if (draggingTabId || !activeTabId) return;
    const container = scrollContainerRef.current;
    const activeEl = tabRefs.current.get(activeTabId);
    if (!container || !activeEl) return;

    const frameId = window.requestAnimationFrame(() => {
      const containerLeft = container.scrollLeft;
      const containerWidth = container.clientWidth;
      const tabLeft = activeEl.offsetLeft;
      const tabRight = tabLeft + activeEl.offsetWidth;
      const edgePadding = 12;

      if (tabLeft < containerLeft + edgePadding) {
        container.scrollTo({
          left: Math.max(0, tabLeft - edgePadding),
          behavior: 'smooth',
        });
      } else if (tabRight > containerLeft + containerWidth - edgePadding) {
        container.scrollTo({
          left: tabRight - containerWidth + edgePadding,
          behavior: 'smooth',
        });
      }
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [activeTabId, tabs.length, draggingTabId]);

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const applyDragTransform = useCallback((tabId: string, offsetX: number) => {
    const el = tabRefs.current.get(tabId);
    if (!el) return;
    el.style.transform = `translate3d(${offsetX}px, -2px, 0) scale(1.03)`;
  }, []);

  const clearDragTransform = useCallback((tabId: string | null) => {
    if (!tabId) return;
    const el = tabRefs.current.get(tabId);
    if (el) {
      el.style.transform = '';
    }
  }, []);

  const endDrag = useCallback(() => {
    clearLongPressTimer();
    const activeDragged = draggingTabIdRef.current;
    if (isDraggingRef.current) {
      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 180);
    }
    clearDragTransform(activeDragged);
    isDraggingRef.current = false;
    draggingTabIdRef.current = null;
    pendingTabIdRef.current = null;
    activePointerIdRef.current = null;
    setDraggingTabId(null);
  }, [clearLongPressTimer, clearDragTransform]);

  const updateDragPosition = useCallback(
    (clientX: number) => {
      const dragId = draggingTabIdRef.current;
      if (!isDraggingRef.current || !dragId) return;

      lastPointerClientXRef.current = clientX;

      // Gentle horizontal auto-scroll near strip edges when many tabs are open
      const container = scrollContainerRef.current;
      if (container && container.scrollWidth > container.clientWidth) {
        const containerRect = container.getBoundingClientRect();
        const edgeZone = 34;
        if (clientX < containerRect.left + edgeZone && container.scrollLeft > 0) {
          const prevScroll = container.scrollLeft;
          container.scrollLeft = Math.max(0, prevScroll - 8);
          const delta = container.scrollLeft - prevScroll;
          dragAnchorClientXRef.current -= delta;
        } else if (
          clientX > containerRect.right - edgeZone &&
          container.scrollLeft < container.scrollWidth - container.clientWidth
        ) {
          const prevScroll = container.scrollLeft;
          container.scrollLeft = Math.min(
            container.scrollWidth - container.clientWidth,
            prevScroll + 8
          );
          const delta = container.scrollLeft - prevScroll;
          dragAnchorClientXRef.current -= delta;
        }
      }

      let offsetX = clientX - dragAnchorClientXRef.current;
      applyDragTransform(dragId, offsetX);

      const draggedEl = tabRefs.current.get(dragId);
      if (!draggedEl) return;

      const list = orderedTabsRef.current;
      const currentIdx = list.findIndex((t) => t.id === dragId);
      if (currentIdx < 0) return;

      const currentTab = list[currentIdx];
      const draggedRect = draggedEl.getBoundingClientRect();
      const draggedCenterX = draggedRect.left + draggedRect.width / 2;

      // Swap with immediate left neighbor in the same pin group
      if (offsetX < 0 && currentIdx > 0) {
        const leftNeighbor = list[currentIdx - 1];
        if (Boolean(leftNeighbor.isPinned) === Boolean(currentTab.isPinned)) {
          const leftEl = tabRefs.current.get(leftNeighbor.id);
          if (leftEl) {
            const leftRect = leftEl.getBoundingClientRect();
            if (draggedCenterX < leftRect.left + leftRect.width * 0.55) {
              dragAnchorClientXRef.current -= leftRect.width;
              offsetX = clientX - dragAnchorClientXRef.current;
              applyDragTransform(dragId, offsetX);
              onReorderTabs(dragId, leftNeighbor.id);
              if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                try {
                  navigator.vibrate(8);
                } catch {
                  // Haptics unavailable
                }
              }
              return;
            }
          }
        }
      }

      // Swap with immediate right neighbor in the same pin group
      if (offsetX > 0 && currentIdx < list.length - 1) {
        const rightNeighbor = list[currentIdx + 1];
        if (Boolean(rightNeighbor.isPinned) === Boolean(currentTab.isPinned)) {
          const rightEl = tabRefs.current.get(rightNeighbor.id);
          if (rightEl) {
            const rightRect = rightEl.getBoundingClientRect();
            if (draggedCenterX > rightRect.left + rightRect.width * 0.45) {
              dragAnchorClientXRef.current += rightRect.width;
              offsetX = clientX - dragAnchorClientXRef.current;
              applyDragTransform(dragId, offsetX);
              onReorderTabs(dragId, rightNeighbor.id);
              if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                try {
                  navigator.vibrate(8);
                } catch {
                  // Haptics unavailable
                }
              }
            }
          }
        }
      }
    },
    [applyDragTransform, onReorderTabs]
  );

  // Global window pointer listeners while long-press is armed or drag is active
  useEffect(() => {
    const handleWindowPointerMove = (e: PointerEvent) => {
      if (
        activePointerIdRef.current !== null &&
        e.pointerId !== activePointerIdRef.current
      ) {
        return;
      }

      if (isDraggingRef.current) {
        e.preventDefault();
        updateDragPosition(e.clientX);
        return;
      }

      if (longPressTimerRef.current !== null) {
        const dx = Math.abs(e.clientX - pointerStartXRef.current);
        const dy = Math.abs(e.clientY - pointerStartYRef.current);
        if (dx > MOVE_CANCEL_THRESHOLD_PX || dy > MOVE_CANCEL_THRESHOLD_PX + 2) {
          clearLongPressTimer();
          pendingTabIdRef.current = null;
          activePointerIdRef.current = null;
        } else {
          lastPointerClientXRef.current = e.clientX;
        }
      }
    };

    const handleWindowPointerUpOrCancel = (e: PointerEvent) => {
      if (
        activePointerIdRef.current !== null &&
        e.pointerId !== activePointerIdRef.current
      ) {
        return;
      }
      if (isDraggingRef.current || longPressTimerRef.current !== null) {
        endDrag();
      }
    };

    window.addEventListener('pointermove', handleWindowPointerMove, {
      passive: false,
    });
    window.addEventListener('pointerup', handleWindowPointerUpOrCancel);
    window.addEventListener('pointercancel', handleWindowPointerUpOrCancel);

    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUpOrCancel);
      window.removeEventListener('pointercancel', handleWindowPointerUpOrCancel);
    };
  }, [clearLongPressTimer, endDrag, updateDragPosition]);

  // Clean up any active timer on unmount
  useEffect(() => {
    return () => {
      clearLongPressTimer();
    };
  }, [clearLongPressTimer]);

  const handleTabPointerDown = (
    tabId: string,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    setContextTabId(null);
    clearLongPressTimer();
    pendingTabIdRef.current = tabId;
    activePointerIdRef.current = e.pointerId;
    pointerStartXRef.current = e.clientX;
    pointerStartYRef.current = e.clientY;
    lastPointerClientXRef.current = e.clientX;

    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      if (pendingTabIdRef.current !== tabId) return;

      isDraggingRef.current = true;
      draggingTabIdRef.current = tabId;
      dragAnchorClientXRef.current = lastPointerClientXRef.current;
      setDraggingTabId(tabId);
      applyDragTransform(tabId, 0);

      const el = tabRefs.current.get(tabId);
      if (el && activePointerIdRef.current !== null) {
        try {
          el.setPointerCapture(activePointerIdRef.current);
        } catch {
          // Pointer capture not supported or pointer released
        }
      }

      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(14);
        } catch {
          // Haptics unavailable
        }
      }
    }, LONG_PRESS_DRAG_MS);
  };

  const stripBg = isIncognito
    ? 'bg-[#0C0818] text-violet-200'
    : 'bg-[#E2E8F0] dark:bg-[#000000] text-slate-600 dark:text-[#9AA0A6]';

  const activeTabSurface = isIncognito
    ? 'bg-[#221A3B] text-[#F1EBFF]'
    : 'bg-white dark:bg-[#1e2124] text-slate-900 dark:text-[#E8EAED]';

  const dividerColor = isIncognito
    ? 'bg-violet-400/20'
    : 'bg-slate-400/40 dark:bg-white/15';

  const stickyAddBg = isIncognito
    ? 'bg-[#0C0818]'
    : 'bg-[#E2E8F0] dark:bg-[#000000]';

  return (
    <div
      role="tablist"
      aria-label="Open browser tabs"
      className={`relative shrink-0 pt-safe flex items-end h-[40px] pl-1.5 select-none transition-colors duration-150 ${stripBg}`}
    >
      {/* Horizontally Scrollable Tabs Row (empty when zero tabs are open on Home Screen) */}
      <div
        ref={scrollContainerRef}
        className={`flex-1 min-w-0 flex items-end h-full no-scrollbar ${
          draggingTabId
            ? 'overflow-x-hidden touch-none'
            : 'overflow-x-auto scroll-smooth'
        }`}
      >
        {orderedTabs.map((tab, index) => {
          const isActive = tab.id === activeTabId;
          const isDragging = tab.id === draggingTabId;
          const nextIsActive = index + 1 === activeIndex;
          const showTrailingDivider =
            !isActive &&
            !isDragging &&
            !nextIsActive &&
            index < orderedTabs.length - 1;
          const tabLabel = tab.url ? tab.title : 'New tab';
          const isSleeping = Boolean(tab.isSuspended && !isActive);

          return (
            <React.Fragment key={tab.id}>
              <div
                ref={(node) => {
                  if (node) {
                    tabRefs.current.set(tab.id, node);
                  } else {
                    tabRefs.current.delete(tab.id);
                  }
                }}
                role="tab"
                aria-selected={isActive}
                title={
                  tab.isPinned
                    ? `${tabLabel} (Pinned — hold to reorder or right-click to unpin)`
                    : isSleeping
                    ? `${tabLabel} (Sleeping to save memory)`
                    : `${tabLabel} (Hold & drag to reorder)`
                }
                tabIndex={0}
                onPointerDown={(e) => handleTabPointerDown(tab.id, e)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  if (isDraggingRef.current) return;
                  clearLongPressTimer();
                  setContextTabId(tab.id);
                }}
                onClick={() => {
                  if (suppressNextClickRef.current || isDraggingRef.current) {
                    suppressNextClickRef.current = false;
                    return;
                  }
                  onSelectTab(tab.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectTab(tab.id);
                  }
                }}
                className={`group relative flex items-center select-none ${
                  isDragging
                    ? 'cursor-grabbing z-30 transition-none shadow-[0_6px_18px_rgba(0,0,0,0.42)] ring-1 ' +
                      (isIncognito || tab.isIncognito
                        ? 'ring-violet-400/75 bg-[#2A204A] text-[#F5F0FF]'
                        : 'ring-emerald-400/70 bg-white dark:bg-[#2A2E33] text-slate-900 dark:text-white')
                    : 'cursor-pointer transition-[background-color,color,opacity,transform] duration-150'
                } ${
                  tab.isPinned
                    ? 'shrink-0 w-[46px] justify-center px-1.5'
                    : 'flex-1 min-w-[85px] max-w-[160px] gap-1.5 px-2.5'
                } ${isSleeping && !isDragging ? 'opacity-55' : ''} ${
                  isDragging
                    ? 'h-[34px] rounded-t-xl font-medium'
                    : isActive
                    ? `h-[34px] rounded-t-xl ${activeTabSurface} font-medium z-10 ${
                        tab.isIncognito ? 'ring-1 ring-inset ring-violet-400/45' : ''
                      }`
                    : tab.isIncognito
                    ? 'h-[30px] mb-[3px] rounded-full bg-violet-500/20 text-violet-200 hover:bg-violet-500/30'
                    : 'h-[32px] mb-[2px] rounded-lg hover:bg-black/5 dark:hover:bg-white/[0.06]'
                }`}
              >
                {/* Compact Pinned Tab (Favicon + subtle pin icon, NO X button) */}
                {tab.isPinned ? (
                  <span className="relative flex items-center justify-center pointer-events-none">
                    {isDownloadsInternalUrl(tab.url) ? (
                      <Download className="w-3.5 h-3.5 text-teal-400" />
                    ) : tab.isIncognito ? (
                      <EyeOff className="w-3.5 h-3.5 text-violet-300" />
                    ) : tab.url ? (
                      <span
                        className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-bold leading-none ${
                          isActive
                            ? 'bg-emerald-500/20 text-emerald-500 dark:text-emerald-400'
                            : 'bg-slate-400/20 dark:bg-white/10 text-slate-600 dark:text-[#BDC1C6]'
                        }`}
                      >
                        {tabLabel.slice(0, 1).toUpperCase()}
                      </span>
                    ) : (
                      <img
                        src={ORVIX_APP_ICON}
                        alt="Orvix"
                        className="w-4 h-4 rounded-[4px] object-cover shrink-0"
                      />
                    )}
                    <Pin className="w-2.5 h-2.5 text-emerald-500 absolute -top-1.5 -right-2" />
                  </span>
                ) : (
                  <>
                    {/* Standard Tab Favicon / Downloads / Sleep / Incognito Icon */}
                    <span className="shrink-0 flex items-center justify-center pointer-events-none">
                      {isDownloadsInternalUrl(tab.url) ? (
                        <Download
                          className={`w-3.5 h-3.5 ${
                            isActive
                              ? 'text-teal-400 dark:text-teal-400'
                              : 'text-slate-500 dark:text-[#9AA0A6]'
                          }`}
                        />
                      ) : isSleeping ? (
                        <Moon className="w-3.5 h-3.5 text-sky-400/80" />
                      ) : tab.isIncognito ? (
                        <EyeOff
                          className={`w-3.5 h-3.5 ${
                            isActive ? 'text-violet-300' : 'text-violet-400/75'
                          }`}
                        />
                      ) : tab.url ? (
                        <span
                          className={`w-4 h-4 rounded-sm flex items-center justify-center text-[9px] font-bold leading-none ${
                            isActive
                              ? 'bg-emerald-500/18 text-emerald-600 dark:text-emerald-400'
                              : 'bg-slate-400/20 dark:bg-white/10 text-slate-600 dark:text-[#BDC1C6]'
                          }`}
                        >
                          {tabLabel.slice(0, 1).toUpperCase()}
                        </span>
                      ) : (
                        <img
                          src={ORVIX_APP_ICON}
                          alt="Orvix"
                          className="w-4 h-4 rounded-[4px] object-cover shrink-0"
                        />
                      )}
                    </span>

                    {/* Truncated Tab Title */}
                    <span className="text-[12px] leading-none truncate flex-1 min-w-0 pointer-events-none">
                      {tabLabel}
                    </span>

                    {/* Close Button (Always visible on active tab, hover on inactive; omitted on pinned tabs) */}
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCloseTab(tab.id);
                      }}
                      aria-label={`Close ${tabLabel}`}
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                        isActive || isDragging
                          ? 'opacity-85 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/12'
                          : 'opacity-0 group-hover:opacity-75 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10'
                      }`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </>
                )}
              </div>

              {/* Thin Vertical Divider Line Between Inactive Tabs */}
              {showTrailingDivider && (
                <span
                  aria-hidden="true"
                  className={`w-px h-4 mb-2.5 mx-0.5 shrink-0 ${dividerColor}`}
                />
              )}
            </React.Fragment>
          );
        })}
      </div>

      {/* Strictly Pinned / Sticky New Tab (+) Button on Far Right */}
      <div
        className={`sticky right-0 z-20 shrink-0 flex items-center h-[34px] pl-1 pr-1.5 border-l border-transparent ${stickyAddBg}`}
      >
        <button
          type="button"
          onClick={onNewTab}
          aria-label="Open new tab"
          className={`flex items-center justify-center w-9 h-8 rounded-lg transition-colors active:scale-95 ${
            isIncognito
              ? 'text-violet-200 hover:bg-white/10'
              : 'text-slate-700 dark:text-[#BDC1C6] hover:bg-black/5 dark:hover:bg-white/10'
          }`}
        >
          <Plus className="w-[18px] h-[18px]" strokeWidth={2} />
        </button>
      </div>

      {/* Right-Click Compact Tab Action Popover */}
      {contextTab && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          role="menu"
          aria-label="Tab actions"
          className="absolute left-3 top-[42px] z-50 flex items-center gap-1 p-1 rounded-xl bg-[#1e2124] border border-white/15 text-[#E8EAED] shadow-2xl"
        >
          <button
            type="button"
            onClick={() => {
              onTogglePinTab(contextTab.id);
              setContextTabId(null);
            }}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium hover:bg-white/10 whitespace-nowrap"
          >
            {contextTab.isPinned ? (
              <>
                <PinOff className="w-3.5 h-3.5 text-amber-400" />
                <span>Unpin tab</span>
              </>
            ) : (
              <>
                <Pin className="w-3.5 h-3.5 text-emerald-400" />
                <span>Pin tab</span>
              </>
            )}
          </button>

          {!contextTab.isPinned && (
            <button
              type="button"
              onClick={() => {
                onCloseTab(contextTab.id);
                setContextTabId(null);
              }}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium text-rose-400 hover:bg-rose-500/15 whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
