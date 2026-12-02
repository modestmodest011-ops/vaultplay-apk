import React, {useMemo, useRef, useState} from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Disc3,
  FolderOpen,
  FolderPlus,
  HardDrive,
  ListMusic,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import type {QueuePlayContext, TrackMenuToolAction, TrackMeta} from '../types/music';
import {formatBytes, formatDuration} from '../utils/audioMetadata';
import {IOS_VIEW_TRANSITION} from '../utils/motion';
import type {LinkedStorageFolder} from '../utils/storageScanner';
import {TrackArtwork} from '../components/TrackArtwork';
import {TrackRow} from '../components/TrackRow';

type LibrarySection = 'all' | 'storage' | 'artist' | 'album';

interface GroupedTracks {
  key: string;
  label: string;
  subtitle: string;
  tracks: TrackMeta[];
  coverDataUrl: string | null;
  totalBytes: number;
  totalDuration: number;
}

interface LibraryViewProps {
  tracks: TrackMeta[];
  currentTrackId: string | null;
  isPlaying: boolean;
  isImporting: boolean;
  isScanning?: boolean;
  linkedFolders?: LinkedStorageFolder[];
  supportsAutoScan?: boolean;
  onAddFilesClick: () => void;
  onDropFiles: (files: FileList) => void;
  onScanMusic?: () => void;
  onPickStorageFolder?: () => void;
  onGrantFolderPermission?: (folderId: string) => void;
  onUnlinkFolder?: (folderId: string) => void;
  onPlayTrack: (trackId: string, queueIds?: string[], queueContext?: QueuePlayContext) => void;
  onQueueNext: (trackId: string) => void;
  onAddToPlaylist: (trackId: string) => void;
  onToggleFavorite: (trackId: string) => void;
  onTrackAction: (action: TrackMenuToolAction, track: TrackMeta) => void;
  crossfadeSeconds?: number;
  markedTrackIds?: string[];
  onLongPressMarkTrack?: (trackId: string) => void;
  onToggleMarkTrack?: (trackId: string) => void;
  onSetTrackRepeatCount?: (trackId: string, count: number) => void;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
}

function getStorageFolderLabel(rawPath?: string): string {
  const cleaned = (rawPath || '').trim();
  if (!cleaned) return 'Device Storage';
  return cleaned;
}

