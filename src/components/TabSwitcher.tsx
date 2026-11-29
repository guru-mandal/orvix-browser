import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Plus,
  X,
  EyeOff,
  Pin,
  PinOff,
  Globe,
  Trash2,
  Layers,
} from 'lucide-react';
import { BrowserTab } from '../types/browser';
import { extractDomain } from '../constants/browser';

interface TabSwitcherProps {
  tabs: BrowserTab[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onTogglePinTab: (id: string) => void;
  onNewTab: (incognito: boolean) => void;
  onCloseAll: (incognitoOnly: boolean) => void;
  onClose: () => void;
}

export const TabSwitcher: React.FC<TabSwitcherProps> = ({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onTogglePinTab,
  onNewTab,
  onCloseAll,
  onClose,
}) => {
  const activeTab = tabs.find((t) => t.id === activeTabId);
  const [filterMode, setFilterMode] = useState<'regular' | 'incognito'>(
    activeTab?.isIncognito ? 'incognito' : 'regular'
  );

  const regularTabs = tabs.filter((t) => !t.isIncognito);
  const incognitoTabs = tabs.filter((t) => t.isIncognito);
  const visibleTabs = (filterMode === 'incognito' ? incognitoTabs : regularTabs).sort(
    (a, b) => Number(b.isPinned) - Number(a.isPinned)
  );

  const isIncognitoView = filterMode === 'incognito';

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 18 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className={`fixed inset-0 z-50 flex flex-col ${
        isIncognitoView
          ? 'bg-[#120D21] text-violet-50'
          : 'bg-[#F1F5F9] dark:bg-[#090D12] text-slate-900 dark:text-slate-100'
      }`}
    >
      {/* Top Bar */}
      <div
        className={`shrink-0 pt-safe border-b ${
          isIncognitoView
            ? 'bg-[#1A132E] border-[#312452]'
            : 'bg-white dark:bg-[#111720] border-slate-200 dark:border-slate-800'
        }`}
      >
        <div className="max-w-4xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
          {/* Segmented Mode Switcher: Regular vs Incognito */}
          <div
            className={`flex items-center p-1 rounded-xl ${
              isIncognitoView
                ? 'bg-[#281E45]'
                : 'bg-slate-100 dark:bg-[#1B2330]'
            }`}
          >
            <button
              type="button"
              onClick={() => setFilterMode('regular')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                !isIncognitoView
                  ? 'bg-white dark:bg-[#0B0F14] text-slate-900 dark:text-white shadow-xs'
                  : 'text-violet-300/75 hover:text-violet-100'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Tabs</span>
              <span className="font-mono tabular-nums opacity-70">{regularTabs.length}</span>
            </button>

            <button
              type="button"
              onClick={() => setFilterMode('incognito')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                isIncognitoView
                  ? 'bg-violet-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span>Incognito</span>
              <span className="font-mono tabular-nums opacity-80">{incognitoTabs.length}</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            {visibleTabs.length > 0 && (
              <button
                type="button"
                onClick={() => onCloseAll(isIncognitoView)}
                className={`flex items-center gap-1.5 h-10 px-3 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                  isIncognitoView
                    ? 'text-violet-300 hover:bg-white/10'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Close all</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close tab switcher"
              className={`flex items-center justify-center w-10 h-10 rounded-xl transition-colors ${
                isIncognitoView
                  ? 'text-violet-200 hover:bg-white/10'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      {/* Tab Cards Grid */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-4xl mx-auto">
          {visibleTabs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-4 ${
                  isIncognitoView
                    ? 'bg-[#22193B] text-violet-300'
                    : 'bg-slate-200/80 dark:bg-[#161D28] text-slate-500'
                }`}
              >
                {isIncognitoView ? (
                  <EyeOff className="w-6 h-6" />
                ) : (
                  <Layers className="w-6 h-6" />
                )}
              </div>
              <p className="font-display text-base font-semibold">
                {isIncognitoView ? 'No private tabs open' : 'No regular tabs open'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-xs">
                {isIncognitoView
                  ? 'Open a private tab to browse without saving history.'
                  : 'Create a new tab to start browsing.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  onNewTab(isIncognitoView);
                  onClose();
                }}
                className={`mt-5 inline-flex items-center gap-2 h-11 px-5 rounded-xl text-sm font-semibold text-white transition-all active:scale-95 ${
                  isIncognitoView
                    ? 'bg-violet-600 hover:bg-violet-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                <Plus className="w-4 h-4" />
                <span>{isIncognitoView ? 'New Incognito Tab' : 'New Tab'}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
              {visibleTabs.map((tab) => {
                const isActive = tab.id === activeTabId;
                const domain = tab.url ? extractDomain(tab.url) : 'Home · Speed Dial';
                return (
                  <div
                    key={tab.id}
                    onClick={() => {
                      onSelectTab(tab.id);
                      onClose();
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectTab(tab.id);
                        onClose();
                      }
                    }}
                    className={`group relative flex flex-col rounded-2xl border overflow-hidden cursor-pointer transition-all duration-150 active:scale-[0.98] ${
                      isActive
                        ? isIncognitoView
                          ? 'bg-[#261C42] border-violet-400 ring-1 ring-violet-400/50'
                          : 'bg-white dark:bg-[#161F2C] border-emerald-500 ring-1 ring-emerald-500/40'
                        : isIncognitoView
                        ? 'bg-[#1D1533] border-[#312452] hover:border-violet-500/60'
                        : 'bg-white dark:bg-[#131922] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    {/* Card Header */}
                    <div
                      className={`flex items-center justify-between gap-1.5 px-3 py-2.5 border-b ${
                        isIncognitoView
                          ? 'border-[#312452]'
                          : 'border-slate-100 dark:border-slate-800/80'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {tab.isIncognito ? (
                          <EyeOff className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                        ) : (
                          <Globe className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        )}
                        <span className="text-xs font-semibold truncate">
                          {tab.title || 'New Tab'}
                        </span>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTogglePinTab(tab.id);
                          }}
                          aria-label={tab.isPinned ? 'Unpin tab' : 'Pin tab'}
                          className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                            tab.isPinned
                              ? 'text-emerald-500 dark:text-emerald-400'
                              : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                          }`}
                        >
                          {tab.isPinned ? (
                            <PinOff className="w-3.5 h-3.5" />
                          ) : (
                            <Pin className="w-3.5 h-3.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCloseTab(tab.id);
                          }}
                          aria-label={`Close ${tab.title || 'tab'}`}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Visual Tab Preview Body */}
                    <div
                      className={`flex flex-col justify-between p-3.5 h-28 ${
                        isIncognitoView
                          ? 'bg-[#161028]'
                          : 'bg-slate-50/70 dark:bg-[#0D1219]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-8 h-8 rounded-xl flex items-center justify-center font-display text-xs font-bold ${
                            isIncognitoView
                              ? 'bg-violet-500/20 text-violet-200'
                              : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {(tab.title || 'M').slice(0, 2).toUpperCase()}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {domain}
                          </p>
                          <p className="text-[10.5px] text-slate-400 dark:text-slate-500 mt-0.5">
                            {tab.isPinned ? 'Pinned tab' : isActive ? 'Active now' : 'Background tab'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500">
                        <span className="truncate font-mono">
                          {tab.url ? tab.url.replace(/^https?:\/\//, '') : 'orvix://home'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Sticky Bottom New Tab Action Bar */}
      <div
        className={`shrink-0 border-t pb-safe ${
          isIncognitoView
            ? 'bg-[#1A132E] border-[#312452]'
            : 'bg-white dark:bg-[#111720] border-slate-200 dark:border-slate-800'
        }`}
      >
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              onNewTab(isIncognitoView);
              onClose();
            }}
            className={`flex-1 inline-flex items-center justify-center gap-2 h-11 rounded-xl text-sm font-semibold text-white transition-all active:scale-[0.98] ${
              isIncognitoView
                ? 'bg-violet-600 hover:bg-violet-500'
                : 'bg-emerald-600 hover:bg-emerald-500'
            }`}
          >
            <Plus className="w-4 h-4" />
            <span>{isIncognitoView ? 'New Private Tab' : 'New Tab'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onNewTab(!isIncognitoView);
              onClose();
            }}
            className={`inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl text-xs font-semibold border transition-all active:scale-[0.98] whitespace-nowrap ${
              isIncognitoView
                ? 'border-[#3E2F66] text-violet-200 hover:bg-white/5'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <EyeOff className="w-4 h-4" />
            <span>{isIncognitoView ? 'Regular Tab' : 'Incognito'}</span>
          </button>
        </div>
      </div>
    </motion.div>
  );
};
