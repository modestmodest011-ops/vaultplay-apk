import React, {useEffect, useRef, useState} from 'react';
import {AlertCircle, Pause, Play, Sparkles, X} from 'lucide-react';
import type {TrackMeta} from '../types/music';
import {formatDuration, inferMimeFromFormat} from '../utils/audioMetadata';
import {getTrackBlob} from '../utils/storage';
import {TrackArtwork} from './TrackArtwork';

interface PreviewPlayBarProps {
  track: TrackMeta | null;
  onClose: () => void;
}

const PREVIEW_CAP_SECONDS = 30;

export const PreviewPlayBar: React.FC<PreviewPlayBarProps> = ({track, onClose}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = 0.85;
    audioRef.current = audio;

    const onTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onEnded = () => setIsPlaying(false);
    const onPause = () => setIsPlaying(false);
    const onPlay = () => setIsPlaying(true);
    const onError = () => {
      setIsPlaying(false);
      setErrorMsg('Browser cannot preview this audio codec.');
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('error', onError);

    return () => {
      audio.pause();
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('error', onError);
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!track) {
      audio.pause();
      audio.src = '';
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      setErrorMsg(null);
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
      }
      return;
    }

    let cancelled = false;
    setErrorMsg(null);
    setCurrentTime(0);
    setDuration(track.duration || 0);

    getTrackBlob(track.id)
      .then(async (rawBlob) => {
        if (cancelled) return;
        if (!rawBlob) {
          setErrorMsg('Offline audio file not found in IndexedDB.');
          return;
        }
        let playable = rawBlob;
        if (!rawBlob.type || rawBlob.type === 'application/octet-stream') {
          const inferred = inferMimeFromFormat(track.format, track.fileName);
          if (inferred) {
            playable = new Blob([rawBlob], {type: inferred});
          }
        }
        if (urlRef.current) {
          URL.revokeObjectURL(urlRef.current);
        }
        const url = URL.createObjectURL(playable);
        urlRef.current = url;
        audio.src = url;
        audio.load();
        try {
          await audio.play();
        } catch {
          if (!cancelled) setIsPlaying(false);
        }
      })
      .catch(() => {
        if (!cancelled) setErrorMsg('Unable to load preview audio.');
      });

    return () => {
      cancelled = true;
    };
  }, [track]);

  if (!track) return null;

  const totalDur = duration || track.duration || PREVIEW_CAP_SECONDS;
  const pct = totalDur > 0 ? Math.min(100, Math.max(0, (currentTime / totalDur) * 100)) : 0;

  const handleTogglePlay = async () => {
    const audio = audioRef.current;
    if (!audio || errorMsg) return;
    if (audio.paused) {
      try {
        await audio.play();
      } catch {
        setErrorMsg('Unable to play preview in this browser.');
      }
    } else {
      audio.pause();
    }
  };

  const handleJumpMidpoint = () => {
    const audio = audioRef.current;
    if (!audio || totalDur <= 0) return;
    const mid = Math.max(0, totalDur * 0.35);
    audio.currentTime = mid;
    setCurrentTime(mid);
  };

  return (
    <div
      role="region"
      aria-label="Isolated track preview player"
      className="fixed top-[calc(env(safe-area-inset-top,0px)+0.75rem)] left-1/2 z-40 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 lg:left-[calc(50%+8rem)] rounded-full border border-[#00FF66]/45 bg-[#080D0A]/96 px-4 py-2.5 shadow-2xl shadow-black/80 backdrop-blur-2xl"
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <TrackArtwork
            title={track.title}
            coverDataUrl={track.coverDataUrl}
            size="sm"
            circular={true}
            isPlaying={isPlaying}
          />
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#00FF66]">
              Preview · Main Player Preserved
            </p>
            <p className="truncate text-xs font-bold text-[#F4F7F5]">{track.title}</p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!errorMsg && totalDur > 20 && (
            <button
              type="button"
              onClick={handleJumpMidpoint}
              title="Jump to chorus / midpoint"
              className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-[#10B981]/30 bg-[#040604] px-2.5 text-[11px] font-medium text-[#10B981] hover:border-[#00FF66] hover:text-[#00FF66]"
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              <span>Hook</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleTogglePlay()}
            disabled={Boolean(errorMsg)}
            aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#00FF66] text-[#040604] disabled:opacity-40"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4 fill-current ml-0.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {errorMsg ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-[#9CA8A0]">
          <AlertCircle className="h-3.5 w-3.5 text-[#00FF66] shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </p>
      ) : (
        <div className="mt-2.5 flex items-center gap-2.5">
          <span className="font-mono-tabular text-[11px] text-[#00FF66]">
            {formatDuration(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={totalDur || 30}
            step={0.5}
            value={Math.min(currentTime, totalDur || 30)}
            onChange={(e) => {
              const next = Number(e.target.value);
              if (audioRef.current) {
                audioRef.current.currentTime = next;
              }
              setCurrentTime(next);
            }}
            aria-label="Preview scrub position"
            className="vault-range flex-1"
            style={{
              background: `linear-gradient(to right, var(--vp-accent) 0%, var(--vp-accent) ${pct}%, rgba(var(--vp-secondary-rgb), 0.22) ${pct}%, rgba(var(--vp-secondary-rgb), 0.22) 100%)`,
              height: '4px',
              borderRadius: '9999px',
            }}
          />
          <span className="font-mono-tabular text-[11px] text-[#9CA8A0]">
            {formatDuration(totalDur)}
          </span>
        </div>
      )}
    </div>
  );
};
