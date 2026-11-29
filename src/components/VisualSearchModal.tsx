import React, { useRef, useState } from 'react';
import { motion } from 'motion/react';
import jsQR from 'jsqr';
import {
  Camera,
  Image as ImageIcon,
  ExternalLink,
  Search,
  Copy,
  X,
} from 'lucide-react';

interface VisualSearchModalProps {
  onNavigate: (input: string) => void;
  onCopyText: (text: string, label: string) => void;
  onClose: () => void;
}

export const VisualSearchModal: React.FC<VisualSearchModalProps> = ({
  onNavigate,
  onCopyText,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [decodedQr, setDecodedQr] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [imageUrlInput, setImageUrlInput] = useState('');

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setPreviewUrl(dataUrl);
      setDecodedQr(null);
      setStatusMessage(null);

      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const qr = jsQR(imageData.data, imageData.width, imageData.height);
        if (qr && qr.data) {
          setDecodedQr(qr.data);
          setStatusMessage('QR code detected in image');
        } else {
          setStatusMessage(
            'Image ready — open Google Lens to search visually or upload a QR image.'
          );
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleLensUrlSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = imageUrlInput.trim();
    if (!trimmed) return;
    const normalized = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    onNavigate(
      `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(normalized)}`
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/60 backdrop-blur-xs"
      />

      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        role="dialog"
        aria-label="Lens Visual and Image Search"
        className="relative z-10 w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#1e2124] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#E8EAED] shadow-2xl overflow-hidden pb-safe"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <Camera className="w-5 h-5 text-teal-400" />
            <h2 className="font-display text-base font-bold">
              Visual &amp; Lens Search
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close visual search"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Primary Actions: Camera / Photo Picker + Google Lens */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-col items-center justify-center gap-2 h-24 rounded-2xl bg-slate-100 dark:bg-[#22302c] border border-slate-200 dark:border-teal-500/25 hover:border-teal-500/50 transition-colors active:scale-[0.98]"
            >
              <ImageIcon className="w-6 h-6 text-teal-600 dark:text-teal-400" />
              <span className="text-xs font-semibold">
                Scan Photo / Camera
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onNavigate('https://lens.google.com/');
                onClose();
              }}
              className="flex flex-col items-center justify-center gap-2 h-24 rounded-2xl bg-slate-100 dark:bg-[#262A2E] border border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20 transition-colors active:scale-[0.98]"
            >
              <ExternalLink className="w-6 h-6 text-emerald-500" />
              <span className="text-xs font-semibold">Open Google Lens</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleImageFile}
              className="hidden"
            />
          </div>

          {/* Preview + Decoded QR Result */}
          {previewUrl && (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171A1D] p-3 space-y-2.5">
              <div className="flex items-center gap-3">
                <img
                  src={previewUrl}
                  alt="Selected visual search preview"
                  className="w-14 h-14 rounded-xl object-cover shrink-0 border border-white/10"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-teal-600 dark:text-teal-400">
                    {statusMessage}
                  </p>
                  {decodedQr && (
                    <p className="font-mono text-xs text-slate-700 dark:text-[#E8EAED] break-all mt-1 line-clamp-2">
                      {decodedQr}
                    </p>
                  )}
                </div>
              </div>

              {decodedQr ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate(decodedQr);
                      onClose();
                    }}
                    className="flex-1 h-9 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold"
                  >
                    Open / Search Result
                  </button>
                  <button
                    type="button"
                    onClick={() => onCopyText(decodedQr, 'Copied decoded link')}
                    className="h-9 px-3 rounded-xl bg-slate-200 dark:bg-white/10 text-xs font-medium inline-flex items-center gap-1"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('https://lens.google.com/');
                    onClose();
                  }}
                  className="w-full h-9 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold"
                >
                  Continue in Google Lens
                </button>
              )}
            </div>
          )}

          {/* Search Image by URL via Google Lens */}
          <form onSubmit={handleLensUrlSearch} className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-500 dark:text-[#9AA0A6]">
              Or paste an image URL to search with Lens
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={imageUrlInput}
                onChange={(e) => setImageUrlInput(e.target.value)}
                placeholder="https://example.com/photo.jpg"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                className="flex-1 min-w-0 h-10 px-3.5 rounded-full bg-slate-100 dark:bg-[#2b2f33] border border-slate-200 dark:border-white/10 font-mono text-xs focus:outline-none focus:border-teal-500 placeholder:font-sans"
              />
              <button
                type="submit"
                disabled={!imageUrlInput.trim()}
                className="h-10 px-4 rounded-full bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 shrink-0"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Search</span>
              </button>
            </div>
          </form>
        </div>
      </motion.div>
    </div>
  );
};
