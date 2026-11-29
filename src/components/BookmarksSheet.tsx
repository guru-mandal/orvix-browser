import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bookmark,
  Search,
  Trash2,
  X,
  ExternalLink,
  Plus,
  Pencil,
  Check,
  Download,
  Upload,
} from 'lucide-react';
import { BookmarkItem, SpeedDialShortcut } from '../types/browser';
import { extractDomain, resolveInputToUrl } from '../constants/browser';

interface BookmarksSheetProps {
  bookmarks: BookmarkItem[];
  shortcuts: SpeedDialShortcut[];
  currentUrl: string;
  currentTitle: string;
  isCurrentBookmarked: boolean;
  onOpenUrl: (url: string, newTab?: boolean) => void;
  onEditBookmark: (id: string, title: string, url: string) => void;
  onDeleteBookmark: (id: string) => void;
  onBookmarkCurrent: () => void;
  onExportBookmarks: () => void;
  onImportBookmarks: (items: BookmarkItem[]) => void;
  onOpenAddShortcut: () => void;
  onRemoveShortcut: (id: string) => void;
  onClose: () => void;
}

const BookmarkFavicon: React.FC<{ item: BookmarkItem }> = ({ item }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const faviconUrl =
    item.favicon ||
    (/^https?:\/\//i.test(item.url)
      ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(
          extractDomain(item.url)
        )}&sz=64`
      : '');

  if (faviconUrl && !imgFailed) {
    return (
      <span className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/[0.07] border border-slate-200/60 dark:border-white/[0.06] flex items-center justify-center shrink-0 overflow-hidden">
        <img
          src={faviconUrl}
          alt=""
          className="w-5 h-5 object-contain"
          onError={() => setImgFailed(true)}
        />
      </span>
    );
  }

  return (
    <span className="w-9 h-9 rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400 font-display text-xs font-bold flex items-center justify-center shrink-0">
      {item.title.slice(0, 2).toUpperCase()}
    </span>
  );
};

export const BookmarksSheet: React.FC<BookmarksSheetProps> = ({
  bookmarks,
  shortcuts,
  currentUrl,
  isCurrentBookmarked,
  onOpenUrl,
  onEditBookmark,
  onDeleteBookmark,
  onBookmarkCurrent,
  onExportBookmarks,
  onImportBookmarks,
  onOpenAddShortcut,
  onRemoveShortcut,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const importInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return bookmarks;
    return bookmarks.filter(
      (b) =>
        b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q)
    );
  }, [bookmarks, search]);

  const startEdit = (item: BookmarkItem) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditUrl(item.url);
  };

  const commitEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editTitle.trim() || !editUrl.trim()) return;
    const normalizedUrl = /^https?:\/\//i.test(editUrl.trim())
      ? editUrl.trim()
      : resolveInputToUrl(editUrl.trim(), 'google');
    onEditBookmark(editingId, editTitle.trim(), normalizedUrl);
    setEditingId(null);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const arr: unknown[] = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.bookmarks)
          ? parsed.bookmarks
          : [];
        const valid: BookmarkItem[] = arr
          .filter(
            (b: unknown): b is { title?: string; url: string } =>
              typeof b === 'object' &&
              b !== null &&
              typeof (b as { url?: unknown }).url === 'string' &&
              /^https?:\/\//i.test((b as { url: string }).url)
          )
          .map((b, idx: number) => ({
            id: `bm-imp-${Date.now()}-${idx}`,
            title:
              typeof b.title === 'string' && b.title.trim()
                ? b.title.trim()
                : extractDomain(b.url),
            url: b.url,
            createdAt: Date.now() - idx,
          }));
        if (valid.length > 0) {
          onImportBookmarks(valid);
        }
      } catch {
        // Ignore invalid JSON
      }
    };
    reader.readAsText(file);
    e.target.value = '';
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
        aria-label="Bookmarks manager"
        className="relative z-10 w-full max-w-xl h-[82dvh] sm:h-[75dvh] rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#1e2124] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#E8EAED] shadow-2xl flex flex-col overflow-hidden pb-safe"
      >
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <Bookmark className="w-5 h-5 text-amber-500" />
            <h2 className="font-display text-base font-bold">Bookmarks</h2>
            <span className="text-xs text-slate-500 dark:text-[#9AA0A6] tabular-nums">
              · {bookmarks.length}
            </span>
          </div>

          <div className="flex items-center gap-1">
            {currentUrl && !isCurrentBookmarked && (
              <button
                type="button"
                onClick={onBookmarkCurrent}
                className="inline-flex items-center gap-1 h-9 px-2.5 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-500 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>
            )}
            <button
              type="button"
              onClick={onExportBookmarks}
              aria-label="Export bookmarks JSON"
              title="Export JSON"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:text-emerald-500 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <Download className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              aria-label="Import bookmarks JSON"
              title="Import JSON"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:text-emerald-500 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <Upload className="w-4 h-4" />
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close bookmarks"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="shrink-0 px-4 py-3 border-b border-slate-200/70 dark:border-white/[0.08]">
          <div className="flex items-center gap-2 h-10 px-3 rounded-xl bg-slate-100 dark:bg-[#2b2f33]">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search bookmarks"
              className="w-full bg-transparent text-sm focus:outline-none placeholder:text-slate-400 dark:placeholder:text-[#9AA0A6]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-5">
          {/* Quick Shortcuts */}
          {!search.trim() && (
            <section aria-label="Quick shortcuts">
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-[#9AA0A6]">
                  Speed Dial Shortcuts
                </h3>
                <button
                  type="button"
                  onClick={onOpenAddShortcut}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Shortcut</span>
                </button>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {shortcuts.map((sc) => (
                  <div key={sc.id} className="relative group">
                    <button
                      type="button"
                      onClick={() => {
                        onOpenUrl(sc.url, false);
                        onClose();
                      }}
                      className="w-full flex flex-col items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl bg-slate-50 dark:bg-[#262A2E] hover:bg-slate-100 dark:hover:bg-[#2E3338] border border-slate-200/70 dark:border-white/[0.06] transition-colors"
                    >
                      <span
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-[11px] font-bold text-white"
                        style={{ backgroundColor: sc.accent }}
                      >
                        {sc.shortCode}
                      </span>
                      <span className="text-[11.5px] font-medium truncate max-w-full">
                        {sc.title}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveShortcut(sc.id)}
                      aria-label={`Remove ${sc.title}`}
                      className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-slate-800 text-white opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Saved Bookmarks List with Save, Edit, Open, Delete */}
          <section aria-label="Saved bookmarks">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-[#9AA0A6] mb-2">
              Saved Bookmarks
            </h3>
            {filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center px-6 py-10">
                <Bookmark className="w-7 h-7 text-slate-400/70 mb-2.5" />
                <p className="text-sm font-semibold">
                  {bookmarks.length === 0 ? 'No bookmarks saved yet' : 'No matching bookmarks'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-[#9AA0A6] max-w-xs">
                  Tap the star icon in the address bar on any webpage to save it locally.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-200/70 dark:divide-white/[0.08]">
                {filtered.map((item) => (
                  <li key={item.id} className="py-2.5 px-1">
                    {editingId === item.id ? (
                      <form
                        onSubmit={commitEdit}
                        className="rounded-xl bg-slate-50 dark:bg-[#262A2E] border border-slate-200 dark:border-white/10 p-3 space-y-2"
                      >
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          placeholder="Bookmark title"
                          className="w-full h-9 px-3 rounded-lg bg-white dark:bg-[#1e2124] border border-slate-200 dark:border-white/10 text-xs focus:outline-none focus:border-emerald-500"
                        />
                        <input
                          type="text"
                          value={editUrl}
                          onChange={(e) => setEditUrl(e.target.value)}
                          placeholder="URL"
                          inputMode="url"
                          className="w-full h-9 px-3 rounded-lg bg-white dark:bg-[#1e2124] border border-slate-200 dark:border-white/10 font-mono text-xs focus:outline-none focus:border-emerald-500"
                        />
                        <div className="flex justify-end gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="h-8 px-3 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1 h-8 px-3 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-500"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Save</span>
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex items-center justify-between gap-2 rounded-xl hover:bg-slate-100/70 dark:hover:bg-white/[0.04] p-1 transition-colors">
                        <button
                          type="button"
                          onClick={() => {
                            onOpenUrl(item.url, false);
                            onClose();
                          }}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left"
                        >
                          <BookmarkFavicon item={item} />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium truncate">
                              {item.title}
                            </p>
                            <p className="font-mono text-[11.5px] text-slate-500 dark:text-[#9AA0A6] truncate mt-0.5">
                              {extractDomain(item.url)}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEdit(item)}
                            aria-label={`Edit ${item.title}`}
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onOpenUrl(item.url, true);
                              onClose();
                            }}
                            aria-label={`Open ${item.title} in new tab`}
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-200/60 dark:hover:bg-white/10"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteBookmark(item.id)}
                            aria-label={`Delete ${item.title}`}
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-500/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </motion.div>
    </div>
  );
};
