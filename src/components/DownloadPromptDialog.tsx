import React, { useState } from 'react';
import { Download, File, FolderOpen, Settings, X } from 'lucide-react';
import { BrowserSettings } from '../types/browser';

interface DownloadPromptDialogProps {
  filename: string;
  url: string;
  settings: BrowserSettings;
  onClose: () => void;
  onStart: (filename: string, threads: number) => void;
  onOpenSettings: () => void;
}

export const DownloadPromptDialog: React.FC<DownloadPromptDialogProps> = ({
  filename: initialFilename,
  url,
  settings,
  onClose,
  onStart,
  onOpenSettings,
}) => {
  const [filename, setFilename] = useState(initialFilename);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [threads, setThreads] = useState(Math.max(1, settings.downloadThreads || 8));
  const [invalid, setInvalid] = useState(false);

  const host = (() => {
    try { return new URL(url).host; } catch { return url; }
  })();
  const savePath = settings.downloadLocation || '/storage/emulated/0/Download';

  const submit = () => {
    const cleanName = filename.trim().replace(/[\\/:*?"<>|]+/g, '_');
    if (!cleanName) { setInvalid(true); return; }
    onStart(cleanName, threads);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 sm:p-4" role="dialog" aria-modal="true" aria-label="Download file">
      <div className="w-full max-w-md rounded-t-[28px] sm:rounded-[28px] overflow-hidden border border-white/10 bg-[#171B1E] text-[#E8EAED] shadow-2xl">
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-teal-500/15 flex items-center justify-center text-teal-300 shrink-0">
              <Download className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold">Download file</h2>
              <p className="text-xs text-[#9AA0A6] mt-0.5 truncate">{host}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close download dialog" className="w-9 h-9 rounded-full flex items-center justify-center text-[#9AA0A6] hover:bg-white/10">
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>

        <div className="px-5 pb-5 space-y-4">
          <div className="rounded-2xl bg-[#22272B] border border-white/[0.07] p-3.5 flex items-start gap-3">
            <File className="w-5 h-5 text-teal-300 mt-1 shrink-0" />
            <div className="min-w-0 flex-1">
              <label htmlFor="orvix-download-filename" className="block text-[11px] font-medium text-[#9AA0A6] mb-1.5">File name</label>
              <input id="orvix-download-filename" value={filename} onChange={e => { setFilename(e.target.value); setInvalid(false); }} className="w-full bg-transparent text-sm outline-none border-b border-white/15 focus:border-teal-400 pb-1" autoFocus />
              {invalid && <p className="text-xs text-rose-400 mt-1">Enter a file name.</p>}
            </div>
          </div>

          <div className="rounded-2xl bg-[#22272B] border border-white/[0.07] p-3.5 flex items-center gap-3">
            <FolderOpen className="w-5 h-5 text-[#9AA0A6] shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium text-[#9AA0A6] mb-1">Save location</p>
              <p className="text-xs truncate">{savePath}</p>
            </div>
            <button type="button" onClick={onOpenSettings} className="text-xs font-semibold text-teal-300 px-2 py-1.5 rounded-lg hover:bg-teal-400/10">Change</button>
          </div>

          <button type="button" onClick={() => setAdvancedOpen(v => !v)} className="w-full flex items-center justify-between text-sm font-medium py-1">
            <span className="flex items-center gap-2"><Settings className="w-4 h-4 text-[#9AA0A6]" /> Advanced options</span>
            <span className="text-xs text-teal-300">{advancedOpen ? 'Hide' : 'Show'}</span>
          </button>
          {advancedOpen && (
            <div className="rounded-2xl bg-[#22272B] border border-white/[0.07] p-3.5">
              <label htmlFor="orvix-download-threads" className="block text-xs text-[#9AA0A6] mb-2">Connections</label>
              <select id="orvix-download-threads" value={threads} onChange={e => setThreads(Number(e.target.value))} className="w-full rounded-xl bg-[#30363B] border border-white/10 px-3 py-2.5 text-sm outline-none focus:border-teal-400">
                {[1, 4, 8, 16].map(n => <option key={n} value={n}>{n} connections</option>)}
              </select>
              <p className="text-[11px] text-[#9AA0A6] mt-2">The selected connection count is saved for this download.</p>
            </div>
          )}

          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="flex-1 h-11 rounded-full border border-white/15 text-sm font-semibold hover:bg-white/5">Cancel</button>
            <button type="button" onClick={submit} className="flex-1 h-11 rounded-full bg-teal-500 hover:bg-teal-400 text-[#062B2B] text-sm font-bold flex items-center justify-center gap-2"><Download className="w-4 h-4" /> Start</button>
          </div>
        </div>
      </div>
    </div>
  );
};
