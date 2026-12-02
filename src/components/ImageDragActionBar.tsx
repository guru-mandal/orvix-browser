import React, { useEffect, useState } from 'react';
import { Copy, Download, Share2, Image as ImageIcon } from 'lucide-react';
import { motion } from 'motion/react';

export type ImageDragAction = 'copy' | 'download' | 'share';

export interface ImageDragSession {
  imageUrl: string;
  title?: string;
  pageUrl?: string;
  clientX: number;
  clientY: number;
}

interface ImageDragActionBarProps {
  session: ImageDragSession;
  hoveredAction: ImageDragAction | null;
  topOffsetPx?: number;
  zoneRefs: React.MutableRefObject<Record<ImageDragAction, HTMLDivElement | null>>;
}

const ACTION_ITEMS: Array<{
  id: ImageDragAction;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  activeCircleClass: string;
  activeLabelClass: string;
}> = [
  {
    id: 'copy',
    label: 'Copy',
    Icon: Copy,
    activeCircleClass:
      'border-emerald-400 bg-emerald-500/20 text-emerald-300 shadow-[0_0_24px_rgba(52,211,153,0.35)]',
    activeLabelClass: 'text-emerald-300',
  },
  {
    id: 'download',
    label: 'Download',
    Icon: Download,
    activeCircleClass:
      'border-sky-400 bg-sky-500/20 text-sky-300 shadow-[0_0_24px_rgba(56,189,248,0.35)]',
    activeLabelClass: 'text-sky-300',
  },
  {
    id: 'share',
    label: 'Share',
    Icon: Share2,
    activeCircleClass:
      'border-violet-400 bg-violet-500/20 text-violet-300 shadow-[0_0_24px_rgba(167,139,250,0.35)]',
    activeLabelClass: 'text-violet-300',
  },
];

const HIT_PADDING_PX = 16;

export function computeImageDragHitAction(
  clientX: number,
  clientY: number,
  zoneRefs: Record<ImageDragAction, HTMLDivElement | null>
): ImageDragAction | null {
  const thumbCenterX = clientX;
  const thumbCenterY = Math.max(24, clientY - 58);
  let best: ImageDragAction | null = null;
  let bestDist = Infinity;

  (['copy', 'download', 'share'] as ImageDragAction[]).forEach((action) => {
    const el = zoneRefs[action];
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const fingerHits =
      clientX >= rect.left - HIT_PADDING_PX &&
      clientX <= rect.right + HIT_PADDING_PX &&
      clientY >= rect.top - HIT_PADDING_PX &&
      clientY <= rect.bottom + HIT_PADDING_PX;

    const thumbHits =
      thumbCenterX >= rect.left - HIT_PADDING_PX &&
      thumbCenterX <= rect.right + HIT_PADDING_PX &&
      thumbCenterY >= rect.top - HIT_PADDING_PX &&
      thumbCenterY <= rect.bottom + HIT_PADDING_PX;

    if (fingerHits || thumbHits) {
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const dist = Math.min(
        Math.hypot(clientX - cx, clientY - cy),
        Math.hypot(thumbCenterX - cx, thumbCenterY - cy)
      );
      if (dist < bestDist) {
        bestDist = dist;
        best = action;
      }
    }
  });

  return best;
}

export const ImageDragActionBar: React.FC<ImageDragActionBarProps> = ({
  session,
  hoveredAction,
  topOffsetPx = 112,
  zoneRefs,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [session.imageUrl]);

  const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
  const thumbSize = 68;
  const clampedX = Math.max(
    8,
    Math.min(vw - thumbSize - 8, session.clientX - thumbSize * 0.5)
  );
  const clampedY = Math.max(
    8,
    Math.min(vh - thumbSize - 8, session.clientY - thumbSize - 24)
  );

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[90] pointer-events-none select-none"
    >
      {/* Top-Center Floating Dark Glassmorphic Drop Zone Action Targets */}
      <motion.div
        initial={{ opacity: 0, y: -14, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -10, scale: 0.94 }}
        transition={{ duration: 0.15, ease: 'easeOut' }}
        style={{ top: `${Math.max(16, topOffsetPx)}px` }}
        className="absolute left-1/2 -translate-x-1/2 flex items-center gap-3.5 px-4 py-3 rounded-[28px] bg-[#1E1E1E]/90 border border-white/15 backdrop-blur-xl shadow-2xl"
      >
        {ACTION_ITEMS.map(({ id, label, Icon, activeCircleClass, activeLabelClass }) => {
          const active = hoveredAction === id;
          return (
            <div
              key={id}
              className={`flex flex-col items-center gap-1.5 w-[68px] transition-transform duration-150 ${
                active ? 'scale-[1.16]' : 'scale-100'
              }`}
            >
              <div
                ref={(el) => {
                  zoneRefs.current[id] = el;
                }}
                className={`w-[52px] h-[52px] rounded-full flex items-center justify-center border transition-all duration-150 ${
                  active
                    ? activeCircleClass
                    : 'bg-[#1E1E1E] border-white/15 text-[#E8EAED] shadow-lg'
                }`}
              >
                <Icon className="w-[21px] h-[21px]" />
              </div>
              <span
                className={`text-[11px] font-semibold tracking-tight transition-colors duration-150 ${
                  active ? activeLabelClass : 'text-[#E8EAED]'
                }`}
              >
                {label}
              </span>
            </div>
          );
        })}
      </motion.div>

      {/* Finger-Following Floating Image Thumbnail Preview */}
      <div
        style={{
          width: `${thumbSize}px`,
          height: `${thumbSize}px`,
          transform: `translate3d(${Math.round(clampedX)}px, ${Math.round(clampedY)}px, 0)`,
        }}
        className="absolute top-0 left-0 will-change-transform"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.8 }}
          transition={{ duration: 0.12 }}
          className="w-full h-full rounded-2xl overflow-hidden bg-[#1E1E1E] border border-white/30 shadow-2xl ring-1 ring-black/50 flex items-center justify-center"
        >
          {!imgFailed ? (
            <img
              src={session.imageUrl}
              alt={session.title || ''}
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <ImageIcon className="w-6 h-6 text-[#9AA0A6]" />
          )}
        </motion.div>
      </div>
    </div>
  );
};
