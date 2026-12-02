import React, {useEffect, useMemo, useState} from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  AudioWaveform,
  Calendar,
  Check,
  Clock,
  Disc3,
  FolderPlus,
  Heart,
  History,
  ListMusic,
  ListOrdered,
  MoreHorizontal,
  Music2,
  Play,
  Plus,
  PlusCircle,
  Save,
  Search,
  Shuffle,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  BuiltinPlaylistId,
  CustomPlaylist,
  MonthlyHistorySnapshot,
  PlaylistSelection,
  QueuePlayContext,
  TrackMenuToolAction,
  TrackMeta,
} from '../types/music';
import {formatDuration, formatListeningTime, formatRelativeTime} from '../utils/audioMetadata';
import {MAX_MONTHLY_SNAPSHOT_TRACKS} from '../utils/historySnapshots';
import {TrackRow} from '../components/TrackRow';

type SmartTimeFilter = '3d' | '7d' | '14d' | '30d' | '1y' | 'all';

const SMART_TIME_RANGE_OPTIONS: Array<{
  id: SmartTimeFilter;
  label: string;
  days: number | null;
}> = [
  {id: '3d', label: '3 Day', days: 3},
  {id: '7d', label: '7 Day', days: 7},
  {id: '14d', label: '14 Day', days: 14},
  {id: '30d', label: '30 Day', days: 30},
  {id: '1y', label: '1 Year', days: 365},
  {id: 'all', label: 'All Time', days: null},
];

const SMART_LIST_IDS = new Set<BuiltinPlaylistId>([
  'recently-added',
  'recently-played',
  'not-played',
  'most-played',
]);

type AllSongsSort =
  | 'recently-added'
  | 'title-asc'
  | 'title-desc'
  | 'longest'
  | 'shortest'
  | 'most-played'
  | 'least-played';

const ALL_SONGS_SORT_OPTIONS: Array<{
  id: AllSongsSort;
  label: string;
  shortLabel: string;
  hint: string;
}> = [
  {
    id: 'recently-added',
    label: 'Recently Added',
    shortLabel: 'Recent',
    hint: 'Newest imports first',
  },
  {
    id: 'title-asc',
    label: 'Title Ascending (A–Z)',
    shortLabel: 'Title A–Z',
    hint: 'Alphabetical A to Z',
  },
  {
    id: 'title-desc',
    label: 'Title Descending (Z–A)',
    shortLabel: 'Title Z–A',
    hint: 'Alphabetical Z to A',
  },
  {
    id: 'longest',
    label: 'Longest Song',
    shortLabel: 'Longest',
    hint: 'Longest duration first',
  },
  {
    id: 'shortest',
    label: 'Shortest Song',
    shortLabel: 'Shortest',
    hint: 'Shortest duration first',
  },
  {
    id: 'most-played',
    label: 'Most Played (High to Low)',
    shortLabel: 'Most Played',
    hint: 'Highest play count first',
  },
  {
    id: 'least-played',
    label: 'Least Played (Low to High)',
    shortLabel: 'Least Played',
    hint: 'Lowest play count first',
  },
];

interface PlaylistsViewProps {
  tracks: TrackMeta[];
  customPlaylists: CustomPlaylist[];
  selectedPlaylistSelection: PlaylistSelection | null;
  onSelectPlaylist: (selection: PlaylistSelection | null) => void;
  currentTrackId: string | null;
  isPlaying: boolean;
  onPlayTrack: (trackId: string, queueIds?: string[], queueContext?: QueuePlayContext) => void;
  onQueueNext: (trackId: string) => void;
  onAddToPlaylist: (trackId: string) => void;
  onOpenCreateModal: () => void;
  onDeleteCustomPlaylist: (playlistId: string) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  onAddTrackToCustomPlaylist: (playlistId: string, trackId: string) => void;
  onTrackAction: (action: TrackMenuToolAction, track: TrackMeta) => void;
  crossfadeSeconds?: number;
  onOpenCrossfade?: () => void;
  onAddListAfterCurrentPlay?: (trackIds: string[]) => void;
  onQueueCurrentPlay?: () => void;
  historySnapshots?: MonthlyHistorySnapshot[];
  historyAutoSaveEnabled?: boolean;
  onToggleHistoryAutoSave?: (enabled: boolean) => void;
  onSaveHistorySnapshotNow?: () => void;
  onDeleteHistorySnapshot?: (snapshotId: string) => void;
  markedTrackIds?: string[];
  onLongPressMarkTrack?: (trackId: string) => void;
  onToggleMarkTrack?: (trackId: string) => void;
  onSetTrackRepeatCount?: (trackId: string, count: number) => void;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
}

interface BuiltinCollection {
  id: BuiltinPlaylistId;
  title: string;
  subtitle: string;
  description: string;
  tracks: TrackMeta[];
  countLabel: string;
  icon: React.ComponentType<{className?: string; 'aria-hidden'?: boolean}>;
  highlight?: boolean;
  showListenStats?: boolean;
}

