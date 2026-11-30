import React from 'react';
import { EyeOff, Film, Plus } from 'lucide-react';
import { SpeedDialShortcut } from '../types/browser';
import { isVideoDownloaderInternalUrl } from '../constants/browser';

interface HomePageProps {
  isIncognito: boolean;
  showSpeedDial: boolean;
  shortcuts: SpeedDialShortcut[];
  onNavigate: (url: string) => void;
  onOpenAddShortcut: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  isIncognito,
  showSpeedDial,
  shortcuts,
  onNavigate,
  onOpenAddShortcut,
}) => {
  return (
    <div
      className={`flex-1 flex flex-col justify-between overflow-y-auto transition-colors duration-200 ${
        isIncognito
          ? 'bg-[#140E24] text-violet-100'
          : 'bg-[#F8FAFC] dark:bg-[#121516] text-slate-900 dark:text-[#E8EAED]'
      }`}
    >
      {/* Clean, open #121516 New Tab canvas */}
      <main className="flex-1 flex flex-col items-center justify-center px-5 py-6">
        {isIncognito && (
          <div className="flex flex-col items-center text-center max-w-xs opacity-80 mb-6">
            <EyeOff
              className="w-7 h-7 text-violet-300/85 mb-2.5"
              strokeWidth={1.6}
            />
            <p className="text-sm font-medium text-violet-200">Incognito tab</p>
            <p className="mt-1 text-xs text-violet-300/75 leading-relaxed">
              History and cookies from this tab are automatically wiped when closed.
            </p>
          </div>
        )}

        {/* Quick-links Speed Dial icons */}
        {showSpeedDial && (
          <div
            aria-label="Speed dial shortcuts"
            className="w-full max-w-md grid grid-cols-4 sm:grid-cols-6 gap-3"
          >
            {shortcuts.map((sc) => {
              const isVideoTool = isVideoDownloaderInternalUrl(sc.url);
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => onNavigate(sc.url)}
                  className="flex flex-col items-center gap-1.5 p-2 rounded-2xl hover:bg-black/5 dark:hover:bg-white/[0.05] transition-colors active:scale-95"
                >
                  <span
                    className="w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold text-white"
                    style={{ backgroundColor: sc.accent }}
                  >
                    {isVideoTool ? <Film className="w-4 h-4" /> : sc.shortCode}
                  </span>
                  <span className="text-[11px] text-slate-600 dark:text-[#9AA0A6] truncate max-w-full">
                    {sc.title}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={onOpenAddShortcut}
              className="flex flex-col items-center gap-1.5 p-2 rounded-2xl hover:bg-black/5 dark:hover:bg-white/[0.05] transition-colors active:scale-95"
            >
              <span className="w-10 h-10 rounded-full border border-dashed border-slate-400/50 dark:border-white/20 flex items-center justify-center text-slate-500 dark:text-[#9AA0A6]">
                <Plus className="w-4 h-4" />
              </span>
              <span className="text-[11px] text-slate-500 dark:text-[#9AA0A6] truncate max-w-full">
                Add
              </span>
            </button>
          </div>
        )}
      </main>
    </div>
  );
};
