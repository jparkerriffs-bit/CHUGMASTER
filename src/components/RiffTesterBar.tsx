import React from 'react';
import { Check, Download, Loader2, Mic, Pause, Play, Repeat, RotateCcw, X } from 'lucide-react';
import type { LiveInputChannel, UploadedRiffState } from '../audio/types';

interface RiffTesterBarProps {
  uploadedRiff: UploadedRiffState;
  liveInputActive: boolean;
  liveInputLabel: string | null;
  liveInputChannel: LiveInputChannel;
  tunerMuted: boolean;
  exportingMp3: boolean;
  exportStatus: string | null;
  exportError: string | null;
  onTogglePlayUploaded: () => void;
  onRestartUploaded: () => void;
  onToggleLoopUploaded: () => void;
  onExportMp3: () => void;
  onChangeLiveChannel: (channel: LiveInputChannel) => void;
  onDisconnectLiveInput: () => void;
}

function formatTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export const RiffTesterBar: React.FC<RiffTesterBarProps> = ({
  uploadedRiff,
  liveInputActive,
  liveInputLabel,
  liveInputChannel,
  tunerMuted,
  exportingMp3,
  exportStatus,
  exportError,
  onTogglePlayUploaded,
  onRestartUploaded,
  onToggleLoopUploaded,
  onExportMp3,
  onChangeLiveChannel,
  onDisconnectLiveInput,
}) => {
  if (!liveInputActive && !uploadedRiff.fileName && !uploadedRiff.error && !tunerMuted) {
    return null;
  }

  const isSavedFeedback = !exportingMp3 && exportStatus === 'Saved MP3';

  return (
    <section
      aria-label="Audio input source"
      className="border-b border-zinc-800/80 bg-[#0b0d11]"
    >
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-6 py-2">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          {liveInputActive ? (
            <>
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-emerald-300">
                <Mic className="h-3.5 w-3.5 text-emerald-400" />
                <span className="max-w-[260px] truncate" title={liveInputLabel ?? 'PC Guitar Input'}>
                  {liveInputLabel || 'PC Audio Driver'}
                </span>
              </span>

              <div
                role="group"
                aria-label="Interface input channel"
                className="inline-flex items-center rounded-md border border-zinc-800 bg-zinc-900 p-0.5"
              >
                {(
                  [
                    ['ch1', 'Ch 1'],
                    ['ch2', 'Ch 2'],
                    ['sum', '1+2'],
                  ] as Array<[LiveInputChannel, string]>
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onChangeLiveChannel(val)}
                    aria-pressed={liveInputChannel === val}
                    className={`cursor-pointer rounded px-2 py-0.5 font-mono text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-emerald-400 ${
                      liveInputChannel === val
                        ? 'bg-zinc-800 text-emerald-300'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={onDisconnectLiveInput}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <X className="h-3 w-3" />
                Disconnect
              </button>
            </>
          ) : uploadedRiff.fileName ? (
            <>
              <span
                className="max-w-[180px] truncate font-mono text-xs text-zinc-200"
                title={uploadedRiff.fileName}
              >
                {uploadedRiff.fileName}
              </span>

              <button
                type="button"
                onClick={onTogglePlayUploaded}
                aria-label={uploadedRiff.playing ? 'Pause uploaded riff' : 'Play uploaded riff'}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800/80 px-2.5 py-1 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
              >
                {uploadedRiff.playing ? (
                  <>
                    <Pause className="h-3 w-3" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3" />
                    Play
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onRestartUploaded}
                title="Restart riff from beginning"
                aria-label="Restart uploaded riff"
                className="inline-flex cursor-pointer items-center rounded-md border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={onToggleLoopUploaded}
                aria-pressed={uploadedRiff.loop}
                title="Loop uploaded riff"
                className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                  uploadedRiff.loop
                    ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Repeat className="h-3 w-3" />
                Loop
              </button>

              <span className="font-mono text-xs text-zinc-400 tabular-nums">
                {formatTime(uploadedRiff.currentTimeSec)} / {formatTime(uploadedRiff.durationSec)}
              </span>

              <button
                type="button"
                onClick={onExportMp3}
                disabled={exportingMp3}
                title="Reamp this clean riff through the entire pedalboard, amp head, and cabinet room and export as a 320 kbps MP3"
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                  exportingMp3
                    ? 'cursor-wait border-amber-500/50 bg-amber-500/15 text-amber-200'
                    : isSavedFeedback
                      ? 'cursor-pointer border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                      : 'cursor-pointer border-emerald-500/55 bg-emerald-500/15 text-emerald-300 hover:border-emerald-400/80 hover:bg-emerald-500/25 hover:text-emerald-100'
                }`}
              >
                {exportingMp3 ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : isSavedFeedback ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>{exportStatus ?? 'Export MP3'}</span>
              </button>
            </>
          ) : null}

          {uploadedRiff.error && (
            <span className="font-mono text-xs text-rose-400">{uploadedRiff.error}</span>
          )}

          {exportError && (
            <span className="font-mono text-xs text-rose-400">{exportError}</span>
          )}
        </div>

        {tunerMuted && (
          <span className="font-mono text-[11px] font-medium text-rose-400">
            Tuner Muted
          </span>
        )}
      </div>
    </section>
  );
};
