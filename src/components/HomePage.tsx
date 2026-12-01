import React, { useState } from 'react';
import { Mic, Plus, Search } from 'lucide-react';
import { ORVIX_APP_ICON } from '../constants/browser';
import { SpeedDialShortcut } from '../types/browser';

interface HomePageProps {
  isIncognito: boolean;
  showSpeedDial: boolean;
  shortcuts: SpeedDialShortcut[];
  searchPlaceholder?: string;
  onNavigate: (url: string) => void;
  onOpenAddShortcut: () => void;
  onToggleIncognito: () => void;
  onFocusSearch: () => void;
  onTriggerVoiceSearch: () => void;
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
  searchPlaceholder = 'Search Google or type URL',
  onNavigate,
  onOpenAddShortcut,
  onToggleIncognito,
  onFocusSearch,
  onTriggerVoiceSearch,
}) => {
  const [logoError, setLogoError] = useState(false);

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

          {/* 2. Center Search Row: Incognito + Wide Pill Search Box + Mic */}
          <div className="mt-7 w-full flex items-center gap-[10px]">
            {/* Left: Circular Incognito Button */}
            <button
              type="button"
              onClick={onToggleIncognito}
              aria-label={
                isIncognito ? 'Switch to Standard mode' : 'Open Incognito mode'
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

            {/* Center: Wide Pill Search Box */}
            <button
              type="button"
              onClick={onFocusSearch}
              aria-label={searchPlaceholder}
              className={`flex-1 min-w-0 h-12 min-h-[48px] rounded-full px-4 flex items-center gap-2.5 text-left transition-all duration-150 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 ${
                isIncognito
                  ? 'bg-[#261D40] hover:bg-[#2F244F] text-violet-200/80 ring-1 ring-violet-400/20'
                  : 'bg-slate-200/85 hover:bg-slate-300/75 dark:bg-[#242424] dark:hover:bg-[#2C2C2C] text-slate-500 dark:text-[#A3A3A3]'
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
              <span className="text-[14px] font-normal truncate">
                {searchPlaceholder}
              </span>
            </button>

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
