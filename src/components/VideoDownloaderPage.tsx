import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ClipboardPaste,
  Download,
  Film,
  Loader2,
  Music,
  RotateCcw,
  Settings2,
  Video,
  X,
  AlertCircle,
  CheckCircle2,
  Link2,
} from 'lucide-react';
import {
  DEFAULT_VIDEO_RESOLVER_ENDPOINT,
  FALLBACK_VIDEO_RESOLVER_ENDPOINTS,
  INTERNAL_VIDEO_DOWNLOADER_URL,
  isLegacyCobaltDefault,
  normalizeCobaltEndpoint,
} from '../constants/browser';
import { resolveVideoApiNative } from '../services/capacitorBridge';

interface VideoDownloaderPageProps {
  initialUrl?: string;
  resolverEndpoint: string;
  resolverApiKey?: string;
  onUpdateResolverConfig: (endpoint: string, apiKey: string) => void;
  onStartDownload: (
    url: string,
    filename: string,
    mimeType?: string,
    referer?: string
  ) => void;
  onClose: () => void;
  backHandlerRef?: React.MutableRefObject<(() => boolean) | null>;
}

interface DownloadOptionItem {
  id: string;
  label: string;
  sublabel: string;
  badge: string;
  mode: 'video' | 'audio';
  quality?: '1080' | '720' | '480';
}

interface ResolvedMediaResult {
  url: string;
  filename: string;
  mimeType: string;
  label: string;
}

const QUALITY_OPTIONS: DownloadOptionItem[] = [
  {
    id: 'mp4-1080',
    label: 'MP4 Video · 1080p Full HD',
    sublabel: 'High quality H.264 / MP4 stream',
    badge: '1080p',
    mode: 'video',
    quality: '1080',
  },
  {
    id: 'mp4-720',
    label: 'MP4 Video · 720p HD',
    sublabel: 'Balanced HD quality & faster download',
    badge: '720p',
    mode: 'video',
    quality: '720',
  },
  {
    id: 'mp4-480',
    label: 'MP4 Video · 480p SD',
    sublabel: 'Data-saver mobile video format',
    badge: '480p',
    mode: 'video',
    quality: '480',
  },
  {
    id: 'mp3-audio',
    label: 'MP3 Audio Only',
    sublabel: 'Extract clean audio track (MP3)',
    badge: 'MP3',
    mode: 'audio',
  },
];

function detectSourcePlatform(rawUrl: string): {
  name: string;
  isDirectVideo: boolean;
  directExt: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { name: '', isDirectVideo: false, directExt: '' };
  }
  try {
    const normalized = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();

    const directMatch = path.match(/\.(mp4|m4v|webm|mkv|mov|m3u8|mpd)$/i);
    if (directMatch) {
      return {
        name: `Direct ${directMatch[1].toUpperCase()}`,
        isDirectVideo: true,
        directExt: directMatch[1].toLowerCase(),
      };
    }

    if (host.includes('youtube.com') || host === 'youtu.be') {
      return { name: 'YouTube', isDirectVideo: false, directExt: '' };
    }
    if (host.includes('instagram.com')) {
      return { name: 'Instagram Reels', isDirectVideo: false, directExt: '' };
    }
    if (host.includes('facebook.com') || host === 'fb.watch') {
      return { name: 'Facebook Video', isDirectVideo: false, directExt: '' };
    }
    if (host === 'x.com' || host.endsWith('.x.com') || host.includes('twitter.com')) {
      return { name: 'X (Twitter)', isDirectVideo: false, directExt: '' };
    }
    return { name: parsed.hostname.replace(/^www\./, ''), isDirectVideo: false, directExt: '' };
  } catch {
    return { name: '', isDirectVideo: false, directExt: '' };
  }
}

function sanitizeBaseFilename(name: string, fallbackExt: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 96);
  if (!cleaned) {
    return `orvix_video_${Date.now()}.${fallbackExt}`;
  }
  if (/\.[a-z0-9]{2,5}$/i.test(cleaned)) {
    return cleaned;
  }
  return `${cleaned}.${fallbackExt}`;
}

