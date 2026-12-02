import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import * as dashjs from 'dashjs';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Film,
  Link2,
  Loader2,
  Maximize2,
  MoreVertical,
  Music,
  Pause,
  Play,
  Share2,
  Trash2,
  Volume2,
  VolumeX,
  X,
  ArrowUpDown,
} from 'lucide-react';
import { DetectedMediaItem } from '../types/browser';
import {
  createNativePreviewProxyUrl,
  releaseNativePreviewProxyUrl,
  mergeNativeDashToMp4,
} from '../services/capacitorBridge';

type MediaFilter = 'all' | 'audio' | 'video';
type MediaSort = 'latest' | 'size' | 'name';

function formatPlaybackTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function isHlsMediaItem(item: DetectedMediaItem): boolean {
  if (item.format === 'M3U8') return true;
  if (item.mimeType && item.mimeType.toLowerCase().includes('mpegurl')) {
    return true;
  }
  const cleanUrl = item.url.split(/[?#]/)[0].toLowerCase();
  return cleanUrl.endsWith('.m3u8') || item.url.toLowerCase().includes('format=m3u8');
}

function isDashMediaItem(item: DetectedMediaItem): boolean {
  if (item.format?.toUpperCase() === 'DASH') return true;
  if (item.mimeType?.toLowerCase().includes('dash+xml')) return true;
  return /\.mpd(?:$|[?#])/i.test(item.url);
}

interface DetectedMediaDialogProps {
  items: DetectedMediaItem[];
  topOffsetPx?: number;
  onClose: () => void;
  onDownloadItem: (item: DetectedMediaItem) => void;
  onDownloadMultiple: (items: DetectedMediaItem[]) => void;
  onCopyLink: (url: string) => void;
  onShareLink: (item: DetectedMediaItem) => void;
  onRemoveItem: (item: DetectedMediaItem) => void;
  onClearAll: () => void;
  onReset: () => void;
  backHandlerRef?: React.MutableRefObject<(() => boolean) | null>;
}

function formatMediaSize(bytes?: number, format?: string): string {
  if (bytes && bytes > 0) {
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(0)} KB`;
    const mb = kb / 1024;
    if (mb < 1024) return `${mb.toFixed(1)} MB`;
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  if (format === 'M3U8') return 'HLS';
  return 'Stream';
}

export const DetectedMediaDialog: React.FC<DetectedMediaDialogProps> = ({
  items,
  topOffsetPx = 92,
  onClose,
  onDownloadItem,
  onDownloadMultiple,
  onCopyLink,
  onShareLink,
  onRemoveItem,
  onClearAll,
  onReset,
  backHandlerRef,
}) => {
  const [filter, setFilter] = useState<MediaFilter>('all');
  const [sortBy, setSortBy] = useState<MediaSort>('latest');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<DetectedMediaItem | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isProxyActive, setIsProxyActive] = useState(false);
  const [isResolvingPreview, setIsResolvingPreview] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [hlsLevels, setHlsLevels] = useState<Array<{ label: string; index: number }>>([]);
  const [selectedHlsLevel, setSelectedHlsLevel] = useState(-1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isSeeking, setIsSeeking] = useState(false);
  const [showLinkItem, setShowLinkItem] = useState<DetectedMediaItem | null>(
    null
  );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const dashPlayerRef = useRef<any>(null);
  const activeProxyUrlRef = useRef<string | null>(null);
  const [dashTrackSummary, setDashTrackSummary] = useState('');
  const [drmDetected, setDrmDetected] = useState(false);
  const [widevineAvailable, setWidevineAvailable] = useState<boolean | null>(null);
  const [isExportingDash, setIsExportingDash] = useState(false);
  const [dashExportMessage, setDashExportMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    const checkWidevine = async () => {
      try {
        if (!navigator.requestMediaKeySystemAccess) {
          if (!cancelled) setWidevineAvailable(false);
          return;
        }
        await navigator.requestMediaKeySystemAccess('com.widevine.alpha', [{
          initDataTypes: ['cenc'],
          videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.42E01E"' }],
          audioCapabilities: [{ contentType: 'audio/mp4; codecs="mp4a.40.2"' }],
          distinctiveIdentifier: 'optional',
          persistentState: 'optional',
          sessionTypes: ['temporary'],
        }]);
        if (!cancelled) setWidevineAvailable(true);
      } catch {
        if (!cancelled) setWidevineAvailable(false);
      }
    };
    void checkWidevine();
    return () => { cancelled = true; };
  }, []);

  const handleExportDashMp4 = async () => {
    if (!previewItem || !isDashMediaItem(previewItem) || drmDetected || isExportingDash) return;
    setIsExportingDash(true);
    setDashExportMessage('');
    const base = (previewItem.filename || previewItem.title || 'orvix-video')
      .replace(/\.[a-z0-9]{1,5}$/i, '')
      .replace(/[^a-z0-9-_]+/gi, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64) || 'orvix-video';
    try {
      const result = await mergeNativeDashToMp4({
        url: previewItem.url,
        filename: base + '.mp4',
        referer: previewItem.referer || previewItem.pageUrl || undefined,
        userAgent: previewItem.userAgent || undefined,
        cookies: previewItem.cookies || undefined,
      });
      if (!result) {
        setDashExportMessage('MP4 export is available in the Android APK build only.');
      } else if (result.success) {
        setDashExportMessage('Saved to Downloads/Orvix: ' + (result.filename || base + '.mp4'));
      } else {
        setDashExportMessage(result.error || 'Export failed. The MPD may require site headers, unsupported codecs, or DRM.');
      }
    } finally {
      setIsExportingDash(false);
    }
  };

  const filteredAndSortedItems = useMemo(() => {
    const uniqueItems = Array.from(new Map(items.map((item) => [item.url.replace(/([?&])(range|rn|rbuf|alr|cpn|ump|srfvp)=[^&]*/gi, '$1').replace(/[?&]+$/, ''), item])).values());
    const filtered = uniqueItems.filter((item) => {
      if (filter === 'audio') return item.mediaType === 'audio';
      if (filter === 'video') return item.mediaType === 'video';
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sortBy === 'size') {
        const diff = (b.sizeBytes || 0) - (a.sizeBytes || 0);
        if (diff !== 0) return diff;
        return b.detectedAt - a.detectedAt;
      }
      if (sortBy === 'name') {
        return (a.filename || a.url).localeCompare(b.filename || b.url);
      }
      return b.detectedAt - a.detectedAt;
    });
  }, [items, filter, sortBy]);

  // Keep selectedIds pruned to existing items
  useEffect(() => {
    const validIds = new Set(items.map((i) => i.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [items]);

  const closePreview = useCallback(() => {
    if (dashPlayerRef.current) {
      try { dashPlayerRef.current.reset(); } catch { /* Ignore DASH teardown errors */ }
      dashPlayerRef.current = null;
    }
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        // Ignore HLS teardown errors
      }
      hlsRef.current = null;
    }
    const existingProxy = activeProxyUrlRef.current;
    activeProxyUrlRef.current = null;
    if (existingProxy) {
      void releaseNativePreviewProxyUrl(existingProxy);
    }
    setPreviewItem(null);
    setPreviewUrl(null);
    setIsProxyActive(false);
    setIsResolvingPreview(false);
    setPreviewError(false);
    setIsPlaying(false);
    setIsBuffering(false);
    setPlaybackRate(1);
    setHlsLevels([]);
    setSelectedHlsLevel(-1);
    setDashTrackSummary('');
    setDrmDetected(false);
    setDashExportMessage('');
    setIsExportingDash(false);
    setCurrentTime(0);
    setDuration(0);
    setIsSeeking(false);
  }, []);

  // Step-by-step Back button support for nested popups
  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (previewItem) {
        closePreview();
        return true;
      }
      if (showLinkItem) {
        setShowLinkItem(null);
        return true;
      }
      if (openMenuId) {
        setOpenMenuId(null);
        return true;
      }
      if (sortMenuOpen) {
        setSortMenuOpen(false);
        return true;
      }
      return false;
    };
    return () => {
      backHandlerRef.current = null;
    };
  }, [backHandlerRef, previewItem, closePreview, showLinkItem, openMenuId, sortMenuOpen]);

  const allFilteredSelected =
    filteredAndSortedItems.length > 0 &&
    filteredAndSortedItems.every((item) => selectedIds.has(item.id));

  const selectedItems = useMemo(
    () =>
      filteredAndSortedItems.filter((item) => selectedIds.has(item.id)),
    [filteredAndSortedItems, selectedIds]
  );

  const toggleSelectItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleSelectMode = () => {
    setSelectMode((prev) => {
      const next = !prev;
      if (!next) {
        setSelectedIds(new Set());
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectMode(true);
      setSelectedIds(new Set(filteredAndSortedItems.map((i) => i.id)));
    }
  };

  const handleResetClick = () => {
    setFilter('all');
    setSortBy('latest');
    setSelectMode(false);
    setSelectedIds(new Set());
    setOpenMenuId(null);
    setSortMenuOpen(false);
    onReset();
  };

  const handleDownloadSelected = () => {
    if (selectedItems.length === 0) return;
    onDownloadMultiple(selectedItems);
    setSelectedIds(new Set());
    setSelectMode(false);
    onClose();
  };

  // Resolve playback URL through local OrvixStreamProxy (http://127.0.0.1:<port>/proxy?id=<streamId>)
  useEffect(() => {
    if (!previewItem) return;

    let cancelled = false;
    let createdProxy: string | null = null;

    setPreviewUrl(null);
    setIsProxyActive(false);
    setIsResolvingPreview(true);
    setPreviewError(false);
    setIsPlaying(false);
    setIsBuffering(true);
    setCurrentTime(0);
    setDuration(0);
    setHlsLevels([]);
    setSelectedHlsLevel(-1);
    setDrmDetected(false);
    setDashExportMessage('');

    void (async () => {
      // DASH manifests contain relative segment URLs. The native proxy rewrites HLS
      // playlists only, so DASH is loaded directly to preserve MPD URL resolution.
      const proxied = previewItem.format === 'DASH'
        ? null
        : await createNativePreviewProxyUrl({
            url: previewItem.url,
            referer: previewItem.referer || previewItem.pageUrl || undefined,
            userAgent: previewItem.userAgent || undefined,
            cookies: previewItem.cookies || undefined,
            mimeType: previewItem.mimeType || undefined,
            format: previewItem.format,
          });

      if (cancelled) {
        if (proxied) {
          void releaseNativePreviewProxyUrl(proxied);
        }
        return;
      }

      if (proxied) {
        createdProxy = proxied;
        activeProxyUrlRef.current = proxied;
        setIsProxyActive(true);
        setPreviewUrl(proxied);
      } else {
        activeProxyUrlRef.current = null;
        setIsProxyActive(false);
        setPreviewUrl(previewItem.url);
      }
      setIsResolvingPreview(false);
    })();

    return () => {
      cancelled = true;
      if (createdProxy) {
        if (activeProxyUrlRef.current === createdProxy) {
          activeProxyUrlRef.current = null;
        }
        void releaseNativePreviewProxyUrl(createdProxy);
      }
    };
  }, [previewItem]);

  // Attach HLS, MPEG-DASH, or progressive media to the preview element.
  useEffect(() => {
    if (!previewItem || !previewUrl) return;
    const mediaEl: HTMLMediaElement | null =
      previewItem.mediaType === 'audio' ? audioRef.current : videoRef.current;
    if (!mediaEl) return;

    if (dashPlayerRef.current) {
      try { dashPlayerRef.current.reset(); } catch { /* Ignore DASH teardown errors */ }
      dashPlayerRef.current = null;
    }
    if (hlsRef.current) {
      try { hlsRef.current.destroy(); } catch { /* Ignore HLS teardown errors */ }
      hlsRef.current = null;
    }

    const useDash = isDashMediaItem(previewItem);
    const useHls = isHlsMediaItem(previewItem);
    let mediaRecoveryAttempts = 0;
    let networkRecoveryAttempts = 0;
    const onEncrypted = () => setDrmDetected(true);
    mediaEl.addEventListener('encrypted', onEncrypted);

    if (useDash) {
      // dash.js synchronizes audio and video AdaptationSets declared by the MPD.
      // The manifest/segment host must permit cross-origin requests (CORS).
      try {
        const player = dashjs.MediaPlayer().create();
        // Ask dash.js to send the WebView's site cookies on cross-origin requests
        // when the media host permits credentialed CORS. Native export receives
        // the explicitly captured Cookie/Referer/User-Agent headers separately.
        try {
          ['MPD', 'MediaSegment', 'InitializationSegment', 'IndexSegment', 'BitstreamSwitchingSegment']
            .forEach((type) => player.setXHRWithCredentialsForType(type, true));
        } catch {
          // Older dash.js builds may not expose per-request credential controls.
        }
        dashPlayerRef.current = player;
        player.on(dashjs.MediaPlayer.events.STREAM_INITIALIZED, () => {
          try {
            const audioTracks = player.getTracksFor('audio') || [];
            const videoTracks = player.getTracksFor('video') || [];
            setDashTrackSummary(
              `${videoTracks.length} video track(s) · ${audioTracks.length} audio track(s) · synchronized playback`
            );
          } catch {
            setDashTrackSummary('DASH audio/video tracks synchronized by the player');
          }
          setIsBuffering(false);
          void mediaEl.play().catch(() => {
            // Autoplay may wait for a user tap.
          });
        });
        player.on(dashjs.MediaPlayer.events.ERROR, () => {
          setIsBuffering(false);
          setPreviewError(true);
        });
        player.initialize(mediaEl as HTMLMediaElement, previewUrl, true);
      } catch {
        setIsBuffering(false);
        setPreviewError(true);
      }
    } else if (useHls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 30,
      });
      hlsRef.current = hls;

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setHlsLevels(hls.levels.map((level, index) => ({
          label: `${level.height ? `${level.height}p` : `${Math.round((level.bitrate || 0) / 1000)} kbps`}${level.name ? ` · ${level.name}` : ''}`,
          index,
        })));
        setSelectedHlsLevel(-1);
        setIsBuffering(false);
        void mediaEl.play().catch(() => {
          // Autoplay may wait for a user tap.
        });
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRecoveryAttempts < 2) {
          networkRecoveryAttempts += 1;
          hls.startLoad();
          return;
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveryAttempts < 2) {
          mediaRecoveryAttempts += 1;
          hls.recoverMediaError();
          return;
        }
        setIsBuffering(false);
        setPreviewError(true);
      });

      hls.loadSource(previewUrl);
      hls.attachMedia(mediaEl);
    } else {
      mediaEl.src = previewUrl;
      mediaEl.load();
      void mediaEl.play().catch(() => {
        // Autoplay may wait for a user tap.
      });
    }

    return () => {
      mediaEl.removeEventListener('encrypted', onEncrypted);
      if (dashPlayerRef.current) {
        try { dashPlayerRef.current.reset(); } catch { /* Ignore DASH teardown errors */ }
        dashPlayerRef.current = null;
      }
      if (hlsRef.current) {
        try { hlsRef.current.destroy(); } catch { /* Ignore HLS teardown errors */ }
        hlsRef.current = null;
      }
      try {
        mediaEl.pause();
        mediaEl.removeAttribute('src');
        mediaEl.load();
      } catch {
        // Ignore cleanup errors.
      }
    };
  }, [previewItem, previewUrl, isProxyActive]);

  const getActiveMediaElement = (): HTMLMediaElement | null => {
    if (!previewItem) return null;
    return previewItem.mediaType === 'audio'
      ? audioRef.current
      : videoRef.current;
  };

  const handleTogglePlayPause = () => {
    const el = getActiveMediaElement();
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => {
        // Ignore play gesture rejection
      });
    } else {
      el.pause();
    }
  };

  const handlePlaybackRateChange = (rate: number) => { setPlaybackRate(rate); const el = getActiveMediaElement(); if (el) el.playbackRate = rate; };
  const handleHlsLevelChange = (level: number) => { setSelectedHlsLevel(level); if (hlsRef.current) hlsRef.current.currentLevel = level; };

  const handleToggleMute = () => {
    const el = getActiveMediaElement();
    if (!el) return;
    el.muted = !el.muted;
    setIsMuted(el.muted);
  };

  const handleSeekInput = (value: number) => {
    const el = getActiveMediaElement();
    setCurrentTime(value);
    if (el && Number.isFinite(value)) {
      try {
        el.currentTime = value;
      } catch {
        // Ignore out-of-range seek errors
      }
    }
  };

  const handleRequestFullscreen = () => {
    const el = videoRef.current;
    if (!el) return;
    const anyEl = el as HTMLVideoElement & {
      webkitEnterFullscreen?: () => void;
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (el.requestFullscreen) {
      void el.requestFullscreen().catch(() => {});
    } else if (anyEl.webkitRequestFullscreen) {
      void Promise.resolve(anyEl.webkitRequestFullscreen()).catch(() => {});
    } else if (anyEl.webkitEnterFullscreen) {
      anyEl.webkitEnterFullscreen();
    }
  };

  const openPreview = (item: DetectedMediaItem) => {
    setOpenMenuId(null);
    setPreviewError(false);
    setPreviewItem(item);
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 flex items-center justify-center p-3" style={{ top: topOffsetPx }}>
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/55"
      />

      {/* 1DM-Style Dark #121212 Modal */}
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        role="dialog"
        aria-label="File(s) detected!"
        className="relative z-10 w-full max-w-lg max-h-[calc(100dvh-110px)] rounded-2xl bg-[#121212] border border-white/12 text-[#E8EAED] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Bar: Title + Filter toggle */}
        <div className="px-4 pt-4 pb-2 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-[18px] font-semibold text-white tracking-tight truncate">
              File(s) detected!
            </h2>
            {items.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-red-600/90 text-white font-mono text-[11px] font-bold tabular-nums shrink-0">
                {items.length}
              </span>
            )}
          </div>

        </div>

        {/* Subtitle + RESET Row (exact 1DM rhythm) */}
        <div className="px-4 pb-2.5 flex items-center justify-between gap-2 shrink-0">
          <p className="text-[13px] text-[#9AA0A6]">
            Select any file to download
          </p>
          <button
            type="button"
            onClick={handleResetClick}
            className="h-8 px-3.5 rounded-md bg-indigo-500 hover:bg-indigo-400 active:scale-95 text-white text-[12px] font-semibold tracking-wide transition-all shrink-0"
          >
            RESET
          </button>
        </div>

        {/* Filter Toggle Strip (All / Audio / Video) */}
        <div className="px-4 pb-2.5 flex items-center gap-1.5 shrink-0">
          {(['all', 'audio', 'video'] as MediaFilter[]).map((key) => {
            const count =
              key === 'all'
                ? items.length
                : items.filter((i) => i.mediaType === key).length;
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`h-7 px-3 rounded-lg text-[12px] font-medium transition-colors flex items-center gap-1.5 ${
                  active
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-white/[0.05] text-[#9AA0A6] border border-white/[0.08] hover:text-white'
                }`}
              >
                <span className="capitalize">{key}</span>
                <span className="font-mono text-[10.5px] opacity-80 tabular-nums">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selection Bar: Checkboxes for "Select files to download" & "Select all" */}
        <div className="px-4 py-2 border-y border-white/[0.08] bg-[#171A1D] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleSelectMode}
            className="flex items-center gap-2 text-[12.5px] text-[#D7DBE0] hover:text-white transition-colors"
          >
            <span
              className={`w-4 h-4 rounded-[4px] border flex items-center justify-center transition-colors ${
                selectMode
                  ? 'bg-indigo-500 border-indigo-500 text-white'
                  : 'border-white/30 bg-transparent'
              }`}
            >
              {selectMode && <Check className="w-3 h-3 stroke-[2.8]" />}
            </span>
            <span>Select files to download</span>
          </button>

          <button
            type="button"
            disabled={filteredAndSortedItems.length === 0}
            onClick={handleToggleSelectAll}
            className="flex items-center gap-2 text-[12.5px] text-[#D7DBE0] hover:text-white disabled:opacity-35 transition-colors"
          >
            <span
              className={`w-4 h-4 rounded-[4px] border flex items-center justify-center transition-colors ${
                allFilteredSelected
                  ? 'bg-indigo-500 border-indigo-500 text-white'
                  : 'border-white/30 bg-transparent'
              }`}
            >
              {allFilteredSelected && <Check className="w-3 h-3 stroke-[2.8]" />}
            </span>
            <span>Select all</span>
          </button>
        </div>

        {/* Batch Download Selected Bar */}
        {selectedItems.length > 0 && (
          <div className="px-4 py-2 bg-emerald-500/12 border-b border-emerald-500/25 flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs text-emerald-300 font-medium">
              {selectedItems.length} file{selectedItems.length === 1 ? '' : 's'}{' '}
              selected
            </span>
            <button
              type="button"
              onClick={handleDownloadSelected}
              className="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white text-xs font-semibold flex items-center gap-1.5 transition-all"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Selected ({selectedItems.length})</span>
            </button>
          </div>
        )}

        {/* Helpful Note (matching 1DM UX) */}
        <div className="px-4 py-2 border-b border-white/[0.06] bg-[#151515] shrink-0">
          <p className="text-[11.5px] leading-snug text-amber-300/85">
            Note: Always preview link using{' '}
            <span className="font-semibold text-amber-200">
              Preview / Stream
            </span>{' '}
            from the 3-dot menu before downloading to avoid issues like no sound
            or blank video.
          </p>
        </div>

        {/* Detected Items List */}
        <div
          className="flex-1 overflow-y-auto divide-y divide-white/[0.06] min-h-[180px]"
          onClick={() => {
            if (openMenuId) setOpenMenuId(null);
            if (sortMenuOpen) setSortMenuOpen(false);
          }}
        >
          {filteredAndSortedItems.length === 0 ? (
            <div className="py-12 px-6 text-center">
              <div className="w-11 h-11 rounded-2xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center mx-auto mb-3 text-[#7A828C]">
                {filter === 'audio' ? (
                  <Music className="w-5 h-5" />
                ) : (
                  <Film className="w-5 h-5" />
                )}
              </div>
              <p className="text-sm font-medium text-[#D7DBE0]">
                {items.length === 0
                  ? 'No audio or video streams detected yet'
                  : `No ${filter} streams detected on this tab`}
              </p>
              <p className="mt-1 text-xs text-[#7A828C] leading-relaxed">
                Start playing any audio or video on the webpage — Orvix will
                capture the direct stream automatically and light up the red
                toolbar badge.
              </p>
            </div>
          ) : (
            filteredAndSortedItems.map((item) => {
              const isAudio = item.mediaType === 'audio';
              const isChecked = selectedIds.has(item.id);
              const sizeText = formatMediaSize(item.sizeBytes, item.format);
              const menuOpen = openMenuId === item.id;

              return (
                <div
                  key={item.id}
                  className={`relative px-3.5 py-3 flex items-start gap-3 transition-colors ${
                    isChecked
                      ? 'bg-indigo-500/12'
                      : 'hover:bg-white/[0.04]'
                  }`}
                >
                  {/* Multi-select checkbox when active */}
                  {selectMode && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelectItem(item.id);
                      }}
                      aria-label={`Select ${item.filename}`}
                      className="mt-1 shrink-0"
                    >
                      <span
                        className={`w-4.5 h-4.5 rounded-[4px] border flex items-center justify-center transition-colors ${
                          isChecked
                            ? 'bg-indigo-500 border-indigo-500 text-white'
                            : 'border-white/35 bg-transparent'
                        }`}
                      >
                        {isChecked && (
                          <Check className="w-3 h-3 stroke-[2.8]" />
                        )}
                      </span>
                    </button>
                  )}

                  {/* Main tappable row content */}
                  <button
                    type="button"
                    onClick={() => {
                      if (selectMode) {
                        toggleSelectItem(item.id);
                      } else {
                        openPreview(item);
                      }
                    }}
                    className="flex-1 min-w-0 flex items-start gap-3 text-left"
                  >
                    {/* Left Icon + File Size Underneath (1DM signature layout) */}
                    <div className="w-12 shrink-0 flex flex-col items-center pt-0.5">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                          isAudio
                            ? 'bg-violet-500/15 text-violet-300 border border-violet-500/25'
                            : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                        }`}
                      >
                        {isAudio ? (
                          <Music className="w-[17px] h-[17px]" />
                        ) : (
                          <Film className="w-[17px] h-[17px]" />
                        )}
                      </div>
                      <span className="mt-1 text-[10.5px] font-mono font-medium text-[#9AA0A6] tabular-nums text-center leading-tight">
                        {sizeText}
                      </span>
                    </div>

                    {/* Filename, Format/Quality Badges & Direct URL */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                        <span
                          className={`px-1.5 py-[1px] rounded text-[10px] font-mono font-bold border ${
                            item.format === 'M3U8'
                              ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                              : isAudio
                                ? 'bg-violet-500/15 text-violet-300 border-violet-500/30'
                                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          }`}
                        >
                          {item.format}
                        </span>
                        {item.quality && (
                          <span className="px-1.5 py-[1px] rounded text-[10px] font-mono font-semibold bg-white/[0.08] text-[#E8EAED]">
                            {item.quality}
                          </span>
                        )}
                        <span className="text-[12.5px] font-medium text-white truncate">
                          {item.filename}
                        </span>
                      </div>

                      <p className="text-[11.5px] font-mono text-[#8E959E] break-all line-clamp-2 leading-snug">{item.url}</p>
                      <p className="mt-1 text-[10.5px] text-[#7F8790] truncate">{(() => { try { return new URL(item.pageUrl || item.url).hostname; } catch { return 'Unknown source'; } })()}{' · '}{new Date(item.detectedAt).toLocaleString()}{' · '}{item.sizeBytes ? sizeText : 'Size unknown'}</p>
                    </div>
                  </button>

                  {/* Right 3-Dot Action Menu Trigger */}
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSortMenuOpen(false);
                        setOpenMenuId((prev) =>
                          prev === item.id ? null : item.id
                        );
                      }}
                      aria-label="Stream options"
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[#9AA0A6] hover:text-white hover:bg-white/10 transition-colors"
                    >
                      <MoreVertical className="w-[18px] h-[18px]" />
                    </button>

                    {/* 1DM-Style 3-Dot Action Popover */}
                    {menuOpen && (
                      <div
                        role="menu"
                        onClick={(e) => e.stopPropagation()}
                        className="absolute right-0 top-9 z-30 w-52 rounded-xl bg-[#1F2328] border border-white/15 shadow-2xl py-1.5 overflow-hidden"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => openPreview(item)}
                          className="w-full px-3.5 py-2.5 text-left text-[13px] text-[#E8EAED] hover:bg-white/10 flex items-center gap-2.5 transition-colors"
                        >
                          <Play className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span>Preview / Stream</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            onDownloadItem(item);
                            onClose();
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-[13px] text-[#E8EAED] hover:bg-white/10 flex items-center gap-2.5 transition-colors"
                        >
                          <Download className="w-4 h-4 text-sky-400 shrink-0" />
                          <span>Download</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            onCopyLink(item.url);
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-[13px] text-[#E8EAED] hover:bg-white/10 flex items-center gap-2.5 transition-colors"
                        >
                          <Copy className="w-4 h-4 text-[#9AA0A6] shrink-0" />
                          <span>Copy download link</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            onShareLink(item);
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-[13px] text-[#E8EAED] hover:bg-white/10 flex items-center gap-2.5 transition-colors"
                        >
                          <Share2 className="w-4 h-4 text-[#9AA0A6] shrink-0" />
                          <span>Share link</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            setShowLinkItem(item);
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-[13px] text-[#E8EAED] hover:bg-white/10 flex items-center gap-2.5 transition-colors"
                        >
                          <Link2 className="w-4 h-4 text-[#9AA0A6] shrink-0" />
                          <span>Show download link</span>
                        </button>
                        <div className="my-1 border-t border-white/[0.08]" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            onRemoveItem(item);
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-[13px] text-rose-400 hover:bg-rose-500/15 flex items-center gap-2.5 transition-colors"
                        >
                          <Trash2 className="w-4 h-4 shrink-0" />
                          <span>Remove link</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Bottom Actions Bar: CLEAR ALL | SORT | CLOSE */}
        <div className="relative px-4 py-2.5 border-t border-white/[0.08] bg-[#16181B] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            disabled={items.length === 0}
            onClick={() => {
              setSelectedIds(new Set());
              setSelectMode(false);
              onClearAll();
            }}
            className="h-9 px-2.5 rounded-lg text-[12.5px] font-semibold tracking-wide text-indigo-400 hover:bg-indigo-500/12 disabled:opacity-35 transition-colors"
          >
            CLEAR ALL
          </button>

          <div className="flex items-center gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenMenuId(null);
                  setSortMenuOpen((prev) => !prev);
                }}
                className="h-9 px-3 rounded-lg text-[12.5px] font-semibold tracking-wide text-indigo-400 hover:bg-indigo-500/12 flex items-center gap-1.5 transition-colors"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>SORT</span>
              </button>

              {sortMenuOpen && (
                <div
                  role="menu"
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-0 bottom-10 z-30 w-44 rounded-xl bg-[#1F2328] border border-white/15 shadow-2xl py-1 overflow-hidden"
                >
                  {(
                    [
                      { id: 'size', label: 'Size (Largest)' },
                      { id: 'latest', label: 'Latest detected' },
                      { id: 'name', label: 'Name (A–Z)' },
                    ] as { id: MediaSort; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSortBy(opt.id);
                        setSortMenuOpen(false);
                      }}
                      className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between transition-colors ${
                        sortBy === opt.id
                          ? 'bg-indigo-500/20 text-indigo-300 font-semibold'
                          : 'text-[#E8EAED] hover:bg-white/10'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {sortBy === opt.id && <Check className="w-3.5 h-3.5" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3 rounded-lg text-[12.5px] font-semibold tracking-wide text-indigo-400 hover:bg-indigo-500/12 transition-colors"
            >
              CLOSE
            </button>
          </div>
        </div>
      </motion.div>

      {/* In-App Dark Mini Audio / Video Preview Player Modal */}
      <AnimatePresence>
        {previewItem && (
          <div className="fixed inset-x-0 bottom-0 z-[60] flex items-center justify-center p-4" style={{ top: topOffsetPx }}>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closePreview}
              className="absolute inset-0 bg-black/80"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              role="dialog"
              aria-label="Preview media stream"
              className="relative z-10 w-full max-w-md rounded-2xl bg-[#16181B] border border-white/15 shadow-2xl overflow-hidden text-[#E8EAED]"
            >
              <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {previewItem.mediaType === 'audio' ? (
                    <Music className="w-4 h-4 text-violet-400 shrink-0" />
                  ) : (
                    <Film className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                  <span className="text-[13.5px] font-semibold text-white truncate">
                    {previewItem.filename}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={closePreview}
                  aria-label="Close preview player"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#9AA0A6] hover:text-white hover:bg-white/10 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-3 bg-[#121212]">
                {previewItem.mediaType === 'audio' ? (
                  <div className="p-4 rounded-xl bg-[#1B1F24] border border-white/[0.08] space-y-3.5">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-violet-500/20 border border-violet-500/30 flex items-center justify-center text-violet-300 shrink-0">
                        <Music className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-white truncate">
                          {previewItem.filename}
                        </p>
                        <p className="text-[11px] font-mono text-[#9AA0A6]">
                          {previewItem.format} ·{' '}
                          {formatMediaSize(
                            previewItem.sizeBytes,
                            previewItem.format
                          )}
                        </p>
                      </div>
                    </div>

                    <audio
                      ref={audioRef}
                      preload="metadata"
                      playsInline
                      onPlay={() => {
                        setIsPlaying(true);
                        setIsBuffering(false);
                      }}
                      onPause={() => setIsPlaying(false)}
                      onEnded={() => setIsPlaying(false)}
                      onWaiting={() => setIsBuffering(true)}
                      onCanPlay={() => setIsBuffering(false)}
                      onLoadedMetadata={(e) => {
                        const d = e.currentTarget.duration;
                        if (Number.isFinite(d) && d > 0) setDuration(d);
                      }}
                      onDurationChange={(e) => {
                        const d = e.currentTarget.duration;
                        if (Number.isFinite(d) && d > 0) setDuration(d);
                      }}
                      onTimeUpdate={(e) => {
                        if (!isSeeking) {
                          setCurrentTime(e.currentTarget.currentTime);
                        }
                      }}
                      onError={() => {
                        setIsBuffering(false);
                        if (!isProxyActive && previewUrl) {
                          setPreviewError(true);
                        }
                      }}
                      className="hidden"
                    />

                    {/* Custom Dark Audio Controls (Play/Pause + Seek Bar + Mute) */}
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleTogglePlayPause}
                        disabled={isResolvingPreview || !previewUrl}
                        aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
                        className="w-10 h-10 rounded-full bg-violet-500 hover:bg-violet-400 disabled:opacity-50 text-white flex items-center justify-center shrink-0 transition-colors"
                      >
                        {isResolvingPreview || isBuffering ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : isPlaying ? (
                          <Pause className="w-4 h-4 fill-current" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </button>

                      <div className="flex-1 min-w-0 space-y-1">
                        <input
                          type="range"
                          min={0}
                          max={duration > 0 ? duration : 100}
                          step={0.25}
                          value={
                            duration > 0 ? Math.min(currentTime, duration) : 0
                          }
                          disabled={duration <= 0}
                          onMouseDown={() => setIsSeeking(true)}
                          onTouchStart={() => setIsSeeking(true)}
                          onMouseUp={() => setIsSeeking(false)}
                          onTouchEnd={() => setIsSeeking(false)}
                          onChange={(e) =>
                            handleSeekInput(parseFloat(e.target.value))
                          }
                          aria-label="Seek audio position"
                          className="w-full h-1.5 rounded-full accent-violet-400 bg-white/15 cursor-pointer disabled:opacity-40"
                        />
                        <div className="flex items-center justify-between text-[10.5px] font-mono text-[#9AA0A6] tabular-nums">
                          <span>{formatPlaybackTime(currentTime)}</span>
                          <span>
                            {duration > 0
                              ? formatPlaybackTime(duration)
                              : isResolvingPreview
                                ? 'Connecting…'
                                : 'LIVE'}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleToggleMute}
                        aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-[#C4C7C5] hover:text-white hover:bg-white/10 shrink-0 transition-colors"
                      >
                        {isMuted ? (
                          <VolumeX className="w-4 h-4" />
                        ) : (
                          <Volume2 className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl overflow-hidden bg-black border border-white/10">
                    <div className="relative bg-black flex items-center justify-center min-h-[190px]">
                      <video
                        ref={videoRef}
                        playsInline
                        preload="metadata"
                        onClick={handleTogglePlayPause}
                        onPlay={() => {
                          setIsPlaying(true);
                          setIsBuffering(false);
                        }}
                        onPause={() => setIsPlaying(false)}
                        onEnded={() => setIsPlaying(false)}
                        onWaiting={() => setIsBuffering(true)}
                        onCanPlay={() => setIsBuffering(false)}
                        onLoadedMetadata={(e) => {
                          const d = e.currentTarget.duration;
                          if (Number.isFinite(d) && d > 0) setDuration(d);
                        }}
                        onDurationChange={(e) => {
                          const d = e.currentTarget.duration;
                          if (Number.isFinite(d) && d > 0) setDuration(d);
                        }}
                        onTimeUpdate={(e) => {
                          if (!isSeeking) {
                            setCurrentTime(e.currentTarget.currentTime);
                          }
                        }}
                        onError={() => {
                          setIsBuffering(false);
                          if (!isProxyActive && previewUrl) {
                            setPreviewError(true);
                          }
                        }}
                        className="w-full max-h-[42dvh] bg-black cursor-pointer"
                      />

                      {(isResolvingPreview || isBuffering) && (
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45">
                          <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
                        </div>
                      )}
                    </div>

                    {/* Custom Dark Video Controls (Play/Pause + Seek Bar + Mute + Fullscreen) */}
                    <div className="px-3 py-2.5 bg-[#181B1F] border-t border-white/[0.08] flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleTogglePlayPause}
                        disabled={isResolvingPreview || !previewUrl}
                        aria-label={isPlaying ? 'Pause video' : 'Play video'}
                        className="w-8 h-8 rounded-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white flex items-center justify-center shrink-0 transition-colors"
                      >
                        {isPlaying ? (
                          <Pause className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        )}
                      </button>

                      <span className="text-[10.5px] font-mono text-[#C4C7C5] tabular-nums shrink-0">
                        {formatPlaybackTime(currentTime)}
                      </span>

                      <input
                        type="range"
                        min={0}
                        max={duration > 0 ? duration : 100}
                        step={0.25}
                        value={
                          duration > 0 ? Math.min(currentTime, duration) : 0
                        }
                        disabled={duration <= 0}
                        onMouseDown={() => setIsSeeking(true)}
                        onTouchStart={() => setIsSeeking(true)}
                        onMouseUp={() => setIsSeeking(false)}
                        onTouchEnd={() => setIsSeeking(false)}
                        onChange={(e) =>
                          handleSeekInput(parseFloat(e.target.value))
                        }
                        aria-label="Seek video position"
                        className="flex-1 min-w-0 h-1.5 rounded-full accent-emerald-400 bg-white/15 cursor-pointer disabled:opacity-40"
                      />

                      <span className="text-[10.5px] font-mono text-[#9AA0A6] tabular-nums shrink-0">
                        {duration > 0 ? formatPlaybackTime(duration) : 'LIVE'}
                      </span>

                      <button
                        type="button"
                        onClick={handleToggleMute}
                        aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                        className="w-7 h-7 rounded-full flex items-center justify-center text-[#C4C7C5] hover:text-white hover:bg-white/10 shrink-0 transition-colors"
                      >
                        {isMuted ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleRequestFullscreen}
                        aria-label="Fullscreen video"
                        className="w-7 h-7 rounded-full flex items-center justify-center text-[#C4C7C5] hover:text-white hover:bg-white/10 shrink-0 transition-colors"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {isDashMediaItem(previewItem) && (
                  <div className="space-y-2">
                    <p className="text-[11.5px] text-sky-200 bg-sky-500/10 border border-sky-500/25 rounded-lg p-2.5">
                      MPEG-DASH playback is enabled. The Android export engine can combine the selected audio and video representations into one MP4 when the manifest is unencrypted and its codecs are supported.
                    </p>
                    {dashTrackSummary && <p className="text-[11px] text-[#9AA0A6]">{dashTrackSummary}</p>}
                    <p className="text-[11px] text-[#9AA0A6]">
                      Device Widevine support: {widevineAvailable === null ? 'checking…' : widevineAvailable ? 'available' : 'not available'}. This checks device capability only; it does not bypass a site's DRM license.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleExportDashMp4()}
                      disabled={isExportingDash || drmDetected}
                      className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[12px] font-semibold px-3 py-2.5 flex items-center justify-center gap-2 transition-colors"
                    >
                      {isExportingDash ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                      {isExportingDash ? 'Merging audio + video…' : drmDetected ? 'DRM protected — export unavailable' : 'Export merged MP4'}
                    </button>
                    {dashExportMessage && <p className="text-[11px] text-[#C4C7C5] break-words">{dashExportMessage}</p>}
                  </div>
                )}
                {drmDetected && (
                  <p className="text-[11.5px] text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-lg p-2.5">
                    DRM encryption detected. Orvix will use the website's authorized EME/Widevine license flow when the device supports it. Exporting protected streams is disabled; DRM is never bypassed.
                  </p>
                )}
                {previewError && (
                  <p className="text-[11.5px] text-amber-300 leading-relaxed bg-amber-500/10 border border-amber-500/25 rounded-lg p-2.5">
                    Preview failed. The URL may have expired, require site cookies/referer, use an unsupported codec, or be DRM-protected. Reopen the source page and detect it again.
                  </p>
                )}

                {previewItem.mediaType === 'video' && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-white/[0.04] p-2"><label className="text-[10.5px] text-[#9AA0A6]">Speed</label><select value={playbackRate} onChange={(e) => handlePlaybackRateChange(Number(e.target.value))} className="h-7 rounded-md bg-[#252A30] border border-white/10 px-2 text-[11px] text-white">{[0.5,0.75,1,1.25,1.5,2].map((rate) => <option key={rate} value={rate}>{rate}x</option>)}</select>{hlsLevels.length > 0 && <><label className="ml-1 text-[10.5px] text-[#9AA0A6]">Quality</label><select value={selectedHlsLevel} onChange={(e) => handleHlsLevelChange(Number(e.target.value))} className="h-7 rounded-md bg-[#252A30] border border-white/10 px-2 text-[11px] text-white"><option value={-1}>Auto</option>{hlsLevels.map((level) => <option key={level.index} value={level.index}>{level.label}</option>)}</select></>}</div>}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={closePreview}
                    className="h-9 px-3.5 rounded-xl bg-white/[0.07] hover:bg-white/12 text-xs font-medium text-[#E8EAED] transition-colors"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = previewItem;
                      closePreview();
                      onDownloadItem(target);
                      onClose();
                    }}
                    className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Show Full Download Link Popup */}
      <AnimatePresence>
        {showLinkItem && (
          <div className="fixed inset-x-0 bottom-0 z-[60] flex items-center justify-center p-4" style={{ top: topOffsetPx }}>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowLinkItem(null)}
              className="absolute inset-0 bg-black/80"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              role="dialog"
              aria-label="Download link details"
              className="relative z-10 w-full max-w-md rounded-2xl bg-[#16181B] border border-white/15 shadow-2xl overflow-hidden text-[#E8EAED]"
            >
              <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <ExternalLink className="w-4 h-4 text-emerald-400 shrink-0" />
                  <h3 className="text-sm font-semibold text-white truncate">
                    Download link
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowLinkItem(null)}
                  aria-label="Close download link modal"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#9AA0A6] hover:text-white hover:bg-white/10"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-3 bg-[#121212]">
                <div className="flex items-center justify-between text-xs text-[#9AA0A6]">
                  <span className="truncate font-medium text-[#E8EAED]">
                    {showLinkItem.filename}
                  </span>
                  <span className="font-mono shrink-0 ml-2">
                    {showLinkItem.format} ·{' '}
                    {formatMediaSize(
                      showLinkItem.sizeBytes,
                      showLinkItem.format
                    )}
                  </span>
                </div>

                <textarea
                  readOnly
                  value={showLinkItem.url}
                  rows={5}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full p-3 rounded-xl bg-[#1A1D21] border border-white/12 text-[12px] font-mono text-[#E8EAED] select-all focus:outline-none focus:border-emerald-500/50 resize-none"
                />

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onCopyLink(showLinkItem.url);
                      setShowLinkItem(null);
                    }}
                    className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Link</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLinkItem(null)}
                    className="h-9 px-3.5 rounded-xl bg-white/[0.07] hover:bg-white/12 text-xs font-medium text-[#E8EAED] transition-colors"
                  >
                    Close
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
