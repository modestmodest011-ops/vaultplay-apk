import React, {useEffect, useRef, useState} from 'react';
import {
  AlertCircle,
  Download,
  Pause,
  Play,
  RefreshCw,
  Save,
  Scissors,
  X,
} from 'lucide-react';
import type {TrackMeta} from '../types/music';
import {formatDuration} from '../utils/audioMetadata';
import {getTrackBlob} from '../utils/storage';
import {
  createOfflineAudioContext,
  cutOutSegmentAndJoin,
  decodeTrackAudioBuffer,
  encodeAudioBufferToWav,
  extractWaveformPeaks,
  sanitizeDownloadName,
  triggerBlobDownload,
  trimAudioBuffer,
} from '../utils/webAudioEdit';

type EditMode = 'trim' | 'cut-middle';

interface AudioEditorModalProps {
  track: TrackMeta | null;
  onClose: () => void;
  onSaveAsNew: (sourceTrack: TrackMeta, wavBlob: Blob, newDuration: number) => Promise<void>;
  onReplaceOriginal: (trackId: string, wavBlob: Blob, newDuration: number) => Promise<void>;
  onToast: (msg: string) => void;
}

export const AudioEditorModal: React.FC<AudioEditorModalProps> = ({
  track,
  onClose,
  onSaveAsNew,
  onReplaceOriginal,
  onToast,
}) => {
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [decodeError, setDecodeError] = useState<string | null>(null);

  const [mode, setMode] = useState<EditMode>('trim');
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(0);
  const [isPreviewing, setIsPreviewing] = useState(false);

  const previewCtxRef = useRef<AudioContext | null>(null);
  const previewSourceRef = useRef<AudioBufferSourceNode | null>(null);

  const stopPreview = () => {
    if (previewSourceRef.current) {
      try {
        previewSourceRef.current.stop();
        previewSourceRef.current.disconnect();
      } catch {
        // Ignore already stopped
      }
      previewSourceRef.current = null;
    }
    if (previewCtxRef.current) {
      previewCtxRef.current.close().catch(() => {});
      previewCtxRef.current = null;
    }
    setIsPreviewing(false);
  };

  useEffect(() => {
    if (!track) {
      stopPreview();
      setBuffer(null);
      setPeaks([]);
      setDecodeError(null);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setDecodeError(null);
    setBuffer(null);
    setMode('trim');

    getTrackBlob(track.id)
      .then(async (blob) => {
        if (cancelled) return;
        if (!blob) {
          throw new Error('Audio blob is missing from IndexedDB.');
        }
        const decoded = await decodeTrackAudioBuffer(blob);
        if (cancelled) return;
        setBuffer(decoded);
        setPeaks(extractWaveformPeaks(decoded, 96));
        setStartSec(0);
        setEndSec(decoded.duration);
      })
      .catch(() => {
        if (!cancelled) {
          setDecodeError(
            `Web Audio API could not decode this ${track.format} container for sample-level editing. Convert the file to MP3, M4A, or WAV to trim or cut segments offline.`,
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
      stopPreview();
    };
  }, [track]);

  useEffect(() => {
    if (!track) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopPreview();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [track, onClose]);

  if (!track) return null;

  const totalDur = buffer?.duration ?? 0;
  const safeStart = Math.max(0, Math.min(startSec, Math.max(0, totalDur - 0.2)));
  const safeEnd = Math.min(totalDur, Math.max(safeStart + 0.2, endSec));
  const selectionLen = Math.max(0, safeEnd - safeStart);
  const editedDuration =
    mode === 'trim' ? selectionLen : Math.max(0, totalDur - selectionLen);

  const buildEditedBuffer = (ctx: BaseAudioContext): AudioBuffer => {
    if (!buffer) {
      throw new Error('Audio not loaded yet.');
    }
    return mode === 'trim'
      ? trimAudioBuffer(ctx, buffer, safeStart, safeEnd)
      : cutOutSegmentAndJoin(ctx, buffer, safeStart, safeEnd);
  };

  const handleTogglePreview = async () => {
    if (!buffer) return;
    if (isPreviewing) {
      stopPreview();
      return;
    }
    try {
      const ctx = createOfflineAudioContext();
      previewCtxRef.current = ctx;
      const edited = buildEditedBuffer(ctx);
      const src = ctx.createBufferSource();
      src.buffer = edited;
      src.connect(ctx.destination);
      src.onended = () => setIsPreviewing(false);
      src.start(0);
      previewSourceRef.current = src;
      setIsPreviewing(true);
    } catch (err) {
      stopPreview();
      onToast(err instanceof Error ? err.message : 'Unable to preview edited audio.');
    }
  };

  const renderWavResult = (): {wavBlob: Blob; duration: number} => {
    const ctx = createOfflineAudioContext();
    try {
      const edited = buildEditedBuffer(ctx);
      const wavBlob = encodeAudioBufferToWav(edited);
      return {wavBlob, duration: edited.duration};
    } finally {
      ctx.close().catch(() => {});
    }
  };

  const handleSaveNew = async () => {
    if (!buffer || isSaving) return;
    stopPreview();
    setIsSaving(true);
    try {
      const {wavBlob, duration} = renderWavResult();
      await onSaveAsNew(track, wavBlob, duration);
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save edited audio.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleReplace = async () => {
    if (!buffer || isSaving) return;
    stopPreview();
    setIsSaving(true);
    try {
      const {wavBlob, duration} = renderWavResult();
      await onReplaceOriginal(track.id, wavBlob, duration);
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not replace audio track.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownload = () => {
    if (!buffer) return;
    stopPreview();
    try {
      const {wavBlob} = renderWavResult();
      const suffix = mode === 'trim' ? 'trimmed' : 'edited';
      const filename = sanitizeDownloadName(track.title, suffix, 'wav');
      triggerBlobDownload(wavBlob, filename);
      onToast(`Exported "${filename}"`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not export edited audio.');
    }
  };

  const startPct = totalDur > 0 ? (safeStart / totalDur) * 100 : 0;
  const endPct = totalDur > 0 ? (safeEnd / totalDur) * 100 : 100;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/85 backdrop-blur-md p-0 sm:p-4"
      onClick={() => {
        stopPreview();
        onClose();
      }}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-6 shadow-2xl pb-safe"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="audio-editor-title"
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#00FF66]/40 bg-[#040604] text-[#00FF66]">
              <Scissors className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#00FF66]">Offline Web Audio Cutter</p>
              <h2 id="audio-editor-title" className="truncate text-lg font-bold text-[#F4F7F5]">
                Audio Editor
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopPreview();
              onClose();
            }}
            aria-label="Close audio editor"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-2 truncate text-sm font-medium text-[#9CA8A0]">{track.title}</p>

        {isLoading ? (
          <div className="mt-5 rounded-2xl border border-[#10B981]/20 bg-[#040604]/80 p-10 text-center">
            <p className="text-sm text-[#9CA8A0]">Decoding offline waveform samples...</p>
          </div>
        ) : decodeError ? (
          <div className="mt-5 rounded-2xl border border-[#00FF66]/35 bg-[#040604]/80 p-5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#00FF66]">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
              <span>Codec Notice</span>
            </div>
            <p className="text-xs leading-relaxed text-[#9CA8A0]">{decodeError}</p>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {/* Mode Switcher */}
            <div
              role="tablist"
              aria-label="Audio edit operation"
              className="grid grid-cols-2 gap-1.5 rounded-full border border-[#10B981]/20 bg-[#040604] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'trim'}
                onClick={() => {
                  stopPreview();
                  setMode('trim');
                }}
                className={`min-h-[40px] rounded-full px-3 text-xs font-semibold transition-colors ${
                  mode === 'trim'
                    ? 'bg-[#00FF66] text-[#040604]'
                    : 'text-[#9CA8A0] hover:text-[#F4F7F5]'
                }`}
              >
                Trim (Keep Selection)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'cut-middle'}
                onClick={() => {
                  stopPreview();
                  setMode('cut-middle');
                  // Default a sensible middle range if full track was selected
                  if (startSec <= 0.1 && endSec >= totalDur - 0.1 && totalDur > 4) {
                    setStartSec(totalDur * 0.3);
                    setEndSec(totalDur * 0.6);
                  }
                }}
                className={`min-h-[40px] rounded-full px-3 text-xs font-semibold transition-colors ${
                  mode === 'cut-middle'
                    ? 'bg-[#00FF66] text-[#040604]'
                    : 'text-[#9CA8A0] hover:text-[#F4F7F5]'
                }`}
              >
                Cut Segment &amp; Join
              </button>
            </div>

            {/* Decoded Waveform Visualization */}
            <div className="rounded-2xl border border-[#10B981]/25 bg-[#040604] p-4 space-y-3">
              <div className="flex h-20 items-center justify-between gap-[2px]">
                {peaks.map((pk, idx) => {
                  const pct = (idx / Math.max(1, peaks.length)) * 100;
                  const insideRange = pct >= startPct && pct <= endPct;
                  const isKept = mode === 'trim' ? insideRange : !insideRange;
                  return (
                    <span
                      key={idx}
                      className="flex-1 rounded-full transition-colors"
                      style={{
                        height: `${Math.round(pk * 100)}%`,
                        backgroundColor: isKept
                          ? 'var(--vp-accent)'
                          : 'rgba(var(--vp-secondary-rgb), 0.16)',
                      }}
                    />
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-2 text-center font-mono-tabular text-xs border-t border-[#10B981]/15 pt-2.5">
                <div>
                  <span className="block text-[10px] text-[#9CA8A0]">Original</span>
                  <span className="font-semibold text-[#F4F7F5]">{formatDuration(totalDur)}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-[#9CA8A0]">
                    {mode === 'trim' ? 'Kept Range' : 'Removed Cut'}
                  </span>
                  <span className="font-semibold text-[#10B981]">
                    {formatDuration(selectionLen)}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] text-[#9CA8A0]">Result</span>
                  <span className="font-bold text-[#00FF66]">{formatDuration(editedDuration)}</span>
                </div>
              </div>
            </div>

            {/* Start & End Range Sliders */}
            <div className="space-y-3 rounded-2xl border border-[#10B981]/20 bg-[#040604]/80 p-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#9CA8A0]">
                    {mode === 'trim' ? 'Start Point' : 'Cut Start'}
                  </span>
                  <span className="font-mono-tabular font-semibold text-[#00FF66]">
                    {safeStart.toFixed(1)}s ({formatDuration(safeStart)})
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.2, safeEnd - 0.2)}
                  step={0.1}
                  value={safeStart}
                  onChange={(e) => {
                    stopPreview();
                    setStartSec(Number(e.target.value));
                  }}
                  aria-label="Selection start seconds"
                  className="vault-range w-full"
                  style={{
                    background: `linear-gradient(to right, var(--vp-accent) 0%, var(--vp-accent) ${startPct}%, rgba(var(--vp-secondary-rgb), 0.2) ${startPct}%, rgba(var(--vp-secondary-rgb), 0.2) 100%)`,
                    height: '4px',
                    borderRadius: '9999px',
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#9CA8A0]">
                    {mode === 'trim' ? 'End Point' : 'Cut End'}
                  </span>
                  <span className="font-mono-tabular font-semibold text-[#00FF66]">
                    {safeEnd.toFixed(1)}s ({formatDuration(safeEnd)})
                  </span>
                </div>
                <input
                  type="range"
                  min={Math.min(totalDur, safeStart + 0.2)}
                  max={Math.max(0.2, totalDur)}
                  step={0.1}
                  value={safeEnd}
                  onChange={(e) => {
                    stopPreview();
                    setEndSec(Number(e.target.value));
                  }}
                  aria-label="Selection end seconds"
                  className="vault-range w-full"
                  style={{
                    background: `linear-gradient(to right, var(--vp-accent) 0%, var(--vp-accent) ${endPct}%, rgba(var(--vp-secondary-rgb), 0.2) ${endPct}%, rgba(var(--vp-secondary-rgb), 0.2) 100%)`,
                    height: '4px',
                    borderRadius: '9999px',
                  }}
                />
              </div>
            </div>

            {/* Preview Edited Output */}
            <button
              type="button"
              onClick={() => void handleTogglePreview()}
              disabled={editedDuration < 0.15}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full border border-[#00FF66]/45 bg-[#040604] px-4 text-sm font-semibold text-[#00FF66] hover:bg-[#00FF66]/10 disabled:opacity-40"
            >
              {isPreviewing ? (
                <>
                  <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Stop Preview</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Preview Edited Result ({formatDuration(editedDuration)})</span>
                </>
              )}
            </button>

            {/* Save / Replace / Export Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={isSaving || editedDuration < 0.15}
                onClick={() => void handleSaveNew()}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[#00FF66] px-3 text-xs font-semibold text-[#040604] hover:opacity-90 disabled:opacity-40"
              >
                <Save className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{isSaving ? 'Saving...' : 'Save as New'}</span>
              </button>

              <button
                type="button"
                disabled={isSaving || editedDuration < 0.15}
                onClick={() => void handleReplace()}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[#10B981]/35 bg-[#040604] px-3 text-xs font-semibold text-[#F4F7F5] hover:border-[#00FF66] hover:text-[#00FF66] disabled:opacity-40"
              >
                <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Replace Track</span>
              </button>

              <button
                type="button"
                disabled={isSaving || editedDuration < 0.15}
                onClick={handleDownload}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[#10B981]/35 bg-[#040604] px-3 text-xs font-semibold text-[#10B981] hover:border-[#00FF66] hover:text-[#00FF66] disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Export WAV</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