export const VideoDownloaderPage: React.FC<VideoDownloaderPageProps> = ({
  initialUrl = '',
  resolverEndpoint,
  resolverApiKey = '',
  onUpdateResolverConfig,
  onStartDownload,
  onClose,
  backHandlerRef,
}) => {
  const effectiveCustomEndpoint = useMemo(() => {
    if (!resolverEndpoint || isLegacyCobaltDefault(resolverEndpoint)) {
      return '';
    }
    return normalizeCobaltEndpoint(resolverEndpoint);
  }, [resolverEndpoint]);

  const [urlInput, setUrlInput] = useState(initialUrl);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [endpointDraft, setEndpointDraft] = useState(effectiveCustomEndpoint);
  const [apiKeyDraft, setApiKeyDraft] = useState(resolverApiKey);
  const [loadingOptionId, setLoadingOptionId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [pickerResults, setPickerResults] = useState<ResolvedMediaResult[]>([]);

  useEffect(() => {
    if (initialUrl && initialUrl.trim()) {
      setUrlInput(initialUrl.trim());
      setErrorMsg(null);
      setPickerResults([]);
    }
  }, [initialUrl]);

  useEffect(() => {
    setEndpointDraft(effectiveCustomEndpoint);
  }, [effectiveCustomEndpoint]);

  useEffect(() => {
    setApiKeyDraft(resolverApiKey);
  }, [resolverApiKey]);

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (settingsOpen) {
        setSettingsOpen(false);
        return true;
      }
      return false;
    };
    return () => {
      backHandlerRef.current = null;
    };
  }, [backHandlerRef, settingsOpen]);

  const normalizedUrl = useMemo(() => {
    const trimmed = urlInput.trim();
    if (!trimmed) return '';
    return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  }, [urlInput]);

  const platformInfo = useMemo(
    () => detectSourcePlatform(normalizedUrl),
    [normalizedUrl]
  );

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        setUrlInput(text.trim());
        setErrorMsg(null);
        setPickerResults([]);
      }
    } catch {
      setErrorMsg('Clipboard access unavailable. Long-press the input box to paste.');
    }
  };

  const handleSaveResolverSettings = () => {
    const cleaned = normalizeCobaltEndpoint(endpointDraft);
    onUpdateResolverConfig(cleaned, apiKeyDraft.trim());
    setEndpointDraft(cleaned);
    setSettingsOpen(false);
    setStatusMsg(
      cleaned
        ? 'Custom Cobalt v10+ endpoint saved (with auto-fallback).'
        : 'Using built-in multi-server auto-fallback.'
    );
    window.setTimeout(() => setStatusMsg(null), 2600);
  };

  const handleResetResolverSettings = () => {
    setEndpointDraft(DEFAULT_VIDEO_RESOLVER_ENDPOINT);
    setApiKeyDraft('');
    onUpdateResolverConfig(DEFAULT_VIDEO_RESOLVER_ENDPOINT, '');
    setStatusMsg('Reset to built-in Cobalt v10+ auto-fallback servers.');
    window.setTimeout(() => setStatusMsg(null), 2600);
  };

  const handleDirectDownload = () => {
    if (!normalizedUrl) return;
    const ext = platformInfo.directExt || 'mp4';
    const mime =
      ext === 'm3u8'
        ? 'application/vnd.apple.mpegurl'
        : ext === 'webm'
          ? 'video/webm'
          : ext === 'mkv'
            ? 'video/x-matroska'
            : 'video/mp4';
    let filename = `orvix_video_${Date.now()}.${ext}`;
    try {
      const segment = new URL(normalizedUrl).pathname.split('/').filter(Boolean).pop();
      if (segment) {
        filename = sanitizeBaseFilename(decodeURIComponent(segment), ext);
      }
    } catch {
      // Keep default filename
    }
    onStartDownload(normalizedUrl, filename, mime, normalizedUrl);
    setStatusMsg(`Sent ${filename} to Orvix Downloads.`);
  };

  const handleResolveAndDownload = async (option: DownloadOptionItem) => {
    if (!normalizedUrl) {
      setErrorMsg('Paste a video URL first.');
      return;
    }

    if (platformInfo.isDirectVideo) {
      handleDirectDownload();
      return;
    }

    setLoadingOptionId(option.id);
    setErrorMsg(null);
    setStatusMsg(null);
    setPickerResults([]);

    // Build sequential Cobalt v10+ candidate list:
    // 1. User's custom endpoint (if configured, with trailing /api/json stripped)
    // 2. Built-in public Cobalt v10+ fallback endpoints
    const candidateEndpoints: { url: string; isCustom: boolean }[] = [];
    const seen = new Set<string>();

    if (effectiveCustomEndpoint) {
      const normalizedCustom = normalizeCobaltEndpoint(effectiveCustomEndpoint);
      if (normalizedCustom && !seen.has(normalizedCustom)) {
        seen.add(normalizedCustom);
        candidateEndpoints.push({ url: normalizedCustom, isCustom: true });
      }
    }

    for (const fallbackUrl of FALLBACK_VIDEO_RESOLVER_ENDPOINTS) {
      const normalizedFallback = normalizeCobaltEndpoint(fallbackUrl);
      if (normalizedFallback && !seen.has(normalizedFallback)) {
        seen.add(normalizedFallback);
        candidateEndpoints.push({ url: normalizedFallback, isCustom: false });
      }
    }

    const requestPayload: Record<string, unknown> = {
      url: normalizedUrl,
      videoQuality: option.quality || '720',
      downloadMode: option.mode === 'audio' ? 'audio' : 'auto',
      filenameStyle: 'basic',
    };

    const ext = option.mode === 'audio' ? 'mp3' : 'mp4';
    const mime = option.mode === 'audio' ? 'audio/mpeg' : 'video/mp4';
    let lastError = 'All resolver servers failed to return a stream.';

    try {
      for (const candidate of candidateEndpoints) {
        try {
          const res = await resolveVideoApiNative(
            candidate.url,
            requestPayload,
            candidate.isCustom ? resolverApiKey : ''
          );

          let parsed: Record<string, unknown> = {};
          try {
            parsed = res.body ? (JSON.parse(res.body) as Record<string, unknown>) : {};
          } catch {
            lastError = `HTTP ${res.status || 'error'} from ${candidate.url}`;
            continue;
          }

          const status =
            typeof parsed.status === 'string' ? parsed.status.toLowerCase() : '';
          if (status === 'error' || !res.ok) {
            const errObj = parsed.error as { code?: string } | undefined;
            lastError =
              typeof parsed.text === 'string'
                ? parsed.text
                : errObj?.code
                  ? `Resolver error: ${errObj.code}`
                  : `HTTP ${res.status || 'network'} from ${candidate.url}`;
            continue;
          }

          if (
            (status === 'tunnel' || status === 'redirect' || status === 'stream') &&
            typeof parsed.url === 'string' &&
            parsed.url.trim()
          ) {
            const suggested =
              typeof parsed.filename === 'string' && parsed.filename.trim()
                ? sanitizeBaseFilename(parsed.filename.trim(), ext)
                : sanitizeBaseFilename(
                    `${platformInfo.name || 'orvix'}_${option.badge}_${Date.now()}`,
                    ext
                  );
            onStartDownload(parsed.url.trim(), suggested, mime, normalizedUrl);
            setStatusMsg(`Started downloading ${suggested} via Orvix Downloads.`);
            return;
          }

          if (status === 'picker' && Array.isArray(parsed.picker)) {
            const items: ResolvedMediaResult[] = [];
            parsed.picker.forEach((rawItem, idx) => {
              const item = rawItem as { url?: string; type?: string };
              if (item && typeof item.url === 'string' && item.url.trim()) {
                const isPhoto = item.type === 'photo';
                const itemExt = isPhoto ? 'jpg' : ext;
                items.push({
                  url: item.url.trim(),
                  filename: sanitizeBaseFilename(
                    `${platformInfo.name || 'orvix'}_clip_${idx + 1}_${Date.now()}`,
                    itemExt
                  ),
                  mimeType: isPhoto ? 'image/jpeg' : mime,
                  label: isPhoto
                    ? `Image #${idx + 1}`
                    : `Video Clip #${idx + 1} (${option.badge})`,
                });
              }
            });

            if (items.length === 1) {
              onStartDownload(
                items[0].url,
                items[0].filename,
                items[0].mimeType,
                normalizedUrl
              );
              setStatusMsg(`Started downloading ${items[0].filename} via Orvix Downloads.`);
              return;
            }
            if (items.length > 1) {
              setPickerResults(items);
              setStatusMsg(`Found ${items.length} media items — choose one below.`);
              return;
            }
          }

          lastError = `No playable stream returned by ${candidate.url}`;
        } catch (err) {
          lastError =
            err instanceof Error
              ? err.message
              : `Connection failed for ${candidate.url}`;
        }
      }

      setErrorMsg(
        `Could not resolve video across ${candidateEndpoints.length} servers (${lastError}). Try another quality or add your own custom Cobalt v10+ endpoint in settings.`
      );
    } finally {
      setLoadingOptionId(null);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      role="dialog"
      aria-label="Orvix Video Downloader"
      className="fixed inset-0 z-50 bg-[#121212] text-[#E8EAED] flex flex-col overflow-hidden"
    >
      {/* Top Bar */}
      <header className="shrink-0 h-14 px-3 border-b border-white/[0.08] bg-[#16181B] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to browser"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#E8EAED] hover:bg-white/10 transition-colors shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-[15px] font-semibold text-white truncate">
              Video Downloader
            </h1>
            <p className="text-[11px] font-mono text-[#8B929A] truncate">
              {INTERNAL_VIDEO_DOWNLOADER_URL}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setSettingsOpen((prev) => !prev)}
            aria-label="Resolver API settings"
            title="Resolver API settings"
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
              settingsOpen
                ? 'bg-emerald-500/20 text-emerald-400'
                : 'text-[#9AA0A6] hover:text-white hover:bg-white/10'
            }`}
          >
            <Settings2 className="w-[18px] h-[18px]" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Video Downloader"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#9AA0A6] hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-4 py-4">
        <div className="w-full max-w-xl mx-auto space-y-4">
          {/* Configurable Resolver API Endpoint Settings Panel */}
          {settingsOpen && (
            <section className="p-4 rounded-2xl bg-[#1A1D21] border border-emerald-500/25 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Resolver API Settings
                  </h2>
                  <p className="text-[11.5px] text-[#9AA0A6]">
                    Cobalt-compatible JSON POST endpoint for YouTube, Reels, FB &amp; X
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetResolverSettings}
                  className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/10 text-[11.5px] text-[#9AA0A6] hover:text-white flex items-center gap-1 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>

              <div className="space-y-2">
                <label className="block text-[11.5px] font-medium text-[#B0B7C0]">
                  Custom Cobalt v10+ Endpoint URL (Optional)
                </label>
                <input
                  type="url"
                  value={endpointDraft}
                  onChange={(e) => setEndpointDraft(e.target.value)}
                  placeholder="Leave blank for Auto Multi-Server Fallback"
                  className="w-full h-10 px-3 rounded-xl bg-[#121212] border border-white/10 focus:border-emerald-500/60 outline-none text-[13px] font-mono text-white placeholder:text-[#6B7280]"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-[11.5px] font-medium text-[#B0B7C0]">
                  Optional API Key / Authorization Header
                </label>
                <input
                  type="password"
                  value={apiKeyDraft}
                  onChange={(e) => setApiKeyDraft(e.target.value)}
                  placeholder="Leave blank if endpoint requires no key"
                  className="w-full h-10 px-3 rounded-xl bg-[#121212] border border-white/10 focus:border-emerald-500/60 outline-none text-[13px] font-mono text-white placeholder:text-[#6B7280]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="h-9 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/10 text-xs font-medium text-[#E8EAED] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveResolverSettings}
                  className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
                >
                  Save Endpoint
                </button>
              </div>
            </section>
          )}

          {/* URL Paste Card */}
          <section className="p-4 rounded-2xl bg-[#1A1D21] border border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Film className="w-4 h-4 text-emerald-400" />
                <span className="text-[13.5px] font-semibold text-white">
                  Paste Video Link
                </span>
              </div>
              {platformInfo.name && (
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/25 text-[11px] font-medium text-emerald-400">
                  {platformInfo.name}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Link2 className="w-4 h-4 text-[#7A828C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    setErrorMsg(null);
                    setPickerResults([]);
                  }}
                  placeholder="YouTube, Instagram Reels, Facebook, X, or MP4 URL..."
                  className="w-full h-11 pl-9 pr-9 rounded-xl bg-[#121212] border border-white/10 focus:border-emerald-500/60 outline-none text-[13.5px] text-white placeholder:text-[#6B7280]"
                />
                {urlInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setUrlInput('');
                      setErrorMsg(null);
                      setStatusMsg(null);
                      setPickerResults([]);
                    }}
                    aria-label="Clear URL"
                    className="w-7 h-7 rounded-full absolute right-2 top-1/2 -translate-y-1/2 flex items-center justify-center text-[#9AA0A6] hover:text-white hover:bg-white/10"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handlePaste}
                title="Paste from clipboard"
                className="h-11 px-3.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-[#E8EAED] flex items-center gap-1.5 shrink-0 transition-colors"
              >
                <ClipboardPaste className="w-4 h-4 text-emerald-400" />
                <span>Paste</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] text-[#8B929A]">
              <span>Supports YouTube · Reels · Facebook · X · Direct MP4/M3U8</span>
            </div>
          </section>

          {/* Status & Error Banners */}
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-start gap-2.5 text-rose-200 text-xs leading-relaxed">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1 space-y-1.5">
                <p>{errorMsg}</p>
                {!settingsOpen && (
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="text-emerald-400 hover:underline font-medium"
                  >
                    Configure custom Resolver API endpoint
                  </button>
                )}
              </div>
            </div>
          )}

          {statusMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/12 border border-emerald-500/25 flex items-center gap-2 text-emerald-300 text-xs">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {/* Direct Video Quick Download Card */}
          {platformInfo.isDirectVideo && normalizedUrl && (
            <section className="p-4 rounded-2xl bg-[#1A1D21] border border-emerald-500/30 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-white">
                  Direct Media Stream Ready
                </p>
                <p className="text-xs text-[#9AA0A6] truncate mt-0.5">
                  Send directly to Orvix built-in download manager ({platformInfo.name})
                </p>
              </div>
              <button
                type="button"
                onClick={handleDirectDownload}
                className="shrink-0 h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white text-xs font-semibold flex items-center gap-1.5 transition-all"
              >
                <Download className="w-4 h-4" />
                <span>Download</span>
              </button>
            </section>
          )}

          {/* Multi-Platform Format & Quality Selector */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8B929A]">
                Select Format &amp; Quality
              </h2>
              <span className="text-[11px] font-mono text-[#6B7280] truncate max-w-[200px]">
                {effectiveCustomEndpoint || 'Auto-Fallback (3 servers)'}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {QUALITY_OPTIONS.map((opt) => {
                const isLoading = loadingOptionId === opt.id;
                const isDisabled = !normalizedUrl || loadingOptionId !== null;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => void handleResolveAndDownload(opt)}
                    className="w-full p-3.5 rounded-xl bg-[#1A1D21] hover:bg-[#22262C] disabled:opacity-45 border border-white/[0.08] flex items-center justify-between gap-3 text-left transition-colors active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          opt.mode === 'audio'
                            ? 'bg-violet-500/15 text-violet-400 border border-violet-500/25'
                            : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
                        }`}
                      >
                        {opt.mode === 'audio' ? (
                          <Music className="w-4 h-4" />
                        ) : (
                          <Video className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-medium text-white truncate">
                          {opt.label}
                        </p>
                        <p className="text-[11.5px] text-[#8B929A] truncate">
                          {opt.sublabel}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded-md bg-white/[0.06] font-mono text-[11px] font-semibold text-[#CBD5E1]">
                        {opt.badge}
                      </span>
                      <span className="w-8 h-8 rounded-lg bg-emerald-600/90 text-white flex items-center justify-center">
                        {isLoading ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Picker Results (Carousel / Multi-clip posts like Instagram / X) */}
          {pickerResults.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-400 px-0.5">
                Available Clips
              </h3>
              <div className="space-y-2">
                {pickerResults.map((item, idx) => (
                  <div
                    key={`${item.url}-${idx}`}
                    className="p-3 rounded-xl bg-[#1A1D21] border border-emerald-500/25 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-white truncate">
                        {item.label}
                      </p>
                      <p className="text-[11px] font-mono text-[#8B929A] truncate">
                        {item.filename}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onStartDownload(
                          item.url,
                          item.filename,
                          item.mimeType,
                          normalizedUrl
                        );
                        setStatusMsg(`Sent ${item.filename} to Orvix Downloads.`);
                      }}
                      className="shrink-0 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>
    </motion.div>
  );
};
