import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  File,
  FileArchive,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  MoreVertical,
  Music,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Share2,
  Smartphone,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { BrowserSettings, DownloadItem } from '../types/browser';
import {
  extractDomain,
  formatBytes,
  formatSpeed,
  formatStorageUsed,
} from '../constants/browser';

interface DownloadsPageProps {
  downloads: DownloadItem[];
  settings: BrowserSettings;
  isIncognito: boolean;
  onUpdateSettings: (patch: Partial<BrowserSettings>) => void;
  onStartDirectDownload: (url: string, schedule?: boolean) => void;
  onPauseDownload: (id: string) => void;
  onResumeDownload: (id: string) => void;
  onCancelDownload: (id: string) => void;
  onRetryDownload: (id: string) => void;
  onRefreshExpiredLink: (id: string, newUrl: string) => void;
  onShareDownload: (item: DownloadItem) => void;
  onCopyLink: (url: string) => void;
  onDeleteDownload: (id: string) => void;
  onClearDownloads: () => void;
  onClosePage: () => void;
}

type FilterChipId = 'all' | 'audio' | 'images' | 'other' | 'videos';

const STORAGE_CAPACITY_LABEL = '115.42 GB';

const DOWNLOAD_LOCATIONS = [
  {
    id: '/storage/emulated/0/Download/OrvixBrowser',
    label: 'Internal Storage',
    path: '/Download/OrvixBrowser',
  },
  {
    id: '/storage/emulated/0/Download',
    label: 'System Downloads',
    path: '/Download',
  },
  {
    id: '/storage/sdcard1/Download/OrvixBrowser',
    label: 'SD Card (External)',
    path: '/SD Card/OrvixBrowser',
  },
];

const THREAD_OPTIONS = [1, 4, 8, 16];

const FILTER_CHIPS: {
  id: FilterChipId;
  label: string;
}[] = [
  { id: 'all', label: 'All' },
  { id: 'audio', label: 'Audio' },
  { id: 'images', label: 'Images' },
  { id: 'other', label: 'Other' },
  { id: 'videos', label: 'Videos' },
];

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function formatDateGroupHeader(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();

  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const startOfDate = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  ).getTime();

  const dayDiff = Math.round((startOfToday - startOfDate) / (24 * 60 * 60 * 1000));
  const formatted = `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`;

  if (dayDiff === 0) return `Today - ${formatted}`;
  if (dayDiff === 1) return `Yesterday - ${formatted}`;
  return formatted;
}

function getDateKey(timestamp: number): string {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function matchesChip(item: DownloadItem, chip: FilterChipId): boolean {
  if (chip === 'all') return true;
  const ext = item.extension.toLowerCase();
  const isAudio =
    item.category === 'audio' ||
    ['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg'].includes(ext);
  if (chip === 'audio') return isAudio;
  if (chip === 'images') return item.category === 'images';
  if (chip === 'videos') return item.category === 'videos' && !isAudio;
  // "Other" covers documents, APKs, archives, offline HTML pages, and misc files
  return !isAudio && item.category !== 'images' && item.category !== 'videos';
}

function renderFileTypeIcon(item: DownloadItem) {
  const ext = item.extension.toLowerCase();
  if (
    item.category === 'audio' ||
    ['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg'].includes(ext)
  ) {
    return <Music className="w-[18px] h-[18px] text-teal-400" />;
  }
  if (item.category === 'images') {
    return <ImageIcon className="w-[18px] h-[18px] text-violet-400" />;
  }
  if (item.category === 'videos') {
    return <Film className="w-[18px] h-[18px] text-sky-400" />;
  }
  if (ext === 'apk') {
    return <Smartphone className="w-[18px] h-[18px] text-emerald-400" />;
  }
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
    return <FileArchive className="w-[18px] h-[18px] text-amber-400" />;
  }
  if (['pdf', 'doc', 'docx', 'txt', 'html'].includes(ext)) {
    return <FileText className="w-[18px] h-[18px] text-rose-400" />;
  }
  return <File className="w-[18px] h-[18px] text-slate-400" />;
}