export const PlaylistsView: React.FC<PlaylistsViewProps> = ({
  tracks,
  customPlaylists,
  selectedPlaylistSelection,
  onSelectPlaylist,
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onQueueNext,
  onAddToPlaylist,
  onOpenCreateModal,
  onDeleteCustomPlaylist,
  onRemoveTrackFromPlaylist,
  onAddTrackToCustomPlaylist,
  onTrackAction,
  crossfadeSeconds = 0,
  onOpenCrossfade,
  onAddListAfterCurrentPlay,
  onQueueCurrentPlay,
  historySnapshots = [],
  historyAutoSaveEnabled = false,
  onToggleHistoryAutoSave,
  onSaveHistorySnapshotNow,
  onDeleteHistorySnapshot,
  markedTrackIds = [],
  onLongPressMarkTrack,
  onToggleMarkTrack,
  onSetTrackRepeatCount,
  onRegisterBackHandler,
}) => {
  const [showAddTracksDrawer, setShowAddTracksDrawer] = useState(false);
  const [smartTimeFilter, setSmartTimeFilter] = useState<SmartTimeFilter>('all');
  const [allSongsSort, setAllSongsSort] = useState<AllSongsSort>('recently-added');
  const [sectionMenuOpen, setSectionMenuOpen] = useState(false);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const selectedKey = selectedPlaylistSelection
    ? `${selectedPlaylistSelection.type}:${selectedPlaylistSelection.id}`
    : '';

  useEffect(() => {
    setSmartTimeFilter('all');
    setAllSongsSort('recently-added');
    setSectionMenuOpen(false);
    setSortMenuOpen(false);
    setShowAddTracksDrawer(false);
    setSelectedSnapshotId(null);
    setSearchOpen(false);
    setSearchQuery('');
  }, [selectedKey]);

  useEffect(() => {
    setSearchOpen(false);
    setSearchQuery('');
  }, [selectedSnapshotId]);

  useEffect(() => {
    if (!onRegisterBackHandler) return;
    const hasNestedUi =
      sectionMenuOpen ||
      sortMenuOpen ||
      showAddTracksDrawer ||
      searchOpen ||
      selectedSnapshotId !== null;
    if (!hasNestedUi) {
      onRegisterBackHandler(null);
      return;
    }
    onRegisterBackHandler(() => {
      if (sectionMenuOpen) {
        setSectionMenuOpen(false);
        return true;
      }
      if (sortMenuOpen) {
        setSortMenuOpen(false);
        return true;
      }
      if (showAddTracksDrawer) {
        setShowAddTracksDrawer(false);
        return true;
      }
      if (searchOpen) {
        setSearchQuery('');
        setSearchOpen(false);
        return true;
      }
      if (selectedSnapshotId !== null) {
        setSelectedSnapshotId(null);
        return true;
      }
      return false;
    });
    return () => onRegisterBackHandler(null);
  }, [
    sectionMenuOpen,
    sortMenuOpen,
    showAddTracksDrawer,
    searchOpen,
    selectedSnapshotId,
    onRegisterBackHandler,
  ]);

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const toggleSearch = () => {
    setSearchOpen((prev) => {
      if (prev) {
        setSearchQuery('');
      }
      return !prev;
    });
  };

  const closeSearch = () => {
    setSearchQuery('');
    setSearchOpen(false);
  };

  const builtinCollections = useMemo<Record<BuiltinPlaylistId, BuiltinCollection>>(() => {
    const allSongs = [...tracks];

    const favoriteSongs = tracks.filter((t) => Boolean(t.isFavorite));

    const recentlyAdded = [...tracks].sort((a, b) => b.addedAt - a.addedAt);

    const recentlyPlayed = tracks
      .filter((t) => t.lastPlayedAt !== null)
      .sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0));

    const mostPlayed = tracks
      .filter((t) => t.playCount > 0)
      .sort((a, b) => {
        if (b.playCount !== a.playCount) return b.playCount - a.playCount;
        return b.totalListenSeconds - a.totalListenSeconds;
      });

    const notPlayed = tracks
      .filter((t) => t.playCount === 0)
      .sort((a, b) => b.addedAt - a.addedAt);

    const myHistory = tracks
      .filter((t) => t.playCount > 0 || t.lastPlayedAt !== null || t.totalListenSeconds > 0)
      .sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0));

    const totalHistorySeconds = myHistory.reduce((acc, t) => acc + t.totalListenSeconds, 0);

    return {
      all: {
        id: 'all',
        title: 'All Songs',
        subtitle: 'Complete Offline Library',
        description: 'Every local audio track and recording saved in your offline vault.',
        tracks: allSongs,
        countLabel: `${allSongs.length} ${allSongs.length === 1 ? 'song' : 'songs'}`,
        icon: Disc3,
        highlight: true,
      },
      favorite: {
        id: 'favorite',
        title: 'Favorite Songs',
        subtitle: 'Hearted Tracks',
        description: 'Songs and recordings you marked as favorites.',
        tracks: favoriteSongs,
        countLabel: `${favoriteSongs.length} ${favoriteSongs.length === 1 ? 'song' : 'songs'}`,
        icon: Heart,
      },
      'recently-added': {
        id: 'recently-added',
        title: 'Recently Added',
        subtitle: 'Newest Imports',
        description: 'Audio files sorted from newest to oldest import date.',
        tracks: recentlyAdded,
        countLabel: `${recentlyAdded.length} ${recentlyAdded.length === 1 ? 'song' : 'songs'}`,
        icon: FolderPlus,
      },
      'recently-played': {
        id: 'recently-played',
        title: 'Recently Played',
        subtitle: 'Latest Playback',
        description: 'Tracks ordered by when you last listened to them.',
        tracks: recentlyPlayed,
        countLabel: `${recentlyPlayed.length} ${recentlyPlayed.length === 1 ? 'song' : 'songs'}`,
        icon: Clock,
      },
      'most-played': {
        id: 'most-played',
        title: 'Most Played',
        subtitle: 'Top Rotation',
        description: 'Your highest-rotation tracks ranked by play count and listen time.',
        tracks: mostPlayed,
        countLabel: `${mostPlayed.length} ${mostPlayed.length === 1 ? 'song' : 'songs'}`,
        icon: TrendingUp,
        showListenStats: true,
      },
      'not-played': {
        id: 'not-played',
        title: 'Not Played',
        subtitle: 'Zero Plays',
        description: 'Imported tracks waiting for their first playback.',
        tracks: notPlayed,
        countLabel: `${notPlayed.length} ${notPlayed.length === 1 ? 'song' : 'songs'}`,
        icon: Music2,
      },
      history: {
        id: 'history',
        title: 'My History',
        subtitle:
          totalHistorySeconds > 0
            ? `${formatListeningTime(totalHistorySeconds)} listened`
            : 'Playback Log',
        description: 'Complete offline listening history across your local vault.',
        tracks: myHistory,
        countLabel:
          totalHistorySeconds > 0
            ? `${myHistory.length} · ${formatListeningTime(totalHistorySeconds)}`
            : `${myHistory.length} played`,
        icon: History,
        showListenStats: true,
      },
    };
  }, [tracks]);

  // Detail View for Built-in or Custom Playlist
  if (selectedPlaylistSelection) {
    const builtin =
      selectedPlaylistSelection.type === 'builtin'
        ? builtinCollections[selectedPlaylistSelection.id]
        : null;
    const customPl =
      selectedPlaylistSelection.type === 'custom'
        ? customPlaylists.find((p) => p.id === selectedPlaylistSelection.id)
        : null;

    if (builtin && SMART_LIST_IDS.has(builtin.id)) {
      const isMostPlayed = builtin.id === 'most-played';
      const selectedRange =
        SMART_TIME_RANGE_OPTIONS.find((opt) => opt.id === smartTimeFilter) ??
        SMART_TIME_RANGE_OPTIONS[SMART_TIME_RANGE_OPTIONS.length - 1];
      const cutoffMs =
        selectedRange.days !== null
          ? Date.now() - selectedRange.days * 24 * 60 * 60 * 1000
          : null;

      const timeFilteredTracks = (() => {
        if (builtin.id === 'recently-added') {
          return tracks
            .filter((t) => (cutoffMs === null ? true : t.addedAt >= cutoffMs))
            .sort((a, b) => b.addedAt - a.addedAt);
        }
        if (builtin.id === 'recently-played') {
          return tracks
            .filter(
              (t) =>
                t.lastPlayedAt !== null && (cutoffMs === null || t.lastPlayedAt >= cutoffMs),
            )
            .sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0));
        }
        if (builtin.id === 'not-played') {
          return tracks
            .filter(
              (t) => t.playCount === 0 && (cutoffMs === null || t.addedAt >= cutoffMs),
            )
            .sort((a, b) => b.addedAt - a.addedAt);
        }
        // most-played: strictly sorted highest playCount down to lowest
        return tracks
          .filter(
            (t) =>
              t.playCount > 0 &&
              (cutoffMs === null || (t.lastPlayedAt ?? t.addedAt) >= cutoffMs),
          )
          .sort((a, b) => {
            if (b.playCount !== a.playCount) return b.playCount - a.playCount;
            if (b.totalListenSeconds !== a.totalListenSeconds) {
              return b.totalListenSeconds - a.totalListenSeconds;
            }
            return (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0);
          });
      })();

      const filteredTracks = normalizedSearch
        ? timeFilteredTracks.filter(
            (t) =>
              t.title.toLowerCase().includes(normalizedSearch) ||
              t.artist.toLowerCase().includes(normalizedSearch),
          )
        : timeFilteredTracks;

      const totalSec = filteredTracks.reduce((acc, t) => acc + t.duration, 0);

      const smartQueueContext: QueuePlayContext = {
        contextKey: `playlist:${builtin.id}:${smartTimeFilter}`,
        name:
          smartTimeFilter === 'all'
            ? builtin.title
            : `${builtin.title} (${selectedRange.label})`,
      };

      const handlePlayAll = () => {
        if (filteredTracks.length === 0) return;
        onPlayTrack(
          filteredTracks[0].id,
          filteredTracks.map((t) => t.id),
          smartQueueContext,
        );
      };

      const handleShuffle = () => {
        if (filteredTracks.length === 0) return;
        const shuffled = [...filteredTracks].sort(() => Math.random() - 0.5).map((t) => t.id);
        onPlayTrack(shuffled[0], shuffled, smartQueueContext);
      };

      const handleResetFilter = () => {
        setSmartTimeFilter('all');
      };

      const getSubtitleExtra = (t: TrackMeta): string | undefined => {
        switch (builtin.id) {
          case 'recently-added':
            return `Added ${formatRelativeTime(t.addedAt)}`;
          case 'recently-played':
            return `Played ${formatRelativeTime(t.lastPlayedAt)}`;
          case 'not-played':
            return `Unplayed · Added ${formatRelativeTime(t.addedAt)}`;
          case 'most-played':
            return t.totalListenSeconds > 0
              ? `${formatListeningTime(t.totalListenSeconds)} listened`
              : formatRelativeTime(t.lastPlayedAt);
          default:
            return undefined;
        }
      };

      return (
        <div className="w-full min-w-0 max-w-full space-y-4 overflow-x-hidden">
          {/* Top Back Header with Section Title */}
          <header className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onSelectPlaylist(null)}
              aria-label="Back to Playlists"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#10B981]/25 bg-[#080D0A]/85 text-[#F4F7F5] transition-colors hover:border-[#00FF66]/55 hover:text-[#00FF66]"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xl sm:text-2xl font-bold tracking-tight text-[#F4F7F5]">
                {builtin.title}
              </h1>
              <p className="truncate text-xs text-[#9CA8A0]">{builtin.subtitle}</p>
            </div>
          </header>

          {/* Time-Range Filter Controls */}
          <div
            role="tablist"
            aria-label={`${builtin.title} time range filter`}
            className="flex items-center gap-2 overflow-x-auto pb-1"
          >
            {SMART_TIME_RANGE_OPTIONS.map((opt) => {
              const active = smartTimeFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSmartTimeFilter(opt.id)}
                  className={`min-h-[40px] rounded-full px-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#00FF66] text-[#040604]'
                      : 'border border-[#10B981]/25 bg-[#080D0A]/80 text-[#9CA8A0] hover:border-[#00FF66]/45 hover:text-[#F4F7F5]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Summary Line + Compact Search & Section Menu */}
          <div className="flex items-center justify-between gap-3 rounded-full border border-[#10B981]/20 bg-[#080D0A]/80 px-4 py-2 backdrop-blur-xl">
            <p className="min-w-0 truncate text-xs sm:text-sm font-mono-tabular text-[#9CA8A0]">
              <span className="font-semibold text-[#F4F7F5]">{filteredTracks.length}</span>{' '}
              {filteredTracks.length === 1 ? 'track' : 'tracks'}
              <span aria-hidden="true"> · </span>
              <span className="text-[#10B981]">{formatListeningTime(totalSec)}</span>
            </p>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleSearch}
                aria-label={searchOpen ? `Close ${builtin.title} search` : `Search ${builtin.title}`}
                aria-expanded={searchOpen}
                className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                  searchOpen || normalizedSearch
                    ? 'border-[#00FF66]/55 bg-[#00FF66]/15 text-[#00FF66]'
                    : 'border-[#10B981]/20 bg-[#040604]/80 text-[#9CA8A0] hover:border-[#00FF66]/45 hover:text-[#00FF66]'
                }`}
              >
                <Search className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setSectionMenuOpen(true)}
                aria-label={`${builtin.title} options`}
                aria-expanded={sectionMenuOpen}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#10B981]/20 bg-[#040604]/80 text-[#9CA8A0] transition-colors hover:border-[#00FF66]/45 hover:text-[#00FF66]"
              >
                <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Expandable Inline Search Input */}
          {searchOpen && (
            <div className="relative flex items-center">
              <Search
                className="pointer-events-none absolute left-4 h-4 w-4 text-[#10B981]"
                aria-hidden="true"
              />
              <input
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Filter ${builtin.title} by title or artist...`}
                aria-label={`Filter ${builtin.title} by title or artist`}
                className="min-h-[44px] w-full rounded-full border border-[#10B981]/30 bg-[#080D0A]/90 pl-10 pr-11 text-sm text-[#F4F7F5] placeholder-[#5F6E65] focus:border-[#00FF66] focus:outline-none backdrop-blur-xl"
              />
              <button
                type="button"
                onClick={closeSearch}
                aria-label="Clear and close search"
                className="absolute right-2 flex h-8 w-8 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Track List or Filtered Empty State */}
          {filteredTracks.length === 0 ? (
            <div className="rounded-3xl border border-[#10B981]/20 bg-[#080D0A]/75 p-8 text-center space-y-3">
              <p className="text-sm text-[#9CA8A0]">
                {normalizedSearch
                  ? `No tracks matching "${searchQuery.trim()}" in ${builtin.title}.`
                  : smartTimeFilter === 'all'
                    ? `No tracks in ${builtin.title} yet.`
                    : `No tracks match ${selectedRange.label} in ${builtin.title}.`}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {normalizedSearch && (
                  <button
                    type="button"
                    onClick={closeSearch}
                    className="inline-flex min-h-[40px] items-center rounded-full border border-[#00FF66]/40 bg-[#00FF66]/12 px-4 text-xs font-semibold text-[#00FF66] hover:bg-[#00FF66] hover:text-[#040604]"
                  >
                    Clear Search
                  </button>
                )}
                {smartTimeFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={handleResetFilter}
                    className="inline-flex min-h-[40px] items-center rounded-full border border-[#00FF66]/40 bg-[#00FF66]/12 px-4 text-xs font-semibold text-[#00FF66] hover:bg-[#00FF66] hover:text-[#040604]"
                  >
                    Show All Time
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredTracks.map((track) => (
                <TrackRow
                  key={track.id}
                  variant="smart-list"
                  track={track}
                  isCurrent={currentTrackId === track.id}
                  isPlaying={isPlaying}
                  showPlayCountBadge={isMostPlayed && smartTimeFilter === 'all'}
                  subtitleExtra={getSubtitleExtra(track)}
                  queueNextLabel="Add after current play"
                  onQueueCurrentPlay={onQueueCurrentPlay}
                  onPlay={() =>
                    onPlayTrack(
                      track.id,
                      filteredTracks.map((t) => t.id),
                      smartQueueContext,
                    )
                  }
                  onQueueNext={() => onQueueNext(track.id)}
                  onAddToPlaylist={() => onAddToPlaylist(track.id)}
                  onTrackAction={onTrackAction}
                  crossfadeSeconds={crossfadeSeconds}
                  selectionMode={markedTrackIds.length > 0}
                  isSelected={markedTrackIds.includes(track.id)}
                  onLongPressMark={() => onLongPressMarkTrack?.(track.id)}
                  onToggleSelect={() => onToggleMarkTrack?.(track.id)}
                  onSetRepeatCount={(count) => onSetTrackRepeatCount?.(track.id, count)}
                />
              ))}
            </div>
          )}

          {/* Smart Section Quick Actions Sheet */}
          {sectionMenuOpen && (
            <div
              className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/80 backdrop-blur-md p-0 sm:p-4"
              onClick={() => setSectionMenuOpen(false)}
            >
              <div
                className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-5 shadow-2xl pb-safe"
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-label={`${builtin.title} actions`}
              >
                <div className="mx-auto mb-3.5 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

                <div className="flex items-center justify-between gap-3 border-b border-[#10B981]/15 pb-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#F4F7F5]">{builtin.title}</p>
                    <p className="truncate text-xs font-mono-tabular text-[#9CA8A0]">
                      {selectedRange.label} · {filteredTracks.length}{' '}
                      {filteredTracks.length === 1 ? 'track' : 'tracks'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSectionMenuOpen(false)}
                    aria-label="Close section options"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-3 space-y-1">
                  <button
                    type="button"
                    disabled={filteredTracks.length === 0}
                    onClick={() => {
                      setSectionMenuOpen(false);
                      handlePlayAll();
                    }}
                    className="flex w-full min-h-[44px] items-center gap-3 rounded-full px-4 text-left text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66] disabled:opacity-40"
                  >
                    <Play className="h-4 w-4 text-[#00FF66]" aria-hidden="true" />
                    <span>Play All in Order</span>
                  </button>

                  {onAddListAfterCurrentPlay && (
                    <button
                      type="button"
                      disabled={filteredTracks.length === 0}
                      onClick={() => {
                        setSectionMenuOpen(false);
                        onAddListAfterCurrentPlay(filteredTracks.map((t) => t.id));
                      }}
                      className="flex w-full min-h-[44px] items-center gap-3 rounded-full px-4 text-left text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66] disabled:opacity-40"
                    >
                      <PlusCircle className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                      <span>Add after current play</span>
                    </button>
                  )}

                  {onQueueCurrentPlay && (
                    <button
                      type="button"
                      onClick={() => {
                        setSectionMenuOpen(false);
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
                    disabled={filteredTracks.length === 0}
                    onClick={() => {
                      setSectionMenuOpen(false);
                      handleShuffle();
                    }}
                    className="flex w-full min-h-[44px] items-center gap-3 rounded-full px-4 text-left text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66] disabled:opacity-40"
                  >
                    <Shuffle className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                    <span>Shuffle Play</span>
                  </button>

                  {onOpenCrossfade && (
                    <button
                      type="button"
                      onClick={() => {
                        setSectionMenuOpen(false);
                        onOpenCrossfade();
                      }}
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
                  )}

                  {smartTimeFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => {
                        handleResetFilter();
                        setSectionMenuOpen(false);
                      }}
                      className="flex w-full min-h-[44px] items-center gap-3 rounded-full px-4 text-left text-sm font-medium text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
                    >
                      <Clock className="h-4 w-4" aria-hidden="true" />
                      <span>Reset Filter to All Time</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      );
    }

    if (builtin && builtin.id === 'history') {
      const selectedSnapshot = selectedSnapshotId
        ? historySnapshots.find((s) => s.id === selectedSnapshotId) ?? null
        : null;

      if (selectedSnapshot) {
        const allSnapshotItems = selectedSnapshot.tracks
          .slice(0, MAX_MONTHLY_SNAPSHOT_TRACKS)
          .map((entry, idx) => ({
            rank: idx + 1,
            entry,
            liveTrack: tracks.find((t) => t.id === entry.trackId) ?? null,
          }));
        const snapshotItems = normalizedSearch
          ? allSnapshotItems.filter(({entry, liveTrack}) => {
              const title = liveTrack?.title ?? entry.title;
              const artist = liveTrack?.artist ?? entry.artist;
              return (
                title.toLowerCase().includes(normalizedSearch) ||
                artist.toLowerCase().includes(normalizedSearch)
              );
            })
          : allSnapshotItems;
        const playableIds = snapshotItems
          .map((item) => item.liveTrack?.id)
          .filter((id): id is string => Boolean(id));
        const snapshotDuration = snapshotItems.reduce(
          (acc, item) => acc + (item.liveTrack?.duration ?? item.entry.duration),
          0,
        );

        return (
          <div className="w-full min-w-0 max-w-full space-y-5 overflow-x-hidden">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setSelectedSnapshotId(null)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#10B981]/20 bg-[#080D0A]/80 px-4 text-sm font-medium text-[#F4F7F5] hover:border-[#00FF66]/45 hover:text-[#00FF66]"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>My History</span>
              </button>

              {onDeleteHistorySnapshot && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteHistorySnapshot(selectedSnapshot.id);
                    setSelectedSnapshotId(null);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#10B981]/20 bg-[#080D0A]/80 px-4 text-xs font-medium text-[#9CA8A0] hover:border-[#00FF66]/45 hover:text-[#00FF66]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>Delete Snapshot</span>
                </button>
              )}
            </div>

            <header className="flex flex-col sm:flex-row sm:items-end gap-5 overflow-hidden rounded-3xl border border-[#10B981]/25 bg-[#080D0A]/85 p-5 sm:p-6 backdrop-blur-xl">
              <div className="flex h-24 w-24 sm:h-28 sm:w-28 shrink-0 flex-col items-center justify-center rounded-2xl border border-[#00FF66]/35 bg-[#040604]">
                <Calendar className="h-9 w-9 text-[#00FF66]" aria-hidden="true" />
                <span className="mt-1 font-mono-tabular text-[11px] font-bold text-[#10B981]">
                  TOP {MAX_MONTHLY_SNAPSHOT_TRACKS}
                </span>
              </div>

              <div className="min-w-0 flex-1 space-y-2">
                <p className="truncate text-xs font-semibold text-[#00FF66]">
                  {selectedSnapshot.isAutoSaved ? 'Auto-Saved Monthly Snapshot' : 'Saved Top 20 Snapshot'}
                </p>
                <h1 className="break-words text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F7F5]">
                  {selectedSnapshot.title}
                </h1>
                <p className="text-xs text-[#9CA8A0]">{selectedSnapshot.dateRangeLabel}</p>
                <p className="text-xs font-mono-tabular text-[#9CA8A0]">
                  {snapshotItems.length} / {MAX_MONTHLY_SNAPSHOT_TRACKS} songs
                  {snapshotDuration > 0 ? ` · ${formatDuration(snapshotDuration)}` : ''}
                </p>

                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={playableIds.length === 0}
                    onClick={() =>
                      playableIds[0] &&
                      onPlayTrack(playableIds[0], playableIds, {
                        contextKey: `history:${selectedSnapshot.id}`,
                        name: `History · ${selectedSnapshot.title}`,
                      })
                    }
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#00FF66] px-5 text-sm font-semibold text-[#040604] transition-opacity hover:opacity-90 disabled:opacity-40"
                  >
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    <span>Play Top {snapshotItems.length}</span>
                  </button>
                  <button
                    type="button"
                    disabled={playableIds.length === 0}
                    onClick={() => {
                      const shuffled = [...playableIds].sort(() => Math.random() - 0.5);
                      if (shuffled[0]) {
                        onPlayTrack(shuffled[0], shuffled, {
                          contextKey: `history:${selectedSnapshot.id}`,
                          name: `History · ${selectedSnapshot.title}`,
                        });
                      }
                    }}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#10B981]/30 bg-[#040604]/80 px-4 text-sm font-medium text-[#F4F7F5] hover:border-[#00FF66]/60 hover:text-[#00FF66] disabled:opacity-40"
                  >
                    <Shuffle className="h-4 w-4" aria-hidden="true" />
                    <span>Shuffle</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleSearch}
                    aria-label={searchOpen ? 'Close snapshot search' : 'Search snapshot tracks'}
                    aria-expanded={searchOpen}
                    className={`flex h-11 w-11 items-center justify-center rounded-full border transition-colors ${
                      searchOpen || normalizedSearch
                        ? 'border-[#00FF66]/55 bg-[#00FF66]/15 text-[#00FF66]'
                        : 'border-[#10B981]/30 bg-[#040604]/80 text-[#9CA8A0] hover:border-[#00FF66]/60 hover:text-[#00FF66]'
                    }`}
                  >
                    <Search className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </header>

            {searchOpen && (
              <div className="relative flex items-center">
                <Search
                  className="pointer-events-none absolute left-4 h-4 w-4 text-[#10B981]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter snapshot tracks by title or artist..."
                  aria-label="Filter snapshot tracks by title or artist"
                  className="min-h-[44px] w-full rounded-full border border-[#10B981]/30 bg-[#080D0A]/90 pl-10 pr-11 text-sm text-[#F4F7F5] placeholder-[#5F6E65] focus:border-[#00FF66] focus:outline-none backdrop-blur-xl"
                />
                <button
                  type="button"
                  onClick={closeSearch}
                  aria-label="Clear and close search"
                  className="absolute right-2 flex h-8 w-8 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            <div className="space-y-2">
              {snapshotItems.length === 0 ? (
                <div className="rounded-3xl border border-[#10B981]/20 bg-[#080D0A]/70 p-8 text-center space-y-3">
                  <p className="text-sm text-[#9CA8A0]">
                    No tracks matching &ldquo;{searchQuery.trim()}&rdquo; in this snapshot.
                  </p>
                  <button
                    type="button"
                    onClick={closeSearch}
                    className="inline-flex min-h-[40px] items-center rounded-full border border-[#00FF66]/40 bg-[#00FF66]/12 px-4 text-xs font-semibold text-[#00FF66] hover:bg-[#00FF66] hover:text-[#040604]"
                  >
                    Clear Search
                  </button>
                </div>
              ) : null}
              {snapshotItems.map(({rank, entry, liveTrack}) =>
                liveTrack ? (
                  <div key={`${entry.trackId}-${rank}`} className="flex items-center gap-2">
                    <span className="w-7 shrink-0 text-center font-mono-tabular text-xs font-bold text-[#00FF66]">
                      #{rank}
                    </span>
                    <div className="min-w-0 flex-1">
                      <TrackRow
                        variant="smart-list"
                        track={liveTrack}
                        isCurrent={currentTrackId === liveTrack.id}
                        isPlaying={isPlaying}
                        showPlayCountBadge={true}
                        playCountOverride={entry.playCount}
                        subtitleExtra={
                          entry.totalListenSeconds > 0
                            ? `${formatListeningTime(entry.totalListenSeconds)} listened`
                            : undefined
                        }
                        onPlay={() =>
                          onPlayTrack(liveTrack.id, playableIds, {
                            contextKey: `history:${selectedSnapshot.id}`,
                            name: `History · ${selectedSnapshot.title}`,
                          })
                        }
                        onQueueNext={() => onQueueNext(liveTrack.id)}
                        onAddToPlaylist={() => onAddToPlaylist(liveTrack.id)}
                        onTrackAction={onTrackAction}
                        crossfadeSeconds={crossfadeSeconds}
                        selectionMode={markedTrackIds.length > 0}
                        isSelected={markedTrackIds.includes(liveTrack.id)}
                        onLongPressMark={() => onLongPressMarkTrack?.(liveTrack.id)}
                        onToggleSelect={() => onToggleMarkTrack?.(liveTrack.id)}
                        onSetRepeatCount={(count) => onSetTrackRepeatCount?.(liveTrack.id, count)}
                      />
                    </div>
                  </div>
                ) : (
                  <div
                    key={`${entry.trackId}-${rank}`}
                    className="flex items-center gap-2"
                  >
                    <span className="w-7 shrink-0 text-center font-mono-tabular text-xs font-bold text-[#10B981]">
                      #{rank}
                    </span>
                    <div className="flex min-h-[60px] min-w-0 flex-1 items-center justify-between gap-3 rounded-full border border-[#10B981]/15 bg-[#080D0A]/50 px-5 py-2 opacity-75">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-[#F4F7F5]">{entry.title}</p>
                        <p className="truncate text-xs text-[#9CA8A0]">
                          {entry.artist} · {entry.format} · Archived (removed from vault)
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 font-mono-tabular text-xs">
                        <span className="rounded-full border border-[#10B981]/30 bg-[#040604] px-2.5 py-0.5 text-[11px] font-semibold text-[#10B981]">
                          {entry.playCount}
                        </span>
                        <span className="text-[#9CA8A0]">{formatDuration(entry.duration)}</span>
                      </div>
                    </div>
                  </div>
                ),
              )}
            </div>
          </div>
        );
      }

      const visibleSnapshots = normalizedSearch
        ? historySnapshots.filter(
            (s) =>
              s.title.toLowerCase().includes(normalizedSearch) ||
              s.dateRangeLabel.toLowerCase().includes(normalizedSearch) ||
              s.tracks.some(
                (t) =>
                  t.title.toLowerCase().includes(normalizedSearch) ||
                  t.artist.toLowerCase().includes(normalizedSearch),
              ),
          )
        : historySnapshots;

      return (
        <div className="w-full min-w-0 max-w-full space-y-5 overflow-x-hidden">
          {/* Compact Top Back Header */}
          <header className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onSelectPlaylist(null)}
              aria-label="Back to Playlists"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#10B981]/25 bg-[#080D0A]/85 text-[#F4F7F5] transition-colors hover:border-[#00FF66]/55 hover:text-[#00FF66]"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xl sm:text-2xl font-bold tracking-tight text-[#F4F7F5]">
                My History
              </h1>
              <p className="truncate text-xs text-[#9CA8A0]">
                Monthly Top {MAX_MONTHLY_SNAPSHOT_TRACKS} Snapshots
              </p>
            </div>
            <button
              type="button"
              onClick={toggleSearch}
              aria-label={searchOpen ? 'Close history search' : 'Search monthly snapshots'}
              aria-expanded={searchOpen}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors ${
                searchOpen || normalizedSearch
                  ? 'border-[#00FF66]/55 bg-[#00FF66]/15 text-[#00FF66]'
                  : 'border-[#10B981]/25 bg-[#080D0A]/85 text-[#9CA8A0] hover:border-[#00FF66]/55 hover:text-[#00FF66]'
              }`}
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>
          </header>

          {searchOpen && (
            <div className="relative flex items-center">
              <Search
                className="pointer-events-none absolute left-4 h-4 w-4 text-[#10B981]"
                aria-hidden="true"
              />
              <input
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search saved months or songs in history..."
                aria-label="Search saved months or songs in history"
                className="min-h-[44px] w-full rounded-full border border-[#10B981]/30 bg-[#080D0A]/90 pl-10 pr-11 text-sm text-[#F4F7F5] placeholder-[#5F6E65] focus:border-[#00FF66] focus:outline-none backdrop-blur-xl"
              />
              <button
                type="button"
                onClick={closeSearch}
                aria-label="Clear and close search"
                className="absolute right-2 flex h-8 w-8 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Optional Monthly / 30-Day Top 20 Auto-Save Toggle Card */}
          <section
            aria-label="Monthly Top 20 Auto-Save settings"
            className="rounded-3xl border border-[#10B981]/25 bg-[#080D0A]/85 p-4 sm:p-5 backdrop-blur-xl space-y-4"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm sm:text-base font-bold text-[#F4F7F5]">
                    Auto-Save Monthly Top {MAX_MONTHLY_SNAPSHOT_TRACKS}
                  </h2>
                  <span className="rounded-full border border-[#10B981]/35 bg-[#040604] px-2.5 py-0.5 text-[10px] font-semibold text-[#10B981]">
                    Optional
                  </span>
                </div>
                <p className="text-xs text-[#9CA8A0] leading-relaxed">
                  Automatically save up to {MAX_MONTHLY_SNAPSHOT_TRACKS} most-played tracks from
                  each 30-day cycle as a &ldquo;Top {MAX_MONTHLY_SNAPSHOT_TRACKS} of the
                  Month&rdquo; snapshot. Turn off anytime and continue viewing or managing saved
                  months.
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={historyAutoSaveEnabled}
                aria-label="Toggle Auto-Save Monthly Top 20"
                onClick={() => onToggleHistoryAutoSave?.(!historyAutoSaveEnabled)}
                className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border p-1 transition-colors focus-visible:outline-2 focus-visible:outline-[#00FF66] ${
                  historyAutoSaveEnabled
                    ? 'border-[#00FF66] bg-[#00FF66]/20'
                    : 'border-[#10B981]/30 bg-[#040604]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full transition-transform ${
                    historyAutoSaveEnabled
                      ? 'translate-x-6 bg-[#00FF66]'
                      : 'translate-x-0 bg-[#5F6E65]'
                  }`}
                />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#10B981]/15 pt-3">
              <p
                className={`text-xs font-semibold ${
                  historyAutoSaveEnabled ? 'text-[#00FF66]' : 'text-[#9CA8A0]'
                }`}
              >
                {historyAutoSaveEnabled
                  ? `Auto-Save ON · Capturing up to ${MAX_MONTHLY_SNAPSHOT_TRACKS} tracks/month`
                  : 'Auto-Save OFF · Existing snapshots remain available'}
              </p>

              {onSaveHistorySnapshotNow && (
                <button
                  type="button"
                  onClick={onSaveHistorySnapshotNow}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[#00FF66]/45 bg-[#00FF66]/12 px-4 text-xs font-semibold text-[#00FF66] transition-colors hover:bg-[#00FF66] hover:text-[#040604]"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Save Top {MAX_MONTHLY_SNAPSHOT_TRACKS} Now</span>
                </button>
              )}
            </div>
          </section>

          {/* Saved Monthly / 30-Day Top 20 Snapshot Boxes */}
          <section className="space-y-3" aria-label="Saved monthly snapshots">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm sm:text-base font-bold text-[#F4F7F5]">
                Top {MAX_MONTHLY_SNAPSHOT_TRACKS} of the Month Archive
              </h2>
              <span className="font-mono-tabular text-xs text-[#10B981]">
                {visibleSnapshots.length} saved
              </span>
            </div>

            {visibleSnapshots.length === 0 ? (
              <div className="rounded-3xl border border-[#10B981]/20 bg-[#080D0A]/70 p-6 text-center space-y-2">
                <p className="text-sm font-medium text-[#F4F7F5]">
                  {normalizedSearch
                    ? `No snapshots matching "${searchQuery.trim()}"`
                    : `No monthly Top ${MAX_MONTHLY_SNAPSHOT_TRACKS} snapshots yet`}
                </p>
                {normalizedSearch ? (
                  <button
                    type="button"
                    onClick={closeSearch}
                    className="inline-flex min-h-[38px] items-center rounded-full border border-[#00FF66]/40 bg-[#00FF66]/12 px-4 text-xs font-semibold text-[#00FF66] hover:bg-[#00FF66] hover:text-[#040604]"
                  >
                    Clear Search
                  </button>
                ) : (
                  <p className="text-xs text-[#9CA8A0]">
                    Turn on Auto-Save above or tap &ldquo;Save Top {MAX_MONTHLY_SNAPSHOT_TRACKS}{' '}
                    Now&rdquo; to save up to {MAX_MONTHLY_SNAPSHOT_TRACKS} most-played tracks from
                    your 30-day cycle.
                  </p>
                )}
              </div>
            ) : (
              <div className="grid w-full min-w-0 grid-cols-2 sm:grid-cols-3 gap-3">
                {visibleSnapshots.map((snapshot) => (
                  <div
                    key={snapshot.id}
                    className="group relative flex w-full min-w-0 flex-col justify-between overflow-hidden rounded-3xl border border-[#10B981]/25 bg-[#080D0A]/85 p-3.5 transition-colors hover:border-[#00FF66]/60 backdrop-blur-xl"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedSnapshotId(snapshot.id)}
                      className="flex w-full min-w-0 flex-col text-left focus-visible:outline-2 focus-visible:outline-[#00FF66] rounded-2xl"
                    >
                      <div className="flex items-center justify-between gap-2 w-full">
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#00FF66]/35 bg-[#040604] px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[#00FF66]">
                          <Calendar className="h-3 w-3" aria-hidden="true" />
                          <span>Top {MAX_MONTHLY_SNAPSHOT_TRACKS}</span>
                        </span>
                        <span className="text-[10px] font-medium text-[#10B981]">
                          {snapshot.isAutoSaved ? 'Auto' : 'Manual'}
                        </span>
                      </div>

                      <h3 className="mt-2.5 truncate text-sm font-bold text-[#F4F7F5] group-hover:text-[#00FF66]">
                        {snapshot.title}
                      </h3>
                      <p className="mt-0.5 truncate text-[11px] text-[#9CA8A0]">
                        {snapshot.dateRangeLabel}
                      </p>
                      <p className="mt-2 font-mono-tabular text-xs font-semibold text-[#00FF66]">
                        {snapshot.tracks.length} / {MAX_MONTHLY_SNAPSHOT_TRACKS} songs
                      </p>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      );
    }

    if (builtin || customPl) {
      const isAllSongs = builtin?.id === 'all';
      const activeAllSongsSort =
        ALL_SONGS_SORT_OPTIONS.find((opt) => opt.id === allSongsSort) ??
        ALL_SONGS_SORT_OPTIONS[0];

      const rawPlaylistTracks: TrackMeta[] = builtin
        ? builtin.tracks
        : (customPl!.trackIds
            .map((id) => tracks.find((t) => t.id === id))
            .filter(Boolean) as TrackMeta[]);

      const sortedPlaylistTracks: TrackMeta[] = isAllSongs
        ? [...rawPlaylistTracks].sort((a, b) => {
            switch (allSongsSort) {
              case 'title-asc': {
                const cmp = a.title.localeCompare(b.title, undefined, {sensitivity: 'base'});
                if (cmp !== 0) return cmp;
                return b.addedAt - a.addedAt;
              }
              case 'title-desc': {
                const cmp = b.title.localeCompare(a.title, undefined, {sensitivity: 'base'});
                if (cmp !== 0) return cmp;
                return b.addedAt - a.addedAt;
              }
              case 'longest':
                if (b.duration !== a.duration) return b.duration - a.duration;
                return a.title.localeCompare(b.title, undefined, {sensitivity: 'base'});
              case 'shortest':
                if (a.duration !== b.duration) return a.duration - b.duration;
                return a.title.localeCompare(b.title, undefined, {sensitivity: 'base'});
              case 'most-played':
                if (b.playCount !== a.playCount) return b.playCount - a.playCount;
                if (b.totalListenSeconds !== a.totalListenSeconds) {
                  return b.totalListenSeconds - a.totalListenSeconds;
                }
                return b.addedAt - a.addedAt;
              case 'least-played':
                if (a.playCount !== b.playCount) return a.playCount - b.playCount;
                if (a.totalListenSeconds !== b.totalListenSeconds) {
                  return a.totalListenSeconds - b.totalListenSeconds;
                }
                return a.title.localeCompare(b.title, undefined, {sensitivity: 'base'});
              case 'recently-added':
              default:
                return b.addedAt - a.addedAt;
            }
          })
        : rawPlaylistTracks;

      const playlistTracks: TrackMeta[] = normalizedSearch
        ? sortedPlaylistTracks.filter(
            (t) =>
              t.title.toLowerCase().includes(normalizedSearch) ||
              t.artist.toLowerCase().includes(normalizedSearch),
          )
        : sortedPlaylistTracks;

      const totalSec = playlistTracks.reduce((acc, t) => acc + t.duration, 0);
      const title = builtin ? builtin.title : customPl!.name;
      const subtitle = builtin
        ? builtin.subtitle
        : customPl!.description || 'Custom Offline Playlist';
      const HeaderIcon = builtin ? builtin.icon : ListMusic;

      const playlistQueueContext: QueuePlayContext = builtin
        ? {
            contextKey: `playlist:${builtin.id}`,
            name: builtin.title,
          }
        : {
            contextKey: `custom:${customPl!.id}`,
            name: customPl!.name,
          };

      const handlePlayAll = () => {
        if (playlistTracks.length === 0) return;
        onPlayTrack(
          playlistTracks[0].id,
          playlistTracks.map((t) => t.id),
          playlistQueueContext,
        );
      };

      const handleShuffle = () => {
        if (playlistTracks.length === 0) return;
        const shuffled = [...playlistTracks].sort(() => Math.random() - 0.5).map((t) => t.id);
        onPlayTrack(shuffled[0], shuffled, playlistQueueContext);
      };

      const availableToAdd = customPl
        ? tracks.filter((t) => !customPl.trackIds.includes(t.id))
        : [];

      return (
        <div className="w-full min-w-0 max-w-full space-y-6 overflow-x-hidden">
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => {
                setShowAddTracksDrawer(false);
                onSelectPlaylist(null);
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#10B981]/20 bg-[#080D0A]/80 px-4 text-sm font-medium text-[#F4F7F5] hover:border-[#00FF66]/45 hover:text-[#00FF66]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Playlists</span>
            </button>

            {customPl && (
              <button
                type="button"
                onClick={() => {
                  onDeleteCustomPlaylist(customPl.id);
                  onSelectPlaylist(null);
                }}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#10B981]/20 bg-[#080D0A]/80 px-4 text-xs font-medium text-[#9CA8A0] hover:border-[#10B981]/45 hover:text-[#F4F7F5]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Delete Playlist</span>
              </button>
            )}
          </div>

          <header className="flex flex-col sm:flex-row sm:items-end gap-5 overflow-hidden rounded-3xl border border-[#10B981]/25 bg-[#080D0A]/85 p-5 sm:p-6 backdrop-blur-xl">
            <div className="flex h-28 w-28 sm:h-36 sm:w-36 shrink-0 items-center justify-center overflow-hidden rounded-3xl border border-[#10B981]/30 bg-[#040604]">
              <HeaderIcon className="h-12 w-12 text-[#00FF66]" aria-hidden={true} />
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <p className="truncate text-xs font-semibold text-[#00FF66]">{subtitle}</p>
              <h1 className="break-words text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F7F5]">
                {title}
              </h1>
              {builtin && (
                <p className="text-sm text-[#9CA8A0] leading-relaxed">{builtin.description}</p>
              )}
              <p className="text-xs text-[#9CA8A0] font-mono-tabular">
                {playlistTracks.length} {playlistTracks.length === 1 ? 'song' : 'songs'}
                {totalSec > 0 ? ` · ${formatDuration(totalSec)}` : ''}
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={playlistTracks.length === 0}
                  onClick={handlePlayAll}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#00FF66] px-5 text-sm font-semibold text-[#040604] transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Play All</span>
                </button>
                <button
                  type="button"
                  disabled={playlistTracks.length === 0}
                  onClick={handleShuffle}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#10B981]/30 bg-[#040604]/80 px-4 text-sm font-medium text-[#F4F7F5] hover:border-[#00FF66]/60 hover:text-[#00FF66] disabled:opacity-40"
                >
                  <Shuffle className="h-4 w-4" aria-hidden="true" />
                  <span>Shuffle</span>
                </button>
                <button
                  type="button"
                  onClick={toggleSearch}
                  aria-label={searchOpen ? `Close ${title} search` : `Search ${title}`}
                  aria-expanded={searchOpen}
                  className={`flex h-11 w-11 items-center justify-center rounded-full border transition-colors ${
                    searchOpen || normalizedSearch
                      ? 'border-[#00FF66]/55 bg-[#00FF66]/15 text-[#00FF66]'
                      : 'border-[#10B981]/30 bg-[#040604]/80 text-[#9CA8A0] hover:border-[#00FF66]/60 hover:text-[#00FF66]'
                  }`}
                >
                  <Search className="h-4 w-4" aria-hidden="true" />
                </button>
                {isAllSongs && (
                  <button
                    type="button"
                    disabled={rawPlaylistTracks.length === 0}
                    onClick={() => setSortMenuOpen(true)}
                    aria-label={`Sort All Songs (${activeAllSongsSort.label})`}
                    aria-expanded={sortMenuOpen}
                    className={`inline-flex min-h-[44px] items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors disabled:opacity-40 ${
                      allSongsSort !== 'recently-added'
                        ? 'border-[#00FF66]/55 bg-[#00FF66]/12 text-[#00FF66]'
                        : 'border-[#10B981]/30 bg-[#040604]/80 text-[#F4F7F5] hover:border-[#00FF66]/60 hover:text-[#00FF66]'
                    }`}
                  >
                    <ArrowUpDown className="h-4 w-4 text-[#00FF66]" aria-hidden="true" />
                    <span>Sort: {activeAllSongsSort.shortLabel}</span>
                  </button>
                )}
                {customPl && (
                  <button
                    type="button"
                    onClick={() => setShowAddTracksDrawer((prev) => !prev)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#10B981]/30 bg-[#040604]/80 px-4 text-sm font-medium text-[#10B981] hover:border-[#00FF66]/60 hover:text-[#00FF66]"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>{showAddTracksDrawer ? 'Done Adding' : 'Add Tracks'}</span>
                  </button>
                )}
              </div>
            </div>
          </header>

          {searchOpen && (
            <div className="relative flex items-center">
              <Search
                className="pointer-events-none absolute left-4 h-4 w-4 text-[#10B981]"
                aria-hidden="true"
              />
              <input
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Filter ${title} by title or artist...`}
                aria-label={`Filter ${title} by title or artist`}
                className="min-h-[44px] w-full rounded-full border border-[#10B981]/30 bg-[#080D0A]/90 pl-10 pr-11 text-sm text-[#F4F7F5] placeholder-[#5F6E65] focus:border-[#00FF66] focus:outline-none backdrop-blur-xl"
              />
              <button
                type="button"
                onClick={closeSearch}
                aria-label="Clear and close search"
                className="absolute right-2 flex h-8 w-8 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {customPl && showAddTracksDrawer && (
            <section className="rounded-3xl border border-[#00FF66]/30 bg-[#080D0A]/90 p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#00FF66]">
                Add Tracks from Device Library
              </h2>
              {availableToAdd.length === 0 ? (
                <p className="text-xs text-[#9CA8A0]">
                  All tracks in your library are already in this playlist.
                </p>
              ) : (
                <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                  {availableToAdd.map((track) => (
                    <div
                      key={track.id}
                      className="flex min-h-[50px] items-center justify-between gap-3 rounded-full border border-[#10B981]/15 bg-[#040604]/70 px-4 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-[#F4F7F5]">{track.title}</p>
                        <p className="truncate text-xs text-[#9CA8A0]">{track.artist}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onAddTrackToCustomPlaylist(customPl.id, track.id)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-full bg-[#00FF66]/15 border border-[#00FF66]/40 px-3.5 text-xs font-semibold text-[#00FF66] hover:bg-[#00FF66] hover:text-[#040604]"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Add</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {playlistTracks.length === 0 ? (
            <div className="rounded-3xl border border-[#10B981]/20 bg-[#080D0A]/70 p-8 text-center space-y-3">
              <p className="text-sm text-[#9CA8A0]">
                {normalizedSearch
                  ? `No tracks matching "${searchQuery.trim()}" in ${title}.`
                  : builtin
                    ? `No tracks in ${builtin.title} yet.`
                    : 'This playlist is empty. Tap "Add Tracks" above to add songs from your offline library.'}
              </p>
              {normalizedSearch && (
                <button
                  type="button"
                  onClick={closeSearch}
                  className="inline-flex min-h-[40px] items-center rounded-full border border-[#00FF66]/40 bg-[#00FF66]/12 px-4 text-xs font-semibold text-[#00FF66] hover:bg-[#00FF66] hover:text-[#040604]"
                >
                  Clear Search
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {playlistTracks.map((track) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  isCurrent={currentTrackId === track.id}
                  isPlaying={isPlaying}
                  showListenStats={Boolean(builtin?.showListenStats)}
                  onPlay={() =>
                    onPlayTrack(
                      track.id,
                      playlistTracks.map((t) => t.id),
                      playlistQueueContext,
                    )
                  }
                  onQueueNext={() => onQueueNext(track.id)}
                  onAddToPlaylist={() => onAddToPlaylist(track.id)}
                  onTrackAction={onTrackAction}
                  crossfadeSeconds={crossfadeSeconds}
                  onRemove={
                    customPl
                      ? () => onRemoveTrackFromPlaylist(customPl.id, track.id)
                      : undefined
                  }
                  removeLabel="Remove from playlist"
                  selectionMode={markedTrackIds.length > 0}
                  isSelected={markedTrackIds.includes(track.id)}
                  onLongPressMark={() => onLongPressMarkTrack?.(track.id)}
                  onToggleSelect={() => onToggleMarkTrack?.(track.id)}
                  onSetRepeatCount={(count) => onSetTrackRepeatCount?.(track.id, count)}
                />
              ))}
            </div>
          )}

          {/* All Songs Sort Options Sheet */}
          {sortMenuOpen && isAllSongs && (
            <div
              className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/80 backdrop-blur-md p-0 sm:p-4"
              onClick={() => setSortMenuOpen(false)}
            >
              <div
                className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-5 shadow-2xl pb-safe"
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-label="Sort All Songs"
              >
                <div className="mx-auto mb-3.5 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

                <div className="flex items-center justify-between gap-3 border-b border-[#10B981]/15 pb-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#F4F7F5]">Sort All Songs</p>
                    <p className="truncate text-xs text-[#9CA8A0]">
                      Current: {activeAllSongsSort.label}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSortMenuOpen(false)}
                    aria-label="Close sort options"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-3 space-y-1.5" role="radiogroup" aria-label="Sort order">
                  {ALL_SONGS_SORT_OPTIONS.map((option) => {
                    const selected = allSongsSort === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => {
                          setAllSongsSort(option.id);
                          setSortMenuOpen(false);
                        }}
                        className={`flex w-full min-h-[48px] items-center justify-between gap-3 rounded-full border px-4 py-2 text-left transition-colors ${
                          selected
                            ? 'border-[#00FF66]/55 bg-[#00FF66]/12 text-[#00FF66]'
                            : 'border-[#10B981]/15 bg-[#040604]/70 text-[#F4F7F5] hover:border-[#10B981]/40 hover:bg-[#10B981]/10'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold">{option.label}</p>
                          <p
                            className={`text-[11px] ${
                              selected ? 'text-[#10B981]' : 'text-[#9CA8A0]'
                            }`}
                          >
                            {option.hint}
                          </p>
                        </div>
                        {selected && (
                          <Check className="h-4 w-4 shrink-0 text-[#00FF66]" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      );
    }
  }

  // Exact ordered grid items 1..6, 7 ("Add Playlist"), 8 ("My History")
  const firstSix: BuiltinCollection[] = [
    builtinCollections.all,
    builtinCollections.favorite,
    builtinCollections['recently-added'],
    builtinCollections['recently-played'],
    builtinCollections['most-played'],
    builtinCollections['not-played'],
  ];

  const historyCollection = builtinCollections.history;

  const renderCollectionCard = (item: BuiltinCollection) => {
    const Icon = item.icon;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectPlaylist({type: 'builtin', id: item.id})}
        className={`group flex w-full min-w-0 flex-col overflow-hidden rounded-2xl sm:rounded-3xl border bg-[#080D0A]/85 p-2 sm:p-3 text-left transition-colors backdrop-blur-xl focus-visible:outline-2 focus-visible:outline-[#00FF66] ${
          item.highlight
            ? 'border-[#00FF66]/40 hover:border-[#00FF66]'
            : 'border-[#10B981]/25 hover:border-[#00FF66]/60'
        }`}
      >
        <div className="relative aspect-square w-full overflow-hidden rounded-xl sm:rounded-2xl border border-[#10B981]/20 bg-[#040604] flex items-center justify-center">
          <div
            className="pointer-events-none absolute inset-0 opacity-50"
            style={{
              background: item.highlight
                ? 'radial-gradient(circle at 50% 45%, rgba(var(--vp-accent-rgb), 0.16) 0%, transparent 70%)'
                : 'radial-gradient(circle at 50% 45%, rgba(var(--vp-secondary-rgb), 0.12) 0%, transparent 70%)',
            }}
          />
          <Icon
            className={`relative h-7 w-7 sm:h-10 sm:w-10 transition-transform duration-300 group-hover:scale-105 ${
              item.highlight ? 'text-[#00FF66]' : 'text-[#10B981] group-hover:text-[#00FF66]'
            }`}
            aria-hidden={true}
          />
        </div>

        <div className="mt-2 sm:mt-2.5 w-full min-w-0 space-y-0.5">
          <h2 className="line-clamp-2 min-h-[2.4em] sm:min-h-0 sm:truncate text-[11px] sm:text-sm font-bold leading-tight text-[#F4F7F5]">
            {item.title}
          </h2>
          <p
            className={`truncate text-[10px] sm:text-xs font-mono-tabular ${
              item.highlight ? 'text-[#00FF66]' : 'text-[#9CA8A0]'
            }`}
          >
            {item.countLabel}
          </p>
        </div>
      </button>
    );
  };

  const overviewMatchedTracks = normalizedSearch
    ? tracks.filter(
        (t) =>
          t.title.toLowerCase().includes(normalizedSearch) ||
          t.artist.toLowerCase().includes(normalizedSearch),
      )
    : [];

  return (
    <div className="w-full min-w-0 max-w-full space-y-5 overflow-x-hidden">
      <header className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F7F5]">
            Playlists
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#9CA8A0]">
            Offline smart views, listening history, and custom playlists
          </p>
        </div>
        <button
          type="button"
          onClick={toggleSearch}
          aria-label={searchOpen ? 'Close playlist search' : 'Search playlists and tracks'}
          aria-expanded={searchOpen}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors ${
            searchOpen || normalizedSearch
              ? 'border-[#00FF66]/55 bg-[#00FF66]/15 text-[#00FF66]'
              : 'border-[#10B981]/25 bg-[#080D0A]/85 text-[#9CA8A0] hover:border-[#00FF66]/55 hover:text-[#00FF66]'
          }`}
        >
          <Search className="h-4 w-4" aria-hidden="true" />
        </button>
      </header>

      {searchOpen && (
        <div className="space-y-3">
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-4 h-4 w-4 text-[#10B981]"
              aria-hidden="true"
            />
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tracks by title or artist..."
              aria-label="Search tracks by title or artist"
              className="min-h-[44px] w-full rounded-full border border-[#10B981]/30 bg-[#080D0A]/90 pl-10 pr-11 text-sm text-[#F4F7F5] placeholder-[#5F6E65] focus:border-[#00FF66] focus:outline-none backdrop-blur-xl"
            />
            <button
              type="button"
              onClick={closeSearch}
              aria-label="Clear and close search"
              className="absolute right-2 flex h-8 w-8 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {normalizedSearch && (
            <div className="space-y-2 rounded-3xl border border-[#10B981]/20 bg-[#080D0A]/75 p-4 backdrop-blur-xl">
              <div className="flex items-center justify-between gap-2 px-1">
                <p className="text-xs font-semibold text-[#00FF66]">Matching Tracks</p>
                <span className="font-mono-tabular text-xs text-[#9CA8A0]">
                  {overviewMatchedTracks.length}{' '}
                  {overviewMatchedTracks.length === 1 ? 'result' : 'results'}
                </span>
              </div>
              {overviewMatchedTracks.length === 0 ? (
                <p className="py-4 text-center text-xs text-[#9CA8A0]">
                  No tracks matching &ldquo;{searchQuery.trim()}&rdquo;.
                </p>
              ) : (
                <div className="space-y-2">
                  {overviewMatchedTracks.map((track) => (
                    <TrackRow
                      key={track.id}
                      track={track}
                      isCurrent={currentTrackId === track.id}
                      isPlaying={isPlaying}
                      onPlay={() =>
                        onPlayTrack(
                          track.id,
                          overviewMatchedTracks.map((t) => t.id),
                          {
                            contextKey: 'search:playlists',
                            name: `Search · ${searchQuery.trim()}`,
                          },
                        )
                      }
                      onQueueNext={() => onQueueNext(track.id)}
                      onAddToPlaylist={() => onAddToPlaylist(track.id)}
                      onTrackAction={onTrackAction}
                      crossfadeSeconds={crossfadeSeconds}
                      selectionMode={markedTrackIds.length > 0}
                      isSelected={markedTrackIds.includes(track.id)}
                      onLongPressMark={() => onLongPressMarkTrack?.(track.id)}
                      onToggleSelect={() => onToggleMarkTrack?.(track.id)}
                      onSetRepeatCount={(count) => onSetTrackRepeatCount?.(track.id, count)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3-Column Ordered Grid:
          1. All Songs  2. Favorite Songs  3. Recently Added
          4. Recently Played  5. Most Played  6. Not Played
          7. Add Playlist  8. My History  (+ custom playlists after) */}
      <section aria-label="Playlist grid" className="grid w-full min-w-0 grid-cols-3 gap-2.5 sm:gap-4">
        {firstSix.map(renderCollectionCard)}

        {/* 7th: Single Add Playlist Card */}
        <button
          type="button"
          onClick={onOpenCreateModal}
          className="group flex w-full min-w-0 flex-col overflow-hidden rounded-2xl sm:rounded-3xl border border-dashed border-[#00FF66]/45 bg-[#080D0A]/90 p-2 sm:p-3 text-left transition-colors hover:border-[#00FF66] hover:bg-[#00FF66]/10 backdrop-blur-xl focus-visible:outline-2 focus-visible:outline-[#00FF66]"
        >
          <div className="relative aspect-square w-full overflow-hidden rounded-xl sm:rounded-2xl border border-[#00FF66]/25 bg-[#040604] flex items-center justify-center">
            <Plus
              className="h-7 w-7 sm:h-10 sm:w-10 text-[#00FF66] transition-transform duration-300 group-hover:scale-110"
              aria-hidden="true"
            />
          </div>

          <div className="mt-2 sm:mt-2.5 w-full min-w-0 space-y-0.5">
            <h2 className="line-clamp-2 min-h-[2.4em] sm:min-h-0 sm:truncate text-[11px] sm:text-sm font-bold leading-tight text-[#00FF66]">
              Add Playlist
            </h2>
            <p className="truncate text-[10px] sm:text-xs font-mono-tabular text-[#9CA8A0]">
              New list
            </p>
          </div>
        </button>

        {/* 8th: My History */}
        {renderCollectionCard(historyCollection)}

        {/* User-Created Custom Playlists */}
        {customPlaylists.map((pl) => {
          const matchedTracks = pl.trackIds
            .map((id) => tracks.find((t) => t.id === id))
            .filter(Boolean) as TrackMeta[];
          const firstCover = matchedTracks.find((t) => Boolean(t.coverDataUrl))?.coverDataUrl;

          return (
            <button
              key={pl.id}
              type="button"
              onClick={() => onSelectPlaylist({type: 'custom', id: pl.id})}
              className="group flex w-full min-w-0 flex-col overflow-hidden rounded-2xl sm:rounded-3xl border border-[#10B981]/25 bg-[#080D0A]/85 p-2 sm:p-3 text-left transition-colors hover:border-[#00FF66]/60 backdrop-blur-xl focus-visible:outline-2 focus-visible:outline-[#00FF66]"
            >
              <div className="aspect-square w-full overflow-hidden rounded-xl sm:rounded-2xl border border-[#10B981]/20 bg-[#040604] flex items-center justify-center">
                {firstCover ? (
                  <img
                    src={firstCover}
                    alt={pl.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <ListMusic
                    className="h-7 w-7 sm:h-10 sm:w-10 text-[#10B981] transition-transform duration-300 group-hover:text-[#00FF66] group-hover:scale-105"
                    aria-hidden="true"
                  />
                )}
              </div>

              <div className="mt-2 sm:mt-2.5 w-full min-w-0 space-y-0.5">
                <h2 className="line-clamp-2 min-h-[2.4em] sm:min-h-0 sm:truncate text-[11px] sm:text-sm font-bold leading-tight text-[#F4F7F5]">
                  {pl.name}
                </h2>
                <p className="truncate text-[10px] sm:text-xs font-mono-tabular text-[#9CA8A0]">
                  {matchedTracks.length} {matchedTracks.length === 1 ? 'song' : 'songs'}
                </p>
              </div>
            </button>
          );
        })}
      </section>
    </div>
  );
};
