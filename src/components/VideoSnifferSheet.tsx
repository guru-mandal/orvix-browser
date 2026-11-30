import React from 'react';
import { motion } from 'motion/react';
import { Download, Film, X, ExternalLink, Sparkles } from 'lucide-react';
import { DetectedVideoStream } from '../types/browser';

interface VideoSnifferSheetProps {
  streams: DetectedVideoStream[];
  pageUrl: string;
  onClose: () => void;
  onDownloadStream: (stream: DetectedVideoStream) => void;
  onOpenVideoDownloader: (prefillUrl?: string) => void;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function deriveStreamDisplayName(stream: DetectedVideoStream): string {
  if (stream.title && stream.title.trim()) {
    return stream.title.trim();
  }
  try {
    const parsed = new URL(stream.url);
    const segment = parsed.pathname.split('/').filter(Boolean).pop();
    if (segment) {
      return decodeURIComponent(segment).slice(0, 64);
    }
    return parsed.hostname;
  } catch {
    return stream.url.slice(0, 64);
  }
}

export const VideoSnifferSheet: React.FC<VideoSnifferSheetProps> = ({
  streams,
  pageUrl,
  onClose,
  onDownloadStream,
  onOpenVideoDownloader,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
      />

      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        role="dialog"
        aria-label="Detected video streams"
        className="relative z-10 w-full max-w-lg max-h-[80dvh] rounded-t-2xl bg-[#16191D] border-t border-x border-white/10 text-[#E8EAED] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Drag handle */}
        <div className="flex justify-center pt-2.5 pb-1 shrink-0">
          <div className="w-9 h-1 rounded-full bg-white/15" />
        </div>

        {/* Header */}
        <div className="px-4 pb-3 pt-1 flex items-center justify-between gap-3 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center shrink-0">
              <Film className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[14.5px] font-semibold text-white truncate">
                Detected Video Streams
              </h2>
              <p className="text-[11.5px] text-[#9AA0A6] truncate">
                {streams.length === 1
                  ? '1 playable stream ready'
                  : `${streams.length} playable streams detected`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close video streams sheet"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#9AA0A6] hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Stream list */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
          {streams.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-[#9AA0A6]">
                No direct streams captured on this page yet.
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">
                Start playing the video or use the Multi-Platform Video Downloader below.
              </p>
            </div>
          ) : (
            streams.map((stream) => {
              const sizeLabel = formatBytes(stream.sizeBytes);
              const displayName = deriveStreamDisplayName(stream);
              return (
                <div
                  key={stream.id}
                  className="p-3 rounded-xl bg-[#1E2228] border border-white/[0.08] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10.5px] font-mono font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                        {stream.format}
                      </span>
                      {stream.quality && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10.5px] font-mono font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/25">
                          {stream.quality}
                        </span>
                      )}
                      {sizeLabel && (
                        <span className="text-[11px] font-mono text-[#9AA0A6] tabular-nums">
                          {sizeLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] font-medium text-[#E8EAED] truncate">
                      {displayName}
                    </p>
                    <p className="text-[11px] text-[#7A828C] font-mono truncate mt-0.5">
                      {stream.url}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onDownloadStream(stream);
                      onClose();
                    }}
                    className="shrink-0 h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white text-xs font-semibold flex items-center gap-1.5 transition-all"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Footer CTA to Multi-Platform Video Downloader */}
        <div className="px-4 py-3 border-t border-white/[0.08] bg-[#121518] shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenVideoDownloader(pageUrl);
            }}
            className="w-full h-10 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-[13px] font-medium text-[#E8EAED] flex items-center justify-between gap-2 transition-colors"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="truncate">Open Multi-Platform Video Downloader</span>
            </span>
            <ExternalLink className="w-3.5 h-3.5 text-[#9AA0A6] shrink-0" />
          </button>
        </div>
      </motion.div>
    </div>
  );
};
