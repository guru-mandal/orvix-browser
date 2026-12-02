import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  EyeOff,
  Bookmark,
  Download,
  History,
  Monitor,
  Shield,
  ShieldOff,
  ShieldCheck,
  Sun,
  Moon,
  Languages,
  Settings,
  Layers,
  RotateCcw,
  Pin,
  PinOff,
  PlusSquare,
  Smartphone,
  Film,
  Search,
} from 'lucide-react';
import {
  ActiveSheet,
  BrowserSettings,
  TranslateLanguage,
} from '../types/browser';
import {
  TRANSLATE_LANGUAGES,
  extractDomain,
  isSafeHttpUrl,
} from '../constants/browser';

interface BrowserMenuProps {
  currentUrl: string;
  isIncognito: boolean;
  isPinned: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  tabCount: number;
  closedTabCount: number;
  settings: BrowserSettings;
  bookmarkCount: number;
  downloadCount: number;
  detectedMediaCount: number;
  historyCount: number;
  pageBlockedCount: number;
  isCurrentSiteWhitelisted: boolean;
  canInstallPwa: boolean;
  desktopSiteChecked: boolean;
  onClose: () => void;
  onBack: () => void;
  onForward: () => void;
  onTogglePinActiveTab: () => void;
  onReopenClosedTab: () => void;
  onNewTab: (incognito: boolean) => void;
  onOpenAddToHomeScreen: () => void;
  onAddShortcut: () => void;
  onFindInPage: () => void;
  onToggleDesktopSite: () => void;
  onToggleAdBlock: () => void;
  onToggleWhitelistCurrentSite: () => void;
  onToggleTheme: () => void;
  onOpenDownloadsTab: () => void;
  onOpenDetectedMedia: () => void;
  onOpenSheet: (sheet: ActiveSheet) => void;
  onTranslatePage: (lang: TranslateLanguage) => void;
}

