import React, { useEffect, useRef, useState } from 'react';
import {
  Plus,
  X,
  Pin,
  PinOff,
  EyeOff,
  Moon,
  Download,
  Puzzle,
} from 'lucide-react';
import { BrowserTab } from '../types/browser';
import {
  ORVIX_APP_ICON,
  isDownloadsInternalUrl,
  isExtensionsInternalUrl,
} from '../constants/browser';

interface TabStripProps {
  tabs: BrowserTab[];
  activeTabId: string;
  isIncognito: boolean;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onTogglePinTab: (id: string) => void;
  onNewTab: () => void;
}

export const TabStrip: React.FC<TabStripProps> = ({
  tabs,
  activeTabId,
  isIncognito,
  onSelectTab,
  onCloseTab,
  onTogglePinTab,
  onNewTab,
}) => {
  const [contextTabId, setContextTabId] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef<boolean>(false);
  const pointerStartXRef = useRef<number>(0);

  // Keep pinned tabs compactly on the far left while preserving natural order
  const orderedTabs = [...tabs].sort(
    (a, b) => Number(b.isPinned) - Number(a.isPinned)
  );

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

  // Automatically smooth-scroll the tab bar to the newly opened or selected active tab
  useEffect(() => {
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
  }, [activeTabId, tabs.length]);

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleTabPointerDown = (
    tabId: string,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    clearLongPress();
    longPressTriggeredRef.current = false;
    pointerStartXRef.current = e.clientX;
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setContextTabId(tabId);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(12);
        } catch {
          // Haptics unavailable
        }
      }
    }, 450);
  };

  const handleTabPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (
      longPressTimerRef.current &&
      Math.abs(e.clientX - pointerStartXRef.current) > 8
    ) {
      clearLongPress();
    }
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
      {/* Horizontally Scrollable Tabs Row with Flexible Shrinking Tabs */}
      <div
        ref={scrollContainerRef}
        className="flex-1 min-w-0 flex items-end h-full overflow-x-auto no-scrollbar scroll-smooth"
      >
        {orderedTabs.map((tab, index) => {
          const isActive = tab.id === activeTabId;
          const nextIsActive = index + 1 === activeIndex;
          const showTrailingDivider =
            !isActive && !nextIsActive && index < orderedTabs.length - 1;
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
                    ? `${tabLabel} (Pinned — long-press or right-click to unpin)`
                    : isSleeping
                    ? `${tabLabel} (Sleeping to save memory)`
                    : `${tabLabel} (Long-press or right-click to pin)`
                }
                tabIndex={0}
                onPointerDown={(e) => handleTabPointerDown(tab.id, e)}
                onPointerMove={handleTabPointerMove}
                onPointerUp={clearLongPress}
                onPointerCancel={clearLongPress}
                onPointerLeave={clearLongPress}
                onContextMenu={(e) => {
                  e.preventDefault();
                  clearLongPress();
                  setContextTabId(tab.id);
                }}
                onClick={() => {
                  if (longPressTriggeredRef.current) {
                    longPressTriggeredRef.current = false;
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
                className={`group relative flex items-center cursor-pointer transition-colors duration-150 ${
                  tab.isPinned
                    ? 'shrink-0 w-[46px] justify-center px-1.5'
                    : 'flex-1 min-w-[85px] max-w-[160px] gap-1.5 px-2.5'
                } ${isSleeping ? 'opacity-55' : ''} ${
                  isActive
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
                  <span className="relative flex items-center justify-center">
                    {isDownloadsInternalUrl(tab.url) ? (
                      <Download className="w-3.5 h-3.5 text-teal-400" />
                    ) : isExtensionsInternalUrl(tab.url) ? (
                      <Puzzle className="w-3.5 h-3.5 text-emerald-400" />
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
                    {/* Standard Tab Favicon / Downloads / Extensions / Sleep / Incognito Icon */}
                    <span className="shrink-0 flex items-center justify-center">
                      {isDownloadsInternalUrl(tab.url) ? (
                        <Download
                          className={`w-3.5 h-3.5 ${
                            isActive
                              ? 'text-teal-400 dark:text-teal-400'
                              : 'text-slate-500 dark:text-[#9AA0A6]'
                          }`}
                        />
                      ) : isExtensionsInternalUrl(tab.url) ? (
                        <Puzzle
                          className={`w-3.5 h-3.5 ${
                            isActive
                              ? 'text-emerald-400 dark:text-emerald-400'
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
                    <span className="text-[12px] leading-none truncate flex-1 min-w-0">
                      {tabLabel}
                    </span>

                    {/* Close Button (Always visible on active tab, hover on inactive; omitted on pinned tabs) */}
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCloseTab(tab.id);
                      }}
                      aria-label={`Close ${tabLabel}`}
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                        isActive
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

      {/* Long-Press / Right-Click Compact Tab Action Popover */}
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
