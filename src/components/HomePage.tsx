import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpLeft,
  Globe,
  History,
  Mic,
  Plus,
  Search,
  Star,
  X,
} from 'lucide-react';
import {
  ORVIX_APP_ICON,
  POPULAR_SUGGESTION_SITES,
  SEARCH_ENGINES,
  extractDomain,
} from '../constants/browser';
import {
  BookmarkItem,
  HistoryItem,
  SearchEngineId,
  SpeedDialShortcut,
} from '../types/browser';
import { fetchSearchSuggestions } from '../services/capacitorBridge';

interface HomePageProps {
  isIncognito: boolean;
  showSpeedDial: boolean;
  shortcuts: SpeedDialShortcut[];
  searchEngineId: SearchEngineId;
  bookmarks: BookmarkItem[];
  history: HistoryItem[];
  onNavigate: (url: string) => void;
  onOpenAddShortcut: () => void;
  onToggleIncognito: () => void;
  onTriggerVoiceSearch: () => void;
}

interface HomeSuggestion {
  id: string;
  kind: 'url' | 'bookmark' | 'history' | 'query';
  title: string;
  subtitle?: string;
  fillText: string;
  actionValue: string;
}

const IncognitoGlyph: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.85"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M3 12h18" />
    <path d="M5.5 12 7.2 5.8a1.5 1.5 0 0 1 1.44-1.1h6.72a1.5 1.5 0 0 1 1.44 1.1L18.5 12" />
    <circle cx="8.25" cy="16.5" r="2.5" />
    <circle cx="15.75" cy="16.5" r="2.5" />
    <path d="M10.75 16.5h2.5" />
  </svg>
);