export const BrowserMenu: React.FC<BrowserMenuProps> = ({
  currentUrl,
  isIncognito,
  isPinned,
  canGoBack,
  canGoForward,
  tabCount,
  closedTabCount,
  settings,
  bookmarkCount,
  downloadCount,
  detectedMediaCount,
  historyCount,
  pageBlockedCount,
  isCurrentSiteWhitelisted,
  canInstallPwa,
  desktopSiteChecked,
  onClose,
  onBack,
  onForward,
  onTogglePinActiveTab,
  onReopenClosedTab,
  onNewTab,
  onOpenAddToHomeScreen,
  onAddShortcut,
  onFindInPage,
  onToggleDesktopSite,
  onToggleAdBlock,
  onToggleWhitelistCurrentSite,
  onToggleTheme,
  onOpenDownloadsTab,
  onOpenDetectedMedia,
  onOpenSheet,
  onTranslatePage,
}) => {
  const [translateExpanded, setTranslateExpanded] = useState(false);
  const backAvailable = canGoBack || (settings.closeTabOnBack && tabCount > 1);
  const canWhitelistCurrentSite = isSafeHttpUrl(currentUrl);
  const currentHostLabel = canWhitelistCurrentSite ? extractDomain(currentUrl) : '';

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-end p-2 pt-[46px] sm:pr-3">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.14 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/45"
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: -8 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        role="dialog"
        aria-label="Browser menu"
        className={`relative z-10 w-[290px] max-w-[calc(100vw-16px)] max-h-[calc(100dvh-64px)] rounded-2xl border shadow-2xl overflow-hidden flex flex-col ${
          isIncognito
            ? 'bg-[#211938] border-[#392B60] text-violet-50'
            : 'bg-white dark:bg-[#23262A] border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#E8EAED]'
        }`}
      >
        {/* Top Icon Action Row (4 Icons): Back, Forward, Quick Translate, Pin/Unpin Current Tab */}
        <div
          className={`shrink-0 grid grid-cols-4 items-center h-11 px-1 border-b ${
            isIncognito
              ? 'border-violet-400/15 bg-[#1B1430]'
              : 'border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#1E2124]'
          }`}
        >
          <button
            type="button"
            disabled={!backAvailable}
            onClick={() => {
              onBack();
              onClose();
            }}
            aria-label="Back"
            title="Back"
            className="h-10 flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30 transition-colors"
          >
            <ArrowLeft className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            disabled={!canGoForward}
            onClick={() => {
              onForward();
              onClose();
            }}
            aria-label="Forward"
            title="Forward"
            className="h-10 flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30 transition-colors"
          >
            <ArrowRight className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            disabled={!currentUrl}
            onClick={() => setTranslateExpanded((prev) => !prev)}
            aria-expanded={translateExpanded}
            aria-label="Quick translate page"
            title="Quick translate (Hindi / Bengali / English)"
            className={`h-10 flex items-center justify-center rounded-xl transition-colors disabled:opacity-30 ${
              translateExpanded
                ? 'bg-emerald-500/15 text-emerald-500'
                : 'hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <Languages className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={() => {
              onTogglePinActiveTab();
              onClose();
            }}
            aria-label={isPinned ? 'Unpin current tab' : 'Pin current tab'}
            title={isPinned ? 'Unpin current tab' : 'Pin current tab'}
            className={`h-10 flex items-center justify-center rounded-xl transition-colors ${
              isPinned
                ? 'text-amber-400 bg-amber-500/12 hover:bg-amber-500/20'
                : 'hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            {isPinned ? (
              <PinOff className="w-[18px] h-[18px]" />
            ) : (
              <Pin className="w-[18px] h-[18px]" />
            )}
          </button>
        </div>

        {/* Inline Quick Translate Language Strip (Hindi / Bengali / English) */}
        {translateExpanded && currentUrl && (
          <div
            className={`shrink-0 px-3 py-2 border-b grid grid-cols-3 gap-1.5 ${
              isIncognito
                ? 'border-violet-400/15 bg-[#1B1430]/70'
                : 'border-slate-200/80 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#1B1E21]'
            }`}
          >
            {TRANSLATE_LANGUAGES.map((lang) => (
              <button
                key={lang.code}
                type="button"
                onClick={() => {
                  onTranslatePage(lang.code);
                  onClose();
                }}
                className="h-8 rounded-lg bg-slate-200/70 dark:bg-white/[0.08] hover:bg-emerald-500/20 hover:text-emerald-600 dark:hover:text-emerald-400 text-xs font-medium transition-colors"
              >
                {lang.nativeLabel}
              </button>
            ))}
          </div>
        )}

        {/* Compact Scroll-Free Menu List (Exact Requested Order) */}
        <div className="flex-1 overflow-y-auto py-1">
          <MenuActionRow
            icon={<Layers className="w-[18px] h-[18px]" />}
            label="All tabs"
            meta={`${tabCount}`}
            onClick={() => onOpenSheet('tabs')}
          />
          <MenuActionRow
            icon={<EyeOff className="w-[18px] h-[18px] text-violet-400" />}
            label="New Incognito tab"
            onClick={() => {
              onNewTab(true);
              onClose();
            }}
          />
          <MenuActionRow
            icon={<RotateCcw className="w-[18px] h-[18px]" />}
            label="Reopen closed tab"
            meta={closedTabCount > 0 ? `${closedTabCount}` : undefined}
            disabled={closedTabCount === 0}
            onClick={() => {
              onReopenClosedTab();
              onClose();
            }}
          />
          <MenuActionRow
            icon={<Bookmark className="w-[18px] h-[18px]" />}
            label="Bookmarks"
            meta={`${bookmarkCount}`}
            onClick={() => onOpenSheet('bookmarks')}
          />
          <MenuActionRow
            icon={<Download className="w-[18px] h-[18px]" />}
            label="Downloads"
            meta={`${downloadCount}`}
            onClick={() => {
              onOpenDownloadsTab();
              onClose();
            }}
          />
          <MenuActionRow
            icon={
              <Film
                className={`w-[18px] h-[18px] ${
                  detectedMediaCount > 0 ? 'text-red-500' : 'text-emerald-500'
                }`}
              />
            }
            label="Detected Media"
            meta={detectedMediaCount > 0 ? `${detectedMediaCount}` : undefined}
            metaHighlight={detectedMediaCount > 0}
            onClick={() => {
              onOpenDetectedMedia();
              onClose();
            }}
          />
          <MenuActionRow
            icon={<Search className="w-[18px] h-[18px]" />}
            label="Find in page"
            disabled={!isSafeHttpUrl(currentUrl)}
            onClick={() => {
              onFindInPage();
              onClose();
            }}
          />
          <MenuActionRow
            icon={<History className="w-[18px] h-[18px]" />}
            label="History"
            meta={`${historyCount}`}
            onClick={() => onOpenSheet('history')}
          />

          <div className="my-1.5 border-t border-slate-200/70 dark:border-white/[0.08]" />

          <MenuToggleRow
            icon={
              settings.adBlockEnabled && !isCurrentSiteWhitelisted ? (
                <Shield className="w-[18px] h-[18px] text-emerald-500" />
              ) : (
                <ShieldOff className="w-[18px] h-[18px]" />
              )
            }
            label="AdBlocker"
            badge={`${isCurrentSiteWhitelisted ? 0 : pageBlockedCount}`}
            badgeActive={
              settings.adBlockEnabled &&
              !isCurrentSiteWhitelisted &&
              pageBlockedCount > 0
            }
            checked={settings.adBlockEnabled}
            onClick={onToggleAdBlock}
          />
          {canWhitelistCurrentSite && (
            <MenuToggleRow
              icon={
                settings.adBlockEnabled && !isCurrentSiteWhitelisted ? (
                  <ShieldCheck className="w-[17px] h-[17px] text-emerald-500" />
                ) : (
                  <ShieldOff className="w-[17px] h-[17px] text-amber-400" />
                )
              }
              label="Block ads on this site"
              meta={currentHostLabel}
              checked={settings.adBlockEnabled && !isCurrentSiteWhitelisted}
              onClick={() => {
                onToggleWhitelistCurrentSite();
                onClose();
              }}
            />
          )}
          <MenuActionRow
            icon={<PlusSquare className="w-[18px] h-[18px]" />}
            label="Add to Shortcut"
            disabled={!isSafeHttpUrl(currentUrl)}
            onClick={() => {
              onAddShortcut();
              onClose();
            }}
          />
          <MenuActionRow
            icon={
              canInstallPwa ? (
                <Smartphone className="w-[18px] h-[18px]" />
              ) : (
                <PlusSquare className="w-[18px] h-[18px]" />
              )
            }
            label={canInstallPwa ? 'Install app' : 'Add to Home screen'}
            onClick={() => {
              onClose();
              onOpenAddToHomeScreen();
            }}
          />
          <MenuToggleRow
            icon={<Monitor className="w-[18px] h-[18px]" />}
            label="Desktop site"
            checked={desktopSiteChecked}
            onClick={() => {
              onToggleDesktopSite();
              onClose();
            }}
          />
          <MenuToggleRow
            icon={
              settings.theme === 'dark' ? (
                <Moon className="w-[18px] h-[18px]" />
              ) : (
                <Sun className="w-[18px] h-[18px]" />
              )
            }
            label="Dark theme"
            checked={settings.theme === 'dark'}
            onClick={onToggleTheme}
          />
          <MenuActionRow
            icon={<Settings className="w-[18px] h-[18px]" />}
            label="Settings"
            onClick={() => onOpenSheet('settings')}
          />
        </div>
      </motion.div>
    </div>
  );
};

