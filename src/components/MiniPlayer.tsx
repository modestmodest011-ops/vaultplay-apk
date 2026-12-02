import React, {useEffect, useRef, useState} from 'react';
import {Pause, Play, SkipForward} from 'lucide-react';
import type {TrackMeta} from '../types/music';
import {formatDuration} from '../utils/audioMetadata';
import {TrackArtwork} from './TrackArtwork';

interface MiniPlayerProps {
  track: TrackMeta | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  onTogglePlay: () => void;
  onPrev?: () => void;
  onNext: () => void;
  onExpand: () => void;
  onOpenQueue?: () => void;
  onDismiss?: () => void;
}

export const MiniPlayer: React.FC<MiniPlayerProps> = ({
  track,
  isPlaying,
  currentTime,
  duration,
  onTogglePlay,
  onPrev,
  onNext,
  onExpand,
  onOpenQueue,
  onDismiss,
}) => {
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isDismissing, setIsDismissing] = useState(false);

  const gestureRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    lockedAxis: 'none' | 'horizontal' | 'vertical';
  } | null>(null);
  const suppressClickRef = useRef(false);
  const dismissTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setDragOffsetX(0);
    setIsDragging(false);
    setIsDismissing(false);
    if (dismissTimerRef.current !== null) {
      window.clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  }, [track?.id]);

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
      }
    };
  }, []);

  if (!track) return null;

  const progressPct =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const startGesture = (clientX: number, clientY: number) => {
    if (isDismissing) return;
    gestureRef.current = {
      startX: clientX,
      startY: clientY,
      startTime: Date.now(),
      lockedAxis: 'none',
    };
    suppressClickRef.current = false;
  };

  const moveGesture = (clientX: number, clientY: number) => {
    const g = gestureRef.current;
    if (!g || isDismissing) return;

    const dx = clientX - g.startX;
    const dy = clientY - g.startY;

    if (g.lockedAxis === 'none') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.15) {
        g.lockedAxis = 'horizontal';
        setIsDragging(true);
        suppressClickRef.current = true;
      } else if (Math.abs(dy) > Math.abs(dx)) {
        g.lockedAxis = 'vertical';
        return;
      } else {
        return;
      }
    }

    if (g.lockedAxis === 'horizontal') {
      // Follow left swipe to dismiss, or right swipe with capped spring for Previous track
      const nextX =
        dx < 0 ? dx : onPrev ? Math.min(76, dx * 0.45) : Math.min(16, dx * 0.25);
      setDragOffsetX(nextX);
    }
  };

  const finishGesture = (clientX: number) => {
    const g = gestureRef.current;
    gestureRef.current = null;
    if (!g || isDismissing) {
      setIsDragging(false);
      return;
    }

    const dx = clientX - g.startX;
    const elapsed = Math.max(1, Date.now() - g.startTime);
    const velocity = dx / elapsed; // px per ms

    const shouldDismiss =
      onDismiss &&
      g.lockedAxis === 'horizontal' &&
      (dx <= -72 || (dx <= -36 && velocity <= -0.35));

    const shouldPrev =
      onPrev &&
      g.lockedAxis === 'horizontal' &&
      (dx >= 60 || (dx >= 32 && velocity >= 0.35));

    setIsDragging(false);

    if (shouldDismiss && onDismiss) {
      setIsDismissing(true);
      setDragOffsetX(-420);
      dismissTimerRef.current = window.setTimeout(() => {
        onDismiss();
      }, 190);
    } else if (shouldPrev && onPrev) {
      setDragOffsetX(0);
      onPrev();
    } else {
      setDragOffsetX(0);
    }
  };

  const opacity = isDismissing
    ? 0
    : dragOffsetX < 0
      ? Math.max(0.25, 1 - Math.abs(dragOffsetX) / 260)
      : 1;

  return (
    <div
      data-no-swipe="true"
      className="vp-fullscreen-in fixed bottom-[calc(4.85rem+env(safe-area-inset-bottom,0px))] left-0 right-0 z-30 px-4 pb-1 lg:bottom-0 lg:left-64 lg:px-6 lg:pb-4 pointer-events-none"
    >
      <div
        onTouchStart={(e) => {
          if (e.touches.length === 1) {
            startGesture(e.touches[0].clientX, e.touches[0].clientY);
          }
        }}
        onTouchMove={(e) => {
          if (e.touches.length === 1) {
            moveGesture(e.touches[0].clientX, e.touches[0].clientY);
          }
        }}
        onTouchEnd={(e) => {
          if (e.changedTouches.length > 0) {
            finishGesture(e.changedTouches[0].clientX);
          }
        }}
        onTouchCancel={() => {
          gestureRef.current = null;
          setIsDragging(false);
          setDragOffsetX(0);
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button === 0) {
            startGesture(e.clientX, e.clientY);
          }
        }}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' && gestureRef.current) {
            moveGesture(e.clientX, e.clientY);
          }
        }}
        onPointerUp={(e) => {
          if (e.pointerType === 'mouse' && gestureRef.current) {
            finishGesture(e.clientX);
          }
        }}
        onPointerCancel={() => {
          gestureRef.current = null;
          setIsDragging(false);
          setDragOffsetX(0);
        }}
        style={{
          transform: `translate3d(${dragOffsetX}px, 0, 0)`,
          opacity,
          transition: isDragging
            ? 'none'
            : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
        }}
        className="pointer-events-auto relative mx-auto w-full max-w-md lg:max-w-none overflow-hidden rounded-full border border-[#10B981]/35 bg-[#080D0A]/92 backdrop-blur-2xl vp-nav-shell touch-pan-y select-none will-change-transform"
      >
        {/* Inset capsule progress track */}
        <div
          className="mx-6 mt-0.5 h-[2px] overflow-hidden rounded-full"
          style={{backgroundColor: 'rgba(var(--vp-secondary-rgb), 0.18)'}}
        >
          <div
            className="h-full rounded-full transition-[width] duration-200 ease-linear"
            style={{
              width: `${progressPct}%`,
              backgroundColor: 'var(--vp-accent)',
              boxShadow: '0 0 8px rgba(var(--vp-accent-rgb), 0.5)',
            }}
          />
        </div>

        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 lg:px-4 lg:py-2">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (suppressClickRef.current) {
                  suppressClickRef.current = false;
                  return;
                }
                onExpand();
              }}
              className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-[#00FF66]"
              aria-label={`Expand audio player for ${track.title}`}
            >
              <TrackArtwork
                title={track.title}
                coverDataUrl={track.coverDataUrl}
                size="sm"
                circular={true}
                isPlaying={isPlaying}
                className="!h-9 !w-9"
              />
            </button>

            <button
              type="button"
              onClick={() => {
                if (suppressClickRef.current) {
                  suppressClickRef.current = false;
                  return;
                }
                if (onOpenQueue) {
                  onOpenQueue();
                } else {
                  onExpand();
                }
              }}
              className="min-w-0 flex-1 pr-1 text-left focus-visible:outline-2 focus-visible:outline-[#00FF66] rounded-full py-0.5"
              aria-label={`Open queue for ${track.title}`}
            >
              <p className="truncate text-[13px] font-semibold leading-snug text-[#F4F7F5]">
                {track.title}
              </p>
              <p className="mt-0.5 truncate text-[11px] leading-snug text-[#9CA8A0]">
                <span>{track.artist}</span>
                <span aria-hidden="true"> · </span>
                <span className="font-mono-tabular">
                  {formatDuration(currentTime)} / {formatDuration(duration || track.duration)}
                </span>
              </p>
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (suppressClickRef.current) {
                  suppressClickRef.current = false;
                  return;
                }
                onTogglePlay();
              }}
              aria-label={isPlaying ? 'Pause track' : 'Play track'}
              className="flex h-9 w-9 items-center justify-center rounded-full vp-play-btn-sm transition-transform active:scale-95 hover:opacity-90"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4 fill-current ml-0.5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                if (suppressClickRef.current) {
                  suppressClickRef.current = false;
                  return;
                }
                onNext();
              }}
              aria-label="Next track"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#F4F7F5] transition-colors hover:bg-[#10B981]/15 hover:text-[#00FF66]"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
