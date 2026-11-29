import React, { useRef } from 'react';
import {
  Puzzle,
  Shield,
  Moon,
  PlayCircle,
  Store,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { BrowserExtension } from '../types/browser';
import { formatBytes } from '../constants/browser';

interface ExtensionsPageProps {
  isIncognito: boolean;
  extensions: BrowserExtension[];
  onOpenChromeWebStore: () => void;
  onToggleExtension: (id: string) => void;
  onImportExtensionPackage: (ext: BrowserExtension) => void;
  onRemoveExtension: (id: string) => void;
  onClosePage: () => void;
}

function renderExtensionIcon(ext: BrowserExtension) {
  switch (ext.category) {
    case 'privacy':
      return <Shield className="w-5 h-5 text-emerald-500" />;
    case 'appearance':
      return <Moon className="w-5 h-5 text-indigo-400" />;
    case 'media':
      return <PlayCircle className="w-5 h-5 text-sky-400" />;
    default:
      return <Puzzle className="w-5 h-5 text-teal-400" />;
  }
}

export const ExtensionsPage: React.FC<ExtensionsPageProps> = ({
  isIncognito,
  extensions,
  onOpenChromeWebStore,
  onToggleExtension,
  onImportExtensionPackage,
  onRemoveExtension,
  onClosePage,
}) => {
  const filePickerRef = useRef<HTMLInputElement>(null);

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const lower = file.name.toLowerCase();
    const pkgType: BrowserExtension['packageType'] = lower.endsWith('.crx')
      ? 'crx'
      : lower.endsWith('.zip')
      ? 'zip'
      : 'js';

    const cleanName = file.name
      .replace(/\.(user\.js|crx|zip|js)$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim();

    if (pkgType === 'js') {
      const reader = new FileReader();
      reader.onload = () => {
        const content = String(reader.result || '');
        onImportExtensionPackage({
          id: `ext-pkg-${Date.now()}`,
          name: cleanName || file.name,
          description: `Installed script extension (${formatBytes(file.size)}).`,
          version: '1.0.0',
          enabled: true,
          isCustom: true,
          packageType: 'js',
          fileSize: file.size,
          scriptCode: content,
          category: 'utility',
        });
      };
      reader.readAsText(file);
    } else {
      onImportExtensionPackage({
        id: `ext-pkg-${Date.now()}`,
        name: cleanName || file.name,
        description: `Installed ${pkgType.toUpperCase()} package (${formatBytes(file.size)}).`,
        version: '1.0.0',
        enabled: true,
        isCustom: true,
        packageType: pkgType,
        fileSize: file.size,
        scriptCode: `// Loaded from ${file.name} (${pkgType.toUpperCase()} package)`,
        category: 'utility',
      });
    }

    e.target.value = '';
  };

  return (
    <div
      className={`flex-1 flex flex-col overflow-hidden transition-colors duration-200 ${
        isIncognito
          ? 'bg-[#140E24] text-violet-50'
          : 'bg-[#F8FAFC] dark:bg-[#121516] text-slate-900 dark:text-[#E8EAED]'
      }`}
    >
      <div className="flex-1 flex flex-col overflow-y-auto">
        <div className="w-full max-w-2xl mx-auto flex-1 flex flex-col px-4 sm:px-5 pt-4 pb-6 space-y-5">
          {/* Header Row */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Puzzle className="w-5 h-5 text-emerald-500 shrink-0" />
              <h1 className="font-display text-[21px] font-semibold tracking-tight text-slate-900 dark:text-white truncate">
                Extensions
              </h1>
            </div>

            <button
              type="button"
              onClick={onClosePage}
              aria-label="Close Extensions"
              className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 dark:text-[#BDC1C6] hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0"
            >
              <X className="w-[19px] h-[19px]" />
            </button>
          </div>

          {/* Top Action Bar: Prominent Open Chrome Web Store + Compact + Install .crx / .zip */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenChromeWebStore}
              className="flex-1 inline-flex items-center justify-center gap-2.5 h-11 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold shadow-sm transition-all active:scale-[0.99]"
            >
              <Store className="w-[18px] h-[18px] shrink-0" />
              <span>Open Chrome Web Store</span>
            </button>

            <button
              type="button"
              onClick={() => filePickerRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 h-11 px-4 rounded-2xl bg-white dark:bg-[#1e2124] border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/[0.06] text-xs font-semibold transition-all active:scale-[0.99] whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>Install .crx / .zip</span>
            </button>

            <input
              ref={filePickerRef}
              type="file"
              accept=".crx,.zip,.js,application/zip,text/javascript"
              onChange={handleFileImport}
              className="hidden"
            />
          </div>

          {/* Installed Extensions List */}
          <section className="space-y-2.5 flex-1">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9AA0A6]">
                Installed Extensions ({extensions.length})
              </h2>
            </div>

            {extensions.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-14 px-6 rounded-2xl bg-white dark:bg-[#1a1d20] border border-slate-200/80 dark:border-white/[0.07]">
                <Puzzle className="w-8 h-8 text-slate-400/70 mb-2.5" />
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  No extensions installed
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-[#9AA0A6] max-w-xs">
                  Open the Chrome Web Store or install a local .crx or .zip package to get started.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {extensions.map((ext) => (
                  <div
                    key={ext.id}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-white dark:bg-[#1a1d20] border border-slate-200/80 dark:border-white/[0.07] px-4 py-3.5"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center shrink-0">
                        {renderExtensionIcon(ext)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {ext.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-[#9AA0A6] line-clamp-2 mt-0.5 leading-snug">
                          {ext.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={ext.enabled}
                        aria-label={`Toggle ${ext.name}`}
                        onClick={() => onToggleExtension(ext.id)}
                        className={`relative w-10 h-5 rounded-full transition-colors ${
                          ext.enabled
                            ? 'bg-emerald-600'
                            : 'bg-slate-300 dark:bg-white/20'
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                            ext.enabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => onRemoveExtension(ext.id)}
                        aria-label={`Remove ${ext.name}`}
                        title="Remove extension"
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Preserved Green Footer */}
        <footer className="shrink-0 w-full py-5 px-4 text-center select-none">
          <p className="text-[13px] font-medium text-emerald-600 dark:text-emerald-400 tracking-tight">
            Made with <span aria-label="love">❤️</span> by Guru
          </p>
          <p className="mt-1 text-[11.5px] text-emerald-700/80 dark:text-emerald-400/75">
            © 2026 Orvix Browser. All Rights Reserved.
          </p>
        </footer>
      </div>
    </div>
  );
};
