import React, {useEffect, useRef, useState} from 'react';
import {AlertCircle, BellRing, Download, Pause, Play, X} from 'lucide-react';
import type {TrackMeta} from '../types/music';
import {formatDuration} from '../utils/audioMetadata';
import {getTrackBlob} from '../utils/storage';
import {
  createOfflineAudioContext,
  decodeTrackAudioBuffer,
  encodeAudioBufferToWav,
  extractWaveformPeaks,
  sanitizeDownloadName,
  triggerBlobDownload,
  trimAudioBuffer,
} from '../utils/webAudioEdit';

interface RingtoneModalProps {
  track: TrackMeta | null;
  onClose: () => void;
  onExported: (message: string) => void;
}

const DURATION_PRESETS = [10, 15, 20, 30];

export const RingtoneModal: React.FC<RingtoneModalProps> = ({
  track,
  onClose,
  onExported,
}) => {
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [decodeError, setDecodeError] = useState<string | null>(null);

  const [startSec, setStartSec] = useState(0);
  const [clipDuration, setClipDuration] = useState(30);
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
    setStartSec(0);

    getTrackBlob(track.id)
      .then(async (blob) => {
        if (cancelled) return;
        if (!blob) {
          throw new Error('Audio data not found in offline IndexedDB storage.');
        }
        const decoded = await decodeTrackAudioBuffer(blob);
        if (cancelled) return;
        setBuffer(decoded);
        setPeaks(extractWaveformPeaks(decoded, 72));
        setClipDuration(Math.min(30, Math.max(5, Math.floor(decoded.duration))));
      })
      .catch(() => {
        if (!cancelled) {
          setDecodeError(
            `Web Audio could not decode this ${track.format} file into a ringtone clip. Convert it to MP3, M4A, or WAV for offline ringtone trimming.`,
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

  const totalDur = buffer?.duration ?? track.duration ?? 0;
  const maxClip = Math.min(30, Math.max(1, totalDur));
  const safeClip = Math.min(clipDuration, maxClip);
  const maxStart = Math.max(0, totalDur - safeClip);
  const safeStart = Math.min(startSec, maxStart);
  const safeEnd = Math.min(totalDur, safeStart + safeClip);

  const handleTogglePreview = async () => {
    if (!buffer) return;
    if (isPreviewing) {
      stopPreview();
      return;
    }

    try {
      const ctx = createOfflineAudioContext();
      previewCtxRef.current = ctx;
      const clipped = trimAudioBuffer(ctx, buffer, safeStart, safeEnd);
      const src = ctx.createBufferSource();
      src.buffer = clipped;
      src.loop = true;
      src.connect(ctx.destination);
      src.onended = () => setIsPreviewing(false);
      src.start(0);
      previewSourceRef.current = src;
      setIsPreviewing(true);
    } catch {
      stopPreview();
    }
  };

  const handleExportRingtone = () => {
    if (!buffer) return;
    stopPreview();
    const ctx = createOfflineAudioContext();
    try {
      const clipped = trimAudioBuffer(ctx, buffer, safeStart, safeEnd);
      const wavBlob = encodeAudioBufferToWav(clipped);
      const fileName = sanitizeDownloadName(track.title, 'ringtone', 'wav');
      triggerBlobDownload(wavBlob, fileName);
      onExported(`Downloaded ringtone clip "${fileName}"`);
    } finally {
      ctx.close().catch(() => {});
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/85 backdrop-blur-md p-0 sm:p-4"
      onClick={() => {
        stopPreview();
        onClose();
      }}
    >
      <div
        className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-6 shadow-2xl pb-safe"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ringtone-modal-title"
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#00FF66]/40 bg-[#040604] text-[#00FF66]">
              <BellRing className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#00FF66]">Offline Ringtone Cutter</p>
              <h2 id="ringtone-modal-title" className="text-lg font-bold text-[#F4F7F5]">
                Set as Ringtone
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopPreview();
              onClose();
            }}
            aria-label="Close ringtone helper"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-3 truncate text-sm font-medium text-[#F4F7F5]">{track.title}</p>

        {isLoading ? (
          <div className="mt-5 rounded-2xl border border-[#10B981]/20 bg-[#040604]/80 p-8 text-center">
            <p className="text-sm text-[#9CA8A0]">Decoding audio waveform offline...</p>
          </div>
        ) : decodeError ? (
          <div className="mt-5 rounded-2xl border border-[#00FF66]/35 bg-[#040604]/80 p-5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#00FF66]">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
              <span>Decoder Notice</span>
            </div>
            <p className="text-xs leading-relaxed text-[#9CA8A0]">{decodeError}</p>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {/* Ringtone Window Waveform Preview */}
            <div className="rounded-2xl border border-[#10B981]/20 bg-[#040604] p-3.5">
              <div className="flex h-14 items-center justify-between gap-[2px]">
                {peaks.map((pk, idx) => {
                  const pct = (idx / Math.max(1, peaks.length)) * 100;
                  const startPct = totalDur > 0 ? (safeStart / totalDur) * 100 : 0;
                  const endPct = totalDur > 0 ? (safeEnd / totalDur) * 100 : 100;
                  const selected = pct >= startPct && pct <= endPct;
                  return (
                    <span
                      key={idx}
                      className="flex-1 rounded-full transition-colors"
                      style={{
                        height: `${Math.round(pk * 100)}%`,
                        backgroundColor: selected
                          ? 'var(--vp-accent)'
                          : 'rgba(var(--vp-secondary-rgb), 0.2)',
                      }}
                    />
                  );
                })}
              </div>
              <div className="mt-2 flex items-center justify-between text-xs font-mono-tabular">
                <span className="text-[#00FF66]">Start: {formatDuration(safeStart)}</span>
                <span className="text-[#9CA8A0]">Clip: {Math.round(safeEnd - safeStart)}s</span>
                <span className="text-[#00FF66]">End: {formatDuration(safeEnd)}</span>
              </div>
            </div>

            {/* Start Time Slider */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#9CA8A0]">Start Position</span>
                <span className="font-mono-tabular text-[#00FF66]">
                  {formatDuration(safeStart)} / {formatDuration(totalDur)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(0.1, maxStart)}
                step={0.5}
                value={safeStart}
                onChange={(e) => {
                  stopPreview();
                  setStartSec(Number(e.target.value));
                }}
                aria-label="Ringtone start time"
                className="vault-range w-full"
                style={{
                  background: `linear-gradient(to right, var(--vp-accent) 0%, var(--vp-accent) ${maxStart > 0 ? (safeStart / maxStart) * 100 : 0}%, rgba(var(--vp-secondary-rgb), 0.2) ${maxStart > 0 ? (safeStart / maxStart) * 100 : 0}%, rgba(var(--vp-secondary-rgb), 0.2) 100%)`,
                  height: '4px',
                  borderRadius: '9999px',
                }}
              />
            </div>

            {/* Clip Length Presets */}
            <div className="space-y-2">
              <span className="block text-xs text-[#9CA8A0]">Ringtone Duration (max 30s)</span>
              <div className="grid grid-cols-4 gap-2">
                {DURATION_PRESETS.map((sec) => {
                  const disabled = totalDur > 0 && sec > Math.ceil(totalDur) && sec !== 10;
                  const active = Math.abs(safeClip - Math.min(sec, maxClip)) < 0.6;
                  return (
                    <button
                      key={sec}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        stopPreview();
                        setClipDuration(Math.min(sec, maxClip));
                      }}
                      className={`min-h-[38px] rounded-full font-mono-tabular text-xs font-semibold transition-colors disabled:opacity-35 ${
                        active
                          ? 'bg-[#00FF66] text-[#040604]'
                          : 'border border-[#10B981]/25 bg-[#040604] text-[#9CA8A0] hover:text-[#F4F7F5]'
                      }`}
                    >
                      {sec}s
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Preview & Download Buttons */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleTogglePreview()}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full border border-[#10B981]/35 bg-[#040604] px-4 text-xs sm:text-sm font-semibold text-[#F4F7F5] hover:border-[#00FF66] hover:text-[#00FF66]"
              >
                {isPreviewing ? (
                  <>
                    <Pause className="h-4 w-4 fill-current text-[#00FF66]" aria-hidden="true" />
                    <span>Stop Loop</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-current text-[#00FF66]" aria-hidden="true" />
                    <span>Preview Clip</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleExportRingtone}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full bg-[#00FF66] px-4 text-xs sm:text-sm font-semibold text-[#040604] hover:opacity-90"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Save Ringtone</span>
              </button>
            </div>

            {/* Clear Device Steps */}
            <div className="rounded-2xl border border-[#10B981]/20 bg-[#040604]/80 p-3.5 text-xs leading-relaxed text-[#9CA8A0] space-y-1.5">
              <p className="font-semibold text-[#F4F7F5]">How to apply on your device:</p>
              <p>
                Browsers export the ringtone file offline because OS security blocks direct
                system ringtone writes.
              </p>
              <p>
                <strong className="text-[#10B981]">Android:</strong> Settings &rarr; Sound &amp;
                vibration &rarr; Phone ringtone &rarr; My Sounds (+) &rarr; pick downloaded WAV.
              </p>
              <p>
                <strong className="text-[#10B981]">iPhone:</strong> Share/open the downloaded WAV
                in GarageBand &rarr; Share &rarr; Ringtone.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
