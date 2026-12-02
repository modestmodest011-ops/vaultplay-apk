import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  AudioWaveform,
  Bookmark,
  Check,
  FileText,
  FolderPlus,
  Gauge,
  Heart,
  Info,
  ListOrdered,
  ListPlus,
  Moon,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Repeat1,
  RotateCcw,
  Settings,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import type {
  ABLoopState,
  EqPresetId,
  NavTab,
  RepeatMode,
  TrackMeta,
} from '../types/music';
import {
  formatBytes,
  formatDuration,
  formatListeningTime,
  formatRelativeTime,
} from '../utils/audioMetadata';
import {
  buildWaveformBars,
  formatTimestampTag,
  getActiveLyricIndex,
  parseLyrics,
} from '../utils/lyrics';
import {EQ_BANDS, EQ_PRESETS} from '../hooks/useAudioPlayer';
import {TrackArtwork} from '../components/TrackArtwork';
import {CrossfadeControls} from '../components/CrossfadeModal';
import {PWAInstallButton} from '../components/PWAInstallButton';

type PlayerSheet = 'none' | 'more' | 'info' | 'eq' | 'volume' | 'crossfade' | 'tools';
type TrackToolTab = 'ab' | 'speed' | 'repeat' | 'bookmarks' | 'crossfade';

