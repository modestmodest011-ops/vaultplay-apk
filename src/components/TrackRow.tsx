import React, {useEffect, useRef, useState} from 'react';
import {
  AudioWaveform,
  BellRing,
  Check,
  CheckCircle2,
  Headphones,
  Heart,
  ListOrdered,
  ListPlus,
  MoreHorizontal,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  PlusCircle,
  Repeat,
  Scissors,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import type {TrackMenuToolAction, TrackMeta} from '../types/music';
import {formatDuration, formatListeningTime} from '../utils/audioMetadata';
import {TrackArtwork} from './TrackArtwork';

interface TrackRowProps {
  track: TrackMeta;
  isCurrent: boolean;
  isPlaying: boolean;
  onPlay: () => void;
  onQueueNext: () => void;
  onAddToPlaylist: () => void;
  onTrackAction?: (action: TrackMenuToolAction, track: TrackMeta) => void;
  onToggleFavorite?: () => void;
  onRemove?: () => void;
  removeLabel?: string;
  showListenStats?: boolean;
  crossfadeSeconds?: number;
  variant?: 'default' | 'smart-list';
  showPlayCountBadge?: boolean;
  playCountOverride?: number;
  subtitleExtra?: string;
  queueNextLabel?: string;
  onQueueCurrentPlay?: () => void;
  selectionMode?: boolean;
  isSelected?: boolean;
  onLongPressMark?: () => void;
  onToggleSelect?: () => void;
  onSetRepeatCount?: (count: number) => void;
}

const REPEAT_COUNT_OPTIONS = [1, 2, 3, 5];

export const TrackRow: React.FC<TrackRowProps> = ({
  track,
  isCurrent,
  isPlaying,
  onPlay,
  onQueueNext,
  onAddToPlaylist,
  onTrackAction,
  onToggleFavorite,
  onRemove,
  removeLabel = 'Remove from playlist',
  showListenStats = false,
  crossfadeSeconds = 0,
  variant = 'default',
  showPlayCountBadge = false,
  playCountOverride,
  subtitleExtra,
  queueNextLabel = 'Play Next in Queue',
  onQueueCurrentPlay,
  selectionMode = false,
  isSelected = false,
  onLongPressMark,
  onToggleSelect,
  onSetRepeatCount,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [customRepeat, setCustomRepeat] = useState(String(Math.max(1, track.repeatCount ?? 1)));
  const holdTimeoutRef = useRef<number | null>(null);
  const holdOriginRef = useRef<{x: number; y: number} | null>(null);
  const suppressNextClickRef = useRef(false);

  const displayedPlayCount = playCountOverride ?? track.playCount;
  const currentRepeatCount = Math.max(1, track.repeatCount ?? 1);

  useEffect(() => {
    setCustomRepeat(String(Math.max(1, track.repeatCount ?? 1)));
  }, [track.repeatCount]);

  useEffect(() => {
    return () => {
      if (holdTimeoutRef.current !== null) {
        window.clearTimeout(holdTimeoutRef.current);
      }
    };
  }, []);

  const clearHoldTimer = () => {
    if (holdTimeoutRef.current !== null) {
      window.clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    holdOriginRef.current = null;
  };

  const handleRowPointerDown = (e: React.PointerEvent) => {
    if (!onLongPressMark) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    clearHoldTimer();
    holdOriginRef.current = {x: e.clientX, y: e.clientY};
    suppressNextClickRef.current = false;
    holdTimeoutRef.current = window.setTimeout(() => {
      holdTimeoutRef.current = null;
      holdOriginRef.current = null;
      suppressNextClickRef.current = true;
      onLongPressMark();
    }, 450);
  };

  const handleRowPointerMove = (e: React.PointerEvent) => {
    const origin = holdOriginRef.current;
    if (!origin) return;
    const dx = Math.abs(e.clientX - origin.x);
    const dy = Math.abs(e.clientY - origin.y);
    if (dx > 10 || dy > 10) {
      clearHoldTimer();
    }
  };

  const handlePrimaryClick = () => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (selectionMode && onToggleSelect) {
      onToggleSelect();
    } else {
      onPlay();
    }
  };

  const fireToolAction = (action: TrackMenuToolAction) => {
    setMenuOpen(false);
    onTrackAction?.(action, track);
  };

  const isSmartList = variant === 'smart-list';

  return (
    <div
      className={`vp-track-row group relative flex min-h-[64px] w-full min-w-0 max-w-full items-center justify-between gap-2.5 sm:gap-3 overflow-hidden rounded-full border px-3.5 sm:px-4 py-2 transition-[transform,background-color,border-color] duration-200 active:scale-[0.985] ${
        isSelected
          ? 'border-[#00FF66] bg-[#00FF66]/14'
          : isCurrent
            ? 'border-[#00FF66]/45 bg-[#080D0A]/95'
            : 'border-[#10B981]/12 bg-[#080D0A]/65 hover:border-[#10B981]/30 hover:bg-[#080D0A]/90'
      }`}
      style={
        isSelected ? {boxShadow: '0 0 16px rgba(var(--vp-accent-rgb), 0.2)'} : undefined
      }
    >
      <button
        type="button"
        onPointerDown={handleRowPointerDown}
        onPointerMove={handleRowPointerMove}
        onPointerUp={clearHoldTimer}
        onPointerCancel={clearHoldTimer}
        onPointerLeave={clearHoldTimer}
        onContextMenu={(e) => {
          if (onLongPressMark) {
            e.preventDefault();
          }
        }}
        onClick={handlePrimaryClick}
        aria-pressed={selectionMode ? isSelected : undefined}
        className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-[#00FF66] rounded-full select-none"
      >
        {selectionMode ? (
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-colors ${
              isSelected
                ? 'border-[#00FF66] bg-[#00FF66] text-[#040604]'
                : 'border-[#10B981]/35 bg-[#040604] text-[#5F6E65]'
            }`}
          >
            {isSelected && <Check className="h-5 w-5 stroke-[2.6]" aria-hidden="true" />}
          </div>
        ) : isSmartList ? (
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-colors ${
              isCurrent
                ? 'border-[#00FF66]/55 bg-[#00FF66]/15 text-[#00FF66]'
                : 'border-[#10B981]/25 bg-[#040604] text-[#10B981] group-hover:border-[#00FF66]/45 group-hover:text-[#00FF66]'
            }`}
          >
            {isCurrent && isPlaying ? (
              <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4 fill-current ml-0.5" aria-hidden="true" />
            )}
          </div>
        ) : (
          <TrackArtwork
            title={track.title}
            coverDataUrl={track.coverDataUrl}
            size="md"
            circular={true}
            isPlaying={isCurrent && isPlaying}
          />
        )}

        <div className="min-w-0 flex-1">
          <p
            className={`truncate text-sm font-semibold ${
              isCurrent || isSelected ? 'text-[#00FF66]' : 'text-[#F4F7F5]'
            }`}
          >
            {track.title}
          </p>
          <p className="mt-0.5 truncate text-xs text-[#9CA8A0]">
            <span>{track.artist}</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono-tabular font-semibold text-[#10B981]">{track.format}</span>
            {currentRepeatCount > 1 && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="font-mono-tabular font-semibold text-[#00FF66]">
                  {currentRepeatCount}x
                </span>
              </>
            )}
            {isSmartList && subtitleExtra ? (
              <>
                <span aria-hidden="true"> · </span>
                <span>{subtitleExtra}</span>
              </>
            ) : !isSmartList && showListenStats ? (
              <>
                <span aria-hidden="true"> · </span>
                <span className="font-mono-tabular text-[#00FF66]">
                  {track.playCount} {track.playCount === 1 ? 'play' : 'plays'} ·{' '}
                  {formatListeningTime(track.totalListenSeconds)}
                </span>
              </>
            ) : !isSmartList ? (
              <>
                <span aria-hidden="true"> · </span>
                <span className="font-mono-tabular">{formatDuration(track.duration)}</span>
              </>
            ) : null}
          </p>
        </div>
      </button>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {isSmartList ? (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center items-end gap-1 sm:gap-2.5">
              {showPlayCountBadge && (
                <span
                  aria-label={`${displayedPlayCount} ${displayedPlayCount === 1 ? 'play' : 'plays'}`}
                  className="inline-flex items-center gap-1 rounded-full border border-[#00FF66]/35 bg-[#040604]/90 px-2.5 py-0.5 font-mono-tabular text-[11px] font-semibold text-[#00FF66] whitespace-nowrap"
                >
                  <Play className="h-2.5 w-2.5 fill-current shrink-0" aria-hidden="true" />
                  <span>{displayedPlayCount}</span>
                </span>
              )}
              <span className="font-mono-tabular text-xs text-[#9CA8A0] whitespace-nowrap">
                {formatDuration(track.duration)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label={`Track options for ${track.title}`}
              aria-expanded={menuOpen}
              className="flex h-11 w-11 items-center justify-center rounded-full text-[#9CA8A0] transition-colors hover:bg-[#10B981]/12 hover:text-[#00FF66]"
            >
              <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
            </button>
          </>
        ) : (
          <>
            {isCurrent && (
              <span className="hidden sm:inline-block pr-2 font-mono-tabular text-xs font-medium text-[#00FF66]">
                {isPlaying ? 'Playing' : 'Paused'}
              </span>
            )}

            {onToggleFavorite && (
              <button
                type="button"
                onClick={onToggleFavorite}
                aria-label={track.isFavorite ? `Unfavorite ${track.title}` : `Favorite ${track.title}`}
                className={`hidden sm:flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-[#10B981]/12 ${
                  track.isFavorite ? 'text-[#00FF66]' : 'text-[#9CA8A0] hover:text-[#00FF66]'
                }`}
              >
                <Heart className={`h-4 w-4 ${track.isFavorite ? 'fill-current' : ''}`} />
              </button>
            )}

            <button
              type="button"
              onClick={onAddToPlaylist}
              aria-label={`Add ${track.title} to playlist`}
              className="hidden sm:flex h-11 w-11 items-center justify-center rounded-full text-[#9CA8A0] transition-colors hover:bg-[#10B981]/12 hover:text-[#00FF66]"
            >
              <ListPlus className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label={`Track options for ${track.title}`}
              aria-expanded={menuOpen}
              className="flex h-11 w-11 items-center justify-center rounded-full text-[#9CA8A0] transition-colors hover:bg-[#10B981]/12 hover:text-[#00FF66]"
            >
              <MoreVertical className="h-4 w-4" />
            </button>
          </>
        )}
      </div>

      {/* Expanded Track Action Sheet */}
      {menuOpen && (
        <div
          className="vp-backdrop-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="vp-sheet-in vp-scroll-smooth w-full max-w-md max-h-[86vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-5 shadow-2xl pb-safe"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Actions for ${track.title}`}
          >
            <div className="mx-auto mb-3.5 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

            <div className="flex items-center justify-between gap-3 border-b border-[#10B981]/15 pb-3">
              <div className="flex min-w-0 items-center gap-3">
                <TrackArtwork
                  title={track.title}
                  coverDataUrl={track.coverDataUrl}
                  size="sm"
                  isPlaying={isCurrent && isPlaying}
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#F4F7F5]">{track.title}</p>
                  <p className="truncate text-xs text-[#9CA8A0]">
                    {track.artist} · {track.format} · {formatDuration(track.duration)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close track menu"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 space-y-1">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onPlay();
                }}
                className="flex w-full min-h-[44px] items-center gap-3 rounded-full px-4 text-left text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
              >
                <Play className="h-4 w-4 text-[#00FF66]" aria-hidden="true" />
                <span>Play Now</span>
              </button>

              {onTrackAction && (
                <button
                  type="button"
                  onClick={() => fireToolAction('preview')}
                  className="flex w-full min-h-[44px] items-center justify-between gap-3 rounded-full px-4 text-left text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
                >
                  <span className="flex items-center gap-3">
                    <Headphones className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                    <span>Preview Play</span>
                  </span>
                  <span className="text-[11px] text-[#9CA8A0]">Keep main track</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onQueueNext();
                }}
                className="flex w-full min-h-[44px] items-center gap-3 rounded-full px-4 text-left text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
              >
                <PlusCircle className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                <span>{queueNextLabel}</span>
              </button>

              {onQueueCurrentPlay && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onQueueCurrentPlay();
                  }}
                  className="flex w-full min-h-[44px] items-center gap-3 rounded-full px-4 text-left text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
                >
                  <ListOrdered className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                  <span>Queue current play</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onAddToPlaylist();
                }}
                className="flex w-full min-h-[44px] items-center gap-3 rounded-full px-4 text-left text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
              >
                <ListPlus className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                <span>Add to Playlist</span>
              </button>

              {onTrackAction && (
                <>
                  <div className="my-1.5 border-t border-[#10B981]/15" />

                  <button
                    type="button"
                    onClick={() => fireToolAction('edit')}
                    className="flex w-full min-h-[44px] items-center gap-3 rounded-full px-4 text-left text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
                  >
                    <Pencil className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fireToolAction('editor')}
                    className="flex w-full min-h-[44px] items-center gap-3 rounded-full px-4 text-left text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
                  >
                    <Scissors className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                    <span>Audio Editor (Cutter)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fireToolAction('ringtone')}
                    className="flex w-full min-h-[44px] items-center gap-3 rounded-full px-4 text-left text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
                  >
                    <BellRing className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                    <span>Set as Ringtone</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fireToolAction('share')}
                    className="flex w-full min-h-[44px] items-center gap-3 rounded-full px-4 text-left text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
                  >
                    <Share2 className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                    <span>Share</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fireToolAction('crossfade')}
                    className="flex w-full min-h-[44px] items-center justify-between gap-3 rounded-full px-4 text-left text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
                  >
                    <span className="flex items-center gap-3">
                      <AudioWaveform className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                      <span>Crossfade</span>
                    </span>
                    <span
                      className={`font-mono-tabular text-xs ${
                        crossfadeSeconds > 0 ? 'font-semibold text-[#00FF66]' : 'text-[#9CA8A0]'
                      }`}
                    >
                      {crossfadeSeconds > 0 ? `${crossfadeSeconds}s` : 'Off'}
                    </span>
                  </button>
                </>
              )}

              {onSetRepeatCount && (
                <div className="my-1.5 rounded-3xl border border-[#10B981]/20 bg-[#040604]/75 px-4 py-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2.5 text-sm font-medium text-[#F4F7F5]">
                      <Repeat className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                      <span>Repeat Before Next</span>
                    </span>
                    <span className="font-mono-tabular text-xs font-semibold text-[#00FF66]">
                      {currentRepeatCount}x
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {REPEAT_COUNT_OPTIONS.map((cnt) => {
                      const active = currentRepeatCount === cnt;
                      return (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => onSetRepeatCount(cnt)}
                          className={`min-h-[32px] rounded-full px-3 text-xs font-mono-tabular font-semibold transition-colors ${
                            active
                              ? 'bg-[#00FF66] text-[#040604]'
                              : 'border border-[#10B981]/25 bg-[#080D0A] text-[#9CA8A0] hover:text-[#F4F7F5]'
                          }`}
                        >
                          {cnt}x
                        </button>
                      );
                    })}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const parsed = Math.max(1, Math.min(99, Number(customRepeat) || 1));
                        onSetRepeatCount(parsed);
                      }}
                      className="ml-auto flex items-center gap-1.5"
                    >
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={customRepeat}
                        onChange={(e) => setCustomRepeat(e.target.value)}
                        aria-label="Custom repeat count"
                        className="h-8 w-14 rounded-full border border-[#10B981]/25 bg-[#080D0A] px-2 text-center text-xs font-mono-tabular text-[#F4F7F5] focus:border-[#00FF66] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="h-8 rounded-full border border-[#00FF66]/45 bg-[#00FF66]/12 px-2.5 text-[11px] font-semibold text-[#00FF66] hover:bg-[#00FF66] hover:text-[#040604]"
                      >
                        Set
                      </button>
                    </form>
                  </div>
                </div>
              )}

              {onLongPressMark && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onLongPressMark();
                  }}
                  className="flex w-full min-h-[44px] items-center gap-3 rounded-full px-4 text-left text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
                >
                  <CheckCircle2 className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                  <span>{isSelected ? 'Unmark Song' : 'Mark Song'}</span>
                </button>
              )}

              {(onRemove || onTrackAction) && (
                <div className="my-1.5 border-t border-[#10B981]/15" />
              )}

              {onRemove && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onRemove();
                  }}
                  className="flex w-full min-h-[44px] items-center gap-3 rounded-full px-4 text-left text-sm font-medium text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  <span>{removeLabel}</span>
                </button>
              )}

              {onTrackAction && (
                <button
                  type="button"
                  onClick={() => fireToolAction('delete')}
                  className="flex w-full min-h-[44px] items-center gap-3 rounded-full px-4 text-left text-sm font-medium text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
