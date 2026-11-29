import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { History, Search, Trash2, X, Clock, ShieldAlert } from 'lucide-react';
import { HistoryItem } from '../types/browser';
import { extractDomain } from '../constants/browser';

interface HistorySheetProps {
  history: HistoryItem[];
  onOpenUrl: (url: string) => void;
  onDeleteItem: (id: string) => void;
  onClearBrowsingData: (options: {
    history: boolean;
    cache: boolean;
    cookies: boolean;
  }) => void;
  onClose: () => void;
}

function getDateGroupLabel(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const startOfItem = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  ).getTime();

  const dayDiff = Math.round((startOfToday - startOfItem) / 86400000);
  if (dayDiff === 0) return 'Today';
  if (dayDiff === 1) return 'Yesterday';
  return date.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

function formatClockTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const HistorySheet: React.FC<HistorySheetProps> = ({
  history,
  onOpenUrl,
  onDeleteItem,
  onClearBrowsingData,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [showClearPanel, setShowClearPanel] = useState(false);
  const [clearHistoryFlag, setClearHistoryFlag] = useState(true);
  const [clearCacheFlag, setClearCacheFlag] = useState(true);
  const [clearCookiesFlag, setClearCookiesFlag] = useState(true);

  const groupedHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? history.filter(
          (h) =>
            h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q)
        )
      : history;

    const groups: { label: string; items: HistoryItem[] }[] = [];
    for (const item of filtered) {
      const label = getDateGroupLabel(item.visitedAt);
      const last = groups[groups.length - 1];
      if (last && last.label === label) {
        last.items.push(item);
      } else {
        groups.push({ label, items: [item] });
      }
    }
    return groups;
  }, [history, search]);

  const handleConfirmClear = () => {
    if (!clearHistoryFlag && !clearCacheFlag && !clearCookiesFlag) return;
    onClearBrowsingData({
      history: clearHistoryFlag,
      cache: clearCacheFlag,
      cookies: clearCookiesFlag,
    });
    setShowClearPanel(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/55 backdrop-blur-xs"
      />

      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        role="dialog"
        aria-label="Browsing history"
        className="relative z-10 w-full max-w-xl h-[84dvh] sm:h-[76dvh] rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#1e2124] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#E8EAED] shadow-2xl flex flex-col overflow-hidden pb-safe"
      >
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <History className="w-5 h-5 text-sky-500" />
            <h2 className="font-display text-base font-bold">History</h2>
            <span className="text-xs text-slate-500 dark:text-[#9AA0A6] tabular-nums">
              · {history.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowClearPanel((prev) => !prev)}
              className={`h-9 px-3 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                showClearPanel
                  ? 'bg-rose-600/15 text-rose-500'
                  : 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
              }`}
            >
              Clear Browsing Data
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close history"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Clear Browsing Data Drawer Panel (History, Cache, Cookies) */}
        {showClearPanel && (
          <div className="shrink-0 px-4 py-3.5 bg-slate-50 dark:bg-[#262A2E] border-b border-slate-200 dark:border-white/10 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <ShieldAlert className="w-4 h-4 text-rose-500" />
              <span>Select data to clear</span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#1e2124] border border-slate-200 dark:border-white/10 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearHistoryFlag}
                  onChange={(e) => setClearHistoryFlag(e.target.checked)}
                  className="accent-emerald-600 w-3.5 h-3.5"
                />
                <span>History</span>
              </label>
              <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#1e2124] border border-slate-200 dark:border-white/10 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearCacheFlag}
                  onChange={(e) => setClearCacheFlag(e.target.checked)}
                  className="accent-emerald-600 w-3.5 h-3.5"
                />
                <span>Cache</span>
              </label>
              <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#1e2124] border border-slate-200 dark:border-white/10 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearCookiesFlag}
                  onChange={(e) => setClearCookiesFlag(e.target.checked)}
                  className="accent-emerald-600 w-3.5 h-3.5"
                />
                <span>Cookies</span>
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowClearPanel(false)}
                className="h-8 px-3 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!clearHistoryFlag && !clearCacheFlag && !clearCookiesFlag}
                onClick={handleConfirmClear}
                className="h-8 px-3.5 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-40 transition-colors"
              >
                Clear Selected Data
              </button>
            </div>
          </div>
        )}

        {/* Search */}
        <div className="shrink-0 px-4 py-3 border-b border-slate-200/70 dark:border-white/[0.08]">
          <div className="flex items-center gap-2 h-10 px-3 rounded-xl bg-slate-100 dark:bg-[#2b2f33]">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search visited sites"
              className="w-full bg-transparent text-sm focus:outline-none placeholder:text-slate-400 dark:placeholder:text-[#9AA0A6]"
            />
          </div>
        </div>

        {/* Date-Grouped History List */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-5">
          {groupedHistory.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center px-6 py-12">
              <Clock className="w-8 h-8 text-slate-400/70 mb-3" />
              <p className="text-sm font-semibold">
                {history.length === 0 ? 'Browsing history is empty' : 'No matching history'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-[#9AA0A6] max-w-xs">
                Visited sites from standard tabs appear here grouped by date. Incognito visits are never saved.
              </p>
            </div>
          ) : (
            groupedHistory.map((group) => (
              <section key={group.label}>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-[#9AA0A6] mb-1.5 px-1">
                  {group.label}
                </h3>
                <ul className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                  {group.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-3 py-3 px-1 hover:bg-slate-100/70 dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onOpenUrl(item.url);
                          onClose();
                        }}
                        className="flex flex-col items-start min-w-0 flex-1 text-left"
                      >
                        <span className="text-sm font-medium truncate max-w-full">
                          {item.title}
                        </span>
                        <span className="flex items-center gap-1.5 text-[11.5px] text-slate-500 dark:text-[#9AA0A6] mt-0.5 max-w-full">
                          <span className="font-mono truncate">
                            {extractDomain(item.url)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="whitespace-nowrap tabular-nums">
                            {formatClockTime(item.visitedAt)}
                          </span>
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteItem(item.id)}
                        aria-label={`Remove ${item.title} from history`}
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      </motion.div>
    </div>
  );
};