interface HomeViewProps {
  tracks: TrackMeta[];
  track: TrackMeta | null;
  queueIds: string[];
  trackRepeatIteration?: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  visualizerEnabled: boolean;
  eqPreset: EqPresetId;
  eqGains: number[];
  playbackRate: number;
  preservesPitch: boolean;
  crossfadeSeconds: number;
  isCrossfading?: boolean;
  abLoop: ABLoopState;
  alertCount?: number;
  onSelectTab?: (tab: NavTab) => void;
  onAddFilesClick: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onVolumeChange: (val: number) => void;
  onSetCrossfadeSeconds: (seconds: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleVisualizer: () => void;
  onSelectEqPreset: (presetId: Exclude<EqPresetId, 'custom'>) => void;
  onChangeEqBand: (index: number, db: number) => void;
  onSetPlaybackRate: (rate: number) => void;
  onTogglePreservesPitch: () => void;
  onSetLoopStart: () => void;
  onSetLoopEnd: () => void;
  onClearABLoop: () => void;
  onToggleFavorite: (trackId: string) => void;
  onAddToPlaylist: (trackId: string) => void;
  onResetTrackStats: (trackId: string) => void;
  onDeleteTrack: (trackId: string) => void;
  onRequestDeleteTrack?: (track: TrackMeta) => void;
  onShareTrack?: (track: TrackMeta) => void;
  onSaveLyrics: (trackId: string, lyrics: string) => void;
  onAddBookmark: (trackId: string, time: number, label: string) => void;
  onDeleteBookmark: (trackId: string, bookmarkId: string) => void;
  onSetTrackRepeatCount?: (trackId: string, count: number) => void;
  onOpenQueue?: (initialTab?: 'queue' | 'queues') => void;
  onOpenSettings?: () => void;
  onOpenEqualizer?: () => void;
  sleepTimerLabel?: string | null;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
}

const SPEED_PRESETS = [0.75, 1, 1.25, 1.5, 2];
const REPEAT_COUNT_PRESETS = [1, 2, 3, 5];

export const HomeView: React.FC<HomeViewProps> = ({
  tracks,
  track,
  queueIds,
  trackRepeatIteration = 1,
  isPlaying,
  currentTime,
  duration,
  volume,
  shuffle,
  repeat,
  visualizerEnabled,
  eqPreset,
  eqGains,
  playbackRate,
  preservesPitch,
  crossfadeSeconds,
  isCrossfading = false,
  abLoop,
  onAddFilesClick,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onSetCrossfadeSeconds,
  onToggleShuffle,
  onCycleRepeat,
  onToggleVisualizer,
  onSelectEqPreset,
  onChangeEqBand,
  onSetPlaybackRate,
  onTogglePreservesPitch,
  onSetLoopStart,
  onSetLoopEnd,
  onClearABLoop,
  onToggleFavorite,
  onAddToPlaylist,
  onResetTrackStats,
  onDeleteTrack,
  onRequestDeleteTrack,
  onShareTrack,
  onSaveLyrics,
  onAddBookmark,
  onDeleteBookmark,
  onSetTrackRepeatCount,
  onOpenQueue,
  onOpenSettings,
  onOpenEqualizer,
  sleepTimerLabel = null,
  onRegisterBackHandler,
}) => {
  const lyricsScrollRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const lyricsTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastNonZeroVolumeRef = useRef<number>(volume > 0 ? volume : 0.9);
  const holdTimerRef = useRef<number | null>(null);
  const seekIntervalRef = useRef<number | null>(null);
  const didHoldSeekRef = useRef(false);
  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);
  const swipeOriginRef = useRef<{x: number; y: number; time: number} | null>(null);
  const suppressTapRef = useRef(false);
  const playHoldRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    holdReady: boolean;
    triggered: boolean;
    didMove: boolean;
  } | null>(null);
  const playHoldTimerRef = useRef<number | null>(null);
  const suppressPlayClickRef = useRef(false);
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;

  const [showLyrics, setShowLyrics] = useState(false);
  const [isEditingLyrics, setIsEditingLyrics] = useState(false);
  const [lyricsDraft, setLyricsDraft] = useState('');
  const [activeSheet, setActiveSheet] = useState<PlayerSheet>('none');
  const [toolTab, setToolTab] = useState<TrackToolTab>('ab');
  const [bookmarkLabel, setBookmarkLabel] = useState('');
  const [customRepeatInput, setCustomRepeatInput] = useState('2');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [holdSeekMode, setHoldSeekMode] = useState<'forward' | 'rewind' | null>(null);
  const [playDragY, setPlayDragY] = useState(0);
  const [playHoldArmed, setPlayHoldArmed] = useState(false);

  useEffect(() => {
    if (volume > 0) {
      lastNonZeroVolumeRef.current = volume;
    }
  }, [volume]);

  useEffect(() => {
    setLyricsDraft(track?.lyrics ?? '');
    setIsEditingLyrics(false);
    setConfirmDelete(false);
    setCustomRepeatInput(String(Math.max(1, track?.repeatCount ?? 1)));
  }, [track?.id, track?.lyrics, track?.repeatCount]);

  // Keyboard shortcuts while on Home player
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeSheet !== 'none') {
          setActiveSheet('none');
          return;
        }
        if (showLyrics) {
          setShowLyrics(false);
          setIsEditingLyrics(false);
          return;
        }
      }
      if (e.key === ' ') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'BUTTON') {
          e.preventDefault();
          onTogglePlay();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSheet, showLyrics, onTogglePlay]);

  useEffect(() => {
    if (!onRegisterBackHandler) return;
    if (activeSheet === 'none' && !showLyrics) {
      onRegisterBackHandler(null);
      return;
    }
    onRegisterBackHandler(() => {
      if (activeSheet !== 'none') {
        setActiveSheet('none');
        return true;
      }
      if (isEditingLyrics) {
        setLyricsDraft(track?.lyrics ?? '');
        setIsEditingLyrics(false);
        return true;
      }
      if (showLyrics) {
        setShowLyrics(false);
        return true;
      }
      return false;
    });
    return () => onRegisterBackHandler(null);
  }, [activeSheet, showLyrics, isEditingLyrics, track?.lyrics, onRegisterBackHandler]);

  const totalDuration = duration || track?.duration || 0;
  const clampedCurrent = Math.min(currentTime, totalDuration || currentTime);
  currentTimeRef.current = clampedCurrent;
  durationRef.current = totalDuration;
  const progressPct =
    totalDuration > 0 ? Math.min(100, Math.max(0, (clampedCurrent / totalDuration) * 100)) : 0;

  const stopHoldSeek = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (seekIntervalRef.current !== null) {
      window.clearInterval(seekIntervalRef.current);
      seekIntervalRef.current = null;
    }
    setHoldSeekMode(null);
  };

  const clearPlayHold = () => {
    if (playHoldTimerRef.current !== null) {
      window.clearTimeout(playHoldTimerRef.current);
      playHoldTimerRef.current = null;
    }
    playHoldRef.current = null;
    setPlayDragY(0);
    setPlayHoldArmed(false);
  };

  useEffect(() => {
    const handleGlobalRelease = () => {
      stopHoldSeek();
      clearPlayHold();
    };
    window.addEventListener('pointerup', handleGlobalRelease);
    window.addEventListener('pointercancel', handleGlobalRelease);
    return () => {
      stopHoldSeek();
      clearPlayHold();
      window.removeEventListener('pointerup', handleGlobalRelease);
      window.removeEventListener('pointercancel', handleGlobalRelease);
    };
  }, []);

  useEffect(() => {
    stopHoldSeek();
    clearPlayHold();
    didHoldSeekRef.current = false;
  }, [track?.id]);

  const startHoldSeek = (direction: 'forward' | 'rewind') => {
    stopHoldSeek();
    didHoldSeekRef.current = false;
    holdTimerRef.current = window.setTimeout(() => {
      didHoldSeekRef.current = true;
      setHoldSeekMode(direction);
      const stepSeconds = direction === 'forward' ? 1 : -1;
      const runStep = () => {
        const maxDur = durationRef.current;
        const nextPos =
          maxDur > 0
            ? Math.min(maxDur, Math.max(0, currentTimeRef.current + stepSeconds))
            : Math.max(0, currentTimeRef.current + stepSeconds);
        currentTimeRef.current = nextPos;
        onSeekRef.current(nextPos);
      };
      runStep();
      seekIntervalRef.current = window.setInterval(runStep, 100);
    }, 320);
  };

  const waveformBars = useMemo(
    () => buildWaveformBars(track ? `${track.id}-${track.title}` : 'vaultplay', 44),
    [track],
  );

  const parsedLyrics = useMemo(
    () => parseLyrics(track?.lyrics, totalDuration),
    [track?.lyrics, totalDuration],
  );

  const activeLyricIndex = useMemo(
    () => getActiveLyricIndex(parsedLyrics.lines, clampedCurrent),
    [parsedLyrics.lines, clampedCurrent],
  );

  // Smoothly keep active lyric line centered inside the lyrics container while playing
  useEffect(() => {
    if (!showLyrics || isEditingLyrics || activeLyricIndex < 0) return;
    const container = lyricsScrollRef.current;
    const activeEl = activeLineRef.current;
    if (!container || !activeEl) return;

    const containerRect = container.getBoundingClientRect();
    const elRect = activeEl.getBoundingClientRect();
    const offset =
      elRect.top - containerRect.top - containerRect.height / 2 + elRect.height / 2;
    container.scrollBy({top: offset, behavior: 'smooth'});
  }, [activeLyricIndex, showLyrics, isEditingLyrics]);

  const trackMap = new Map<string, TrackMeta>(tracks.map((t) => [t.id, t]));
  const resolvedQueue = queueIds
    .map((id, idx) => ({id, idx, meta: trackMap.get(id)}))
    .filter((entry): entry is {id: string; idx: number; meta: TrackMeta} => Boolean(entry.meta));

  const isEqCustomized = eqPreset !== 'flat' || eqGains.some((g) => g !== 0);
  const trackRepeatTarget = Math.max(1, track?.repeatCount ?? 1);
  const hasToolsActive =
    abLoop.active ||
    abLoop.start !== null ||
    playbackRate !== 1 ||
    !preservesPitch ||
    crossfadeSeconds > 0 ||
    trackRepeatTarget > 1 ||
    Boolean(track?.bookmarks && track.bookmarks.length > 0);

  const handleToggleMute = () => {
    if (volume > 0) {
      onVolumeChange(0);
    } else {
      onVolumeChange(lastNonZeroVolumeRef.current || 0.9);
    }
  };

  const handleStampCurrentTime = () => {
    const tag = `${formatTimestampTag(clampedCurrent)} `;
    const el = lyricsTextareaRef.current;
    if (!el) {
      setLyricsDraft((prev) => (prev ? `${prev}\n${tag}` : tag));
      return;
    }
    const start = el.selectionStart ?? lyricsDraft.length;
    const end = el.selectionEnd ?? lyricsDraft.length;
    const before = lyricsDraft.slice(0, start);
    const after = lyricsDraft.slice(end);
    const needsNewline = before.length > 0 && !before.endsWith('\n');
    const insertion = `${needsNewline ? '\n' : ''}${tag}`;
    const next = `${before}${insertion}${after}`;
    setLyricsDraft(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const cursor = before.length + insertion.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const handleSaveLyricsAndView = () => {
    if (!track) return;
    onSaveLyrics(track.id, lyricsDraft);
    setIsEditingLyrics(false);
  };

  const handleOpenLyricsFromMenu = () => {
    setShowLyrics(true);
    setLyricsDraft(track?.lyrics ?? '');
    setIsEditingLyrics(false);
    setActiveSheet('none');
  };

  return (
    <div className="w-full min-w-0 max-w-full space-y-4 overflow-x-hidden">
      {/* Empty Library Onboarding Card */}
      {tracks.length === 0 || !track ? (
        <section className="w-full min-w-0 space-y-5">
          <div className="w-full min-w-0 overflow-hidden rounded-3xl border border-[#10B981]/25 bg-[#080D0A]/85 p-6 sm:p-10 backdrop-blur-xl">
            <div className="space-y-4">
              <h1 className="text-xl sm:text-2xl font-bold text-[#F4F7F5] text-balance">
                Load local audio files or recordings to start your offline vault
              </h1>
              <p className="text-sm leading-relaxed text-[#9CA8A0]">
                VaultPlay stores your MP3, WAV, M4A, MP4, OGG, OPUS, WEBM, AAC, FLAC, and mobile
                recordings (.lec, .3gp, .amr) along with playlists, lyrics, play counts, and
                listening time directly inside your device storage.
              </p>
              <div className="pt-2 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onAddFilesClick}
                  className="inline-flex min-h-[48px] items-center gap-2.5 rounded-full bg-[#00FF66] px-6 py-3 text-sm font-semibold text-[#040604] transition-transform active:scale-[0.98] hover:opacity-90"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>Pick Local Audio & Recordings</span>
                </button>
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    aria-label="Open VaultPlay Settings"
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-[#10B981]/30 bg-[#040604]/80 px-5 py-3 text-sm font-semibold text-[#F4F7F5] hover:border-[#00FF66]/60 hover:text-[#00FF66]"
                  >
                    <Settings className="h-4 w-4 text-[#00FF66]" aria-hidden="true" />
                    <span>Settings</span>
                  </button>
                )}
                <PWAInstallButton className="min-h-[48px] px-5 py-3 text-sm" />
              </div>
            </div>
          </div>
        </section>
      ) : (
        /* Uncluttered Home Now Playing Screen (Clean Top, Tappable Cover -> Lyrics, Bottom View Switcher) */
        <section
          aria-label="Now Playing"
          onTouchStart={(e) => {
            if (activeSheet !== 'none' || showLyrics || e.touches.length !== 1) {
              swipeOriginRef.current = null;
              return;
            }
            const target = e.target as HTMLElement | null;
            if (target?.closest('input, textarea, select, [role="slider"], [data-play-hold-gesture="true"]')) {
              swipeOriginRef.current = null;
              return;
            }
            suppressTapRef.current = false;
            swipeOriginRef.current = {
              x: e.touches[0].clientX,
              y: e.touches[0].clientY,
              time: Date.now(),
            };
          }}
          onTouchEnd={(e) => {
            const origin = swipeOriginRef.current;
            swipeOriginRef.current = null;
            if (!origin || activeSheet !== 'none' || showLyrics || e.changedTouches.length === 0) {
              return;
            }
            if (didHoldSeekRef.current) return;
            const touch = e.changedTouches[0];
            const dx = touch.clientX - origin.x;
            const dy = touch.clientY - origin.y;
            const elapsed = Math.max(1, Date.now() - origin.time);
            const velocity = dx / elapsed;
            if (
              (dx >= 60 || (dx >= 34 && velocity >= 0.35)) &&
              Math.abs(dx) > Math.abs(dy) * 1.35
            ) {
              suppressTapRef.current = true;
              onPrev();
            }
          }}
          onTouchCancel={() => {
            swipeOriginRef.current = null;
          }}
          onPointerDown={(e) => {
            if (e.pointerType !== 'mouse' || e.button !== 0) return;
            if (activeSheet !== 'none' || showLyrics) return;
            const target = e.target as HTMLElement | null;
            if (target?.closest('button, input, textarea, select, [role="slider"]')) {
              return;
            }
            suppressTapRef.current = false;
            swipeOriginRef.current = {x: e.clientX, y: e.clientY, time: Date.now()};
          }}
          onPointerUp={(e) => {
            if (e.pointerType !== 'mouse') return;
            const origin = swipeOriginRef.current;
            swipeOriginRef.current = null;
            if (!origin || activeSheet !== 'none' || showLyrics || didHoldSeekRef.current) return;
            const dx = e.clientX - origin.x;
            const dy = e.clientY - origin.y;
            if (dx >= 60 && Math.abs(dx) > Math.abs(dy) * 1.35) {
              suppressTapRef.current = true;
              onPrev();
            }
          }}
          className="w-full min-w-0 max-w-full overflow-x-hidden"
        >
          <div className="flex min-h-[calc(100dvh-9.5rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] w-full min-w-0 flex-col lg:min-h-0">
            <div className="mt-auto grid w-full min-w-0 gap-5 pb-2 sm:gap-6 sm:pb-3 lg:mt-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center lg:gap-10 lg:pb-0">
              {/* 1. Large Rounded Cover Art Card (Tap cover art to open interactive & editable Lyrics) */}
              <div className="w-full min-w-0 max-w-full lg:mx-auto lg:max-w-[460px]">
              {!showLyrics ? (
                <button
                  type="button"
                  onClick={() => {
                    if (suppressTapRef.current) {
                      suppressTapRef.current = false;
                      return;
                    }
                    setShowLyrics(true);
                  }}
                  aria-label="Open interactive lyrics"
                  className="block w-full overflow-hidden rounded-3xl border border-[#10B981]/25 bg-[#080D0A]/85 p-1.5 shadow-2xl shadow-black/80 transition-colors hover:border-[#00FF66]/50 focus-visible:outline-2 focus-visible:outline-[#00FF66]"
                >
                  <TrackArtwork
                    title={track.title}
                    coverDataUrl={track.coverDataUrl}
                    size="xl"
                    isPlaying={isPlaying}
                    className="border-0"
                  />
                </button>
              ) : (
                /* Interactive & Editable Lyrics View bounded cleanly within screen width */
                <div className="flex w-full min-w-0 max-w-full flex-col overflow-hidden rounded-2xl border border-[#00FF66]/35 bg-[#040604]/95 shadow-2xl shadow-black/80 min-h-[260px] max-h-[54dvh] sm:min-h-[320px] sm:max-h-[440px]">
                  <div className="flex w-full min-w-0 items-center justify-between gap-2 border-b border-[#10B981]/15 px-3 py-2.5 sm:px-4 sm:py-3">
                    <div className="flex shrink-0 items-center">
                      {!isEditingLyrics ? (
                        <button
                          type="button"
                          onClick={() => {
                            setLyricsDraft(track.lyrics ?? '');
                            setIsEditingLyrics(true);
                          }}
                          aria-label="Edit lyrics"
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-[#10B981]/25 bg-[#080D0A] px-3 text-xs font-medium text-[#F4F7F5] hover:border-[#00FF66]/55 hover:text-[#00FF66]"
                        >
                          <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setLyricsDraft(track.lyrics ?? '');
                            setIsEditingLyrics(false);
                          }}
                          className="inline-flex min-h-[34px] items-center rounded-full border border-[#10B981]/25 bg-[#080D0A] px-3 text-xs font-medium text-[#9CA8A0] hover:text-[#F4F7F5]"
                        >
                          Cancel
                        </button>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 px-1 text-center">
                      <p className="truncate text-xs font-semibold text-[#00FF66]">
                        {isEditingLyrics
                          ? 'Edit Offline Lyrics'
                          : parsedLyrics.hasTimestamps
                            ? 'Synced Lyrics'
                            : 'Lyrics'}
                      </p>
                      <p className="truncate text-[11px] text-[#9CA8A0]">{track.title}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setShowLyrics(false);
                        setIsEditingLyrics(false);
                      }}
                      aria-label="Return to cover art"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {isEditingLyrics ? (
                    <div className="flex flex-1 min-h-0 min-w-0 w-full flex-col gap-2.5 p-3.5">
                      <textarea
                        ref={lyricsTextareaRef}
                        value={lyricsDraft}
                        onChange={(e) => setLyricsDraft(e.target.value)}
                        placeholder={`Paste or type lyrics...\nOptional timestamps:\n[00:15] First verse line\n[00:42] Chorus begins`}
                        className="flex-1 min-h-0 w-full min-w-0 resize-none rounded-2xl border border-[#10B981]/25 bg-[#080D0A] p-3 text-xs sm:text-sm leading-relaxed text-[#F4F7F5] placeholder-[#5F6E65] focus:border-[#00FF66] focus:outline-none"
                      />
                      <div className="flex w-full min-w-0 items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={handleStampCurrentTime}
                          className="inline-flex min-h-[38px] min-w-0 items-center gap-1 rounded-full border border-[#10B981]/30 bg-[#080D0A] px-3.5 text-xs font-mono-tabular font-medium text-[#10B981] hover:border-[#00FF66] hover:text-[#00FF66]"
                        >
                          <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">Stamp {formatTimestampTag(clampedCurrent)}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveLyricsAndView}
                          className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full bg-[#00FF66] px-4 text-xs font-semibold text-[#040604] hover:opacity-90"
                        >
                          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Save</span>
                        </button>
                      </div>
                    </div>
                  ) : parsedLyrics.lines.length === 0 ? (
                    <div className="flex flex-1 min-w-0 w-full flex-col items-center justify-center gap-3 px-4 py-6 text-center">
                      <FileText className="h-8 w-8 shrink-0 text-[#10B981]/60" aria-hidden="true" />
                      <div className="w-full min-w-0 max-w-xs space-y-1">
                        <p className="break-words text-sm font-semibold text-[#F4F7F5]">
                          No lyrics saved for this track
                        </p>
                        <p className="break-words text-xs leading-relaxed text-[#9CA8A0]">
                          Type or paste plain lyrics or [mm:ss] timed lines to follow &amp; jump as
                          you listen.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsEditingLyrics(true)}
                        className="mt-1 inline-flex min-h-[42px] max-w-full items-center justify-center gap-2 rounded-full bg-[#00FF66] px-5 text-xs font-semibold text-[#040604] hover:opacity-90"
                      >
                        <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">Add / Paste Lyrics</span>
                      </button>
                    </div>
                  ) : (
                    <div
                      ref={lyricsScrollRef}
                      className="flex-1 min-w-0 w-full overflow-y-auto overflow-x-hidden px-3 py-3 sm:px-4 sm:py-4 space-y-2"
                    >
                      {parsedLyrics.lines.map((line, idx) => {
                        const isActive = idx === activeLyricIndex;
                        const isPast = idx < activeLyricIndex;
                        const seekTarget = line.time ?? line.estimatedTime;

                        return (
                          <button
                            key={line.id}
                            ref={isActive ? activeLineRef : undefined}
                            type="button"
                            onClick={() => onSeek(seekTarget)}
                            className={`flex w-full min-w-0 items-baseline gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition-colors ${
                              isActive
                                ? 'bg-[#00FF66]/10 text-[#00FF66]'
                                : isPast
                                  ? 'text-[#5F6E65] hover:bg-[#080D0A] hover:text-[#9CA8A0]'
                                  : 'text-[#9CA8A0] hover:bg-[#080D0A] hover:text-[#F4F7F5]'
                            }`}
                          >
                            {line.isExplicitTimestamp && line.time !== null && (
                              <span
                                className={`shrink-0 font-mono-tabular text-[11px] ${
                                  isActive ? 'text-[#00FF66]' : 'text-[#5F6E65]'
                                }`}
                              >
                                {formatDuration(line.time)}
                              </span>
                            )}
                            <span
                              className={`min-w-0 flex-1 break-words leading-snug ${
                                isActive
                                  ? 'text-base font-bold text-[#00FF66]'
                                  : 'text-sm font-medium'
                              }`}
                            >
                              {line.text}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 2. Right / Bottom Player Controls Stack */}
            <div className="flex min-w-0 w-full flex-col space-y-5 sm:space-y-6">
              {/* Track Title, Artist (tap to open Queue), Sleep Pill, Clean Plain Favorite Heart & Three-Dot More Options */}
              <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (suppressTapRef.current) {
                        suppressTapRef.current = false;
                        return;
                      }
                      onOpenQueue?.('queue');
                    }}
                    aria-label="Open Playback Queue and Queues"
                    className="block w-full min-w-0 text-left rounded-2xl transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-[#00FF66]"
                  >
                    <h2 className="truncate text-xl sm:text-2xl font-bold tracking-tight text-[#F4F7F5]">
                      {track.title}
                    </h2>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (suppressTapRef.current) {
                        suppressTapRef.current = false;
                        return;
                      }
                      setActiveSheet('info');
                    }}
                    aria-label={`View song information for ${track.title} by ${track.artist || 'Unknown Artist'}`}
                    className="mt-0.5 block max-w-full truncate text-left text-sm text-[#9CA8A0] rounded-lg transition-colors hover:text-[#00FF66] focus-visible:outline-2 focus-visible:outline-[#00FF66]"
                  >
                    {track.artist || 'Unknown Artist'}
                  </button>
                  {sleepTimerLabel && (
                    <button
                      type="button"
                      onClick={() => onOpenSettings?.()}
                      className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-[#00FF66]/45 bg-[#00FF66]/12 px-2.5 py-0.5 font-mono-tabular text-[11px] font-semibold text-[#00FF66]"
                    >
                      <Moon className="h-3 w-3" aria-hidden="true" />
                      <span>{sleepTimerLabel}</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(track.id)}
                    aria-label={track.isFavorite ? 'Remove from favorites' : 'Mark as favorite'}
                    aria-pressed={Boolean(track.isFavorite)}
                    className={`flex h-11 w-11 items-center justify-center bg-transparent border-0 transition-transform active:scale-90 ${
                      track.isFavorite
                        ? 'text-[#00FF66]'
                        : 'text-[#9CA8A0] hover:text-[#F4F7F5]'
                    }`}
                  >
                    <Heart
                      className={`h-5 w-5 ${track.isFavorite ? 'fill-current' : ''}`}
                      aria-hidden="true"
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSheet('more')}
                    aria-label="More options"
                    className="flex h-11 w-11 items-center justify-center bg-transparent border-0 text-[#9CA8A0] transition-transform active:scale-90 hover:text-[#00FF66]"
                  >
                    <MoreVertical className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Lower-middle control zone: Waveform Scrubber + Main Transport Controls */}
              <div className="space-y-5 pt-1 sm:space-y-6">
                {/* 3. Smooth Waveform / Progress Slider with Elapsed & Total Time Stamps */}
              <div className="space-y-2">
                <div className="relative flex h-11 items-center">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 flex h-8 items-center justify-between gap-[2px]"
                  >
                    {waveformBars.map((barHeight, i) => {
                      const barPct = ((i + 0.5) / waveformBars.length) * 100;
                      const isPlayed = barPct <= progressPct;
                      return (
                        <span
                          key={i}
                          className="flex-1 rounded-full transition-colors duration-150"
                          style={{
                            height: `${Math.round(barHeight * 100)}%`,
                            backgroundColor: isPlayed
                              ? 'var(--vp-accent)'
                              : 'rgba(var(--vp-secondary-rgb), 0.24)',
                          }}
                        />
                      );
                    })}
                  </div>

                  {/* Theme-reactive playhead thumb indicator */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full transition-[left] duration-100"
                    style={{
                      left: `clamp(7px, ${progressPct}%, calc(100% - 7px))`,
                      backgroundColor: 'var(--vp-accent)',
                      boxShadow: '0 0 12px rgba(var(--vp-accent-rgb), 0.72)',
                    }}
                  />

                  <input
                    type="range"
                    min={0}
                    max={totalDuration || 100}
                    step={0.5}
                    value={Math.min(clampedCurrent, totalDuration || 100)}
                    onChange={(e) => onSeek(Number(e.target.value))}
                    aria-label="Seek track position"
                    className="relative z-10 h-11 w-full cursor-pointer opacity-0"
                  />
                </div>

                <div className="flex items-center justify-between text-xs font-mono-tabular">
                  <span className="text-[#00FF66]">{formatDuration(clampedCurrent)}</span>
                  {holdSeekMode && (
                    <span className="font-semibold text-[#00FF66]">
                      {holdSeekMode === 'forward' ? 'Fast-Forward >>' : '<< Rewind'}
                    </span>
                  )}
                  <span className="text-[#9CA8A0]">{formatDuration(totalDuration)}</span>
                </div>
              </div>

              {/* 4. Main Transport Controls: Shuffle (plain icon), Previous (plain icon), Play/Pause (100% round neon circle), Next (plain icon), Repeat (plain icon) */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={onToggleShuffle}
                  aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
                  aria-pressed={shuffle}
                  className={`flex h-11 w-11 items-center justify-center bg-transparent border-0 transition-transform active:scale-90 ${
                    shuffle
                      ? 'text-[#00FF66]'
                      : 'text-[#9CA8A0] hover:text-[#F4F7F5]'
                  }`}
                >
                  <Shuffle className="h-5 w-5" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onPointerDown={(e) => {
                    if (e.button !== 0 && e.pointerType === 'mouse') return;
                    startHoldSeek('rewind');
                  }}
                  onPointerUp={stopHoldSeek}
                  onPointerCancel={stopHoldSeek}
                  onPointerLeave={stopHoldSeek}
                  onContextMenu={(e) => e.preventDefault()}
                  onClick={() => {
                    if (didHoldSeekRef.current) {
                      didHoldSeekRef.current = false;
                      return;
                    }
                    onPrev();
                  }}
                  aria-label="Previous track (hold to rewind)"
                  className={`flex h-12 w-12 select-none touch-none items-center justify-center bg-transparent border-0 transition-transform active:scale-90 ${
                    holdSeekMode === 'rewind'
                      ? 'vp-hold-seek-active'
                      : 'text-[#F4F7F5] hover:text-[#00FF66]'
                  }`}
                >
                  <SkipBack className="h-7 w-7 fill-current" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  data-no-swipe="true"
                  data-play-hold-gesture="true"
                  onPointerDown={(e) => {
                    if (e.pointerType === 'mouse' && e.button !== 0) return;
                    clearPlayHold();
                    suppressPlayClickRef.current = false;
                    playHoldRef.current = {
                      pointerId: e.pointerId,
                      startX: e.clientX,
                      startY: e.clientY,
                      startTime: Date.now(),
                      holdReady: false,
                      triggered: false,
                      didMove: false,
                    };
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // Ignore capture errors on synthetic events
                    }
                    playHoldTimerRef.current = window.setTimeout(() => {
                      playHoldTimerRef.current = null;
                      if (playHoldRef.current) {
                        playHoldRef.current.holdReady = true;
                        setPlayHoldArmed(true);
                      }
                    }, 150);
                  }}
                  onPointerMove={(e) => {
                    const g = playHoldRef.current;
                    if (!g || g.pointerId !== e.pointerId || g.triggered) return;
                    const dx = e.clientX - g.startX;
                    const dy = e.clientY - g.startY;
                    if (Math.abs(dx) > 12 || Math.abs(dy) > 12) {
                      g.didMove = true;
                    }
                    if (dy < -6 && Math.abs(dy) >= Math.abs(dx) * 0.9) {
                      setPlayDragY(Math.max(-28, dy * 0.48));
                      const elapsed = Date.now() - g.startTime;
                      if (dy <= -32 && (g.holdReady || elapsed >= 140 || dy <= -44)) {
                        g.triggered = true;
                        suppressPlayClickRef.current = true;
                        clearPlayHold();
                        onOpenQueue?.('queues');
                      }
                    } else if (dy >= 0) {
                      setPlayDragY(0);
                    }
                  }}
                  onPointerUp={(e) => {
                    const g = playHoldRef.current;
                    if (!g || g.pointerId !== e.pointerId) {
                      clearPlayHold();
                      return;
                    }
                    const dx = e.clientX - g.startX;
                    const dy = e.clientY - g.startY;
                    const shouldOpenOnRelease =
                      !g.triggered && dy <= -34 && Math.abs(dy) > Math.abs(dx) * 1.1;
                    if (shouldOpenOnRelease || g.didMove || g.triggered) {
                      suppressPlayClickRef.current = true;
                    }
                    clearPlayHold();
                    if (shouldOpenOnRelease) {
                      onOpenQueue?.('queues');
                    }
                  }}
                  onPointerCancel={() => {
                    clearPlayHold();
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                  onClick={() => {
                    if (suppressPlayClickRef.current) {
                      suppressPlayClickRef.current = false;
                      return;
                    }
                    onTogglePlay();
                  }}
                  style={{
                    transform: `translate3d(0, ${playDragY}px, 0) scale(${
                      playDragY < -8 ? 1.07 : playHoldArmed ? 1.04 : 1
                    })`,
                    transition:
                      playDragY !== 0
                        ? 'none'
                        : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                  aria-label={
                    isPlaying
                      ? 'Pause (hold and swipe up to open queue)'
                      : 'Play (hold and swipe up to open queue)'
                  }
                  className="flex h-16 w-16 select-none touch-none items-center justify-center rounded-full vp-play-btn active:scale-95 hover:scale-[1.03]"
                >
                  {isPlaying ? (
                    <Pause className="h-7 w-7 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="h-7 w-7 fill-current ml-0.5" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onPointerDown={(e) => {
                    if (e.button !== 0 && e.pointerType === 'mouse') return;
                    startHoldSeek('forward');
                  }}
                  onPointerUp={stopHoldSeek}
                  onPointerCancel={stopHoldSeek}
                  onPointerLeave={stopHoldSeek}
                  onContextMenu={(e) => e.preventDefault()}
                  onClick={() => {
                    if (didHoldSeekRef.current) {
                      didHoldSeekRef.current = false;
                      return;
                    }
                    onNext();
                  }}
                  aria-label="Next track (hold to fast-forward)"
                  className={`flex h-12 w-12 select-none touch-none items-center justify-center bg-transparent border-0 transition-transform active:scale-90 ${
                    holdSeekMode === 'forward'
                      ? 'vp-hold-seek-active'
                      : 'text-[#F4F7F5] hover:text-[#00FF66]'
                  }`}
                >
                  <SkipForward className="h-7 w-7 fill-current" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={onCycleRepeat}
                  aria-label={`Repeat mode: ${repeat}`}
                  aria-pressed={repeat !== 'off'}
                  className={`flex h-11 w-11 items-center justify-center bg-transparent border-0 transition-transform active:scale-90 ${
                    repeat !== 'off'
                      ? 'text-[#00FF66]'
                      : 'text-[#9CA8A0] hover:text-[#F4F7F5]'
                  }`}
                >
                  {repeat === 'one' ? (
                    <Repeat1 className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Repeat className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
              </div>
              </div>
            </div>
            </div>
          </div>
        </section>
      )}

      {/* Sheet 1: Three-Dot More Options Menu (Lyrics, Queue, Equalizer, Volume, Info, Tools) */}
      {activeSheet === 'more' && track && (
        <div
          className="vp-backdrop-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setActiveSheet('none')}
        >
          <div
            className="vp-sheet-in vp-scroll-smooth w-full max-w-md max-h-[86vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-6 shadow-2xl pb-safe"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="more-menu-title"
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

            <div className="flex items-center justify-between gap-4 border-b border-[#10B981]/15 pb-3">
              <div className="min-w-0">
                <h3 id="more-menu-title" className="truncate text-base font-bold text-[#F4F7F5]">
                  {track.title}
                </h3>
                <p className="truncate text-xs text-[#9CA8A0]">
                  {track.artist} · {track.format}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSheet('none')}
                aria-label="Close options"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 space-y-1">
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveSheet('none');
                    onOpenSettings();
                  }}
                  className="flex w-full min-h-[46px] items-center justify-between gap-3 rounded-full px-4 text-sm font-semibold text-[#00FF66] bg-[#00FF66]/10 border border-[#00FF66]/35 hover:bg-[#00FF66]/18"
                >
                  <span className="flex items-center gap-3">
                    <Settings className="h-4 w-4 text-[#00FF66]" aria-hidden="true" />
                    <span>Settings</span>
                  </span>
                  <span className="text-xs text-[#9CA8A0]">Theme, Sleep, Backup</span>
                </button>
              )}

              <PWAInstallButton variant="menu-row" />

              <button
                type="button"
                onClick={handleOpenLyricsFromMenu}
                className="flex w-full min-h-[46px] items-center justify-between gap-3 rounded-full px-4 text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
              >
                <span className="flex items-center gap-3">
                  <FileText className="h-4 w-4 text-[#10B981]" />
                  <span>Lyrics</span>
                </span>
                <span className="text-xs text-[#9CA8A0]">
                  {parsedLyrics.lines.length > 0 ? 'Saved' : 'Add'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveSheet('none');
                  onOpenQueue?.('queue');
                }}
                className="flex w-full min-h-[46px] items-center justify-between gap-3 rounded-full px-4 text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
              >
                <span className="flex items-center gap-3">
                  <ListOrdered className="h-4 w-4 text-[#10B981]" />
                  <span>Playback Queue &amp; Queues</span>
                </span>
                <span className="font-mono-tabular text-xs text-[#9CA8A0]">
                  {resolvedQueue.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (onOpenEqualizer) {
                    setActiveSheet('none');
                    onOpenEqualizer();
                  } else {
                    setActiveSheet('eq');
                  }
                }}
                className="flex w-full min-h-[46px] items-center justify-between gap-3 rounded-full px-4 text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
              >
                <span className="flex items-center gap-3">
                  <SlidersHorizontal className="h-4 w-4 text-[#10B981]" />
                  <span>Equalizer</span>
                </span>
                {isEqCustomized && (
                  <span className="text-xs font-semibold text-[#00FF66]">Active</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveSheet('volume')}
                className="flex w-full min-h-[46px] items-center justify-between gap-3 rounded-full px-4 text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
              >
                <span className="flex items-center gap-3">
                  {volume === 0 ? (
                    <VolumeX className="h-4 w-4 text-[#10B981]" />
                  ) : (
                    <Volume2 className="h-4 w-4 text-[#10B981]" />
                  )}
                  <span>Volume</span>
                </span>
                <span className="font-mono-tabular text-xs text-[#00FF66]">
                  {Math.round(volume * 100)}%
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSheet('crossfade')}
                className="flex w-full min-h-[46px] items-center justify-between gap-3 rounded-full px-4 text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
              >
                <span className="flex items-center gap-3">
                  <AudioWaveform className="h-4 w-4 text-[#10B981]" />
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

              <div className="my-1.5 border-t border-[#10B981]/15" />

              <button
                type="button"
                onClick={() => setActiveSheet('info')}
                className="flex w-full min-h-[46px] items-center gap-3 rounded-full px-4 text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
              >
                <Info className="h-4 w-4 text-[#10B981]" />
                <span>Track Details & File Info</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveSheet('none');
                  onAddToPlaylist(track.id);
                }}
                className="flex w-full min-h-[46px] items-center gap-3 rounded-full px-4 text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
              >
                <ListPlus className="h-4 w-4 text-[#10B981]" />
                <span>Add to Playlist</span>
              </button>

              {onSetTrackRepeatCount && (
                <div className="rounded-3xl border border-[#10B981]/20 bg-[#040604]/75 px-4 py-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2.5 text-sm font-medium text-[#F4F7F5]">
                      <Repeat className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                      <span>Repeat Before Next</span>
                    </span>
                    <span className="font-mono-tabular text-xs font-semibold text-[#00FF66]">
                      {trackRepeatTarget}x
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {REPEAT_COUNT_PRESETS.map((cnt) => {
                      const active = trackRepeatTarget === cnt;
                      return (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => onSetTrackRepeatCount(track.id, cnt)}
                          className={`min-h-[34px] rounded-full px-3 text-xs font-mono-tabular font-semibold transition-colors ${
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
                        const parsed = Math.max(1, Math.min(99, Number(customRepeatInput) || 1));
                        onSetTrackRepeatCount(track.id, parsed);
                      }}
                      className="ml-auto flex items-center gap-1.5"
                    >
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={customRepeatInput}
                        onChange={(e) => setCustomRepeatInput(e.target.value)}
                        aria-label="Custom repeat count before next"
                        className="h-8 w-14 rounded-full border border-[#10B981]/25 bg-[#080D0A] px-2.5 text-center text-xs font-mono-tabular text-[#F4F7F5] focus:border-[#00FF66] focus:outline-none"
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

              <button
                type="button"
                onClick={() => {
                  setToolTab('ab');
                  setActiveSheet('tools');
                }}
                className="flex w-full min-w-0 min-h-[46px] items-center justify-between gap-3 rounded-full px-4 text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
              >
                <span className="flex min-w-0 flex-1 items-center gap-3">
                  <Wrench className="h-4 w-4 shrink-0 text-[#10B981]" />
                  <span className="truncate">Track Tools (A-B Loop, Speed, Repeat, Marks)</span>
                </span>
                {hasToolsActive && (
                  <span className="shrink-0 text-xs font-semibold text-[#00FF66]">Active</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveSheet('none');
                  onAddFilesClick();
                }}
                className="flex w-full min-h-[46px] items-center gap-3 rounded-full px-4 text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
              >
                <FolderPlus className="h-4 w-4 text-[#10B981]" />
                <span>Add Audio Files</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onResetTrackStats(track.id);
                  setActiveSheet('none');
                }}
                className="flex w-full min-h-[46px] items-center gap-3 rounded-full px-4 text-sm font-medium text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Reset Play Count & Duration</span>
              </button>

              <div className="my-1.5 border-t border-[#10B981]/15" />

              <button
                type="button"
                onClick={() => {
                  setActiveSheet('none');
                  if (onRequestDeleteTrack) {
                    onRequestDeleteTrack(track);
                  } else {
                    setConfirmDelete(true);
                    setActiveSheet('info');
                  }
                }}
                className="flex w-full min-h-[46px] items-center gap-3 rounded-full px-4 text-sm font-medium text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Delete</span>
              </button>

              {onShareTrack && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveSheet('none');
                    onShareTrack(track);
                  }}
                  className="flex w-full min-h-[46px] items-center gap-3 rounded-full px-4 text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
                >
                  <Share2 className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                  <span>Share</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sheet 2: Track Info & File Details */}
      {activeSheet === 'info' && track && (
        <div
          className="vp-backdrop-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setActiveSheet('none')}
        >
          <div
            className="vp-sheet-in vp-scroll-smooth w-full max-w-md max-h-[85vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-6 shadow-2xl pb-safe"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="track-info-title"
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#00FF66]">Offline File Metadata</p>
                <h3 id="track-info-title" className="mt-0.5 text-lg font-bold text-[#F4F7F5]">
                  Track Info
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveSheet('none')}
                aria-label="Close track info"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <dl className="mt-5 divide-y divide-[#10B981]/15 text-sm">
              <div className="flex items-start justify-between gap-4 py-2.5">
                <dt className="text-[#9CA8A0] shrink-0">Title</dt>
                <dd className="text-right font-medium text-[#F4F7F5] break-all">{track.title}</dd>
              </div>
              <div className="flex items-start justify-between gap-4 py-2.5">
                <dt className="text-[#9CA8A0] shrink-0">Artist</dt>
                <dd className="text-right font-medium text-[#F4F7F5] break-words">
                  {track.artist || 'Unknown Artist'}
                </dd>
              </div>
              {track.album && (
                <div className="flex items-start justify-between gap-4 py-2.5">
                  <dt className="text-[#9CA8A0] shrink-0">Album</dt>
                  <dd className="text-right text-[#F4F7F5] break-words">{track.album}</dd>
                </div>
              )}
              <div className="flex items-start justify-between gap-4 py-2.5">
                <dt className="text-[#9CA8A0] shrink-0">File Name</dt>
                <dd className="text-right font-mono-tabular text-xs text-[#F4F7F5] break-all">
                  {track.fileName}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4 py-2.5">
                <dt className="text-[#9CA8A0] shrink-0">Folder / Source</dt>
                <dd className="text-right text-xs text-[#10B981] break-all">
                  {track.sourcePath || 'Device Storage'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-[#9CA8A0]">Format & Size</dt>
                <dd className="font-mono-tabular text-xs text-[#F4F7F5]">
                  {track.format} · {formatBytes(track.fileSize)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-[#9CA8A0]">Duration</dt>
                <dd className="font-mono-tabular text-[#F4F7F5]">
                  {formatDuration(totalDuration)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-[#9CA8A0]">Play Count</dt>
                <dd className="font-mono-tabular font-semibold text-[#00FF66]">
                  {track.playCount} {track.playCount === 1 ? 'play' : 'plays'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-[#9CA8A0]">Listening Time</dt>
                <dd className="font-mono-tabular font-semibold text-[#00FF66]">
                  {formatListeningTime(track.totalListenSeconds)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-[#9CA8A0]">Last Played</dt>
                <dd className="font-mono-tabular text-xs text-[#9CA8A0]">
                  {formatRelativeTime(track.lastPlayedAt)}
                </dd>
              </div>
              {track.notes?.trim() && (
                <div className="py-2.5 space-y-1">
                  <dt className="text-[#9CA8A0]">Notes</dt>
                  <dd className="whitespace-pre-wrap text-xs leading-relaxed text-[#F4F7F5]">
                    {track.notes.trim()}
                  </dd>
                </div>
              )}
              {track.lyrics?.trim() && (
                <div className="py-2.5 space-y-1.5">
                  <dt className="text-[#9CA8A0]">Lyrics</dt>
                  <dd className="max-h-36 overflow-y-auto rounded-2xl border border-[#10B981]/15 bg-[#040604]/70 p-3 whitespace-pre-wrap text-xs leading-relaxed text-[#F4F7F5]">
                    {track.lyrics.trim()}
                  </dd>
                </div>
              )}
            </dl>

            <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-[#10B981]/15 pt-4">
              <button
                type="button"
                onClick={() => {
                  onResetTrackStats(track.id);
                  setActiveSheet('none');
                }}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#10B981]/25 bg-[#040604]/80 px-3 text-xs font-medium text-[#9CA8A0] hover:border-[#00FF66]/45 hover:text-[#F4F7F5]"
              >
                <RotateCcw className="h-4 w-4 shrink-0" />
                <span>Reset Stats</span>
              </button>

              {confirmDelete ? (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(false);
                    setActiveSheet('none');
                    onDeleteTrack(track.id);
                  }}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#00FF66] px-3 text-xs font-semibold text-[#040604]"
                >
                  <Trash2 className="h-4 w-4 shrink-0" />
                  <span>Confirm Delete</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#10B981]/25 bg-[#040604]/80 px-3 text-xs font-medium text-[#9CA8A0] hover:border-[#00FF66]/45 hover:text-[#F4F7F5]"
                >
                  <Trash2 className="h-4 w-4 shrink-0" />
                  <span>Delete File</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sheet 3: Volume Control Sheet */}
      {activeSheet === 'volume' && (
        <div
          className="vp-backdrop-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setActiveSheet('none')}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-6 shadow-2xl pb-safe"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="volume-sheet-title"
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#00FF66]">Output Level</p>
                <h3 id="volume-sheet-title" className="text-lg font-bold text-[#F4F7F5]">
                  Volume Control
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveSheet('none')}
                aria-label="Close volume control"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 flex items-center gap-3 rounded-full border border-[#10B981]/25 bg-[#040604]/85 px-4 py-3">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={volume === 0 ? 'Unmute audio' : 'Mute audio'}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#00FF66] hover:bg-[#10B981]/15"
              >
                {volume === 0 ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={volume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                aria-label="Playback volume"
                className="vault-range flex-1"
                style={{
                  background: `linear-gradient(to right, var(--vp-accent) 0%, var(--vp-accent) ${volume * 100}%, rgba(var(--vp-secondary-rgb), 0.2) ${volume * 100}%, rgba(var(--vp-secondary-rgb), 0.2) 100%)`,
                  height: '5px',
                  borderRadius: '9999px',
                }}
              />
              <span className="w-11 text-right text-sm font-mono-tabular font-semibold text-[#00FF66]">
                {Math.round(volume * 100)}%
              </span>
            </div>
          </div>
        </div>
      )}



      {/* Sheet 5: Equalizer & Visualizer Controls */}
      {activeSheet === 'eq' && (
        <div
          className="vp-backdrop-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setActiveSheet('none')}
        >
          <div
            className="vp-sheet-in vp-scroll-smooth w-full max-w-md max-h-[85vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-6 shadow-2xl pb-safe"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="eq-sheet-title"
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#00FF66]">Audio DSP & Visuals</p>
                <h3 id="eq-sheet-title" className="mt-0.5 text-lg font-bold text-[#F4F7F5]">
                  Equalizer & Visualizer
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveSheet('none')}
                aria-label="Close equalizer"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 flex items-center justify-between gap-4 rounded-2xl border border-[#10B981]/20 bg-[#040604]/80 px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-[#F4F7F5]">Live Spectrum Visualizer</p>
                <p className="text-xs text-[#9CA8A0]">Real-time emerald frequency bars</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={visualizerEnabled}
                onClick={onToggleVisualizer}
                className={`min-h-[38px] min-w-[68px] rounded-xl px-3 text-xs font-semibold transition-colors ${
                  visualizerEnabled
                    ? 'bg-[#00FF66] text-[#040604]'
                    : 'border border-[#10B981]/25 bg-[#080D0A] text-[#9CA8A0]'
                }`}
              >
                {visualizerEnabled ? 'On' : 'Off'}
              </button>
            </div>

            <div className="mt-5 space-y-2.5">
              <p className="text-xs font-medium text-[#9CA8A0]">Equalizer Presets</p>
              <div className="flex flex-wrap gap-2">
                {EQ_PRESETS.map((preset) => {
                  const active = eqPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectEqPreset(preset.id)}
                      className={`min-h-[36px] rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#00FF66] text-[#040604]'
                          : 'border border-[#10B981]/25 bg-[#040604]/70 text-[#9CA8A0] hover:text-[#F4F7F5]'
                      }`}
                    >
                      {preset.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-5 space-y-3 rounded-2xl border border-[#10B981]/20 bg-[#040604]/70 p-4">
              {EQ_BANDS.map((band, idx) => {
                const db = eqGains[idx] ?? 0;
                const pct = ((db + 12) / 24) * 100;
                return (
                  <div key={band.label} className="flex items-center gap-3">
                    <span className="w-12 text-xs font-mono-tabular text-[#9CA8A0]">
                      {band.label}
                    </span>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={1}
                      value={db}
                      onChange={(e) => onChangeEqBand(idx, Number(e.target.value))}
                      aria-label={`${band.label} equalizer gain`}
                      className="vault-range flex-1"
                      style={{
                        background: `linear-gradient(to right, var(--vp-secondary) 0%, var(--vp-accent) ${pct}%, rgba(var(--vp-secondary-rgb), 0.2) ${pct}%, rgba(var(--vp-secondary-rgb), 0.2) 100%)`,
                        height: '4px',
                        borderRadius: '9999px',
                      }}
                    />
                    <span className="w-12 text-right text-xs font-mono-tabular text-[#00FF66]">
                      {db > 0 ? `+${db}dB` : `${db}dB`}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Sheet 6: Track Tools (A-B Repeat, Speed/Pitch, Bookmarks) */}
      {activeSheet === 'tools' && track && (
        <div
          className="vp-backdrop-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setActiveSheet('none')}
        >
          <div
            className="vp-sheet-in vp-scroll-smooth flex max-h-[86vh] w-full max-w-md flex-col rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-6 shadow-2xl pb-safe"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="track-tools-title"
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#00FF66]">Offline Playback Suite</p>
                <h3 id="track-tools-title" className="mt-0.5 text-lg font-bold text-[#F4F7F5]">
                  Track Tools
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveSheet('none')}
                aria-label="Close track tools"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div
              role="tablist"
              aria-label="Track tools sections"
              className="mt-4 grid grid-cols-5 gap-1 rounded-full border border-[#10B981]/20 bg-[#040604]/85 p-1"
            >
              {(
                [
                  {id: 'ab', label: 'A-B Loop', icon: Repeat},
                  {id: 'speed', label: 'Speed', icon: Gauge},
                  {id: 'repeat', label: 'Repeat', icon: RotateCcw},
                  {id: 'bookmarks', label: 'Marks', icon: Bookmark},
                  {id: 'crossfade', label: 'Fade', icon: AudioWaveform},
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = toolTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setToolTab(tab.id)}
                    className={`flex min-h-[40px] items-center justify-center gap-1 rounded-full px-1 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#00FF66] text-[#040604]'
                        : 'text-[#9CA8A0] hover:text-[#F4F7F5]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex-1 overflow-y-auto pr-1">
              {toolTab === 'ab' && (
                <div className="rounded-3xl border border-[#10B981]/20 bg-[#040604]/75 p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#9CA8A0]">Loop Status</span>
                    <span
                      className={`font-mono-tabular font-semibold ${
                        abLoop.active ? 'text-[#00FF66]' : 'text-[#9CA8A0]'
                      }`}
                    >
                      {abLoop.active
                        ? 'Active'
                        : abLoop.start !== null
                          ? 'Point A Set'
                          : 'Inactive'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-center">
                    <div className="rounded-full border border-[#10B981]/20 bg-[#080D0A] p-3">
                      <p className="text-[11px] text-[#9CA8A0]">Point A</p>
                      <p className="mt-1 text-base font-bold font-mono-tabular text-[#00FF66]">
                        {abLoop.start !== null ? formatDuration(abLoop.start) : '--:--'}
                      </p>
                    </div>
                    <div className="rounded-full border border-[#10B981]/20 bg-[#080D0A] p-3">
                      <p className="text-[11px] text-[#9CA8A0]">Point B</p>
                      <p className="mt-1 text-base font-bold font-mono-tabular text-[#00FF66]">
                        {abLoop.end !== null ? formatDuration(abLoop.end) : '--:--'}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={onSetLoopStart}
                      className="min-h-[44px] rounded-full border border-[#00FF66]/40 bg-[#00FF66]/12 px-3 text-xs font-semibold text-[#00FF66] hover:bg-[#00FF66] hover:text-[#040604]"
                    >
                      Set A ({formatDuration(clampedCurrent)})
                    </button>
                    <button
                      type="button"
                      onClick={onSetLoopEnd}
                      className="min-h-[44px] rounded-full border border-[#00FF66]/40 bg-[#00FF66]/12 px-3 text-xs font-semibold text-[#00FF66] hover:bg-[#00FF66] hover:text-[#040604]"
                    >
                      Set B ({formatDuration(clampedCurrent)})
                    </button>
                  </div>

                  <div className="flex items-center gap-2.5">
                    {abLoop.start !== null && (
                      <button
                        type="button"
                        onClick={() => onSeek(abLoop.start!)}
                        className="min-h-[40px] flex-1 rounded-full border border-[#10B981]/25 bg-[#080D0A] px-3 text-xs font-medium text-[#F4F7F5] hover:border-[#00FF66]/50 hover:text-[#00FF66]"
                      >
                        Jump to A
                      </button>
                    )}
                    {(abLoop.start !== null || abLoop.end !== null) && (
                      <button
                        type="button"
                        onClick={onClearABLoop}
                        className="min-h-[40px] flex-1 rounded-full border border-[#10B981]/25 bg-[#080D0A] px-3 text-xs font-medium text-[#9CA8A0] hover:border-[#00FF66]/50 hover:text-[#F4F7F5]"
                      >
                        Clear Loop
                      </button>
                    )}
                  </div>
                </div>
              )}

              {toolTab === 'speed' && (
                <div className="rounded-3xl border border-[#10B981]/20 bg-[#040604]/75 p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[#9CA8A0]">Playback Speed</span>
                    <span className="text-base font-bold font-mono-tabular text-[#00FF66]">
                      {playbackRate.toFixed(2)}x
                    </span>
                  </div>

                  <input
                    type="range"
                    min={0.5}
                    max={2}
                    step={0.05}
                    value={playbackRate}
                    onChange={(e) => onSetPlaybackRate(Number(e.target.value))}
                    aria-label="Playback speed"
                    className="vault-range w-full"
                    style={{
                      background: `linear-gradient(to right, var(--vp-secondary) 0%, var(--vp-accent) ${((playbackRate - 0.5) / 1.5) * 100}%, rgba(var(--vp-secondary-rgb), 0.2) ${((playbackRate - 0.5) / 1.5) * 100}%, rgba(var(--vp-secondary-rgb), 0.2) 100%)`,
                      height: '4px',
                      borderRadius: '9999px',
                    }}
                  />

                  <div className="grid grid-cols-5 gap-1.5">
                    {SPEED_PRESETS.map((rate) => {
                      const active = Math.abs(playbackRate - rate) < 0.01;
                      return (
                        <button
                          key={rate}
                          type="button"
                          onClick={() => onSetPlaybackRate(rate)}
                          className={`min-h-[38px] rounded-full text-xs font-mono-tabular font-semibold transition-colors ${
                            active
                              ? 'bg-[#00FF66] text-[#040604]'
                              : 'border border-[#10B981]/25 bg-[#080D0A] text-[#9CA8A0] hover:text-[#F4F7F5]'
                          }`}
                        >
                          {rate}x
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between gap-4 border-t border-[#10B981]/15 pt-3">
                    <div>
                      <p className="text-sm font-semibold text-[#F4F7F5]">Lock Original Pitch</p>
                      <p className="text-xs text-[#9CA8A0]">Disable to shift pitch with speed</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={preservesPitch}
                      onClick={onTogglePreservesPitch}
                      className={`min-h-[38px] min-w-[68px] rounded-full px-3 text-xs font-semibold transition-colors ${
                        preservesPitch
                          ? 'bg-[#00FF66] text-[#040604]'
                          : 'border border-[#10B981]/25 bg-[#080D0A] text-[#9CA8A0]'
                      }`}
                    >
                      {preservesPitch ? 'Locked' : 'Pitch'}
                    </button>
                  </div>
                </div>
              )}

              {toolTab === 'repeat' && (
                <div className="rounded-3xl border border-[#10B981]/20 bg-[#040604]/75 p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-[#F4F7F5]">Repeat Before Next Track</p>
                      <p className="text-[11px] text-[#9CA8A0]">
                        Play this song multiple times before advancing
                      </p>
                    </div>
                    <span className="font-mono-tabular text-base font-bold text-[#00FF66]">
                      {trackRepeatTarget > 1
                        ? `${trackRepeatIteration}/${trackRepeatTarget}x`
                        : `${trackRepeatTarget}x`}
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {REPEAT_COUNT_PRESETS.map((cnt) => {
                      const active = trackRepeatTarget === cnt;
                      return (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => onSetTrackRepeatCount?.(track.id, cnt)}
                          className={`min-h-[40px] rounded-full text-xs font-mono-tabular font-semibold transition-colors ${
                            active
                              ? 'bg-[#00FF66] text-[#040604]'
                              : 'border border-[#10B981]/25 bg-[#080D0A] text-[#9CA8A0] hover:text-[#F4F7F5]'
                          }`}
                        >
                          {cnt}x
                        </button>
                      );
                    })}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const parsed = Math.max(1, Math.min(99, Number(customRepeatInput) || 1));
                      onSetTrackRepeatCount?.(track.id, parsed);
                    }}
                    className="flex items-center gap-2 pt-1 border-t border-[#10B981]/15"
                  >
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={customRepeatInput}
                      onChange={(e) => setCustomRepeatInput(e.target.value)}
                      aria-label="Custom repeat count"
                      className="min-h-[42px] w-24 rounded-full border border-[#10B981]/25 bg-[#080D0A] px-4 text-sm font-mono-tabular text-[#F4F7F5] focus:border-[#00FF66] focus:outline-none"
                    />
                    <span className="text-xs text-[#9CA8A0]">repeats</span>
                    <button
                      type="submit"
                      className="ml-auto inline-flex min-h-[42px] items-center rounded-full border border-[#00FF66]/45 bg-[#00FF66]/12 px-4 text-xs font-semibold text-[#00FF66] hover:bg-[#00FF66] hover:text-[#040604]"
                    >
                      Apply Count
                    </button>
                  </form>
                </div>
              )}

              {toolTab === 'bookmarks' && (
                <div className="space-y-4">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const clean =
                        bookmarkLabel.trim() || `Marker @ ${formatDuration(clampedCurrent)}`;
                      onAddBookmark(track.id, clampedCurrent, clean);
                      setBookmarkLabel('');
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={bookmarkLabel}
                      onChange={(e) => setBookmarkLabel(e.target.value)}
                      placeholder={`Note at ${formatDuration(clampedCurrent)}...`}
                      className="min-h-[44px] flex-1 rounded-full border border-[#10B981]/25 bg-[#040604] px-4 text-sm text-[#F4F7F5] placeholder-[#5F6E65] focus:border-[#00FF66] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#00FF66] px-4 text-xs font-semibold text-[#040604] hover:opacity-90 whitespace-nowrap shrink-0"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Mark</span>
                    </button>
                  </form>

                  <div className="space-y-2">
                    {!track.bookmarks || track.bookmarks.length === 0 ? (
                      <p className="rounded-full border border-[#10B981]/15 bg-[#040604]/60 py-4 text-center text-xs text-[#9CA8A0]">
                        No bookmarks saved for this track yet.
                      </p>
                    ) : (
                      track.bookmarks.map((bm) => (
                        <div
                          key={bm.id}
                          className="flex items-center justify-between gap-3 rounded-full border border-[#10B981]/20 bg-[#040604]/75 px-4 py-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => onSeek(bm.time)}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          >
                            <span className="shrink-0 font-mono-tabular text-xs font-bold text-[#00FF66]">
                              {formatDuration(bm.time)}
                            </span>
                            <span className="truncate text-sm text-[#F4F7F5]">{bm.label}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteBookmark(track.id, bm.id)}
                            aria-label={`Delete bookmark ${bm.label}`}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#5F6E65] hover:text-[#F4F7F5]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
              {toolTab === 'crossfade' && (
                <CrossfadeControls
                  crossfadeSeconds={crossfadeSeconds}
                  isCrossfading={isCrossfading}
                  onChangeCrossfade={onSetCrossfadeSeconds}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sheet 7: Crossfade Controls */}
      {activeSheet === 'crossfade' && (
        <div
          className="vp-backdrop-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/80 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setActiveSheet('none')}
        >
          <div
            className="vp-sheet-in vp-scroll-smooth w-full max-w-md max-h-[86vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-6 shadow-2xl pb-safe"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="crossfade-sheet-title"
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#10B981]/15">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#10B981]/30 bg-[#040604] text-[#00FF66]">
                  <AudioWaveform className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#00FF66]">Playback Transition</p>
                  <h3 id="crossfade-sheet-title" className="text-lg font-bold text-[#F4F7F5]">
                    Crossfade
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveSheet('none')}
                aria-label="Close crossfade settings"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4">
              <CrossfadeControls
                crossfadeSeconds={crossfadeSeconds}
                isCrossfading={isCrossfading}
                onChangeCrossfade={onSetCrossfadeSeconds}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
