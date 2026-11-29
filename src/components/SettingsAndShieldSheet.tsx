import React from 'react';
import { motion } from 'motion/react';
import {
  Shield,
  ShieldOff,
  Settings,
  RotateCcw,
  X,
  MapPin,
  Camera,
  Mic,
  Lock,
  ShieldCheck,
  Moon,
  KeyRound,
} from 'lucide-react';
import {
  BrowserSettings,
  SearchEngineId,
  ShieldStats,
  SitePermissions,
} from '../types/browser';
import { SEARCH_ENGINE_LIST } from '../constants/browser';

interface SettingsAndShieldSheetProps {
  mode: 'settings' | 'shield';
  settings: BrowserSettings;
  shieldStats: ShieldStats;
  onUpdateSettings: (patch: Partial<BrowserSettings>) => void;
  onToggleDesktopSite: () => void;
  onTogglePinLock: () => void;
  onChangePinCode: () => void;
  onResetShieldStats: () => void;
  onClose: () => void;
}

export const SettingsAndShieldSheet: React.FC<SettingsAndShieldSheetProps> = ({
  mode,
  settings,
  shieldStats,
  onUpdateSettings,
  onToggleDesktopSite,
  onTogglePinLock,
  onChangePinCode,
  onResetShieldStats,
  onClose,
}) => {
  const totalBlocked = shieldStats.adsBlocked + shieldStats.trackersBlocked;

  const updatePermission = (key: keyof SitePermissions, val: boolean) => {
    onUpdateSettings({
      sitePermissions: {
        ...settings.sitePermissions,
        [key]: val,
      },
    });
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
        aria-label={mode === 'shield' ? 'Ad-block and tracker shield' : 'Browser settings'}
        className="relative z-10 w-full max-w-xl max-h-[85dvh] rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#1e2124] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#E8EAED] shadow-2xl flex flex-col overflow-hidden pb-safe"
      >
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            {mode === 'shield' ? (
              settings.adBlockEnabled ? (
                <Shield className="w-5 h-5 text-emerald-500" />
              ) : (
                <ShieldOff className="w-5 h-5 text-slate-400" />
              )
            ) : (
              <Settings className="w-5 h-5 text-emerald-500" />
            )}
            <h2 className="font-display text-base font-bold">
              {mode === 'shield' ? 'Orvix Shield' : 'Orvix Settings'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {mode === 'shield' ? (
            <>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-2xl bg-slate-50 dark:bg-[#262A2E] border border-slate-200/80 dark:border-white/10 p-3.5">
                  <p className="font-mono text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {totalBlocked}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-[#9AA0A6] mt-1">
                    Total Blocked
                  </p>
                </div>
                <div className="rounded-2xl bg-slate-50 dark:bg-[#262A2E] border border-slate-200/80 dark:border-white/10 p-3.5">
                  <p className="font-mono text-xl font-bold tabular-nums">
                    {shieldStats.adsBlocked}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-[#9AA0A6] mt-1">
                    Ads &amp; Popups
                  </p>
                </div>
                <div className="rounded-2xl bg-slate-50 dark:bg-[#262A2E] border border-slate-200/80 dark:border-white/10 p-3.5">
                  <p className="font-mono text-xl font-bold tabular-nums">
                    {shieldStats.trackersBlocked}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-[#9AA0A6] mt-1">
                    Trackers
                  </p>
                </div>
              </div>

              <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                <ToggleRow
                  title="Enable Ad & Popup Shield"
                  description="Blocks known ad networks, redirects, and unwanted popups."
                  checked={settings.adBlockEnabled}
                  onChange={(v) => onUpdateSettings({ adBlockEnabled: v })}
                />
                <ToggleRow
                  title="Block Popups & Redirects"
                  description="Prevents webpages from auto-opening spam tabs or popup windows."
                  checked={settings.blockPopupsAndRedirects}
                  onChange={(v) =>
                    onUpdateSettings({ blockPopupsAndRedirects: v })
                  }
                />
                <ToggleRow
                  title="Cross-Site Tracker Protection"
                  description="Prevents third-party analytics and tracking scripts."
                  checked={settings.blockTrackers}
                  onChange={(v) => onUpdateSettings({ blockTrackers: v })}
                />
                <ToggleRow
                  title="Anti-Fingerprint & Referer Stripper"
                  description="Strips outgoing Referer headers and hardens against browser fingerprinting."
                  checked={settings.antiFingerprint}
                  onChange={(v) => onUpdateSettings({ antiFingerprint: v })}
                />
                <ToggleRow
                  title="Hide Cookie Consent Banners"
                  description="Automatically dismisses repetitive consent overlays."
                  checked={settings.blockCookiePrompts}
                  onChange={(v) => onUpdateSettings({ blockCookiePrompts: v })}
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onResetShieldStats}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Blocked Counter</span>
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Default Search Engine */}
              <div>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-[#9AA0A6] mb-2.5">
                  Default Search Engine
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {SEARCH_ENGINE_LIST.map((engine) => {
                    const active = settings.searchEngine === engine.id;
                    return (
                      <button
                        key={engine.id}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            searchEngine: engine.id as SearchEngineId,
                          })
                        }
                        className={`h-10 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                          active
                            ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-50 dark:bg-[#262A2E] border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#BDC1C6]'
                        }`}
                      >
                        {engine.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* New Tab & Navigation Tweaks */}
              <div>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-[#9AA0A6] mb-2">
                  New Tab &amp; Navigation
                </h3>
                <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                  <ToggleRow
                    title="Show minimal Speed Dial on New Tab"
                    description="Display compact quick-access site icons on the dark New Tab canvas."
                    checked={settings.showSpeedDialOnNewTab}
                    onChange={(v) =>
                      onUpdateSettings({ showSpeedDialOnNewTab: v })
                    }
                  />
                  <ToggleRow
                    title="Request Desktop Site"
                    description="Syncs with User-Agent switcher (Desktop Windows Chrome) and 1280px scaling."
                    checked={settings.desktopSite}
                    onChange={() => onToggleDesktopSite()}
                  />
                  <ToggleRow
                    title="Edge Swipe Navigation"
                    description="Swipe inward from the left or right screen edge to go Back or Forward."
                    checked={settings.swipeGestures}
                    onChange={(v) => onUpdateSettings({ swipeGestures: v })}
                  />
                  <ToggleRow
                    title="Close Tab on Back"
                    description="Pressing or swiping Back at the start of a tab closes it."
                    checked={settings.closeTabOnBack}
                    onChange={(v) => onUpdateSettings({ closeTabOnBack: v })}
                  />
                  <ToggleRow
                    icon={<Moon className="w-4 h-4 text-sky-400" />}
                    title="Tab Sleep / Memory Saver"
                    description="Automatically suspends inactive background tabs after 5 minutes to stay fast and lightweight."
                    checked={settings.tabSleepEnabled}
                    onChange={(v) => onUpdateSettings({ tabSleepEnabled: v })}
                  />
                </div>
              </div>

              {/* Security & Lock */}
              <div>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-[#9AA0A6] mb-2">
                  Security &amp; Lock
                </h3>
                <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                  <ToggleRow
                    icon={<ShieldCheck className="w-4 h-4 text-emerald-500" />}
                    title="HTTPS-Only Mode"
                    description="Automatically upgrades http:// URLs to encrypted https:// connections."
                    checked={settings.httpsOnlyMode}
                    onChange={(v) => onUpdateSettings({ httpsOnlyMode: v })}
                  />
                  <ToggleRow
                    icon={<Lock className="w-4 h-4 text-violet-400" />}
                    title="Incognito & Bookmarks PIN Lock"
                    description="Require a 4-digit PIN before opening Incognito tabs or saved Bookmarks."
                    checked={settings.pinLockEnabled}
                    onChange={() => onTogglePinLock()}
                  />
                  {settings.pinLockEnabled && (
                    <div className="py-3 flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-500 dark:text-[#9AA0A6]">
                        4-digit security PIN is active
                      </span>
                      <button
                        type="button"
                        onClick={onChangePinCode}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-slate-100 dark:bg-[#262A2E] border border-slate-200 dark:border-white/10 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-white/10 transition-colors"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Change PIN</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Site Permissions (Location / Camera / Microphone) */}
              <div>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-[#9AA0A6] mb-2">
                  Site Permissions
                </h3>
                <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] border-t border-b border-slate-200/70 dark:border-white/[0.08]">
                  <ToggleRow
                    icon={<MapPin className="w-4 h-4 text-sky-400" />}
                    title="Location"
                    description="Allow websites to request your device GPS location."
                    checked={settings.sitePermissions.location}
                    onChange={(v) => updatePermission('location', v)}
                  />
                  <ToggleRow
                    icon={<Camera className="w-4 h-4 text-emerald-400" />}
                    title="Camera"
                    description="Allow websites to access the Android camera."
                    checked={settings.sitePermissions.camera}
                    onChange={(v) => updatePermission('camera', v)}
                  />
                  <ToggleRow
                    icon={<Mic className="w-4 h-4 text-amber-400" />}
                    title="Microphone"
                    description="Allow websites to record audio or use voice search."
                    checked={settings.sitePermissions.microphone}
                    onChange={(v) => updatePermission('microphone', v)}
                  />
                </div>
              </div>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
};

interface ToggleRowProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({
  icon,
  title,
  description,
  checked,
  onChange,
}) => (
  <div className="flex items-center justify-between gap-4 py-3.5">
    <div className="flex items-start gap-3 min-w-0">
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-slate-500 dark:text-[#9AA0A6] mt-0.5 leading-relaxed">
          {description}
        </p>
      </div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={title}
      onClick={() => onChange(!checked)}
      className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
        checked ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-white/20'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  </div>
);
