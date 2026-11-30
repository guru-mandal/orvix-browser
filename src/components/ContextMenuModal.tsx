import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Image as ImageIcon,
  Link2,
  Share2,
  X,
} from 'lucide-react';
import { deriveTitleFromUrl, extractDomain } from '../constants/browser';

export interface ContextMenuPayload {
  kind: 'image' | 'link';
  imageUrl?: string;
  linkUrl?: string;
  title?: string;
  pageUrl?: string;
}

interface ContextMenuModalProps {
  payload: ContextMenuPayload;
  isIncognito: boolean;
  onClose: () => void;
  onOpenInNewTab: (url: string) => void;
  onOpenInIncognitoTab: (url: string) => void;
  onPreviewImage: (imageUrl: string, title?: string) => void;
  onCopyImage: (imageUrl: string, referer?: string) => void;
  onCopyLink: (linkUrl: string) => void;
  onDownloadUrl: (url: string, referer?: string) => void;
  onShareUrl: (url: string, title: string) => void;
}

export const ContextMenuModal: React.FC<ContextMenuModalProps> = ({
  payload,
  isIncognito,
  onClose,
  onOpenInNewTab,
  onOpenInIncognitoTab,
  onPreviewImage,
  onCopyImage,
  onCopyLink,
  onDownloadUrl,
  onShareUrl,
}) => {
  const [thumbFailed, setThumbFailed] = useState(false);

  const isImage = payload.kind === 'image' && Boolean(payload.imageUrl);
  const imageUrl = payload.imageUrl || '';
  const linkUrl = payload.linkUrl || '';
  const primaryUrl = isImage ? imageUrl : linkUrl;
  const displayTitle =
    payload.title?.trim() ||
    (primaryUrl ? deriveTitleFromUrl(primaryUrl) : isImage ? 'Image' : 'Link');
  const hasDistinctLink = Boolean(isImage && linkUrl && linkUrl !== imageUrl);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.14 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/65 backdrop-blur-[2px]"
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 8 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        role="dialog"
        aria-modal="true"
        aria-label={isImage ? 'Image options' : 'Link options'}
        className={`relative z-10 w-full max-w-[330px] rounded-2xl border shadow-2xl overflow-hidden ${
          isIncognito
            ? 'bg-[#211938] border-[#3B2D63] text-violet-50'
            : 'bg-[#1F2327] border-white/10 text-[#E8EAED]'
        }`}
      >
        {/* Header with Thumbnail Preview (Image) or Globe/Link Icon (Link) */}
        <div
          className={`flex items-center gap-3 px-4 py-3.5 border-b ${
            isIncognito
              ? 'border-violet-300/15 bg-[#19122C]'
              : 'border-white/[0.08] bg-[#181B1E]'
          }`}
        >
          {isImage ? (
            <div className="w-12 h-12 rounded-xl overflow-hidden bg-black/40 border border-white/10 flex items-center justify-center shrink-0">
              {!thumbFailed ? (
                <img
                  src={imageUrl}
                  alt={displayTitle}
                  referrerPolicy="no-referrer"
                  onError={() => setThumbFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <ImageIcon className="w-5 h-5 text-emerald-400" />
              )}
            </div>
          ) : (
            <div className="w-10 h-10 rounded-xl bg-white/[0.07] border border-white/10 flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5 text-emerald-400" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-semibold text-white truncate leading-snug">
              {displayTitle}
            </p>
            <p className="text-[11.5px] font-mono text-[#9AA0A6] truncate mt-0.5">
              {primaryUrl}
            </p>
          </div>
        </div>

        {/* Action List */}
        <div className="py-1.5">
          {isImage ? (
            <>
              <ContextActionButton
                icon={<ExternalLink className="w-[17px] h-[17px]" />}
                label="Open image in new tab"
                onClick={() => {
                  onClose();
                  onOpenInNewTab(imageUrl);
                }}
              />
              <ContextActionButton
                icon={<Eye className="w-[17px] h-[17px]" />}
                label="Preview image"
                onClick={() => {
                  onClose();
                  onPreviewImage(imageUrl, displayTitle);
                }}
              />
              <ContextActionButton
                icon={<Copy className="w-[17px] h-[17px]" />}
                label="Copy image"
                onClick={() => {
                  onClose();
                  onCopyImage(imageUrl, payload.pageUrl);
                }}
              />
              <ContextActionButton
                icon={<Download className="w-[17px] h-[17px]" />}
                label="Download image"
                onClick={() => {
                  onClose();
                  onDownloadUrl(imageUrl, payload.pageUrl);
                }}
              />
              <ContextActionButton
                icon={<Share2 className="w-[17px] h-[17px]" />}
                label="Share image"
                onClick={() => {
                  onClose();
                  onShareUrl(imageUrl, displayTitle);
                }}
              />

              {hasDistinctLink && (
                <>
                  <div className="my-1.5 border-t border-white/[0.08]" />
                  <ContextActionButton
                    icon={<Link2 className="w-[17px] h-[17px]" />}
                    label="Open link in new tab"
                    onClick={() => {
                      onClose();
                      onOpenInNewTab(linkUrl);
                    }}
                  />
                  <ContextActionButton
                    icon={<Copy className="w-[17px] h-[17px]" />}
                    label="Copy link address"
                    onClick={() => {
                      onClose();
                      onCopyLink(linkUrl);
                    }}
                  />
                </>
              )}
            </>
          ) : (
            <>
              <ContextActionButton
                icon={<ExternalLink className="w-[17px] h-[17px]" />}
                label="Open in new tab"
                onClick={() => {
                  onClose();
                  onOpenInNewTab(linkUrl);
                }}
              />
              <ContextActionButton
                icon={<EyeOff className="w-[17px] h-[17px] text-violet-400" />}
                label="Open in incognito tab"
                onClick={() => {
                  onClose();
                  onOpenInIncognitoTab(linkUrl);
                }}
              />
              <ContextActionButton
                icon={<Copy className="w-[17px] h-[17px]" />}
                label="Copy link address"
                onClick={() => {
                  onClose();
                  onCopyLink(linkUrl);
                }}
              />
              <ContextActionButton
                icon={<Download className="w-[17px] h-[17px]" />}
                label="Download link"
                onClick={() => {
                  onClose();
                  onDownloadUrl(linkUrl, payload.pageUrl);
                }}
              />
              <ContextActionButton
                icon={<Share2 className="w-[17px] h-[17px]" />}
                label="Share link"
                onClick={() => {
                  onClose();
                  onShareUrl(linkUrl, displayTitle);
                }}
              />
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
};

interface ContextActionButtonProps {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}

const ContextActionButton: React.FC<ContextActionButtonProps> = ({
  icon,
  label,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full flex items-center gap-3.5 px-4 h-11 text-left text-[14px] font-medium text-[#E8EAED] hover:bg-white/[0.08] active:bg-white/[0.12] transition-colors"
  >
    <span className="text-[#9AA0A6] shrink-0">{icon}</span>
    <span className="truncate">{label}</span>
  </button>
);

interface ImagePreviewModalProps {
  imageUrl: string;
  title?: string;
  referer?: string;
  onClose: () => void;
  onOpenInNewTab: (url: string) => void;
  onOpenExternal?: () => void;
  onCopyImage: (url: string, referer?: string) => void;
  onDownloadImage?: (url: string) => void;
  onShareImage: (url: string, title: string) => void;
}

export const ImagePreviewModal: React.FC<ImagePreviewModalProps> = ({
  imageUrl,
  title,
  referer,
  onClose,
  onOpenInNewTab,
  onOpenExternal,
  onCopyImage,
  onDownloadImage,
  onShareImage,
}) => {
  const [loadError, setLoadError] = useState(false);
  const label = title?.trim() || deriveTitleFromUrl(imageUrl) || 'Image preview';
  const domain = extractDomain(imageUrl);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      role="dialog"
      aria-modal="true"
      aria-label="Preview image"
      className="fixed inset-0 z-[80] pt-safe pb-safe bg-black/95 flex flex-col text-white"
    >
      {/* Top Bar */}
      <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 bg-black/60">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold truncate">{label}</p>
          {domain && (
            <p className="text-[11px] font-mono text-white/60 truncate">{domain}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close image preview"
          className="w-9 h-9 rounded-full flex items-center justify-center text-white/85 hover:bg-white/15 transition-colors shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Centered Full-Screen Image */}
      <div
        onClick={onClose}
        className="flex-1 flex items-center justify-center p-4 overflow-auto"
      >
        {!loadError ? (
          <img
            src={imageUrl}
            alt={label}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            onError={() => setLoadError(true)}
            className="max-w-full max-h-full object-contain rounded-lg shadow-2xl select-none"
          />
        ) : (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-col items-center gap-3 text-center px-6 py-8 rounded-2xl bg-white/5 border border-white/10 max-w-xs"
          >
            <ImageIcon className="w-10 h-10 text-white/40" />
            <p className="text-sm font-medium text-white/85">
              Unable to preview image directly
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                if (onOpenExternal) {
                  onOpenExternal();
                } else {
                  onOpenInNewTab(imageUrl);
                }
              }}
              className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
            >
              {onOpenExternal ? 'Open in Gallery' : 'Open in new tab'}
            </button>
          </div>
        )}
      </div>

      {/* Bottom Action Bar */}
      <div className="shrink-0 flex items-center justify-center gap-2 px-4 py-3 border-t border-white/10 bg-black/60">
        {onOpenExternal ? (
          <button
            type="button"
            onClick={onOpenExternal}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open in App</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenInNewTab(imageUrl);
            }}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>New tab</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onCopyImage(imageUrl, referer)}
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium transition-colors"
        >
          <Copy className="w-3.5 h-3.5" />
          <span>Copy</span>
        </button>
        {onDownloadImage && (
          <button
            type="button"
            onClick={() => onDownloadImage(imageUrl)}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onShareImage(imageUrl, label)}
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium transition-colors"
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>Share</span>
        </button>
      </div>
    </motion.div>
  );
};
