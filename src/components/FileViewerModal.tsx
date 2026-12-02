import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Download, ExternalLink, FileText, Music, Image as ImageIcon, Film, Smartphone, X } from 'lucide-react';

export interface FileViewerSource {
  name: string;
  mimeType?: string;
  extension?: string;
  url?: string;
  dataUrl?: string;
  size?: number;
  isApk?: boolean;
}

interface FileViewerModalProps {
  source: FileViewerSource;
  onClose: () => void;
  onOpenExternal: () => void;
}

const TEXT_EXTENSIONS = new Set(['txt', 'json', 'xml', 'html', 'htm', 'css', 'js', 'md', 'csv', 'log', 'yml', 'yaml']);
const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'bmp', 'avif']);
const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac']);
const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mkv', 'mov', 'm4v']);

function formatSize(size?: number): string {
  if (!size || size < 0) return 'File';
  if (size < 1024) return size + ' B';
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
  return (size / (1024 * 1024)).toFixed(1) + ' MB';
}

export const FileViewerModal: React.FC<FileViewerModalProps> = ({ source, onClose, onOpenExternal }) => {
  const ext = (source.extension || source.name.split('.').pop() || '').toLowerCase();
  const mime = source.mimeType || '';
  const [text, setText] = useState<string | null>(null);
  const [textError, setTextError] = useState('');
  const [copied, setCopied] = useState(false);
  const kind = useMemo(() => {
    if (source.isApk || ext === 'apk') return 'apk';
    if (IMAGE_EXTENSIONS.has(ext) || mime.startsWith('image/')) return 'image';
    if (AUDIO_EXTENSIONS.has(ext) || mime.startsWith('audio/')) return 'audio';
    if (VIDEO_EXTENSIONS.has(ext) || mime.startsWith('video/')) return 'video';
    if (TEXT_EXTENSIONS.has(ext) || mime.startsWith('text/') || /json|xml|javascript/.test(mime)) return 'text';
    if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
    return 'other';
  }, [ext, mime, source.isApk]);

  useEffect(() => {
    let active = true;
    if (kind !== 'text' || !source.dataUrl) return;
    try {
      const comma = source.dataUrl.indexOf(',');
      const raw = comma >= 0 ? source.dataUrl.slice(comma + 1) : source.dataUrl;
      const isBase64 = /^data:.*;base64,/i.test(source.dataUrl);\n      const decoded = isBase64 ? new TextDecoder().decode(Uint8Array.from(atob(raw), ch => ch.charCodeAt(0))) : decodeURIComponent(raw);
      if (active) setText(decoded);
    } catch {
      if (active) setTextError('This text file could not be decoded.');
    }
    return () => { active = false; };
  }, [kind, source.dataUrl]);

  const contentUrl = source.dataUrl || source.url || '';
  const isHtml = ext === 'html' || ext === 'htm';
  const copyText = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setTextError('Clipboard access is unavailable.');
    }
  };

  return (
    <div className="fixed inset-0 z-[90] bg-[#0b1012] text-white flex flex-col pt-safe" role="dialog" aria-modal="true" aria-label="File viewer">
      <header className="h-14 shrink-0 flex items-center gap-3 px-3 border-b border-white/10">
        <button onClick={onClose} aria-label="Back" className="w-10 h-10 rounded-full grid place-items-center hover:bg-white/10"><ArrowLeft size={20}/></button>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold truncate">{source.name}</div>
          <div className="text-[11px] text-white/50">{formatSize(source.size)} · {ext.toUpperCase() || 'FILE'}</div>
        </div>
        <button onClick={onOpenExternal} aria-label="Open with another app" title="Open with another app" className="w-10 h-10 rounded-full grid place-items-center hover:bg-white/10"><ExternalLink size={19}/></button>
        <button onClick={onClose} aria-label="Close" className="w-10 h-10 rounded-full grid place-items-center hover:bg-white/10"><X size={19}/></button>
      </header>
      <main className="flex-1 min-h-0 overflow-auto flex flex-col">
        {kind === 'image' && contentUrl && <div className="flex-1 min-h-full grid place-items-center p-3"><img src={contentUrl} alt={source.name} className="max-w-full max-h-full object-contain" /></div>}
        {kind === 'audio' && contentUrl && <div className="flex-1 flex flex-col items-center justify-center p-6 gap-6"><div className="w-24 h-24 rounded-3xl bg-teal-500/15 text-teal-300 grid place-items-center"><Music size={42}/></div><div className="text-center"><div className="font-semibold break-all">{source.name}</div><div className="text-xs text-white/50 mt-1">{formatSize(source.size)}</div></div><audio controls autoPlay src={contentUrl} className="w-full max-w-lg"/></div>}
        {kind === 'video' && contentUrl && <div className="flex-1 grid place-items-center bg-black"><video controls autoPlay playsInline src={contentUrl} className="max-w-full max-h-full w-full"/></div>}
        {kind === 'text' && <div className="p-4 flex flex-col gap-3"><div className="flex items-center justify-between"><span className="text-xs text-white/50">TEXT PREVIEW</span><button onClick={copyText} className="text-xs text-teal-300 px-3 py-1.5 rounded-lg bg-white/5">{copied ? 'Copied' : 'Copy text'}</button></div>{textError ? <p className="text-sm text-rose-300">{textError}</p> : text === null ? <p className="text-sm text-white/50">Loading preview…</p> : isHtml ? <iframe title={source.name} srcDoc={text} sandbox="" className="w-full h-[70vh] bg-white rounded-lg"/> : <pre className="whitespace-pre-wrap break-words text-[13px] leading-6 font-mono text-slate-200">{text}</pre>}</div>}
        {kind === 'pdf' && contentUrl && <iframe title={source.name} src={contentUrl} className="w-full flex-1 min-h-[70vh] bg-white"/>}
        {kind === 'apk' && <div className="flex-1 flex flex-col items-center justify-center text-center p-7 gap-4"><div className="w-20 h-20 rounded-3xl bg-emerald-500/15 text-emerald-300 grid place-items-center"><Smartphone size={38}/></div><h2 className="text-lg font-semibold">Android application</h2><p className="text-sm text-white/60">Package installer will verify the APK and ask for permission if needed.</p><button onClick={onOpenExternal} className="px-5 py-3 rounded-xl bg-emerald-500 text-black font-semibold">Install APK</button></div>}
        {kind === 'other' && <div className="flex-1 flex flex-col items-center justify-center text-center p-7 gap-4"><div className="w-20 h-20 rounded-3xl bg-white/5 text-white/70 grid place-items-center"><FileText size={38}/></div><h2 className="text-lg font-semibold">No built-in preview for this format</h2><p className="text-sm text-white/60">Try opening this file with an installed Android app.</p><button onClick={onOpenExternal} className="px-5 py-3 rounded-xl bg-teal-400 text-black font-semibold">Open with another app</button></div>}
      </main>
    </div>
  );
};
