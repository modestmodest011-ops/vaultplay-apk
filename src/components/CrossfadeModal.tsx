import React, {useEffect, useRef} from 'react';
import {AudioWaveform, X} from 'lucide-react';
import {CROSSFADE_PRESETS} from '../hooks/useAudioPlayer';

interface CrossfadeControlsProps {
  crossfadeSeconds: number;
  onChangeCrossfade: (seconds: number) => void;
  isCrossfading?: boolean;
}

export const CrossfadeControls: React.FC<CrossfadeControlsProps> = ({
  crossfadeSeconds,
  onChangeCrossfade,
  isCrossfading = false,
}) => {
  const lastNonZeroRef = useRef<number>(crossfadeSeconds > 0 ? crossfadeSeconds : 4);

  useEffect(() => {
    if (crossfadeSeconds > 0) {
      lastNonZeroRef.current = crossfadeSeconds;
    }
  }, [crossfadeSeconds]);

  const isEnabled = crossfadeSeconds > 0;
  const sliderPct = (Math.min(10, Math.max(0, crossfadeSeconds)) / 10) * 100;

  const handleToggle = () => {
    if (isEnabled) {
      onChangeCrossfade(0);
    } else {
      onChangeCrossfade(lastNonZeroRef.current || 4);
    }
  };

  return (
    <div className="space-y-4">
      {/* Enable / Disable Toggle Card */}
      <div className="flex items-center justify-between gap-4 rounded-full border border-[#10B981]/20 bg-[#040604]/80 px-5 py-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#F4F7F5]">Seamless Crossfade</p>
          <p className="mt-0.5 truncate text-xs text-[#9CA8A0]">
            {isEnabled
              ? isCrossfading
                ? `Blending tracks across ${crossfadeSeconds}s now`
                : `Fade out & fade in over ${crossfadeSeconds}s`
              : 'Standard track transition (Off)'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={isEnabled}
          onClick={handleToggle}
          className={`min-h-[40px] min-w-[72px] shrink-0 rounded-full px-3.5 text-xs font-semibold transition-colors ${
            isEnabled
              ? 'bg-[#00FF66] text-[#040604]'
              : 'border border-[#10B981]/25 bg-[#080D0A] text-[#9CA8A0] hover:text-[#F4F7F5]'
          }`}
        >
          {isEnabled ? `${crossfadeSeconds}s` : 'Off'}
        </button>
      </div>

      {/* Equal-Power Curve Visualization + Slider */}
      <div className="rounded-2xl border border-[#10B981]/20 bg-[#040604]/75 p-4 space-y-4">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#9CA8A0]">Overlap Duration</span>
          <span className="font-mono-tabular text-base font-bold text-[#00FF66]">
            {isEnabled ? `${crossfadeSeconds}s` : 'Off'}
          </span>
        </div>

        {/* Clean SVG Equal-Power Fade Curve Preview */}
        <div
          aria-hidden="true"
          className="relative h-14 w-full overflow-hidden rounded-2xl border border-[#10B981]/15 bg-[#080D0A]/90 px-3 py-2"
        >
          <svg
            viewBox="0 0 200 40"
            preserveAspectRatio="none"
            className="h-full w-full"
          >
            {isEnabled ? (
              <>
                <path
                  d="M 4 6 C 72 6, 128 34, 196 34"
                  fill="none"
                  stroke="var(--vp-secondary)"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeOpacity="0.85"
                />
                <path
                  d="M 4 34 C 72 34, 128 6, 196 6"
                  fill="none"
                  stroke="var(--vp-accent)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              </>
            ) : (
              <>
                <path
                  d="M 4 8 L 98 8 L 98 34"
                  fill="none"
                  stroke="var(--vp-secondary)"
                  strokeWidth="2"
                  strokeOpacity="0.45"
                />
                <path
                  d="M 102 34 L 102 8 L 196 8"
                  fill="none"
                  stroke="var(--vp-accent)"
                  strokeWidth="2"
                  strokeOpacity="0.45"
                />
              </>
            )}
          </svg>
          <div className="pointer-events-none absolute inset-x-3 bottom-1 flex items-center justify-between font-mono-tabular text-[10px] text-[#5F6E65]">
            <span>Outgoing Fade-Out</span>
            <span>Incoming Fade-In</span>
          </div>
        </div>

        <input
          type="range"
          min={0}
          max={10}
          step={1}
          value={Math.min(10, crossfadeSeconds)}
          onChange={(e) => onChangeCrossfade(Number(e.target.value))}
          aria-label="Crossfade duration in seconds"
          className="vault-range w-full"
          style={{
            background: `linear-gradient(to right, var(--vp-secondary) 0%, var(--vp-accent) ${sliderPct}%, rgba(var(--vp-secondary-rgb), 0.2) ${sliderPct}%, rgba(var(--vp-secondary-rgb), 0.2) 100%)`,
            height: '5px',
            borderRadius: '9999px',
          }}
        />

        {/* Preset Duration Chips (Off, 2s, 4s, 6s, 8s, 10s) */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
          {CROSSFADE_PRESETS.map((sec) => {
            const active = crossfadeSeconds === sec;
            return (
              <button
                key={sec}
                type="button"
                onClick={() => onChangeCrossfade(sec)}
                className={`min-h-[42px] rounded-full text-xs font-mono-tabular font-semibold transition-colors ${
                  active
                    ? 'bg-[#00FF66] text-[#040604]'
                    : 'border border-[#10B981]/25 bg-[#080D0A] text-[#9CA8A0] hover:border-[#00FF66]/45 hover:text-[#F4F7F5]'
                }`}
              >
                {sec === 0 ? 'Off' : `${sec}s`}
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-xs leading-relaxed text-[#9CA8A0]">
        Applies smoothly when a track naturally reaches its end and transitions to the next track.
        Saved offline on this device.
      </p>
    </div>
  );
};

interface CrossfadeModalProps {
  isOpen: boolean;
  crossfadeSeconds: number;
  isCrossfading?: boolean;
  onChangeCrossfade: (seconds: number) => void;
  onClose: () => void;
}

export const CrossfadeModal: React.FC<CrossfadeModalProps> = ({
  isOpen,
  crossfadeSeconds,
  isCrossfading = false,
  onChangeCrossfade,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/80 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[86vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-6 shadow-2xl pb-safe"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="crossfade-modal-title"
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#10B981]/15">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#10B981]/30 bg-[#040604] text-[#00FF66]">
              <AudioWaveform className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#00FF66]">Playback Transition</p>
              <h3 id="crossfade-modal-title" className="text-lg font-bold text-[#F4F7F5]">
                Crossfade
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close crossfade settings"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4">
          <CrossfadeControls
            crossfadeSeconds={crossfadeSeconds}
            isCrossfading={isCrossfading}
            onChangeCrossfade={onChangeCrossfade}
          />
        </div>
      </div>
    </div>
  );
};