interface MenuActionRowProps {
  icon: React.ReactNode;
  label: string;
  meta?: string;
  metaHighlight?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

const MenuActionRow: React.FC<MenuActionRowProps> = ({
  icon,
  label,
  meta,
  metaHighlight = false,
  disabled,
  onClick,
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className="w-full flex items-center justify-between gap-3 px-4 h-[36px] text-left transition-colors hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-35"
  >
    <span className="flex items-center gap-3 min-w-0">
      <span className="text-slate-500 dark:text-[#9AA0A6] shrink-0">{icon}</span>
      <span className="text-[13.5px] truncate">{label}</span>
    </span>
    {meta && (
      <span
        className={
          metaHighlight
            ? 'inline-flex items-center justify-center min-w-[20px] h-[19px] px-1.5 rounded-full bg-red-600 text-white font-mono text-[11px] font-bold tabular-nums shrink-0'
            : 'font-mono text-xs text-slate-400 dark:text-[#9AA0A6] tabular-nums shrink-0'
        }
      >
        {meta}
      </span>
    )}
  </button>
);

interface MenuToggleRowProps {
  icon: React.ReactNode;
  label: string;
  meta?: string;
  badge?: string;
  badgeActive?: boolean;
  checked: boolean;
  accent?: 'emerald' | 'violet';
  onClick: () => void;
}

const MenuToggleRow: React.FC<MenuToggleRowProps> = ({
  icon,
  label,
  meta,
  badge,
  badgeActive = false,
  checked,
  accent = 'emerald',
  onClick,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={onClick}
    className="w-full flex items-center justify-between gap-3 px-4 h-[36px] text-left transition-colors hover:bg-slate-100 dark:hover:bg-white/[0.06]"
  >
    <span className="flex items-center gap-3 min-w-0">
      <span className="text-slate-500 dark:text-[#9AA0A6] shrink-0">{icon}</span>
      <span className="text-[13.5px] truncate">{label}</span>
    </span>
    <span className="flex items-center gap-2 shrink-0">
      {badge !== undefined && (
        <span
          title="Ads & trackers blocked on current page"
          className={`inline-flex items-center justify-center min-w-[24px] h-[19px] px-1.5 rounded-full font-mono text-[11px] font-semibold tabular-nums transition-colors ${
            badgeActive
              ? 'bg-emerald-500/18 text-emerald-600 dark:text-emerald-400'
              : 'bg-slate-200/80 dark:bg-white/10 text-slate-500 dark:text-[#9AA0A6]'
          }`}
        >
          {badge}
        </span>
      )}
      {meta && (
        <span className="font-mono text-[11px] text-slate-400 dark:text-[#9AA0A6] tabular-nums">
          {meta}
        </span>
      )}
      <span
        className={`relative inline-flex items-center w-9 h-5 rounded-full transition-colors ${
          checked
            ? accent === 'violet'
              ? 'bg-violet-500'
              : 'bg-emerald-600'
            : 'bg-slate-300 dark:bg-white/20'
        }`}
      >
        <span
          className={`w-3.5 h-3.5 rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-[19px]' : 'translate-x-[3px]'
          }`}
        />
      </span>
    </span>
  </button>
);
