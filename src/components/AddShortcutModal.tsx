import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Plus, X } from 'lucide-react';
import { SpeedDialShortcut } from '../types/browser';
import { resolveInputToUrl } from '../constants/browser';

interface AddShortcutModalProps {
  onAdd: (shortcut: SpeedDialShortcut) => void;
  onClose: () => void;
}

const ACCENT_SWATCHES = [
  '#059669',
  '#2563EB',
  '#E11D48',
  '#D97706',
  '#7C3AED',
  '#0284C7',
  '#334155',
];

export const AddShortcutModal: React.FC<AddShortcutModalProps> = ({
  onAdd,
  onClose,
}) => {
  const [title, setTitle] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [accent, setAccent] = useState(ACCENT_SWATCHES[0]);
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanUrl = urlInput.trim();

    if (!cleanTitle || !cleanUrl) {
      setError('Enter both a shortcut name and a valid website URL.');
      return;
    }

    const resolved = /^https?:\/\//i.test(cleanUrl)
      ? cleanUrl
      : resolveInputToUrl(cleanUrl, 'google');

    const words = cleanTitle.split(/\s+/).filter(Boolean);
    const shortCode =
      words.length >= 2
        ? `${words[0][0]}${words[1][0]}`.toUpperCase()
        : cleanTitle.slice(0, 2).toUpperCase();

    onAdd({
      id: `shortcut-${Date.now()}`,
      title: cleanTitle,
      url: resolved,
      accent,
      shortCode,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/55 backdrop-blur-xs"
      />

      <motion.div
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 40, opacity: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        role="dialog"
        aria-label="Add speed dial shortcut"
        className="relative z-10 w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#131922] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden pb-safe"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Plus className="w-5 h-5 text-emerald-500" />
            <h2 className="font-display text-base font-bold">Add Shortcut</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label
              htmlFor="shortcut-title"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Title
            </label>
            <input
              id="shortcut-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setError('');
              }}
              placeholder="e.g. Wikipedia"
              maxLength={24}
              autoFocus
              className="w-full h-11 px-3.5 rounded-xl bg-slate-100 dark:bg-[#1A2230] border border-transparent focus:border-emerald-500 focus:outline-none text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="shortcut-url"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Website URL
            </label>
            <input
              id="shortcut-url"
              type="text"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                setError('');
              }}
              placeholder="e.g. wikipedia.org"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              className="w-full h-11 px-3.5 rounded-xl bg-slate-100 dark:bg-[#1A2230] border border-transparent focus:border-emerald-500 focus:outline-none font-mono text-sm"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
              Tile Accent
            </span>
            <div className="flex items-center gap-2.5">
              {ACCENT_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setAccent(swatch)}
                  aria-label={`Select color ${swatch}`}
                  className={`w-8 h-8 rounded-full transition-transform ${
                    accent === swatch
                      ? 'scale-110 ring-2 ring-offset-2 ring-emerald-500 dark:ring-offset-[#131922]'
                      : 'opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>

          {error && (
            <p className="text-xs text-rose-500 font-medium">{error}</p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-11 px-4 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-11 px-5 rounded-xl text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-500 active:scale-[0.98] transition-all"
            >
              Save Shortcut
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};
