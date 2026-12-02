import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X, Search, ChevronUp, ChevronDown } from 'lucide-react';

interface FindInPageModalProps {
  onSearch: (query: string) => void;
  onClose: () => void;
}

export const FindInPageModal: React.FC<FindInPageModalProps> = ({
  onSearch,
  onClose,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    onSearch(query.trim());
  }, [query, onSearch]);

  const close = () => {
    onSearch('');
    onClose();
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[90] flex items-start justify-center bg-black/45 px-3 pt-[max(12px,env(safe-area-inset-top))]"
        onClick={close}
      >
        <motion.div
          initial={{ opacity: 0, y: -12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.98 }}
          transition={{ duration: 0.16 }}
          role="dialog"
          aria-label="Find in page"
          className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#23262A] p-3 shadow-2xl"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex items-center gap-2">
            <Search className="h-5 w-5 shrink-0 text-slate-500 dark:text-slate-400" />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') close();
              }}
              placeholder="Find on this page"
              aria-label="Find on this page"
              className="min-w-0 flex-1 bg-transparent py-2 text-sm text-slate-900 dark:text-white outline-none placeholder:text-slate-400"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={close}
              aria-label="Close find in page"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 dark:border-white/10">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Matches are highlighted on the current webpage
            </p>
            <div className="flex items-center gap-1">
              <button type="button" disabled={!query.trim()} aria-label="Previous match" title="Previous match" className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 opacity-40">
                <ChevronUp className="h-4 w-4" />
              </button>
              <button type="button" disabled={!query.trim()} aria-label="Next match" title="Next match" className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 opacity-40">
                <ChevronDown className="h-4 w-4" />
              </button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