export const HomePage: React.FC<HomePageProps> = ({
  isIncognito,
  showSpeedDial,
  shortcuts,
  searchEngineId,
  bookmarks,
  history,
  onNavigate,
  onOpenAddShortcut,
  onToggleIncognito,
  onTriggerVoiceSearch,
}) => {
  const [logoError, setLogoError] = useState(false);
  const [query, setQuery] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const [remoteSuggestions, setRemoteSuggestions] = useState<string[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);
  const searchEngine = SEARCH_ENGINES[searchEngineId] ?? SEARCH_ENGINES.google;

  // Fetch real-time Google autocomplete suggestions (debounced ~150ms)
  useEffect(() => {
    if (!isFocused) {
      setRemoteSuggestions([]);
      return;
    }
    const trimmed = query.trim();
    if (!trimmed || /^(https?|orvix|mandal|chrome):\/\//i.test(trimmed)) {
      setRemoteSuggestions([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void fetchSearchSuggestions(trimmed).then((results) => {
        if (!cancelled) {
          setRemoteSuggestions(results);
        }
      });
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isFocused, query]);

  const suggestions = useMemo<HomeSuggestion[]>(() => {
    if (!isFocused) return [];
    const raw = query.trim();
    if (!raw) return [];
    const q = raw.toLowerCase();
    const list: HomeSuggestion[] = [];
    const seen = new Set<string>();

    const pushUnique = (item: HomeSuggestion) => {
      const key = `${item.kind}:${item.actionValue.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      list.push(item);
    };

    const looksLikeDomain =
      !q.includes(' ') &&
      (/^(https?|orvix|mandal|chrome):\/\//i.test(q) ||
        /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(q));

    // 1. Top row: Direct URL (if domain/URL) OR user's exact typed search query
    if (looksLikeDomain) {
      const normalized = /^(https?|orvix|mandal|chrome):\/\//i.test(raw)
        ? raw
        : `https://${raw}`;
      pushUnique({
        id: `home-direct-${normalized}`,
        kind: 'url',
        title: raw,
        subtitle: 'Go to website',
        fillText: raw,
        actionValue: normalized,
      });
    } else {
      pushUnique({
        id: `home-query-main-${q}`,
        kind: 'query',
        title: raw,
        subtitle: `Search with ${searchEngine.name}`,
        fillText: raw,
        actionValue: raw,
      });
    }

    // 2. Live Google Autocomplete suggestions
    for (const phrase of remoteSuggestions) {
      if (list.length >= 6) break;
      if (phrase.toLowerCase() === q) continue;
      pushUnique({
        id: `home-google-${phrase.toLowerCase()}`,
        kind: 'query',
        title: phrase,
        fillText: phrase,
        actionValue: phrase,
      });
    }

    // 3. Matching Bookmarks
    for (const bm of bookmarks) {
      if (list.length >= 8) break;
      if (
        bm.title.toLowerCase().includes(q) ||
        bm.url.toLowerCase().includes(q)
      ) {
        pushUnique({
          id: `home-bm-${bm.id}`,
          kind: 'bookmark',
          title: bm.title,
          subtitle: extractDomain(bm.url),
          fillText: bm.url,
          actionValue: bm.url,
        });
      }
    }

    // 4. Matching Browsing History
    for (const h of history) {
      if (list.length >= 8) break;
      if (
        h.title.toLowerCase().includes(q) ||
        h.url.toLowerCase().includes(q)
      ) {
        pushUnique({
          id: `home-hist-${h.id}`,
          kind: 'history',
          title: h.title,
          subtitle: extractDomain(h.url),
          fillText: h.url,
          actionValue: h.url,
        });
      }
    }

    // 5. Popular site / internal URL domain matches
    for (const site of POPULAR_SUGGESTION_SITES) {
      if (list.length >= 8) break;
      if (
        site.domain.toLowerCase().includes(q) ||
        site.title.toLowerCase().includes(q)
      ) {
        pushUnique({
          id: `home-site-${site.url}`,
          kind: 'url',
          title: site.domain,
          subtitle: site.title,
          fillText: site.domain,
          actionValue: site.url,
        });
      }
    }

    return list.slice(0, 8);
  }, [isFocused, query, remoteSuggestions, bookmarks, history, searchEngine.name]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      inputRef.current?.focus();
      return;
    }
    setIsFocused(false);
    setQuery('');
    inputRef.current?.blur();
    onNavigate(trimmed);
  };

  return (
    <div
      className={`flex-1 flex flex-col overflow-y-auto transition-colors duration-200 ${
        isIncognito
          ? 'bg-[#140E24] text-violet-100'
          : 'bg-[#F8FAFC] dark:bg-[#121212] text-slate-900 dark:text-[#E8EAED]'
      }`}
    >
      <main className="flex-1 flex flex-col items-center justify-start pt-[9vh] sm:pt-[12vh] pb-10 px-4 sm:px-6">
        <div className="w-full max-w-[540px] flex flex-col items-center">
          {/* 1. Centered Orvix App Logo */}
          <div className="flex flex-col items-center">
            <div
              className={`w-[76px] h-[76px] sm:w-[84px] sm:h-[84px] rounded-[22px] overflow-hidden flex items-center justify-center shadow-lg ${
                isIncognito
                  ? 'bg-[#21183A] ring-1 ring-violet-400/25 shadow-black/50'
                  : 'bg-white dark:bg-[#1C1C1C] ring-1 ring-slate-200 dark:ring-white/10 shadow-black/15 dark:shadow-black/50'
              }`}
            >
              {!logoError ? (
                <img
                  src={ORVIX_APP_ICON}
                  alt="Orvix Browser"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="font-display text-2xl font-bold tracking-tight text-emerald-500">
                  O
                </span>
              )}
            </div>

            {isIncognito && (
              <p className="mt-3 text-xs font-medium text-violet-300/85 text-center">
                Incognito mode · History and cookies clear on close
              </p>
            )}
          </div>

          {/* 2. Center Search Row: Incognito + Direct Editable Pill Search Input + Mic */}
          <div className="relative mt-7 w-full">
            <div className="w-full flex items-center gap-[10px]">
              {/* Left: Circular Incognito Button */}
              <button
                type="button"
                onClick={onToggleIncognito}
                aria-label={
                  isIncognito
                    ? 'Switch to Standard mode'
                    : 'Open Incognito mode'
                }
                title={isIncognito ? 'Exit Incognito' : 'Incognito mode'}
                aria-pressed={isIncognito}
                className={`w-12 h-12 min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center shrink-0 transition-all duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 ${
                  isIncognito
                    ? 'bg-[#312554] text-violet-200 ring-1 ring-violet-400/50 hover:bg-[#3B2D63]'
                    : 'bg-slate-200/85 hover:bg-slate-300/80 dark:bg-[#242424] dark:hover:bg-[#2E2E2E] text-slate-700 dark:text-[#E8EAED]'
                }`}
              >
                <IncognitoGlyph className="w-[21px] h-[21px]" />
              </button>

              {/* Center: Wide Editable Pill Search Input */}
              <form
                onSubmit={handleSubmit}
                onClick={() => inputRef.current?.focus()}
                className={`flex-1 min-w-0 h-12 min-h-[48px] rounded-full pl-4 pr-2 flex items-center gap-2.5 transition-all duration-150 ${
                  isIncognito
                    ? 'bg-[#261D40] focus-within:bg-[#2F244F] ring-1 ring-violet-400/20 focus-within:ring-violet-400/70'
                    : 'bg-slate-200/85 dark:bg-[#242424] focus-within:ring-1 focus-within:ring-emerald-400/60'
                }`}
              >
                <Search
                  className={`w-[17px] h-[17px] shrink-0 ${
                    isIncognito
                      ? 'text-violet-300/80'
                      : 'text-slate-500 dark:text-[#9A9A9A]'
                  }`}
                  strokeWidth={2}
                />

                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onFocus={() => setIsFocused(true)}
                  onBlur={() => setIsFocused(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setIsFocused(false);
                      inputRef.current?.blur();
                    }
                  }}
                  placeholder={searchEngine.placeholder}
                  enterKeyHint="go"
                  inputMode="search"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-label="Home screen search or type URL"
                  className={`w-full min-w-0 bg-transparent text-[14px] font-sans focus:outline-none ${
                    isIncognito
                      ? 'text-violet-50 placeholder:text-violet-200/70'
                      : 'text-slate-900 dark:text-[#E8EAED] placeholder:text-slate-500 dark:placeholder:text-[#A3A3A3]'
                  }`}
                />

                {query && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setQuery('');
                      setRemoteSuggestions([]);
                      inputRef.current?.focus();
                    }}
                    aria-label="Clear search text"
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                      isIncognito
                        ? 'text-violet-300 hover:text-white hover:bg-white/10'
                        : 'text-slate-500 dark:text-[#9A9A9A] hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10'
                    }`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </form>

              {/* Right: Circular Voice Search Mic Button */}
              <button
                type="button"
                onClick={onTriggerVoiceSearch}
                aria-label="Voice search"
                title="Voice search"
                className={`w-12 h-12 min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center shrink-0 transition-all duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 ${
                  isIncognito
                    ? 'bg-[#261D40] hover:bg-[#2F244F] text-violet-100 ring-1 ring-violet-400/20'
                    : 'bg-slate-200/85 hover:bg-slate-300/80 dark:bg-[#242424] dark:hover:bg-[#2E2E2E] text-slate-700 dark:text-[#E8EAED]'
                }`}
              >
                <Mic className="w-[19px] h-[19px]" strokeWidth={1.9} />
              </button>
            </div>

            {/* Live Google Autocomplete Suggestions Dropdown Directly Below Center Search Row */}
            {suggestions.length > 0 && (
              <div
                role="listbox"
                aria-label="Home search suggestions"
                className={`absolute left-0 right-0 top-[calc(100%+8px)] z-30 rounded-2xl border shadow-2xl overflow-hidden py-1.5 ${
                  isIncognito
                    ? 'bg-[#211938] border-[#3B2D61] text-violet-50'
                    : 'bg-white dark:bg-[#1C1E20] border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#E8EAED]'
                }`}
              >
                {suggestions.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-1 px-2 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
                  >
                    <button
                      type="button"
                      role="option"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setIsFocused(false);
                        setQuery('');
                        inputRef.current?.blur();
                        onNavigate(item.actionValue);
                      }}
                      className="flex-1 min-w-0 flex items-center gap-3 py-2.5 pl-2 pr-1 text-left"
                    >
                      <span className="w-7 h-7 rounded-full bg-slate-100 dark:bg-white/[0.07] flex items-center justify-center shrink-0">
                        {item.kind === 'bookmark' ? (
                          <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                        ) : item.kind === 'history' ? (
                          <History className="w-3.5 h-3.5 text-slate-400" />
                        ) : item.kind === 'url' ? (
                          <Globe className="w-3.5 h-3.5 text-teal-400" />
                        ) : (
                          <Search className="w-3.5 h-3.5 text-slate-400" />
                        )}
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="text-[13.5px] font-medium truncate leading-snug">
                          {item.title}
                        </p>
                        {item.subtitle && (
                          <p className="text-[11.5px] text-slate-500 dark:text-[#9AA0A6] truncate">
                            {item.subtitle}
                          </p>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setQuery(item.fillText);
                        inputRef.current?.focus();
                      }}
                      aria-label={`Fill ${item.title} into search box`}
                      className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                    >
                      <ArrowUpLeft className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3. Circular Speed Dial Shortcuts Grid */}
          {showSpeedDial && (
            <div
              aria-label="Speed dial shortcuts"
              className="mt-9 w-full grid grid-cols-4 sm:grid-cols-6 gap-y-4 gap-x-2 justify-items-center"
            >
              {shortcuts.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => onNavigate(sc.url)}
                  className="w-full max-w-[76px] min-h-[64px] flex flex-col items-center gap-1.5 py-1.5 px-1 rounded-2xl hover:bg-black/5 dark:hover:bg-white/[0.06] transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
                >
                  <span
                    className="w-11 h-11 rounded-full flex items-center justify-center text-xs font-bold text-white shadow-sm shrink-0"
                    style={{ backgroundColor: sc.accent }}
                  >
                    {sc.shortCode}
                  </span>
                  <span
                    className={`text-[11.5px] font-medium truncate w-full text-center leading-tight ${
                      isIncognito
                        ? 'text-violet-200/85'
                        : 'text-slate-600 dark:text-[#B3B3B3]'
                    }`}
                  >
                    {sc.title}
                  </span>
                </button>
              ))}

              <button
                type="button"
                onClick={onOpenAddShortcut}
                aria-label="Add speed dial shortcut"
                className="w-full max-w-[76px] min-h-[64px] flex flex-col items-center gap-1.5 py-1.5 px-1 rounded-2xl hover:bg-black/5 dark:hover:bg-white/[0.06] transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
              >
                <span
                  className={`w-11 h-11 rounded-full border border-dashed flex items-center justify-center shrink-0 ${
                    isIncognito
                      ? 'border-violet-300/35 text-violet-200/80 bg-[#21183A]/60'
                      : 'border-slate-400/60 dark:border-white/20 text-slate-500 dark:text-[#A3A3A3] bg-slate-100/70 dark:bg-[#1E1E1E]'
                  }`}
                >
                  <Plus className="w-4 h-4" />
                </span>
                <span
                  className={`text-[11.5px] font-medium truncate w-full text-center leading-tight ${
                    isIncognito
                      ? 'text-violet-300/80'
                      : 'text-slate-500 dark:text-[#9A9A9A]'
                  }`}
                >
                  Add
                </span>
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
