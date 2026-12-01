import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MoreVertical,
  X,
  Star,
  Check,
  Info,
  Mic,
  MicOff,
  Search,
  Globe,
  History,
  ArrowUpLeft,
  Lock,
  LockOpen,
  RotateCw,
  Home,
  Share2,
  Copy,
  Pencil,
  Eye,
  EyeOff,
  Download,
} from 'lucide-react';
import {
  ORVIX_APP_ICON,
  POPULAR_SUGGESTION_SITES,
  SEARCH_ENGINES,
  SEARCH_ENGINE_LIST,
  extractDomain,
  isInternalBrowserUrl,
} from '../constants/browser';
import {
  BookmarkItem,
  HistoryItem,
  SearchEngineId,
  SpeedDialShortcut,
} from '../types/browser';
import {
  fetchSearchSuggestions,
  isCapacitorNative,
  requestNativeMicrophonePermission,
  startNativeVoiceSearch,
} from '../services/capacitorBridge';

interface AddressBarProps {
  url: string;
  pageTitle: string;
  isLoading: boolean;
  isIncognito: boolean;
  isBookmarked: boolean;
  searchEngineId: SearchEngineId;
  bookmarks: BookmarkItem[];
  history: HistoryItem[];
  shortcuts: SpeedDialShortcut[];
  clipboardUrl: string | null;
  onNavigate: (input: string) => void;
  onSelectSearchEngine: (engine: SearchEngineId) => void;
  onToggleBookmark: () => void;
  onShareUrl: () => void;
  onCopyUrl: () => void;
  onFocusAddressBar: () => void;
  onOpenClipboardUrl: (url: string) => void;
  onDismissClipboardUrl: () => void;
  onVoiceStatus: (msg: string) => void;
  onHome: () => void;
  onRefreshOrStop: () => void;
  onOpenMenu: () => void;
  detectedMediaCount?: number;
  onOpenDetectedMedia?: () => void;
  onOverlayChange?: (open: boolean) => void;
  dismissSignal?: number;
}

interface SearchSuggestion {
  id: string;
  kind: 'url' | 'bookmark' | 'history' | 'query';
  title: string;
  subtitle?: string;
  fillText: string;
  actionValue: string;
}

interface SpeechRecognitionEventLike {
  results: {
    [index: number]: {
      [index: number]: {
        transcript: string;
      };
    };
  };
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const GoogleGIcon: React.FC<{ className?: string }> = ({
  className = 'w-4 h-4',
}) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);

const SiteFaviconBadge: React.FC<{
  url: string;
  fallbackLabel: string;
  accent?: string;
  sizeClass?: string;
}> = ({ url, fallbackLabel, accent = '#2B3A35', sizeClass = 'w-9 h-9' }) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [url]);

  if (isInternalBrowserUrl(url) || !url) {
    return (
      <span
        className={`${sizeClass} rounded-full overflow-hidden flex items-center justify-center bg-white dark:bg-[#171A1D] border border-slate-200/80 dark:border-white/10 shrink-0`}
      >
        <img
          src={ORVIX_APP_ICON}
          alt="Orvix"
          className="w-full h-full object-cover"
        />
      </span>
    );
  }

  const domain = extractDomain(url);
  const faviconSrc = /^https?:\/\//i.test(url)
    ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`
    : '';

  if (faviconSrc && !imgError) {
    return (
      <span
        className={`${sizeClass} rounded-full flex items-center justify-center bg-slate-100 dark:bg-[#2C3135] border border-slate-200/80 dark:border-white/10 shrink-0 overflow-hidden`}
      >
        <img
          src={faviconSrc}
          alt={domain}
          onError={() => setImgError(true)}
          className="w-5 h-5 object-contain"
        />
      </span>
    );
  }

  return (
    <span
      className={`${sizeClass} rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0`}
      style={{ backgroundColor: accent }}
    >
      {fallbackLabel.slice(0, 2).toUpperCase()}
    </span>
  );
};