function getStorageFolderShortName(path: string): string {
  const parts = path.split('/').filter(Boolean);
  return parts[parts.length - 1] || path;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  tracks,
  currentTrackId,
  isPlaying,
  isImporting,
  isScanning = false,
  linkedFolders = [],
  supportsAutoScan = false,
  onAddFilesClick,
  onDropFiles,
  onScanMusic,
  onPickStorageFolder,
  onGrantFolderPermission,
  onUnlinkFolder,
  onPlayTrack,
  onQueueNext,
  onAddToPlaylist,
  onToggleFavorite,
  onTrackAction,
  crossfadeSeconds = 0,
  markedTrackIds = [],
  onLongPressMarkTrack,
  onToggleMarkTrack,
  onSetTrackRepeatCount,
  onRegisterBackHandler,
}) => {
  const [query, setQuery] = useState('');
  const [activeSection, setActiveSection] = useState<LibrarySection | null>(null);
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const totalBytes = useMemo(
    () => tracks.reduce((acc, t) => acc + t.fileSize, 0),
    [tracks],
  );

  const allTracksSorted = useMemo(
    () =>
      [...tracks].sort((a, b) =>
        a.title.localeCompare(b.title, undefined, {sensitivity: 'base'}),
      ),
    [tracks],
  );

  const storageGroups = useMemo<GroupedTracks[]>(() => {
    const map = new Map<string, TrackMeta[]>();
    for (const track of tracks) {
      const folder = getStorageFolderLabel(track.sourcePath);
      const list = map.get(folder);
      if (list) {
        list.push(track);
      } else {
        map.set(folder, [track]);
      }
    }
    return Array.from(map.entries())
      .map(([folderPath, list]) => {
        const sorted = [...list].sort((a, b) =>
          a.title.localeCompare(b.title, undefined, {sensitivity: 'base'}),
        );
        const shortName = getStorageFolderShortName(folderPath);
        const bytes = sorted.reduce((acc, t) => acc + t.fileSize, 0);
        const dur = sorted.reduce((acc, t) => acc + t.duration, 0);
        return {
          key: folderPath,
          label: shortName,
          subtitle:
            folderPath !== shortName
              ? `${folderPath} · ${formatBytes(bytes)}`
              : `${folderPath} · ${formatDuration(dur)}`,
          tracks: sorted,
          coverDataUrl: sorted.find((t) => Boolean(t.coverDataUrl))?.coverDataUrl ?? null,
          totalBytes: bytes,
          totalDuration: dur,
        };
      })
      .sort((a, b) => b.tracks.length - a.tracks.length || a.label.localeCompare(b.label));
  }, [tracks]);

  const artistGroups = useMemo<GroupedTracks[]>(() => {
    const map = new Map<string, {display: string; tracks: TrackMeta[]}>();
    for (const track of tracks) {
      const rawArtist = (track.artist || '').trim() || 'Unknown Artist';
      const normalized = rawArtist.toLowerCase();
      const existing = map.get(normalized);
      if (existing) {
        existing.tracks.push(track);
      } else {
        map.set(normalized, {display: rawArtist, tracks: [track]});
      }
    }
    return Array.from(map.entries())
      .map(([key, entry]) => {
        const sorted = [...entry.tracks].sort((a, b) => a.title.localeCompare(b.title));
        const dur = sorted.reduce((acc, t) => acc + t.duration, 0);
        const bytes = sorted.reduce((acc, t) => acc + t.fileSize, 0);
        const albumCount = new Set(sorted.map((t) => (t.album || 'Device Library').toLowerCase()))
          .size;
        return {
          key,
          label: entry.display,
          subtitle: `${albumCount} ${albumCount === 1 ? 'album' : 'albums'} · ${formatDuration(dur)}`,
          tracks: sorted,
          coverDataUrl: sorted.find((t) => Boolean(t.coverDataUrl))?.coverDataUrl ?? null,
          totalBytes: bytes,
          totalDuration: dur,
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label, undefined, {sensitivity: 'base'}));
  }, [tracks]);

  const albumGroups = useMemo<GroupedTracks[]>(() => {
    const map = new Map<string, {display: string; tracks: TrackMeta[]}>();
    for (const track of tracks) {
      const rawAlbum = (track.album || '').trim() || 'Unknown Album';
      const normalized = rawAlbum.toLowerCase();
      const existing = map.get(normalized);
      if (existing) {
        existing.tracks.push(track);
      } else {
        map.set(normalized, {display: rawAlbum, tracks: [track]});
      }
    }
    return Array.from(map.entries())
      .map(([key, entry]) => {
        const sorted = [...entry.tracks].sort((a, b) => a.title.localeCompare(b.title));
        const dur = sorted.reduce((acc, t) => acc + t.duration, 0);
        const bytes = sorted.reduce((acc, t) => acc + t.fileSize, 0);
        const uniqueArtists = Array.from(
          new Set(sorted.map((t) => (t.artist || 'Unknown Artist').trim())),
        );
        const artistLine =
          uniqueArtists.length <= 2
            ? uniqueArtists.join(', ')
            : `${uniqueArtists[0]} + ${uniqueArtists.length - 1} more`;
        return {
          key,
          label: entry.display,
          subtitle: `${artistLine} · ${formatDuration(dur)}`,
          tracks: sorted,
          coverDataUrl: sorted.find((t) => Boolean(t.coverDataUrl))?.coverDataUrl ?? null,
          totalBytes: bytes,
          totalDuration: dur,
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label, undefined, {sensitivity: 'base'}));
  }, [tracks]);

  const normalizedQuery = query.trim().toLowerCase();

  const searchMatchingTracks = useMemo(() => {
    if (!normalizedQuery) return [];
    return tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(normalizedQuery) ||
        t.artist.toLowerCase().includes(normalizedQuery) ||
        t.album.toLowerCase().includes(normalizedQuery) ||
        (t.sourcePath || '').toLowerCase().includes(normalizedQuery),
    );
  }, [tracks, normalizedQuery]);

  const filteredAllTracks = useMemo(() => {
    if (!normalizedQuery) return allTracksSorted;
    return allTracksSorted.filter(
      (t) =>
        t.title.toLowerCase().includes(normalizedQuery) ||
        t.artist.toLowerCase().includes(normalizedQuery) ||
        t.album.toLowerCase().includes(normalizedQuery) ||
        (t.sourcePath || '').toLowerCase().includes(normalizedQuery),
    );
  }, [allTracksSorted, normalizedQuery]);

  const activeGroupList = useMemo(() => {
    const base =
      activeSection === 'storage'
        ? storageGroups
        : activeSection === 'artist'
          ? artistGroups
          : activeSection === 'album'
            ? albumGroups
            : [];
    if (!normalizedQuery) return base;
    return base.filter(
      (g) =>
        g.label.toLowerCase().includes(normalizedQuery) ||
        g.subtitle.toLowerCase().includes(normalizedQuery) ||
        g.tracks.some(
          (t) =>
            t.title.toLowerCase().includes(normalizedQuery) ||
            t.artist.toLowerCase().includes(normalizedQuery) ||
            t.album.toLowerCase().includes(normalizedQuery),
        ),
    );
  }, [activeSection, storageGroups, artistGroups, albumGroups, normalizedQuery]);

  const selectedGroup = useMemo(() => {
    if (!activeSection || !selectedGroupKey || activeSection === 'all') return null;
    const base =
      activeSection === 'storage'
        ? storageGroups
        : activeSection === 'artist'
          ? artistGroups
          : albumGroups;
    return base.find((g) => g.key === selectedGroupKey) ?? null;
  }, [activeSection, selectedGroupKey, storageGroups, artistGroups, albumGroups]);

  const selectedGroupTracks = useMemo(() => {
    if (!selectedGroup) return [];
    if (!normalizedQuery) return selectedGroup.tracks;
    return selectedGroup.tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(normalizedQuery) ||
        t.artist.toLowerCase().includes(normalizedQuery) ||
        t.album.toLowerCase().includes(normalizedQuery),
    );
  }, [selectedGroup, normalizedQuery]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onDropFiles(e.dataTransfer.files);
    }
  };

  const handleOpenSection = (section: LibrarySection) => {
    setActiveSection(section);
    setSelectedGroupKey(null);
  };

  const handleBack = () => {
    if (selectedGroupKey) {
      setSelectedGroupKey(null);
    } else {
      setActiveSection(null);
    }
  };

  React.useEffect(() => {
    if (!onRegisterBackHandler) return;
    if (!selectedGroupKey && !activeSection && !query.trim()) {
      onRegisterBackHandler(null);
      return;
    }
    onRegisterBackHandler(() => {
      if (selectedGroupKey) {
        setSelectedGroupKey(null);
        return true;
      }
      if (activeSection) {
        setActiveSection(null);
        return true;
      }
      if (query.trim()) {
        setQuery('');
        return true;
      }
      return false;
    });
    return () => onRegisterBackHandler(null);
  }, [selectedGroupKey, activeSection, query, onRegisterBackHandler]);

  const handleScanButtonClick = () => {
    if (onScanMusic) {
      onScanMusic();
    } else if (supportsAutoScan && onPickStorageFolder) {
      onPickStorageFolder();
    } else {
      folderInputRef.current?.click();
    }
  };

  const handleFolderAddClick = () => {
    if (supportsAutoScan && onPickStorageFolder) {
      onPickStorageFolder();
    } else {
      folderInputRef.current?.click();
    }
  };

  const folderCards: Array<{
    id: LibrarySection;
    title: string;
    countLabel: string;
    icon: React.ComponentType<{className?: string; 'aria-hidden'?: boolean}>;
  }> = [
    {
      id: 'all',
      title: 'All Music',
      countLabel: `${tracks.length} ${tracks.length === 1 ? 'song' : 'songs'}`,
      icon: ListMusic,
    },
    {
      id: 'storage',
      title: 'Folders',
      countLabel: `${storageGroups.length} ${storageGroups.length === 1 ? 'folder' : 'folders'}`,
      icon: HardDrive,
    },
    {
      id: 'artist',
      title: 'Artist',
      countLabel: `${artistGroups.length} ${artistGroups.length === 1 ? 'artist' : 'artists'}`,
      icon: UserRound,
    },
    {
      id: 'album',
      title: 'Album',
      countLabel: `${albumGroups.length} ${albumGroups.length === 1 ? 'album' : 'albums'}`,
      icon: Disc3,
    },
  ];

  const folderInputProps = {
    webkitdirectory: '',
    directory: '',
  } as React.InputHTMLAttributes<HTMLInputElement>;

  const busy = isImporting || isScanning;
  const viewKey = selectedGroup
    ? `detail:${activeSection}:${selectedGroup.key}`
    : activeSection
      ? `section:${activeSection}`
      : normalizedQuery
        ? 'search'
        : 'root';

  return (
    <div
      className="w-full min-w-0 max-w-full space-y-5 sm:space-y-6 overflow-x-hidden"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      {/* Hidden recursive directory picker fallback when File System Access API is unavailable */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        {...folderInputProps}
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onDropFiles(e.target.files);
            e.target.value = '';
          }
        }}
        className="hidden"
        aria-hidden="true"
      />

      {/* Top Header with Scan Music & Import Audio Actions */}
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F7F5]">
            Offline Library
          </h1>
          <p className="mt-1 truncate text-xs sm:text-sm text-[#9CA8A0] font-mono-tabular">
            {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'} · {storageGroups.length}{' '}
            {storageGroups.length === 1 ? 'folder' : 'folders'} · {formatBytes(totalBytes)}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <motion.button
            type="button"
            whileTap={{scale: 0.96}}
            onClick={handleScanButtonClick}
            disabled={busy}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#00FF66] px-4 sm:px-5 py-2 text-xs sm:text-sm font-semibold text-[#040604] transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw
              className={`h-4 w-4 shrink-0 ${busy ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{isScanning ? 'Scanning...' : isImporting ? 'Importing...' : 'Scan Music'}</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{scale: 0.96}}
            onClick={onAddFilesClick}
            disabled={busy}
            aria-label="Import individual audio files"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#10B981]/30 bg-[#080D0A]/90 px-3.5 py-2 text-xs sm:text-sm font-medium text-[#F4F7F5] transition-colors hover:border-[#00FF66]/55 hover:text-[#00FF66] disabled:opacity-50 whitespace-nowrap"
          >
            <FolderPlus className="h-4 w-4 shrink-0 text-[#00FF66]" aria-hidden="true" />
            <span className="hidden sm:inline">Files</span>
          </motion.button>
        </div>
      </header>

      {/* Top Capsule Search Bar */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5F6E65]"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search folders, file paths, artists, albums, songs..."
          aria-label="Search library folders, artists, albums, and songs"
          className="min-h-[46px] w-full rounded-full border border-[#10B981]/25 bg-[#080D0A]/85 pl-11 pr-11 text-sm text-[#F4F7F5] placeholder-[#5F6E65] focus:border-[#00FF66] focus:outline-none backdrop-blur-xl transition-colors"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Animated Library Navigation Stack */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={viewKey}
          initial={{opacity: 0, y: 8}}
          animate={{opacity: 1, y: 0}}
          exit={{opacity: 0, y: -6}}
          transition={IOS_VIEW_TRANSITION}
        >
          {!activeSection ? (
            normalizedQuery ? (
              <section aria-label="Library search results" className="space-y-3">
                <div className="flex items-center justify-between gap-2 px-1">
                  <h2 className="text-sm font-bold text-[#00FF66]">Search Results</h2>
                  <span className="font-mono-tabular text-xs text-[#9CA8A0]">
                    {searchMatchingTracks.length}{' '}
                    {searchMatchingTracks.length === 1 ? 'track' : 'tracks'}
                  </span>
                </div>
                {searchMatchingTracks.length === 0 ? (
                  <div className="rounded-3xl border border-[#10B981]/20 bg-[#080D0A]/75 p-8 text-center">
                    <p className="text-sm text-[#9CA8A0]">
                      No tracks matching &ldquo;{query.trim()}&rdquo; in your library.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {searchMatchingTracks.map((track) => (
                      <TrackRow
                        key={track.id}
                        track={track}
                        isCurrent={currentTrackId === track.id}
                        isPlaying={isPlaying}
                        onPlay={() =>
                          onPlayTrack(
                            track.id,
                            searchMatchingTracks.map((t) => t.id),
                            {
                              contextKey: 'library:search',
                              name: `Library · ${query.trim()}`,
                            },
                          )
                        }
                        onQueueNext={() => onQueueNext(track.id)}
                        onAddToPlaylist={() => onAddToPlaylist(track.id)}
                        onToggleFavorite={() => onToggleFavorite(track.id)}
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
              </section>
            ) : (
              <section aria-label="Library categories" className="space-y-4">
                <div className="grid w-full min-w-0 grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4">
                  {folderCards.map((folder) => {
                    const Icon = folder.icon;
                    return (
                      <motion.button
                        key={folder.id}
                        type="button"
                        whileTap={{scale: 0.96}}
                        onClick={() => handleOpenSection(folder.id)}
                        className="group flex w-full min-w-0 flex-col overflow-hidden rounded-3xl border border-[#10B981]/25 bg-[#080D0A]/85 p-3 sm:p-4 text-left transition-colors hover:border-[#00FF66]/65 backdrop-blur-xl focus-visible:outline-2 focus-visible:outline-[#00FF66]"
                      >
                        <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-[#10B981]/20 bg-[#040604] flex items-center justify-center">
                          <div
                            className="pointer-events-none absolute inset-0 opacity-60"
                            style={{
                              background:
                                'radial-gradient(circle at 50% 45%, rgba(var(--vp-accent-rgb), 0.15) 0%, transparent 72%)',
                            }}
                          />
                          <Icon
                            className="relative h-9 w-9 sm:h-11 sm:w-11 text-[#00FF66] transition-transform duration-300 group-hover:scale-105"
                            aria-hidden={true}
                          />
                        </div>

                        <div className="mt-2.5 sm:mt-3 w-full min-w-0 space-y-0.5">
                          <h2 className="truncate text-sm sm:text-base font-bold text-[#F4F7F5] group-hover:text-[#00FF66]">
                            {folder.title}
                          </h2>
                          <p className="truncate text-[11px] sm:text-xs font-mono-tabular text-[#9CA8A0]">
                            {folder.countLabel}
                          </p>
                        </div>
                      </motion.button>
                    );
                  })}
                </div>

                {/* Permission prompt / auto-scan card when library is empty or folder permission is needed */}
                {(tracks.length === 0 || linkedFolders.some((f) => f.permission !== 'granted')) && (
                  <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-3 overflow-hidden rounded-3xl border border-[#10B981]/25 bg-[#080D0A]/80 px-4 py-3.5 backdrop-blur-xl">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#00FF66]/35 bg-[#040604] text-[#00FF66]">
                        <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-semibold text-[#F4F7F5]">
                          {linkedFolders.length === 0
                            ? 'Grant Internal Storage Music Access'
                            : 'Refresh Folder Audio Permission'}
                        </p>
                        <p className="break-words text-xs text-[#9CA8A0]">
                          {linkedFolders.length === 0
                            ? 'Select Music or Internal Storage once to recursively scan all audio folders automatically on launch & resume.'
                            : 'Tap Scan Music to re-authorize linked storage folders for automatic scanning.'}
                        </p>
                      </div>
                    </div>
                    <motion.button
                      type="button"
                      whileTap={{scale: 0.96}}
                      onClick={handleScanButtonClick}
                      disabled={busy}
                      className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full bg-[#00FF66] px-4 text-xs font-semibold text-[#040604] hover:opacity-90 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>Scan Music</span>
                    </motion.button>
                  </div>
                )}
              </section>
            )
          ) : activeSection === 'all' ? (
            /* All Music Collection View */
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <motion.button
                  type="button"
                  whileTap={{scale: 0.96}}
                  onClick={handleBack}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#10B981]/25 bg-[#080D0A]/85 px-4 text-sm font-medium text-[#F4F7F5] hover:border-[#00FF66]/55 hover:text-[#00FF66]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Library</span>
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{scale: 0.96}}
                  disabled={filteredAllTracks.length === 0}
                  onClick={() =>
                    filteredAllTracks[0] &&
                    onPlayTrack(
                      filteredAllTracks[0].id,
                      filteredAllTracks.map((t) => t.id),
                      {
                        contextKey: 'library:all',
                        name: 'All Music',
                      },
                    )
                  }
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#00FF66] px-5 text-sm font-semibold text-[#040604] hover:opacity-90 disabled:opacity-40"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Play All</span>
                </motion.button>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-full border border-[#10B981]/25 bg-[#080D0A]/85 px-4 py-3 backdrop-blur-xl">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#00FF66]/35 bg-[#040604] text-[#00FF66]">
                    <ListMusic className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate text-base sm:text-lg font-bold text-[#F4F7F5]">
                      All Music
                    </h2>
                    <p className="truncate text-xs text-[#9CA8A0] font-mono-tabular">
                      {filteredAllTracks.length}{' '}
                      {filteredAllTracks.length === 1 ? 'song' : 'songs'} across{' '}
                      {storageGroups.length} {storageGroups.length === 1 ? 'folder' : 'folders'}
                    </p>
                  </div>
                </div>
              </div>

              {filteredAllTracks.length === 0 ? (
                <div className="rounded-3xl border border-[#10B981]/20 bg-[#080D0A]/75 p-8 text-center space-y-3">
                  <p className="text-sm text-[#9CA8A0]">
                    {tracks.length === 0
                      ? 'No songs scanned yet. Tap "Scan Music" to collect audio across your device storage folders.'
                      : 'No songs match your search.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredAllTracks.map((track) => (
                    <TrackRow
                      key={track.id}
                      track={track}
                      isCurrent={currentTrackId === track.id}
                      isPlaying={isPlaying}
                      onPlay={() =>
                        onPlayTrack(
                          track.id,
                          filteredAllTracks.map((t) => t.id),
                          {
                            contextKey: 'library:all',
                            name: 'All Music',
                          },
                        )
                      }
                      onQueueNext={() => onQueueNext(track.id)}
                      onAddToPlaylist={() => onAddToPlaylist(track.id)}
                      onToggleFavorite={() => onToggleFavorite(track.id)}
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
          ) : selectedGroup ? (
            /* Specific Storage Folder / Artist / Album Track List */
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <motion.button
                  type="button"
                  whileTap={{scale: 0.96}}
                  onClick={handleBack}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#10B981]/25 bg-[#080D0A]/85 px-4 text-sm font-medium text-[#F4F7F5] hover:border-[#00FF66]/55 hover:text-[#00FF66]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {activeSection === 'storage'
                      ? 'Folders'
                      : activeSection === 'artist'
                        ? 'Artist'
                        : 'Album'}
                  </span>
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{scale: 0.96}}
                  disabled={selectedGroupTracks.length === 0}
                  onClick={() =>
                    selectedGroupTracks[0] &&
                    onPlayTrack(
                      selectedGroupTracks[0].id,
                      selectedGroupTracks.map((t) => t.id),
                      {
                        contextKey: `library:${activeSection}:${selectedGroup.key}`,
                        name: `${
                          activeSection === 'storage'
                            ? 'Folder'
                            : activeSection === 'artist'
                              ? 'Artist'
                              : 'Album'
                        } · ${selectedGroup.label}`,
                      },
                    )
                  }
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#00FF66] px-5 text-sm font-semibold text-[#040604] hover:opacity-90 disabled:opacity-40"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Play All</span>
                </motion.button>
              </div>

              <div className="flex items-center gap-3.5 rounded-full border border-[#10B981]/25 bg-[#080D0A]/85 px-4 py-3 backdrop-blur-xl">
                <TrackArtwork
                  title={selectedGroup.label}
                  coverDataUrl={selectedGroup.coverDataUrl}
                  size="md"
                  circular={true}
                />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-base sm:text-lg font-bold text-[#F4F7F5]">
                    {selectedGroup.label}
                  </h2>
                  <p className="truncate text-xs text-[#9CA8A0] font-mono-tabular">
                    {selectedGroupTracks.length}{' '}
                    {selectedGroupTracks.length === 1 ? 'track' : 'tracks'} ·{' '}
                    {selectedGroup.subtitle}
                  </p>
                </div>
              </div>

              {selectedGroupTracks.length === 0 ? (
                <div className="rounded-3xl border border-[#10B981]/20 bg-[#080D0A]/75 p-8 text-center">
                  <p className="text-sm text-[#9CA8A0]">No tracks match your search here.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedGroupTracks.map((track) => (
                    <TrackRow
                      key={track.id}
                      track={track}
                      isCurrent={currentTrackId === track.id}
                      isPlaying={isPlaying}
                      onPlay={() =>
                        onPlayTrack(
                          track.id,
                          selectedGroupTracks.map((t) => t.id),
                          {
                            contextKey: `library:${activeSection}:${selectedGroup.key}`,
                            name: `${
                              activeSection === 'storage'
                                ? 'Folder'
                                : activeSection === 'artist'
                                  ? 'Artist'
                                  : 'Album'
                            } · ${selectedGroup.label}`,
                          },
                        )
                      }
                      onQueueNext={() => onQueueNext(track.id)}
                      onAddToPlaylist={() => onAddToPlaylist(track.id)}
                      onToggleFavorite={() => onToggleFavorite(track.id)}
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
          ) : (
            /* Folders / Artists / Albums Listing */
            <div className="space-y-4">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <motion.button
                    type="button"
                    whileTap={{scale: 0.94}}
                    onClick={handleBack}
                    aria-label="Back to Library categories"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#10B981]/25 bg-[#080D0A]/85 text-[#F4F7F5] transition-colors hover:border-[#00FF66]/55 hover:text-[#00FF66]"
                  >
                    <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                  </motion.button>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-lg sm:text-xl font-bold text-[#F4F7F5]">
                      {activeSection === 'storage'
                        ? 'Storage Folders'
                        : activeSection === 'artist'
                          ? 'Artist'
                          : 'Album'}
                    </h2>
                    <p className="truncate text-xs font-mono-tabular text-[#9CA8A0]">
                      {activeGroupList.length}{' '}
                      {activeSection === 'storage'
                        ? activeGroupList.length === 1
                          ? 'folder'
                          : 'folders'
                        : activeSection === 'artist'
                          ? activeGroupList.length === 1
                            ? 'artist'
                            : 'artists'
                          : activeGroupList.length === 1
                            ? 'album'
                            : 'albums'}
                    </p>
                  </div>
                </div>

                {activeSection === 'storage' && (
                  <motion.button
                    type="button"
                    whileTap={{scale: 0.96}}
                    onClick={handleFolderAddClick}
                    disabled={busy}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[#00FF66]/45 bg-[#00FF66]/12 px-4 text-xs font-semibold text-[#00FF66] hover:bg-[#00FF66] hover:text-[#040604] disabled:opacity-40"
                  >
                    <FolderOpen className="h-4 w-4" aria-hidden="true" />
                    <span>Add Folder</span>
                  </motion.button>
                )}
              </div>

              {/* Linked Auto-Scan Storage Folders Strip */}
              {activeSection === 'storage' && linkedFolders.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {linkedFolders.map((lf) => (
                    <div
                      key={lf.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#10B981]/25 bg-[#080D0A]/85 pl-3 pr-1.5 py-1 text-xs"
                    >
                      <CheckCircle2
                        className={`h-3.5 w-3.5 shrink-0 ${
                          lf.permission === 'granted' ? 'text-[#00FF66]' : 'text-[#9CA8A0]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="max-w-[160px] truncate font-medium text-[#F4F7F5]">
                        {lf.name}
                      </span>
                      {lf.permission !== 'granted' && onGrantFolderPermission && (
                        <button
                          type="button"
                          onClick={() => onGrantFolderPermission(lf.id)}
                          className="rounded-full bg-[#00FF66]/15 px-2 py-0.5 text-[10px] font-semibold text-[#00FF66] hover:bg-[#00FF66] hover:text-[#040604]"
                        >
                          Grant
                        </button>
                      )}
                      {onUnlinkFolder && (
                        <button
                          type="button"
                          onClick={() => onUnlinkFolder(lf.id)}
                          aria-label={`Unlink ${lf.name}`}
                          className="flex h-6 w-6 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {activeGroupList.length === 0 ? (
                <div className="rounded-3xl border border-[#10B981]/20 bg-[#080D0A]/75 p-8 text-center space-y-3">
                  <p className="text-sm text-[#9CA8A0]">
                    {tracks.length === 0
                      ? 'Your offline library is empty. Tap "Scan Music" or "Add Folder" to scan internal storage directories automatically.'
                      : 'No items match your search.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {activeGroupList.map((group) => (
                    <motion.button
                      key={group.key}
                      type="button"
                      whileTap={{scale: 0.985}}
                      onClick={() => setSelectedGroupKey(group.key)}
                      className="vp-track-row group flex w-full min-w-0 max-w-full min-h-[68px] items-center justify-between gap-3 overflow-hidden rounded-full border border-[#10B981]/20 bg-[#080D0A]/80 px-4 py-2.5 text-left transition-[transform,background-color,border-color] duration-200 hover:border-[#00FF66]/55 hover:bg-[#080D0A]/95 backdrop-blur-xl"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        {activeSection === 'storage' ? (
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#10B981]/30 bg-[#040604] text-[#00FF66]">
                            <FolderOpen className="h-5 w-5" aria-hidden="true" />
                          </div>
                        ) : group.coverDataUrl ? (
                          <TrackArtwork
                            title={group.label}
                            coverDataUrl={group.coverDataUrl}
                            size="sm"
                            circular={true}
                          />
                        ) : (
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#10B981]/30 bg-[#040604] text-[#10B981] group-hover:text-[#00FF66]">
                            {activeSection === 'artist' ? (
                              <UserRound className="h-5 w-5" aria-hidden="true" />
                            ) : (
                              <Disc3 className="h-5 w-5" aria-hidden="true" />
                            )}
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[#F4F7F5] group-hover:text-[#00FF66]">
                            {group.label}
                          </p>
                          <p className="truncate text-xs text-[#9CA8A0]">{group.subtitle}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="rounded-full border border-[#10B981]/25 bg-[#040604]/80 px-2.5 py-0.5 font-mono-tabular text-xs font-semibold text-[#00FF66]">
                          {group.tracks.length}
                        </span>
                        <ChevronRight
                          className="h-4 w-4 text-[#5F6E65] group-hover:text-[#00FF66]"
                          aria-hidden="true"
                        />
                      </div>
                    </motion.button>
                  ))}
                </div>
              )}
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
