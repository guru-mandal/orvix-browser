import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Download, PlusSquare, Smartphone, X } from 'lucide-react';
import {
  ORVIX_APP_ICON,
  extractDomain,
  isInternalBrowserUrl,
} from '../constants/browser';

interface AddToHomeScreenModalProps {
  currentUrl: string;
  currentTitle: string;
  canInstallPwa: boolean;
  onAddShortcut: (title: string) => void;
  onInstallPwa: (title: string) => void;
  onClose: () => void;
}

export const AddToHomeScreenModal: React.FC<AddToHomeScreenModalProps> = ({
  currentUrl,
  currentTitle,
  canInstallPwa,
  onAddShortcut,
  onInstallPwa,
  onClose,
}) => {
  const isWebPage = Boolean(currentUrl) && !isInternalBrowserUrl(currentUrl);
  const domain = isWebPage ? extractDomain(currentUrl) : 'Orvix Browser';
  const defaultName = isWebPage
    ? currentTitle && currentTitle !== 'New tab'
      ? currentTitle
      : domain
    : 'Orvix Browser';

  const [shortcutName, setShortcutName] = useState(defaultName);
  const [faviconFailed, setFaviconFailed] = useState(false);

  useEffect(() => {
    setShortcutName(defaultName);
    setFaviconFailed(false);
  }, [defaultName, currentUrl]);

  const faviconUrl =
    isWebPage && /^https?:\/\//i.test(currentUrl)
      ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`
      : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = shortcutName.trim() || defaultName;
    if (canInstallPwa && !isWebPage) {
      onInstallPwa(cleaned);
    } else {
      onAddShortcut(cleaned);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 10 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        role="dialog"
        aria-modal="true"
        aria-label={canInstallPwa ? 'Install app' : 'Add to Home screen'}
        className="relative z-10 w-full max-w-[360px] rounded-3xl bg-white dark:bg-[#1E2124] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden text-slate-900 dark:text-[#E8EAED]"
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-slate-200/80 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            {canInstallPwa ? (
              <Smartphone className="w-[18px] h-[18px] text-emerald-500" />
            ) : (
              <PlusSquare className="w-[18px] h-[18px] text-emerald-500" />
            )}
            <h2 className="text-[15px] font-semibold">
              {canInstallPwa ? 'Install app' : 'Add to Home screen'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* App / Site Preview */}
          <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-slate-100/90 dark:bg-[#272B2E] border border-slate-200/80 dark:border-white/[0.06]">
            <div className="w-12 h-12 rounded-2xl bg-white dark:bg-[#171A1D] border border-slate-200/70 dark:border-white/10 flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
              {faviconUrl && !faviconFailed ? (
                <img
                  src={faviconUrl}
                  alt={domain}
                  onError={() => setFaviconFailed(true)}
                  className="w-8 h-8 rounded-lg object-contain"
                />
              ) : (
                <img
                  src={ORVIX_APP_ICON}
                  alt="Orvix Browser"
                  className="w-full h-full object-cover"
                />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-semibold truncate">
                {shortcutName.trim() || defaultName}
              </p>
              <p className="text-[11.5px] font-mono text-slate-500 dark:text-[#9AA0A6] truncate mt-0.5">
                {isWebPage ? currentUrl : 'orvix://home'}
              </p>
            </div>
          </div>

          {/* Editable Shortcut Name */}
          <div>
            <label
              htmlFor="home-shortcut-name"
              className="block text-xs font-medium text-slate-600 dark:text-[#9AA0A6] mb-1.5"
            >
              Shortcut name
            </label>
            <input
              id="home-shortcut-name"
              type="text"
              value={shortcutName}
              onChange={(e) => setShortcutName(e.target.value)}
              placeholder="Enter shortcut name"
              maxLength={40}
              autoFocus
              className="w-full h-11 px-3.5 rounded-xl bg-slate-100 dark:bg-[#121516] border border-slate-300 dark:border-white/12 text-sm text-slate-900 dark:text-[#E8EAED] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
            />
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-[#9AA0A6]">
              {isWebPage
                ? 'Adds this website as an icon on your phone's Android Home screen. Tapping it opens the site in Orvix Browser.'
                : 'Installs Orvix Browser on your device Home screen for one-tap launch.'}
            </p>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-full text-xs font-medium text-slate-600 dark:text-[#BDC1C6] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            >
              Cancel
            </button>

            {canInstallPwa && (
              <button
                type="button"
                onClick={() => {
                  onInstallPwa(shortcutName.trim() || defaultName);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Install app</span>
              </button>
            )}

            {(!canInstallPwa || isWebPage) && (
              <button
                type="submit"
                className={`inline-flex items-center gap-1.5 h-9 px-4 rounded-full text-xs font-semibold transition-colors ${
                  canInstallPwa
                    ? 'bg-slate-200 dark:bg-white/10 text-slate-800 dark:text-white hover:bg-slate-300 dark:hover:bg-white/15'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm'
                }`}
              >
                <span>{canInstallPwa ? 'Add shortcut' : 'Add'}</span>
              </button>
            )}
          </div>
        </form>
      </motion.div>
    </div>
  );
};