export const AddressBar: React.FC<AddressBarProps> = ({
  url,
  pageTitle,
  isLoading,
  isIncognito,
  isBookmarked,
  searchEngineId,
  bookmarks,
  history,
  shortcuts,
  clipboardUrl,
  onNavigate,
  onSelectSearchEngine,
  onToggleBookmark,
  onShareUrl,
  onCopyUrl,
  onFocusAddressBar,
  onOpenClipboardUrl,
  onVoiceStatus,
  onHome,
  onRefreshOrStop,
  onOpenMenu,
  detectedMediaCount = 0,
  onOpenDetectedMedia,
  onOverlayChange,
  dismissSignal,
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const [inputValue, setInputValue] = useState(url);
  const [engineMenuOpen, setEngineMenuOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [revealCopiedLink, setRevealCopiedLink] = useState(false);
  const [remoteSuggestions, setRemoteSuggestions] = useState<string[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);
  const engineMenuRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const searchEngine = SEARCH_ENGINES[searchEngineId];
  const isInternalPage = isInternalBrowserUrl(url);
  const isActiveWebpage = Boolean(url) && !isInternalPage && !isFocused;
  const isSecurePage = url.startsWith('https://');

  useEffect(() => {
    onOverlayChange?.(isFocused || engineMenuOpen);
  }, [isFocused, engineMenuOpen, onOverlayChange]);

  useEffect(() => {
    if (!dismissSignal) return;
    setIsFocused(false);
    setEngineMenuOpen(false);
    inputRef.current?.blur();
  }, [dismissSignal]);

  useEffect(() => {
    if (!isFocused) {
      setInputValue(url);
      setRevealCopiedLink(false);
    }
  }, [url, isFocused]);

  useEffect(() => {
    setRevealCopiedLink(false);
  }, [clipboardUrl]);

  useEffect(() => {
    if (!engineMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        engineMenuRef.current &&
        !engineMenuRef.current.contains(e.target as Node)
      ) {
        setEngineMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [engineMenuOpen]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  // Fetch real-time Google autocomplete suggestions via native HttpURLConnection (debounced ~150ms)
  useEffect(() => {
    if (!isFocused) {
      setRemoteSuggestions([]);
      return;
    }
    const trimmed = inputValue.trim();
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
  }, [isFocused, inputValue]);

  // Build live autocomplete suggestions: user's typed query on top, followed by live Google autocomplete,
  // plus matching bookmarks, browsing history, and direct site matches.
  const suggestions = useMemo<SearchSuggestion[]>(() => {
    if (!isFocused) return [];
    const raw = inputValue.trim();
    if (!raw) return [];
    const q = raw.toLowerCase();
    const list: SearchSuggestion[] = [];
    const seen = new Set<string>();

    const pushUnique = (item: SearchSuggestion) => {
      const key = `${item.kind}:${item.actionValue.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      list.push(item);
    };

    const looksLikeDomain =
      !q.includes(' ') &&
      (/^(https?|orvix|mandal|chrome):\/\//i.test(q) ||
        /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(q));

    // 1. Top row: Direct URL (if typed input is a URL/domain) OR the user's exact typed search query
    if (looksLikeDomain) {
      const normalized = /^(https?|orvix|mandal|chrome):\/\//i.test(raw)
        ? raw
        : `https://${raw}`;
      pushUnique({
        id: `direct-${normalized}`,
        kind: 'url',
        title: raw,
        subtitle: 'Go to website',
        fillText: raw,
        actionValue: normalized,
      });
    } else {
      pushUnique({
        id: `query-main-${q}`,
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
        id: `google-suggest-${phrase.toLowerCase()}`,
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
          id: `bm-${bm.id}`,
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
          id: `hist-${h.id}`,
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
          id: `site-${site.url}`,
          kind: 'url',
          title: site.domain,
          subtitle: site.title,
          fillText: site.domain,
          actionValue: site.url,
        });
      }
    }

    return list.slice(0, 8);
  }, [isFocused, inputValue, remoteSuggestions, bookmarks, history, searchEngine.name]);

  const handleFocus = () => {
    setIsFocused(true);
    setEngineMenuOpen(false);
    setRevealCopiedLink(false);
    // Match Chrome Android: start with empty query input so Active Page Action Card,
    // "Link that you copied", and Quick Shortcuts appear cleanly below the search pill.
    setInputValue('');
    onFocusAddressBar();
  };

  const handleEditActiveUrl = () => {
    if (!url) return;
    setInputValue(url);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed) {
      inputRef.current?.blur();
      return;
    }
    onNavigate(trimmed);
    setIsFocused(false);
    inputRef.current?.blur();
  };

  const handleVoiceSearch = async () => {
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors
      }
      setIsListening(false);
      return;
    }

    // On native Android, request runtime RECORD_AUDIO permission first via MainActivity's
    // ActivityResultLauncher and launch Android's native speech recognizer directly.
    if (isCapacitorNative()) {
      setIsListening(true);
      const nativeResult = await startNativeVoiceSearch();
      if (nativeResult.supported) {
        setIsListening(false);
        if (nativeResult.error === 'denied') {
          onVoiceStatus('Microphone permission denied');
          return;
        }
        if (nativeResult.transcript) {
          setInputValue(nativeResult.transcript);
          onNavigate(nativeResult.transcript);
          setIsFocused(false);
          inputRef.current?.blur();
        }
        return;
      }

      const granted = await requestNativeMicrophonePermission();
      setIsListening(false);
      if (!granted) {
        onVoiceStatus('Microphone permission denied');
        return;
      }
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      onVoiceStatus('Voice search is not supported in this browser');
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = navigator.language || 'en-US';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        setIsListening(false);
        if (transcript) {
          setInputValue(transcript);
          onNavigate(transcript);
          setIsFocused(false);
          inputRef.current?.blur();
        }
      };

      recognition.onerror = () => {
        setIsListening(false);
        onVoiceStatus('Microphone unavailable or permission denied');
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      onVoiceStatus('Listening... speak now');
      recognition.start();
    } catch {
      setIsListening(false);
      onVoiceStatus('Unable to start voice search');
    }
  };

  const displayValue = isFocused ? inputValue : url ? extractDomain(url) : '';

  const toolbarBg = isIncognito
    ? 'bg-[#221A3B] text-[#F1EBFF] border-[#332757]'
    : 'bg-white dark:bg-[#1e2124] text-slate-800 dark:text-[#E8EAED] border-slate-200/80 dark:border-white/[0.06]';

  // Dark-teal-slate pill (#22302c) matching the minimal Chrome/Kiwi aesthetic
  const pillSurface = isIncognito
    ? 'bg-[#302552] focus-within:ring-1 focus-within:ring-violet-400/70'
    : 'bg-[#E9F0EE] dark:bg-[#22302c] focus-within:ring-1 focus-within:ring-teal-500/60';

  const iconBtnClass = isIncognito
    ? 'text-violet-100/90 hover:bg-white/10'
    : 'text-slate-700 dark:text-[#E8EAED] hover:bg-slate-200/70 dark:hover:bg-white/10';

  const pillActionIconClass = isIncognito
    ? 'text-violet-200/85 hover:bg-white/10'
    : 'text-slate-600 dark:text-[#C4D3CE] hover:bg-black/5 dark:hover:bg-white/10';

  return (
    <header
      className={`relative z-30 shrink-0 border-b transition-colors duration-150 ${toolbarBg}`}
    >
      <div className="flex items-center gap-1 h-[52px] px-1.5 sm:px-2.5 max-w-full">
        {/* 1. Far Left (Outside Search Pill): Clean Outlined Home Button */}
        <button
          type="button"
          onClick={onHome}
          aria-label="Home — New Tab"
          title="Home"
          className={`flex items-center justify-center w-9 h-9 rounded-full transition-all active:scale-95 shrink-0 ${iconBtnClass}`}
        >
          <Home className="w-[19px] h-[19px]" strokeWidth={1.85} />
        </button>

        {/* 2. Center Rounded Pill Search / URL Bar (#22302c) */}
        <div ref={engineMenuRef} className="relative flex-1 min-w-0">
          <form
            onSubmit={handleSubmit}
            className={`flex items-center w-full h-[40px] rounded-full pl-2 pr-1.5 gap-1.5 transition-all duration-150 ${pillSurface}`}
          >
            {/* Inner Left: Info (i) for internal pages, Security Lock on active webpage, OR Google "G" icon on New Tab / typing */}
            {isInternalPage && !isFocused ? (
              <button
                type="button"
                onClick={() => setEngineMenuOpen((prev) => !prev)}
                aria-label="Internal Orvix Browser page information"
                className="flex items-center justify-center w-7 h-7 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0"
              >
                <Info
                  className={`w-4 h-4 ${
                    isIncognito
                      ? 'text-violet-300'
                      : 'text-slate-500 dark:text-[#9AA0A6]'
                  }`}
                />
              </button>
            ) : isActiveWebpage ? (
              <button
                type="button"
                onClick={() => setEngineMenuOpen((prev) => !prev)}
                aria-label={
                  isSecurePage
                    ? 'Connection is secure (HTTPS)'
                    : 'Connection is not secure (HTTP)'
                }
                title={isSecurePage ? 'Connection is secure' : 'Not secure'}
                className="flex items-center justify-center w-7 h-7 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0"
              >
                {isSecurePage ? (
                  <Lock
                    className={`w-[15px] h-[15px] ${
                      isIncognito
                        ? 'text-violet-300'
                        : 'text-emerald-600 dark:text-[#A8C7BE]'
                    }`}
                    strokeWidth={2}
                  />
                ) : (
                  <LockOpen
                    className="w-[15px] h-[15px] text-amber-500"
                    strokeWidth={2}
                  />
                )}
              </button>
            ) : (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setEngineMenuOpen((prev) => !prev)}
                aria-haspopup="listbox"
                aria-expanded={engineMenuOpen}
                aria-label={`Search engine: ${searchEngine.name}. Tap to switch`}
                className="flex items-center justify-center w-7 h-7 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0"
              >
                {searchEngineId === 'google' ? (
                  <GoogleGIcon className="w-[18px] h-[18px]" />
                ) : (
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white leading-none"
                    style={{ backgroundColor: searchEngine.accentColor }}
                  >
                    {searchEngine.shortLabel}
                  </span>
                )}
              </button>
            )}

            {/* Inner Center: URL / Search Input */}
            <input
              ref={inputRef}
              type="text"
              value={displayValue}
              onChange={(e) => setInputValue(e.target.value)}
              onFocus={handleFocus}
              onBlur={() => setIsFocused(false)}
              placeholder={searchEngine.placeholder}
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-label="Search Google or type URL"
              className={`w-full min-w-0 bg-transparent text-[14px] focus:outline-none truncate ${
                url && !isFocused ? 'font-mono text-[13px]' : 'font-sans'
              } ${
                isIncognito
                  ? 'text-violet-50 placeholder:text-violet-200/65'
                  : 'text-slate-900 dark:text-[#E8EAED] placeholder:text-slate-500 dark:placeholder:text-[#A8B8B3]'
              }`}
            />

            {/* Inner Right: Clear (when typing) OR Bookmark + Microphone */}
            {isFocused && inputValue ? (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setInputValue('');
                  inputRef.current?.focus();
                }}
                aria-label="Clear address bar"
                className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <div className="flex items-center gap-0.5 shrink-0">
                {url && !isFocused && (
                  <button
                    type="button"
                    onClick={onToggleBookmark}
                    aria-label={
                      isBookmarked ? 'Remove bookmark' : 'Bookmark page'
                    }
                    title={isBookmarked ? 'Bookmarked' : 'Bookmark this page'}
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors shrink-0 ${pillActionIconClass}`}
                  >
                    <Star
                      className={`w-[16px] h-[16px] transition-colors ${
                        isBookmarked ? 'fill-yellow-400 text-yellow-400' : ''
                      }`}
                    />
                  </button>
                )}

                {/* Microphone (Voice Search with Native Android Permission & Web Speech Fallback) */}
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void handleVoiceSearch()}
                  aria-label={
                    isListening ? 'Stop voice search' : 'Voice search'
                  }
                  title="Voice search"
                  className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                    isListening
                      ? 'bg-emerald-500/20 text-emerald-400 animate-pulse'
                      : pillActionIconClass
                  }`}
                >
                  {isListening ? (
                    <MicOff className="w-[16px] h-[16px]" />
                  ) : (
                    <Mic className="w-[16px] h-[16px]" strokeWidth={1.85} />
                  )}
                </button>
              </div>
            )}
          </form>

          {/* Search Engine Picker, Internal Page Info, OR Connection Security Popover */}
          {engineMenuOpen && isInternalPage && !isFocused ? (
            <div
              role="dialog"
              aria-label="Page information"
              className={`absolute left-0 top-[calc(100%+6px)] z-50 w-64 rounded-2xl border p-3.5 shadow-2xl ${
                isIncognito
                  ? 'bg-[#221A3B] border-[#3B2D61] text-violet-50'
                  : 'bg-white dark:bg-[#23262A] border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#E8EAED]'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold">
                <img
                  src={ORVIX_APP_ICON}
                  alt="Orvix"
                  className="w-4 h-4 rounded-[4px] object-cover shrink-0"
                />
                <span>Orvix Internal Page</span>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500 dark:text-[#9AA0A6]">
                You are viewing a built-in Orvix Browser page stored locally on your device.
              </p>
            </div>
          ) : engineMenuOpen && isActiveWebpage ? (
            <div
              role="dialog"
              aria-label="Connection security"
              className={`absolute left-0 top-[calc(100%+6px)] z-50 w-64 rounded-2xl border p-3.5 shadow-2xl ${
                isIncognito
                  ? 'bg-[#221A3B] border-[#3B2D61] text-violet-50'
                  : 'bg-white dark:bg-[#23262A] border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#E8EAED]'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold">
                {isSecurePage ? (
                  <Lock className="w-4 h-4 text-emerald-500 shrink-0" />
                ) : (
                  <LockOpen className="w-4 h-4 text-amber-500 shrink-0" />
                )}
                <span>
                  {isSecurePage
                    ? 'Connection is secure'
                    : 'Connection is not secure'}
                </span>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500 dark:text-[#9AA0A6]">
                {isSecurePage
                  ? `Encrypted HTTPS session for ${extractDomain(url)}.`
                  : `This site uses unencrypted HTTP (${extractDomain(url)}).`}
              </p>
            </div>
          ) : engineMenuOpen ? (
            <div
              role="listbox"
              aria-label="Select search engine"
              className={`absolute left-0 top-[calc(100%+6px)] z-50 w-52 rounded-2xl border p-1.5 shadow-2xl ${
                isIncognito
                  ? 'bg-[#221A3B] border-[#3B2D61] text-violet-50'
                  : 'bg-white dark:bg-[#23262A] border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#E8EAED]'
              }`}
            >
              {SEARCH_ENGINE_LIST.map((engine) => {
                const selected = engine.id === searchEngineId;
                return (
                  <button
                    key={engine.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onSelectSearchEngine(engine.id);
                      setEngineMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors ${
                      selected
                        ? isIncognito
                          ? 'bg-violet-500/20 text-violet-200'
                          : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                        : 'hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      {engine.id === 'google' ? (
                        <GoogleGIcon className="w-4 h-4" />
                      ) : (
                        <span
                          className="w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold text-white"
                          style={{ backgroundColor: engine.accentColor }}
                        >
                          {engine.shortLabel}
                        </span>
                      )}
                      <span>{engine.name}</span>
                    </span>
                    {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* Chrome-Style Focus Panel (Active Page Action Card + "Link that you copied" + Quick Shortcuts Row) */}
          {isFocused && !engineMenuOpen && !inputValue.trim() && (
            <div
              role="region"
              aria-label="Address bar quick actions"
              onMouseDown={(e) => e.preventDefault()}
              className={`absolute left-[-40px] right-[-80px] sm:left-0 sm:right-0 top-[calc(100%+6px)] z-50 rounded-2xl border shadow-2xl overflow-hidden p-3 space-y-2.5 ${
                isIncognito
                  ? 'bg-[#1D1533] border-[#3B2D61] text-violet-50'
                  : 'bg-white dark:bg-[#191D1F] border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#E8EAED]'
              }`}
            >
              {/* 1. Active Page Action Card (Favicon, Title, URL + Share / Copy / Edit buttons) */}
              {url && (
                <div
                  className={`flex items-center gap-2.5 rounded-2xl px-2.5 py-2 ${
                    isIncognito
                      ? 'bg-[#291F47]'
                      : 'bg-slate-100/90 dark:bg-[#24292C]'
                  }`}
                >
                  <SiteFaviconBadge
                    url={url}
                    fallbackLabel={pageTitle || extractDomain(url)}
                    sizeClass="w-9 h-9"
                  />

                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold truncate leading-snug">
                      {pageTitle || extractDomain(url)}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-[#9AA0A6] truncate">
                      {url}
                    </p>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onShareUrl();
                        setIsFocused(false);
                        inputRef.current?.blur();
                      }}
                      aria-label="Share current page"
                      title="Share"
                      className="w-8 h-8 rounded-full flex items-center justify-center text-slate-600 dark:text-[#C8D0D5] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                    >
                      <Share2 className="w-[16px] h-[16px]" />
                    </button>
                    <button
                      type="button"
                      onClick={onCopyUrl}
                      aria-label="Copy current URL"
                      title="Copy URL"
                      className="w-8 h-8 rounded-full flex items-center justify-center text-slate-600 dark:text-[#C8D0D5] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                    >
                      <Copy className="w-[16px] h-[16px]" />
                    </button>
                    <button
                      type="button"
                      onClick={handleEditActiveUrl}
                      aria-label="Edit current URL"
                      title="Edit URL"
                      className="w-8 h-8 rounded-full flex items-center justify-center text-slate-600 dark:text-[#C8D0D5] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                    >
                      <Pencil className="w-[16px] h-[16px]" />
                    </button>
                  </div>
                </div>
              )}

              {/* 2. "Link that you copied" Card with Globe icon & Eye toggle */}
              {clipboardUrl && (
                <div
                  className={`flex items-center gap-2.5 rounded-2xl px-2.5 py-2 ${
                    isIncognito
                      ? 'bg-[#291F47]'
                      : 'bg-slate-100/90 dark:bg-[#24292C]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onOpenClipboardUrl(clipboardUrl);
                      setIsFocused(false);
                      inputRef.current?.blur();
                    }}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                  >
                    <span className="w-9 h-9 rounded-full bg-slate-200/80 dark:bg-white/[0.08] flex items-center justify-center shrink-0">
                      <Globe className="w-[17px] h-[17px] text-teal-500 dark:text-teal-400" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-medium leading-snug truncate">
                        Link that you copied
                      </p>
                      {revealCopiedLink && (
                        <p className="text-[11px] font-mono text-slate-500 dark:text-[#9AA0A6] truncate mt-0.5">
                          {clipboardUrl}
                        </p>
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRevealCopiedLink((prev) => !prev)}
                    aria-label={
                      revealCopiedLink ? 'Hide copied link' : 'Reveal copied link'
                    }
                    title={revealCopiedLink ? 'Hide link' : 'Show link'}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 dark:text-[#BDC1C6] hover:bg-black/5 dark:hover:bg-white/10 shrink-0 transition-colors"
                  >
                    {revealCopiedLink ? (
                      <EyeOff className="w-[16px] h-[16px]" />
                    ) : (
                      <Eye className="w-[16px] h-[16px]" />
                    )}
                  </button>
                </div>
              )}

              {/* 3. Quick Shortcuts Row (Horizontal scrollable circular site icons) */}
              {shortcuts.length > 0 && (
                <div className="pt-0.5">
                  <div className="flex items-start gap-3 overflow-x-auto no-scrollbar pb-0.5">
                    {shortcuts.map((shortcut) => (
                      <button
                        key={shortcut.id}
                        type="button"
                        onClick={() => {
                          onNavigate(shortcut.url);
                          setIsFocused(false);
                          inputRef.current?.blur();
                        }}
                        className="flex flex-col items-center gap-1.5 w-[56px] shrink-0 group active:scale-95 transition-transform"
                      >
                        <SiteFaviconBadge
                          url={shortcut.url}
                          fallbackLabel={shortcut.shortCode || shortcut.title}
                          accent={shortcut.accent}
                          sizeClass="w-11 h-11 group-hover:ring-2 group-hover:ring-emerald-500/40 transition-all"
                        />
                        <span className="text-[11px] font-medium text-slate-600 dark:text-[#C4CCD1] truncate w-full text-center leading-tight">
                          {shortcut.title}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Live Search Suggestions Dropdown */}
          {suggestions.length > 0 && !engineMenuOpen && (
            <div
              role="listbox"
              aria-label="Search suggestions"
              className={`absolute left-0 right-0 top-[calc(100%+6px)] z-50 rounded-2xl border shadow-2xl overflow-hidden py-1.5 ${
                isIncognito
                  ? 'bg-[#211938] border-[#3B2D61] text-violet-50'
                  : 'bg-white dark:bg-[#1E2322] border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#E8EAED]'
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
                      onNavigate(item.actionValue);
                      setIsFocused(false);
                      inputRef.current?.blur();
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

                  {/* Fill-into-bar Arrow (↖) */}
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setInputValue(item.fillText);
                      inputRef.current?.focus();
                    }}
                    aria-label={`Fill ${item.title} into search bar`}
                    className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                  >
                    <ArrowUpLeft className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 3. Far Right (Outside Search Pill): Live 1DM Media Grabber Badge + Reload + 3-Dot Menu */}
        <div className="flex items-center gap-0.5 shrink-0">
          {onOpenDetectedMedia && (
            <button
              type="button"
              onClick={onOpenDetectedMedia}
              aria-label={
                detectedMediaCount > 0
                  ? `${detectedMediaCount} media files detected — tap to open`
                  : 'Detected Media Grabber'
              }
              title={
                detectedMediaCount > 0
                  ? `${detectedMediaCount} media file(s) detected`
                  : 'Detected Media'
              }
              className={`relative flex items-center justify-center w-9 h-9 rounded-full transition-all active:scale-95 shrink-0 ${
                detectedMediaCount > 0
                  ? 'bg-red-500/18 text-red-500 dark:text-red-400 ring-1 ring-red-500/50 hover:bg-red-500/25'
                  : iconBtnClass
              }`}
            >
              <Download className="w-[18px] h-[18px]" strokeWidth={2.1} />
              {detectedMediaCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold font-mono leading-none flex items-center justify-center shadow-md ring-2 ring-white dark:ring-[#1e2124] tabular-nums">
                  {detectedMediaCount > 99 ? '99+' : detectedMediaCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onRefreshOrStop}
            aria-label={isLoading ? 'Stop loading page' : 'Reload page'}
            title={isLoading ? 'Stop loading' : 'Reload'}
            className={`flex items-center justify-center w-9 h-9 rounded-full transition-all active:scale-95 shrink-0 ${
              isIncognito
                ? 'bg-white/[0.07] text-violet-100 hover:bg-white/15'
                : 'bg-slate-200/70 dark:bg-white/[0.08] text-slate-700 dark:text-[#E8EAED] hover:bg-slate-300/70 dark:hover:bg-white/15'
            }`}
          >
            {isLoading ? (
              <X className="w-[18px] h-[18px]" strokeWidth={2} />
            ) : (
              <RotateCw className="w-[17px] h-[17px]" strokeWidth={1.9} />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Open browser menu"
            className={`flex items-center justify-center w-9 h-9 rounded-full transition-all active:scale-95 shrink-0 ${iconBtnClass}`}
          >
            <MoreVertical className="w-[20px] h-[20px]" strokeWidth={1.85} />
          </button>
        </div>
      </div>

      {/* Slim Loading Progress Bar */}
      {isLoading && (
        <div
          className={`absolute bottom-0 left-0 right-0 h-[2px] overflow-hidden ${
            isIncognito ? 'bg-violet-950' : 'bg-emerald-500/15'
          }`}
        >
          <div
            className={`h-full w-2/3 animate-pulse rounded-r-full ${
              isIncognito ? 'bg-violet-400' : 'bg-emerald-500'
            }`}
          />
        </div>
      )}
    </header>
  );
};