/** Dark teal/emerald rounded hexagon badge with clean download tray/arrow icon */
const EmptyDownloadsHexBadge: React.FC = () => (
  <div className="relative w-20 h-20 flex items-center justify-center mb-5 select-none">
    <svg
      viewBox="0 0 88 88"
      className="w-20 h-20 drop-shadow-sm"
      aria-hidden="true"
    >
      <path
        d="M38.2 5.4c3.6-2.1 8-2.1 11.6 0l25.2 14.5c3.6 2.1 5.8 5.9 5.8 10.1v29c0 4.2-2.2 8-5.8 10.1L49.8 83.6c-3.6 2.1-8 2.1-11.6 0L13 69.1c-3.6-2.1-5.8-5.9-5.8-10.1V30c0-4.2 2.2-8 5.8-10.1L38.2 5.4z"
        className="fill-teal-100 dark:fill-[#10383A]"
      />
    </svg>
    <Download
      className="w-8 h-8 text-teal-700 dark:text-[#6EE7DF] absolute"
      strokeWidth={1.9}
    />
  </div>
);

export const DownloadsPage: React.FC<DownloadsPageProps> = ({
  downloads,
  settings,
  isIncognito,
  onUpdateSettings,
  onPauseDownload,
  onResumeDownload,
  onCancelDownload,
  onRetryDownload,
  onRefreshExpiredLink,
  onShareDownload,
  onCopyLink,
  onDeleteDownload,
  onClearDownloads,
  onClosePage,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeChip, setActiveChip] = useState<FilterChipId>('all');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Per-row 3-dot action menu & Refresh Expired Link inline editor
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [refreshedUrl, setRefreshedUrl] = useState('');

  useEffect(() => {
    if (!openMenuId) return;
    const handleOutside = () => setOpenMenuId(null);
    window.addEventListener('pointerdown', handleOutside);
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [openMenuId]);

  const totalUsedBytes = useMemo(() => {
    return downloads.reduce(
      (sum, item) =>
        sum +
        (item.status === 'completed' ? item.totalBytes : item.downloadedBytes),
      0
    );
  }, [downloads]);

  const filteredDownloads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...downloads]
      .sort((a, b) => b.timestamp - a.timestamp)
      .filter((item) => {
        if (!matchesChip(item, activeChip)) return false;
        if (!q) return true;
        return (
          item.filename.toLowerCase().includes(q) ||
          extractDomain(item.url).toLowerCase().includes(q) ||
          item.extension.toLowerCase().includes(q)
        );
      });
  }, [downloads, activeChip, searchQuery]);

  // Group filtered downloads chronologically under muted date headers
  const groupedDownloads = useMemo(() => {
    const groups: { key: string; label: string; items: DownloadItem[] }[] = [];
    const byKey = new Map<string, { key: string; label: string; items: DownloadItem[] }>();

    for (const item of filteredDownloads) {
      const key = getDateKey(item.timestamp);
      let group = byKey.get(key);
      if (!group) {
        group = {
          key,
          label: formatDateGroupHeader(item.timestamp),
          items: [],
        };
        byKey.set(key, group);
        groups.push(group);
      }
      group.items.push(item);
    }

    return groups;
  }, [filteredDownloads]);

  const handleCommitRefresh = (e: React.FormEvent) => {
    e.preventDefault();
    if (!refreshingId || !refreshedUrl.trim()) return;
    const trimmed = refreshedUrl.trim();
    const normalized = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    onRefreshExpiredLink(refreshingId, normalized);
    setRefreshingId(null);
    setRefreshedUrl('');
  };

  const hasDownloads = downloads.length > 0;
  const showSearchPill = !hasDownloads || searchOpen;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Downloads"
      className={`fixed inset-0 z-50 pt-safe flex flex-col overflow-hidden transition-colors duration-200 ${
        isIncognito
          ? 'bg-[#140E24] text-violet-50'
          : 'bg-[#F8FAFC] dark:bg-[#121516] text-slate-900 dark:text-[#E8EAED]'
      }`}
    >
      {/* Scrollable Main Content */}
      <div className="flex-1 flex flex-col overflow-y-auto">
        <div className="w-full max-w-2xl mx-auto flex-1 flex flex-col px-4 sm:px-5 pt-4 pb-6">
          {/* Header Row */}
          <div className="flex items-center justify-between gap-2 mb-3">
            <h1 className="font-display text-[21px] font-semibold tracking-tight text-slate-900 dark:text-white">
              Downloads
            </h1>

            <div className="flex items-center gap-1">
              {/* Settings Gear Icon (⚙) */}
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(true);
                  setConfirmClear(false);
                }}
                aria-label="Download settings"
                title="Download settings"
                className="w-9 h-9 rounded-full flex items-center justify-center text-slate-600 dark:text-[#BDC1C6] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              >
                <Settings className="w-[19px] h-[19px]" strokeWidth={1.8} />
              </button>

              {/* Search Magnifying Glass (🔍) */}
              <button
                type="button"
                onClick={() => {
                  if (!hasDownloads) {
                    searchInputRef.current?.focus();
                    return;
                  }
                  setSearchOpen((prev) => {
                    if (prev) setSearchQuery('');
                    return !prev;
                  });
                }}
                aria-label="Search your downloads"
                title="Search your downloads"
                className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                  searchOpen && hasDownloads
                    ? 'bg-teal-500/20 text-teal-400'
                    : 'text-slate-600 dark:text-[#BDC1C6] hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                <Search className="w-[18px] h-[18px]" strokeWidth={1.9} />
              </button>

              {/* Close (✕) Icon */}
              <button
                type="button"
                onClick={onClosePage}
                aria-label="Close Downloads"
                title="Close Downloads"
                className="w-9 h-9 rounded-full flex items-center justify-center text-slate-600 dark:text-[#BDC1C6] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              >
                <X className="w-[19px] h-[19px]" strokeWidth={1.9} />
              </button>
            </div>
          </div>

          {/* Full-Width Rounded Pill Search Bar (#2b2f33) */}
          {showSearchPill && (
            <div className="relative mb-3">
              <Search className="w-4 h-4 text-slate-400 dark:text-[#9AA0A6] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                autoFocus={hasDownloads && searchOpen}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search your downloads"
                aria-label="Search your downloads"
                className="w-full h-11 pl-11 pr-10 rounded-full bg-slate-200/75 dark:bg-[#2b2f33] text-[14px] text-slate-900 dark:text-[#E8EAED] placeholder:text-slate-500 dark:placeholder:text-[#9AA0A6] focus:outline-none focus:ring-1 focus:ring-teal-500/60"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white absolute right-2 top-1/2 -translate-y-1/2"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {/* Subtle Storage Indicator Line */}
          <p className="text-[12.5px] text-slate-500 dark:text-[#9AA0A6] mb-3.5 tabular-nums">
            Using {formatStorageUsed(totalUsedBytes)} of {STORAGE_CAPACITY_LABEL}
          </p>

          {/* Empty State OR Populated Chronological Downloads View */}
          {!hasDownloads ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-12">
              <EmptyDownloadsHexBadge />
              <h2 className="text-[17px] font-semibold text-slate-900 dark:text-white tracking-tight">
                You&apos;ll find your downloads here
              </h2>
              <p className="mt-2 text-[13.5px] leading-relaxed text-slate-500 dark:text-[#9AA0A6] max-w-[300px]">
                You can save images and files to view offline or share in other apps
              </p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col">
              {/* Horizontal Filter Chips Row: ✓ All, ♪ Audio, Images, Other, Videos */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-3 mb-2">
                {FILTER_CHIPS.map((chip) => {
                  const selected = activeChip === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setActiveChip(chip.id)}
                      className={`inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg text-[13px] font-medium border transition-colors whitespace-nowrap shrink-0 ${
                        selected
                          ? 'bg-teal-600/15 dark:bg-[#123E40] border-teal-500/40 dark:border-[#1E5C5F] text-teal-800 dark:text-[#86EFE6]'
                          : 'bg-transparent border-slate-300 dark:border-white/15 text-slate-600 dark:text-[#C4C7C5] hover:bg-black/5 dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      {chip.id === 'all' && selected && (
                        <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.5} />
                      )}
                      {chip.id === 'audio' && (
                        <Music className="w-3.5 h-3.5 shrink-0 opacity-85" />
                      )}
                      {chip.id === 'images' && (
                        <ImageIcon className="w-3.5 h-3.5 shrink-0 opacity-85" />
                      )}
                      {chip.id === 'other' && (
                        <FileText className="w-3.5 h-3.5 shrink-0 opacity-85" />
                      )}
                      {chip.id === 'videos' && (
                        <Film className="w-3.5 h-3.5 shrink-0 opacity-85" />
                      )}
                      <span>{chip.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Filtered Empty Notice */}
              {groupedDownloads.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-14 px-4">
                  <Search className="w-8 h-8 text-slate-400/60 mb-2.5" />
                  <p className="text-sm font-medium text-slate-700 dark:text-[#E8EAED]">
                    No matching downloads found
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-[#9AA0A6]">
                    Try another search term or switch back to All.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {groupedDownloads.map((group) => (
                    <section key={group.key} aria-label={group.label}>
                      {/* Muted Chronological Date Header */}
                      <h2 className="text-[12.5px] font-medium text-slate-500 dark:text-[#9AA0A6] mb-2 px-0.5">
                        {group.label}
                      </h2>

                      <div className="space-y-1">
                        {group.items.map((item) => {
                          const domain = extractDomain(item.url);
                          const isCompleted = item.status === 'completed';
                          const isRefreshing = refreshingId === item.id;
                          const menuOpen = openMenuId === item.id;

                          const subtitleText =
                            item.status === 'active'
                              ? `${formatBytes(item.downloadedBytes)} / ${formatBytes(
                                  item.totalBytes
                                )} • ${formatSpeed(item.speedBps)} • ${domain}`
                              : item.status === 'paused'
                              ? `Paused • ${formatBytes(
                                  item.downloadedBytes
                                )} / ${formatBytes(item.totalBytes)} • ${domain}`
                              : item.status === 'scheduled'
                              ? `Scheduled • ${formatBytes(item.totalBytes)} • ${domain}`
                              : item.status === 'canceled' || item.status === 'failed'
                              ? `${
                                  item.status === 'canceled' ? 'Canceled' : 'Failed'
                                } • ${formatBytes(item.totalBytes)} • ${domain}`
                              : `${formatBytes(item.totalBytes)} • ${domain}`;

                          return (
                            <div
                              key={item.id}
                              className="relative rounded-xl px-2 py-2.5 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors"
                            >
                              <div className="flex items-center gap-3.5">
                                {/* Left: Rounded Square File-Type Icon */}
                                <div className="w-10 h-10 rounded-xl bg-slate-200/80 dark:bg-[#22262A] border border-slate-300/60 dark:border-white/[0.07] flex items-center justify-center shrink-0">
                                  {renderFileTypeIcon(item)}
                                </div>

                                {/* Center: White File Name + Muted Size • Domain */}
                                <div className="min-w-0 flex-1">
                                  <p className="text-[14px] font-medium text-slate-900 dark:text-white truncate leading-snug">
                                    {item.filename}
                                  </p>
                                  <p className="text-[12.5px] text-slate-500 dark:text-[#9AA0A6] truncate mt-0.5 tabular-nums">
                                    {subtitleText}
                                  </p>
                                </div>

                                {/* Right: Vertical Three-Dot (⋮) Action Menu Trigger */}
                                <div className="relative shrink-0">
                                  <button
                                    type="button"
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenMenuId(menuOpen ? null : item.id);
                                    }}
                                    aria-label={`More actions for ${item.filename}`}
                                    className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                                  >
                                    <MoreVertical className="w-[18px] h-[18px]" />
                                  </button>

                                  {menuOpen && (
                                    <div
                                      onPointerDown={(e) => e.stopPropagation()}
                                      role="menu"
                                      aria-label={`Actions for ${item.filename}`}
                                      className="absolute right-0 top-10 z-40 w-44 rounded-xl bg-white dark:bg-[#23262A] border border-slate-200 dark:border-white/10 shadow-2xl py-1 overflow-hidden"
                                    >
                                      {isCompleted && (
                                        <a
                                          href={item.url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          download={item.filename}
                                          onClick={() => setOpenMenuId(null)}
                                          className="w-full flex items-center gap-2.5 px-3.5 h-9 text-xs font-medium text-slate-800 dark:text-[#E8EAED] hover:bg-slate-100 dark:hover:bg-white/[0.08]"
                                        >
                                          <ExternalLink className="w-3.5 h-3.5 text-teal-400" />
                                          <span>Open / Save</span>
                                        </a>
                                      )}

                                      <button
                                        type="button"
                                        onClick={() => {
                                          onShareDownload(item);
                                          setOpenMenuId(null);
                                        }}
                                        className="w-full flex items-center gap-2.5 px-3.5 h-9 text-xs font-medium text-slate-800 dark:text-[#E8EAED] hover:bg-slate-100 dark:hover:bg-white/[0.08]"
                                      >
                                        <Share2 className="w-3.5 h-3.5 text-slate-400" />
                                        <span>Share</span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => {
                                          onCopyLink(item.url);
                                          setOpenMenuId(null);
                                        }}
                                        className="w-full flex items-center gap-2.5 px-3.5 h-9 text-xs font-medium text-slate-800 dark:text-[#E8EAED] hover:bg-slate-100 dark:hover:bg-white/[0.08]"
                                      >
                                        <Copy className="w-3.5 h-3.5 text-slate-400" />
                                        <span>Copy Link</span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRefreshingId(item.id);
                                          setRefreshedUrl(item.url);
                                          setOpenMenuId(null);
                                        }}
                                        className="w-full flex items-center gap-2.5 px-3.5 h-9 text-xs font-medium text-slate-800 dark:text-[#E8EAED] hover:bg-slate-100 dark:hover:bg-white/[0.08]"
                                      >
                                        <RefreshCw className="w-3.5 h-3.5 text-sky-400" />
                                        <span>Refresh Link</span>
                                      </button>

                                      <div className="my-1 border-t border-slate-200/70 dark:border-white/[0.08]" />

                                      <button
                                        type="button"
                                        onClick={() => {
                                          onDeleteDownload(item.id);
                                          setOpenMenuId(null);
                                        }}
                                        className="w-full flex items-center gap-2.5 px-3.5 h-9 text-xs font-medium text-rose-500 hover:bg-rose-500/10"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span>Delete</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* 1DM+ Live Progress Bar & Pause / Resume / Cancel / Retry Controls (for active/paused/scheduled/failed) */}
                              {!isCompleted && (
                                <div className="mt-2.5 pl-[54px] space-y-2">
                                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                                    <div
                                      className={`h-full rounded-full transition-all duration-300 ${
                                        item.status === 'failed' ||
                                        item.status === 'canceled'
                                          ? 'bg-rose-500'
                                          : item.status === 'paused'
                                          ? 'bg-amber-500'
                                          : item.status === 'scheduled'
                                          ? 'bg-sky-500'
                                          : 'bg-teal-400'
                                      }`}
                                      style={{
                                        width: `${Math.min(
                                          100,
                                          Math.max(0, item.progress)
                                        )}%`,
                                      }}
                                    />
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {item.status === 'active' && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => onPauseDownload(item.id)}
                                          className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-slate-200/70 dark:bg-white/[0.08] text-xs font-medium hover:bg-slate-200 dark:hover:bg-white/15"
                                        >
                                          <Pause className="w-3 h-3" />
                                          <span>Pause</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onCancelDownload(item.id)}
                                          className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg text-xs font-medium text-rose-400 hover:bg-rose-500/10"
                                        >
                                          <X className="w-3 h-3" />
                                          <span>Cancel</span>
                                        </button>
                                      </>
                                    )}

                                    {(item.status === 'paused' ||
                                      item.status === 'scheduled') && (
                                      <button
                                        type="button"
                                        onClick={() => onResumeDownload(item.id)}
                                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-500"
                                      >
                                        {item.status === 'scheduled' ? (
                                          <Clock className="w-3 h-3" />
                                        ) : (
                                          <Play className="w-3 h-3" />
                                        )}
                                        <span>
                                          {item.status === 'scheduled'
                                            ? 'Start Now'
                                            : 'Resume'}
                                        </span>
                                      </button>
                                    )}

                                    {(item.status === 'failed' ||
                                      item.status === 'canceled') && (
                                      <button
                                        type="button"
                                        onClick={() => onRetryDownload(item.id)}
                                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-500"
                                      >
                                        <RotateCcw className="w-3 h-3" />
                                        <span>Retry</span>
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRefreshingId(item.id);
                                        setRefreshedUrl(item.url);
                                      }}
                                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-slate-200/70 dark:bg-white/[0.08] text-xs font-medium hover:bg-slate-200 dark:hover:bg-white/15"
                                    >
                                      <RefreshCw className="w-3 h-3 text-sky-400" />
                                      <span>Refresh Link</span>
                                    </button>
                                  </div>
                                </div>
                              )}

                              {/* Inline Refresh Expired Link Editor */}
                              {isRefreshing && (
                                <form
                                  onSubmit={handleCommitRefresh}
                                  className="mt-2.5 pl-[54px] flex items-center gap-2"
                                >
                                  <input
                                    type="text"
                                    autoFocus
                                    value={refreshedUrl}
                                    onChange={(e) =>
                                      setRefreshedUrl(e.target.value)
                                    }
                                    placeholder="Paste refreshed URL (keeps progress)"
                                    className="flex-1 min-w-0 h-8 px-3 rounded-lg bg-white dark:bg-[#2b2f33] border border-teal-500/60 font-mono text-xs focus:outline-none"
                                  />
                                  <button
                                    type="submit"
                                    className="h-8 px-3 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-500 shrink-0"
                                  >
                                    Update
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRefreshingId(null)}
                                    className="h-8 px-2 rounded-lg text-xs text-slate-400 hover:bg-white/10 shrink-0"
                                  >
                                    Cancel
                                  </button>
                                </form>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Preserved Subtle Green Guru Footer */}
        <footer className="shrink-0 py-5 pb-safe px-4 text-center select-none">
          <p className="text-xs sm:text-[13px] font-medium text-emerald-600 dark:text-emerald-400">
            Made with ❤️ by Guru
          </p>
          <p className="mt-1 text-[11.5px] text-emerald-700/80 dark:text-emerald-400/75">
            © 2026 Orvix Browser. All Rights Reserved.
          </p>
        </footer>
      </div>

      {/* Download Settings Modal (Gear Icon ⚙) */}
      {settingsOpen && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            onClick={() => setSettingsOpen(false)}
            className="absolute inset-0 bg-black/60 backdrop-blur-xs"
          />
          <div
            role="dialog"
            aria-label="Download settings"
            className="relative z-10 w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#1e2124] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#E8EAED] shadow-2xl overflow-hidden pb-safe"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <Settings className="w-5 h-5 text-teal-400" />
                <h2 className="font-display text-base font-bold">
                  Download settings
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close download settings"
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[75dvh] overflow-y-auto">
              {/* Download Location */}
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-[#9AA0A6] uppercase tracking-wider">
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Download location</span>
                </div>
                <div className="space-y-1.5">
                  {DOWNLOAD_LOCATIONS.map((loc) => {
                    const selected = settings.downloadLocation === loc.id;
                    return (
                      <button
                        key={loc.id}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({ downloadLocation: loc.id })
                        }
                        className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-left transition-colors ${
                          selected
                            ? 'bg-teal-500/12 border-teal-500/50 text-teal-700 dark:text-teal-300'
                            : 'bg-slate-50 dark:bg-[#262A2E] border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold">{loc.label}</p>
                          <p className="font-mono text-[11px] opacity-75 truncate mt-0.5">
                            {loc.path}
                          </p>
                        </div>
                        {selected && (
                          <Check className="w-4 h-4 text-teal-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Multi-thread Connections */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-500 dark:text-[#9AA0A6] uppercase tracking-wider">
                  Multi-thread connections
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {THREAD_OPTIONS.map((count) => {
                    const selected = settings.downloadThreads === count;
                    return (
                      <button
                        key={count}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({ downloadThreads: count })
                        }
                        className={`h-9 rounded-xl font-mono text-xs font-semibold border transition-colors ${
                          selected
                            ? 'bg-teal-600 border-teal-500 text-white'
                            : 'bg-slate-50 dark:bg-[#262A2E] border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#BDC1C6]'
                        }`}
                      >
                        {count}x
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Wi-Fi Only & Ask Where to Save Toggles */}
              <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] rounded-2xl bg-slate-50 dark:bg-[#262A2E] border border-slate-200 dark:border-white/10 px-3.5">
                <div className="flex items-center justify-between gap-3 py-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Wifi className="w-4 h-4 text-teal-400 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs font-semibold">
                        Download over Wi-Fi only
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-[#9AA0A6] mt-0.5">
                        Pause large files automatically on cellular data.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.downloadWifiOnly}
                    onClick={() =>
                      onUpdateSettings({
                        downloadWifiOnly: !settings.downloadWifiOnly,
                      })
                    }
                    className={`relative w-10 h-5 rounded-full transition-colors shrink-0 ${
                      settings.downloadWifiOnly
                        ? 'bg-teal-600'
                        : 'bg-slate-300 dark:bg-white/20'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                        settings.downloadWifiOnly
                          ? 'translate-x-5'
                          : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">
                      Ask where to save files
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-[#9AA0A6] mt-0.5">
                      Confirm folder location before starting each download.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.askBeforeDownload}
                    onClick={() =>
                      onUpdateSettings({
                        askBeforeDownload: !settings.askBeforeDownload,
                      })
                    }
                    className={`relative w-10 h-5 rounded-full transition-colors shrink-0 ${
                      settings.askBeforeDownload
                        ? 'bg-teal-600'
                        : 'bg-slate-300 dark:bg-white/20'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                        settings.askBeforeDownload
                          ? 'translate-x-5'
                          : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {hasDownloads && (
                <button
                  type="button"
                  onClick={() => {
                    if (confirmClear) {
                      onClearDownloads();
                      setConfirmClear(false);
                      setSettingsOpen(false);
                    } else {
                      setConfirmClear(true);
                    }
                  }}
                  className={`w-full h-10 rounded-xl text-xs font-semibold transition-colors ${
                    confirmClear
                      ? 'bg-rose-600 text-white'
                      : 'bg-rose-500/10 text-rose-500 hover:bg-rose-500/20'
                  }`}
                >
                  {confirmClear
                    ? 'Tap again to clear all downloads'
                    : `Clear all downloads (${downloads.length})`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
