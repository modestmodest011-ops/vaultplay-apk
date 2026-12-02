import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AnimatePresence, MotionConfig, motion} from 'motion/react';
import type {
  AppSettings,
  CustomPlaylist,
  MonthlyHistorySnapshot,
  NavTab,
  PlaylistSelection,
  QueuePlayContext,
  SleepTimerMode,
  TrackBookmark,
  TrackMenuToolAction,
  TrackMeta,
  TrackRecord,
} from './types/music';
import {
  AlertCircle,
  CheckSquare,
  Heart,
  ListPlus,
  PlusCircle,
  Repeat,
  Share2,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react';
import {
  AUDIO_FILE_ACCEPT,
  extractAudioMetadata,
  formatDuration,
  inferMimeFromFormat,
  isSupportedAudioFile,
} from './utils/audioMetadata';
import {createMonthlySnapshot} from './utils/historySnapshots';
import {isTrackForgotten} from './utils/smartPlaylists';
import {
  DEFAULT_APP_SETTINGS,
  deletePlaylistRecord,
  deleteTrackRecord,
  getAllPlaylists,
  getAllTrackMeta,
  getHistorySnapshotsFromDB,
  getPlayerStateFromDB,
  getTrackBlob,
  loadSettings,
  saveHistorySnapshotsToDB,
  savePlaylist,
  saveSettings,
  saveTrack,
  updateTrackMeta,
} from './utils/storage';
import {createVaultPlayBackup, restoreVaultPlayBackup} from './utils/backup';
import {applyVaultPlayTheme} from './utils/theme';
import {IOS_VIEW_TRANSITION} from './utils/motion';
import {
  getLinkedStorageFolders,
  hasNativeAudioPermission,
  pickAndSaveStorageDirectory,
  requestNativeAudioPermission,
  scanSavedStorageFolders,
  supportsDirectoryPicker,
  supportsNativeMediaStore,
  unlinkStorageFolder,
  type LinkedStorageFolder,
  type ScannedAudioCandidate,
} from './utils/storageScanner';
import {sanitizeDownloadName, triggerBlobDownload} from './utils/webAudioEdit';
import {useAudioPlayer} from './hooks/useAudioPlayer';
import {useOnlineStatus} from './hooks/useOnlineStatus';
import {BottomNav} from './components/BottomNav';
import {MiniPlayer} from './components/MiniPlayer';
import {AddToPlaylistSheet} from './components/AddToPlaylistSheet';
import {CreatePlaylistModal} from './components/CreatePlaylistModal';
import {PreviewPlayBar} from './components/PreviewPlayBar';
import {TrackEditModal} from './components/TrackEditModal';
import {RingtoneModal} from './components/RingtoneModal';
import {AudioEditorModal} from './components/AudioEditorModal';
import {DeleteConfirmModal} from './components/DeleteConfirmModal';
import {CrossfadeModal} from './components/CrossfadeModal';
import {EqualizerModal} from './components/EqualizerModal';
import {SettingsModal} from './components/SettingsModal';
import {PlaybackQueueModal} from './components/PlaybackQueueModal';
import {OfflineIndicator} from './components/OfflineIndicator';
import {HomeView} from './views/HomeView';
import {PlaylistsView} from './views/PlaylistsView';
import {AlertsView} from './views/AlertsView';
import {LibraryView} from './views/LibraryView';

const SWIPE_TAB_ORDER: NavTab[] = ['home', 'playlists', 'library', 'alerts'];

export default function App() {
  const [tracks, setTracks] = useState<TrackMeta[]>([]);
  const [customPlaylists, setCustomPlaylists] = useState<CustomPlaylist[]>([]);
  const [historySnapshots, setHistorySnapshots] = useState<MonthlyHistorySnapshot[]>([]);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [isLoaded, setIsLoaded] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [selectedPlaylist, setSelectedPlaylist] = useState<PlaylistSelection | null>(null);
  const [playlistSheetTrackId, setPlaylistSheetTrackId] = useState<string | null>(null);
  const [isCreatePlaylistOpen, setIsCreatePlaylistOpen] = useState(false);
  const [previewTrack, setPreviewTrack] = useState<TrackMeta | null>(null);
  const [editTrack, setEditTrack] = useState<TrackMeta | null>(null);
  const [ringtoneTrack, setRingtoneTrack] = useState<TrackMeta | null>(null);
  const [editorTrack, setEditorTrack] = useState<TrackMeta | null>(null);
  const [deleteTrackTarget, setDeleteTrackTarget] = useState<TrackMeta | null>(null);
  const [isCrossfadeModalOpen, setIsCrossfadeModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isEqualizerOpen, setIsEqualizerOpen] = useState(false);
  const [queueSheetTab, setQueueSheetTab] = useState<'queue' | 'queues' | null>(null);
  const [sleepMode, setSleepMode] = useState<SleepTimerMode>('off');
  const [sleepEndsAt, setSleepEndsAt] = useState<number | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [sleepSongsRemaining, setSleepSongsRemaining] = useState<number | null>(null);
  const [markedTrackIds, setMarkedTrackIds] = useState<string[]>([]);
  const [batchPlaylistTrackIds, setBatchPlaylistTrackIds] = useState<string[] | null>(null);
  const [isBatchRepeatOpen, setIsBatchRepeatOpen] = useState(false);
  const [batchCustomRepeatInput, setBatchCustomRepeatInput] = useState('2');
  const [isBatchDeleteConfirmOpen, setIsBatchDeleteConfirmOpen] = useState(false);
  const [devicePrefersLight, setDevicePrefersLight] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: light)').matches
      : false,
  );
  const [isMiniPlayerDismissed, setIsMiniPlayerDismissed] = useState(false);
  const [stopAfterTrackId, setStopAfterTrackId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isScanningStorage, setIsScanningStorage] = useState(false);
  const [linkedFolders, setLinkedFolders] = useState<LinkedStorageFolder[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderFallbackInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const swipeStartRef = useRef<{x: number; y: number; blocked: boolean} | null>(null);
  const sleepFadeRef = useRef<number | null>(null);
  const sleepSongsRemainingRef = useRef<number | null>(null);
  sleepSongsRemainingRef.current = sleepSongsRemaining;
  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const isScanningRef = useRef(false);
  const lastAutoScanAtRef = useRef(0);
  const isOnline = useOnlineStatus();

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2800);
  }, []);

  // Load persisted offline tracks, playlists & monthly snapshots from IndexedDB
  useEffect(() => {
    let active = true;
    Promise.all([getAllTrackMeta(), getAllPlaylists(), getHistorySnapshotsFromDB()])
      .then(([loadedTracks, loadedPlaylists, loadedSnapshots]) => {
        if (!active) return;
        setTracks(loadedTracks);
        setCustomPlaylists(loadedPlaylists);
        setHistorySnapshots(loadedSnapshots);
        setIsLoaded(true);
      })
      .catch(() => {
        if (active) setIsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Listen to device system color scheme changes
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: light)');
    setDevicePrefersLight(mediaQuery.matches);
    const handleChange = (event: MediaQueryListEvent) => {
      setDevicePrefersLight(event.matches);
    };
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }
    mediaQuery.addListener(handleChange);
    return () => mediaQuery.removeListener(handleChange);
  }, []);

  // Keep marked track IDs consistent if tracks are deleted
  useEffect(() => {
    setMarkedTrackIds((prev) => {
      if (prev.length === 0) return prev;
      const validIds = new Set(tracks.map((t) => t.id));
      const filtered = prev.filter((id) => validIds.has(id));
      return filtered.length === prev.length ? prev : filtered;
    });
  }, [tracks]);

  // Persist settings updates & apply dynamic theme variables
  useEffect(() => {
    saveSettings(settings);
    applyVaultPlayTheme(settings, devicePrefersLight);
  }, [settings, devicePrefersLight]);

  // Optional Monthly / 30-Day Top 20 Auto-Save
  useEffect(() => {
    if (!isLoaded || !settings.historyAutoSaveEnabled) return;
    const candidate = createMonthlySnapshot(tracks, {isAutoSaved: true});
    if (!candidate) return;

    setHistorySnapshots((prev) => {
      const existing = prev.find((s) => s.id === candidate.id);
      const nextSig = candidate.tracks.map((t) => `${t.trackId}:${t.playCount}`).join('|');
      const prevSig = existing
        ? existing.tracks.map((t) => `${t.trackId}:${t.playCount}`).join('|')
        : '';

      if (existing && prevSig === nextSig) {
        return prev;
      }

      const nextList = existing
        ? prev.map((s) =>
            s.id === candidate.id
              ? {...candidate, createdAt: existing.createdAt}
              : s,
          )
        : [candidate, ...prev];
      const sorted = [...nextList].sort((a, b) => b.updatedAt - a.updatedAt);
      void saveHistorySnapshotsToDB(sorted);
      return sorted;
    });
  }, [isLoaded, settings.historyAutoSaveEnabled, tracks]);

  const handleRecordPlayStart = useCallback((trackId: string) => {
    const now = Date.now();
    setTracks((prev) =>
      prev.map((t) =>
        t.id === trackId ? {...t, playCount: t.playCount + 1, lastPlayedAt: now} : t,
      ),
    );
    // Automatically clear dismissed alert state if user brings it back into rotation
    setSettings((prev) =>
      prev.dismissedAlertTrackIds.includes(trackId)
        ? {
            ...prev,
            dismissedAlertTrackIds: prev.dismissedAlertTrackIds.filter((id) => id !== trackId),
          }
        : prev,
    );
    void updateTrackMeta(trackId, (rec) => ({
      ...rec,
      playCount: rec.playCount + 1,
      lastPlayedAt: now,
    }));
  }, []);

  const handleAddListenTime = useCallback((trackId: string, seconds: number) => {
    if (seconds <= 0) return;
    setTracks((prev) =>
      prev.map((t) =>
        t.id === trackId ? {...t, totalListenSeconds: t.totalListenSeconds + seconds} : t,
      ),
    );
    void updateTrackMeta(trackId, (rec) => ({
      ...rec,
      totalListenSeconds: rec.totalListenSeconds + seconds,
    }));
  }, []);

  const handleUpdateTrackDuration = useCallback((trackId: string, discoveredDuration: number) => {
    if (!Number.isFinite(discoveredDuration) || discoveredDuration <= 0) return;
    setTracks((prev) =>
      prev.map((t) => (t.id === trackId ? {...t, duration: discoveredDuration} : t)),
    );
    void updateTrackMeta(trackId, (rec) => ({
      ...rec,
      duration: discoveredDuration,
    }));
  }, []);

  const mediaSessionOptions = useMemo(
    () => ({
      lockScreenControlsEnabled: settings.lockScreenControlsEnabled,
      notificationControlsEnabled: settings.notificationControlsEnabled,
      lockScreenArtworkEnabled: settings.lockScreenArtworkEnabled,
    }),
    [
      settings.lockScreenControlsEnabled,
      settings.notificationControlsEnabled,
      settings.lockScreenArtworkEnabled,
    ],
  );

  const handleSleepEndOfTrack = useCallback(() => {
    setSleepMode('off');
    setSleepEndsAt(null);
    setSleepRemainingSec(null);
    setSleepSongsRemaining(null);
    sleepSongsRemainingRef.current = null;
    showToast('Sleep timer paused playback at end of track');
  }, [showToast]);

  const handleNaturalSongFinish = useCallback((): boolean => {
    const remaining = sleepSongsRemainingRef.current;
    if (remaining === null || remaining <= 0) return false;
    const next = remaining - 1;
    if (next <= 0) {
      sleepSongsRemainingRef.current = null;
      setSleepSongsRemaining(null);
      setSleepMode('off');
      setSleepEndsAt(null);
      setSleepRemainingSec(null);
      showToast('Sleep timer paused playback after song limit');
      return true;
    }
    sleepSongsRemainingRef.current = next;
    setSleepSongsRemaining(next);
    return false;
  }, [showToast]);

  const handleStopAfterTrackTriggered = useCallback(
    (trackId: string) => {
      setStopAfterTrackId(null);
      const stopped = tracksRef.current.find((t) => t.id === trackId);
      showToast(
        stopped ? `Stopped after "${stopped.title}"` : 'Stopped playback after queued song',
      );
    },
    [showToast],
  );

  const player = useAudioPlayer({
    tracks,
    onRecordPlayStart: handleRecordPlayStart,
    onAddListenTime: handleAddListenTime,
    onUpdateTrackDuration: handleUpdateTrackDuration,
    mediaSessionOptions,
    sleepAtEndOfTrack: sleepMode === 'end-of-track',
    sleepStopAfterCurrentTrack:
      sleepMode === 'end-of-track' ||
      (sleepMode === 'songs' && sleepSongsRemaining === 1),
    onSleepEndOfTrackTriggered: handleSleepEndOfTrack,
    onNaturalSongFinish: handleNaturalSongFinish,
    stopAfterTrackId,
    onStopAfterTrackTriggered: handleStopAfterTrackTriggered,
  });

  const playerRef = useRef(player);
  playerRef.current = player;

  // Clear stop-after-this-song if that track is removed from the active queue or deleted
  useEffect(() => {
    if (stopAfterTrackId && !player.queueIds.includes(stopAfterTrackId)) {
      setStopAfterTrackId(null);
    }
  }, [stopAfterTrackId, player.queueIds]);

  // Restore mini-player automatically whenever the user switches to a different track
  useEffect(() => {
    if (player.currentTrack?.id) {
      setIsMiniPlayerDismissed(false);
    }
  }, [player.currentTrack?.id]);

  // Restore mini-player automatically when leaving the app/tab and coming back
  useEffect(() => {
    let leftApp = false;
    const handleBlur = () => {
      leftApp = true;
    };
    const handleFocus = () => {
      if (leftApp && document.visibilityState === 'visible') {
        leftApp = false;
        setIsMiniPlayerDismissed(false);
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        leftApp = true;
      } else if (document.visibilityState === 'visible') {
        leftApp = false;
        setIsMiniPlayerDismissed(false);
      }
    };
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const handlePlayTrackAndRestoreMiniPlayer = useCallback(
    (trackId: string, queue?: string[], queueContext?: QueuePlayContext) => {
      setIsMiniPlayerDismissed(false);
      void playerRef.current.playTrack(trackId, queue, queueContext);
    },
    [],
  );

  const handleToggleStopAfterTrack = useCallback(
    (trackId: string) => {
      setStopAfterTrackId((prev) => {
        if (prev === trackId) {
          showToast('Cleared stop after song');
          return null;
        }
        const target = tracksRef.current.find((t) => t.id === trackId);
        showToast(
          target ? `Playback will stop after "${target.title}"` : 'Will stop after this song',
        );
        return trackId;
      });
    },
    [showToast],
  );

  // Timed Sleep Timer countdown + gentle 1.5s volume fade-out & pause
  useEffect(() => {
    if (
      !sleepEndsAt ||
      sleepMode === 'off' ||
      sleepMode === 'end-of-track' ||
      sleepMode === 'songs'
    ) {
      return;
    }

    const triggerGentleSleepFade = () => {
      if (sleepFadeRef.current) {
        window.clearInterval(sleepFadeRef.current);
      }
      const startVol = playerRef.current.volume;
      const steps = 15;
      let step = 0;
      sleepFadeRef.current = window.setInterval(() => {
        step += 1;
        const factor = Math.max(0, 1 - step / steps);
        playerRef.current.setVolume(Math.max(0, startVol * factor));
        if (step >= steps) {
          if (sleepFadeRef.current) {
            window.clearInterval(sleepFadeRef.current);
            sleepFadeRef.current = null;
          }
          playerRef.current.pausePlayback();
          window.setTimeout(() => {
            playerRef.current.setVolume(startVol);
          }, 120);
          showToast('Sleep timer paused playback');
        }
      }, 100);
    };

    const tick = () => {
      const remainingMs = sleepEndsAt - Date.now();
      if (remainingMs <= 0) {
        setSleepMode('off');
        setSleepEndsAt(null);
        setSleepRemainingSec(null);
        setSleepSongsRemaining(null);
        triggerGentleSleepFade();
        return;
      }
      setSleepRemainingSec(Math.ceil(remainingMs / 1000));
    };

    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [sleepEndsAt, sleepMode, showToast]);

  useEffect(() => {
    return () => {
      if (sleepFadeRef.current) {
        window.clearInterval(sleepFadeRef.current);
      }
    };
  }, []);

  const handleSetSleepTimer = useCallback(
    (mode: SleepTimerMode, customValue?: number) => {
      if (sleepFadeRef.current) {
        window.clearInterval(sleepFadeRef.current);
        sleepFadeRef.current = null;
      }
      if (mode === 'off') {
        setSleepMode('off');
        setSleepEndsAt(null);
        setSleepRemainingSec(null);
        setSleepSongsRemaining(null);
        sleepSongsRemainingRef.current = null;
        showToast('Sleep timer turned off');
        return;
      }
      if (mode === 'end-of-track') {
        setSleepMode('end-of-track');
        setSleepEndsAt(null);
        setSleepRemainingSec(null);
        setSleepSongsRemaining(null);
        sleepSongsRemainingRef.current = null;
        showToast('Playback will pause after current track');
        return;
      }
      if (mode === 'songs') {
        const count = Math.max(1, Math.min(99, Math.round(customValue || 3)));
        setSleepMode('songs');
        setSleepEndsAt(null);
        setSleepRemainingSec(null);
        setSleepSongsRemaining(count);
        sleepSongsRemainingRef.current = count;
        showToast(`Playback will pause after ${count} ${count === 1 ? 'song' : 'songs'}`);
        return;
      }
      const minutesMap: Record<'15' | '30' | '45' | '60', number> = {
        '15': 15,
        '30': 30,
        '45': 45,
        '60': 60,
      };
      const mins =
        mode === 'custom'
          ? Math.max(1, Math.min(360, customValue || 15))
          : minutesMap[mode];
      const endTs = Date.now() + mins * 60 * 1000;
      setSleepMode(mode);
      setSleepEndsAt(endTs);
      setSleepRemainingSec(mins * 60);
      setSleepSongsRemaining(null);
      sleepSongsRemainingRef.current = null;
      showToast(`Sleep timer set for ${mins} min`);
    },
    [showToast],
  );

  const sleepTimerLabel = useMemo(() => {
    if (sleepMode === 'off') return null;
    if (sleepMode === 'end-of-track') return 'Sleep · End of Track';
    if (sleepMode === 'songs' && sleepSongsRemaining !== null) {
      return `Sleep · ${sleepSongsRemaining} ${sleepSongsRemaining === 1 ? 'song' : 'songs'}`;
    }
    if (sleepRemainingSec === null) return null;
    const mins = Math.floor(sleepRemainingSec / 60);
    const secs = sleepRemainingSec % 60;
    return `Sleep · ${mins}:${String(secs).padStart(2, '0')}`;
  }, [sleepMode, sleepRemainingSec, sleepSongsRemaining]);

  const handleResetTheme = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      accentColor: DEFAULT_APP_SETTINGS.accentColor,
      textColor: DEFAULT_APP_SETTINGS.textColor,
      followDeviceTheme: DEFAULT_APP_SETTINGS.followDeviceTheme,
      backgroundBrightness: DEFAULT_APP_SETTINGS.backgroundBrightness,
      glassIntensity: DEFAULT_APP_SETTINGS.glassIntensity,
    }));
    showToast('Theme reset to pitch-black Neon Green');
  }, [showToast]);

  const handleExportBackup = useCallback(async () => {
    const payload = await createVaultPlayBackup();
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], {type: 'application/json'});
    const stamp = new Date().toISOString().slice(0, 10);
    triggerBlobDownload(blob, `vaultplay-backup-${stamp}.json`);
    showToast('Exported VaultPlay backup');
  }, [showToast]);

  const handleImportBackup = useCallback(
    async (file: File): Promise<{summary: string}> => {
      const rawText = await file.text();
      const restored = await restoreVaultPlayBackup(rawText);
      setSettings(restored.settings);
      setTracks(restored.tracksMeta);
      setCustomPlaylists(restored.playlists);
      setHistorySnapshots(restored.historySnapshots);

      // Sync restored DSP & volume settings to active audio graph
      const dbState = await getPlayerStateFromDB();
      playerRef.current.setVolume(dbState.volume);
      if (dbState.eqEnabled !== playerRef.current.eqEnabled) {
        playerRef.current.toggleEqEnabled();
      }
      playerRef.current.setBassBoost(dbState.bassBoost);
      playerRef.current.setSurroundSound(dbState.surroundSound);
      playerRef.current.setPreampDb(dbState.preampDb);
      playerRef.current.setChannelMode(dbState.channelMode);
      playerRef.current.setVirtualizer(dbState.virtualizer);
      playerRef.current.setBalance(dbState.balance);

      const summary = `Restored ${restored.restoredTracksCount} track profiles, ${restored.playlistsCount} playlists & ${restored.snapshotsCount} snapshots`;
      showToast('Backup restored successfully');
      return {summary};
    },
    [showToast],
  );

  const forgottenAlertCount = useMemo(() => {
    const now = Date.now();
    return tracks.filter(
      (t) =>
        isTrackForgotten(t, settings.forgottenDays, now) &&
        !settings.dismissedAlertTrackIds.includes(t.id),
    ).length;
  }, [tracks, settings.forgottenDays, settings.dismissedAlertTrackIds]);

  const importScannedCandidates = useCallback(
    async (
      candidates: ScannedAudioCandidate[],
      options?: {silentIfEmpty?: boolean},
    ): Promise<number> => {
      const supported = candidates.filter((item) => isSupportedAudioFile(item.file));
      if (supported.length === 0) {
        if (!options?.silentIfEmpty) {
          showToast('No supported audio files found in selected location');
        }
        return 0;
      }

      setIsImporting(true);
      let importedCount = 0;
      let pathUpdatedCount = 0;

      try {
        const currentTracks = tracksRef.current;
        const existingBySig = new Map<string, TrackMeta>();
        for (const t of currentTracks) {
          existingBySig.set(`${t.fileName}:${t.fileSize}`, t);
        }

        const newMetas: TrackMeta[] = [];
        const pathUpdates = new Map<string, string>();

        for (let idx = 0; idx < supported.length; idx++) {
          const {file, sourcePath} = supported[idx];
          const sig = `${file.name}:${file.size}`;
          const existing = existingBySig.get(sig);
          if (existing) {
            if (
              sourcePath &&
              sourcePath !== 'Device Storage' &&
              (existing.sourcePath === 'Device Storage' || !existing.sourcePath)
            ) {
              pathUpdates.set(existing.id, sourcePath);
              pathUpdatedCount++;
              void updateTrackMeta(existing.id, (rec) => ({
                ...rec,
                sourcePath,
              }));
            }
            continue;
          }

          const extracted = await extractAudioMetadata(file);
          const id =
            typeof crypto !== 'undefined' && crypto.randomUUID
              ? crypto.randomUUID()
              : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

          const record: TrackRecord = {
            id,
            title: extracted.title,
            artist: extracted.artist,
            album: extracted.album,
            duration: extracted.duration,
            format: extracted.format,
            mimeType: extracted.mimeType,
            fileSize: file.size,
            fileName: file.name,
            sourcePath: sourcePath || 'Device Storage',
            addedAt: Date.now(),
            playCount: 0,
            totalListenSeconds: 0,
            lastPlayedAt: null,
            isFavorite: false,
            coverDataUrl: extracted.coverDataUrl,
            blob: file,
          };

          const savedMeta = await saveTrack(record);
          existingBySig.set(sig, savedMeta);
          newMetas.push(savedMeta);
          importedCount++;

          if (idx > 0 && idx % 10 === 0) {
            await new Promise((r) => window.setTimeout(r, 0));
          }
        }

        if (newMetas.length > 0 || pathUpdates.size > 0) {
          setTracks((prev) => {
            const updatedPrev =
              pathUpdates.size > 0
                ? prev.map((t) =>
                    pathUpdates.has(t.id) ? {...t, sourcePath: pathUpdates.get(t.id)} : t,
                  )
                : prev;
            return newMetas.length > 0 ? [...newMetas, ...updatedPrev] : updatedPrev;
          });
        }

        if (newMetas.length > 0) {
          showToast(
            `Scanned ${importedCount} new ${importedCount === 1 ? 'track' : 'tracks'} into library`,
          );
        } else if (pathUpdatedCount > 0) {
          showToast(`Organized ${pathUpdatedCount} tracks into storage folders`);
        } else if (!options?.silentIfEmpty) {
          showToast('All scanned audio files are already in your library');
        }
        return importedCount;
      } catch {
        if (!options?.silentIfEmpty) {
          showToast('Unable to read one or more local audio files');
        }
        return 0;
      } finally {
        setIsImporting(false);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
        if (folderFallbackInputRef.current) {
          folderFallbackInputRef.current.value = '';
        }
      }
    },
    [showToast],
  );

  const importFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const candidates: ScannedAudioCandidate[] = Array.from(fileList).map((file) => {
        const relativePath = (file as File & {webkitRelativePath?: string}).webkitRelativePath;
        const folderSource =
          relativePath && relativePath.includes('/')
            ? relativePath.split('/').slice(0, -1).join('/')
            : 'Device Storage';
        return {file, sourcePath: folderSource};
      });
      await importScannedCandidates(candidates);
    },
    [importScannedCandidates],
  );

  const runStorageScan = useCallback(
    async (options?: {
      requestPermissionIfNeeded?: boolean;
      targetFolderId?: string;
      silent?: boolean;
    }) => {
      if (isScanningRef.current) return;
      isScanningRef.current = true;
      setIsScanningStorage(true);
      try {
        const summary = await scanSavedStorageFolders({
          requestPermissionIfNeeded: options?.requestPermissionIfNeeded,
          targetFolderId: options?.targetFolderId,
        });
        setLinkedFolders(summary.linkedFolders);
        if (summary.candidates.length > 0) {
          await importScannedCandidates(summary.candidates, {
            silentIfEmpty: Boolean(options?.silent),
          });
        } else if (!options?.silent) {
          if (summary.needsPermissionCount > 0) {
            showToast('Grant storage folder access to scan your audio directories');
          } else if (summary.foldersScanned > 0) {
            showToast('Folder scan complete · library is up to date');
          }
        }
      } finally {
        lastAutoScanAtRef.current = Date.now();
        isScanningRef.current = false;
        setIsScanningStorage(false);
      }
    },
    [importScannedCandidates, showToast],
  );

  const handlePickStorageFolder = useCallback(async () => {
    if (!supportsDirectoryPicker()) {
      folderFallbackInputRef.current?.click();
      return;
    }
    const picked = await pickAndSaveStorageDirectory();
    if (!picked) {
      const updated = await getLinkedStorageFolders();
      setLinkedFolders(updated);
      return;
    }
    await runStorageScan({
      requestPermissionIfNeeded: true,
      targetFolderId: picked.record.id,
      silent: false,
    });
  }, [runStorageScan]);

  const handleScanMusic = useCallback(async () => {
    if (supportsNativeMediaStore()) {
      if (!hasNativeAudioPermission()) {
        requestNativeAudioPermission();
        return;
      }
      await runStorageScan({
        requestPermissionIfNeeded: true,
        silent: false,
      });
      return;
    }

    const existing = await getLinkedStorageFolders();
    setLinkedFolders(existing);
    if (existing.length === 0) {
      await handlePickStorageFolder();
      return;
    }
    await runStorageScan({
      requestPermissionIfNeeded: true,
      silent: false,
    });
  }, [handlePickStorageFolder, runStorageScan]);

  const handleGrantFolderPermission = useCallback(
    async (folderId: string) => {
      await runStorageScan({
        requestPermissionIfNeeded: true,
        targetFolderId: folderId,
        silent: false,
      });
    },
    [runStorageScan],
  );

  const handleUnlinkStorageFolder = useCallback(
    async (folderId: string) => {
      await unlinkStorageFolder(folderId);
      const updated = await getLinkedStorageFolders();
      setLinkedFolders(updated);
      showToast('Removed linked storage folder');
    },
    [showToast],
  );

  // Automatic internal storage scan on initial launch & whenever app resumes
  useEffect(() => {
    if (!isLoaded) return;
    let active = true;
    const initScan = async () => {
      const folders = await getLinkedStorageFolders();
      if (!active) return;
      setLinkedFolders(folders);
      await runStorageScan({requestPermissionIfNeeded: false, silent: true});
    };
    void initScan();

    const handleResume = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastAutoScanAtRef.current < 25_000) return;
      void runStorageScan({requestPermissionIfNeeded: false, silent: true});
    };
    const handleNativePermissionGranted = () => {
      void runStorageScan({requestPermissionIfNeeded: false, silent: false});
    };
    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('vaultplay:android-permission-granted', handleNativePermissionGranted);
    return () => {
      active = false;
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener(
        'vaultplay:android-permission-granted',
        handleNativePermissionGranted,
      );
    };
  }, [isLoaded, runStorageScan]);

  const triggerFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleDeleteTrack = useCallback(
    async (trackId: string) => {
      if (previewTrack?.id === trackId) {
        setPreviewTrack(null);
      }
      await deleteTrackRecord(trackId);
      setTracks((prev) => prev.filter((t) => t.id !== trackId));

      // Clean up custom playlists containing this track
      const updatedPlaylists: CustomPlaylist[] = [];
      for (const pl of customPlaylists) {
        if (pl.trackIds.includes(trackId)) {
          const nextPl = {
            ...pl,
            trackIds: pl.trackIds.filter((id) => id !== trackId),
            updatedAt: Date.now(),
          };
          await savePlaylist(nextPl);
          updatedPlaylists.push(nextPl);
        } else {
          updatedPlaylists.push(pl);
        }
      }
      setCustomPlaylists(updatedPlaylists);
      showToast('Removed track from device storage');
    },
    [customPlaylists, previewTrack?.id, showToast],
  );

  const handleCreatePlaylist = useCallback(
    async (name: string, description: string, initialTrackId?: string) => {
      const now = Date.now();
      const playlist: CustomPlaylist = {
        id:
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `pl-${now}`,
        name,
        description,
        trackIds: initialTrackId ? [initialTrackId] : [],
        createdAt: now,
        updatedAt: now,
      };
      await savePlaylist(playlist);
      setCustomPlaylists((prev) => [playlist, ...prev]);
      showToast(`Created playlist "${name}"`);
    },
    [showToast],
  );

  const handleDeletePlaylist = useCallback(
    async (playlistId: string) => {
      await deletePlaylistRecord(playlistId);
      setCustomPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      showToast('Playlist deleted');
    },
    [showToast],
  );

  const handleToggleTrackInPlaylist = useCallback(
    async (playlistId: string, trackId: string) => {
      const target = customPlaylists.find((p) => p.id === playlistId);
      if (!target) return;
      const exists = target.trackIds.includes(trackId);
      const nextTrackIds = exists
        ? target.trackIds.filter((id) => id !== trackId)
        : [...target.trackIds, trackId];
      const updated: CustomPlaylist = {
        ...target,
        trackIds: nextTrackIds,
        updatedAt: Date.now(),
      };
      await savePlaylist(updated);
      setCustomPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));
    },
    [customPlaylists],
  );

  const handleAddTrackToCustomPlaylist = useCallback(
    async (playlistId: string, trackId: string) => {
      const target = customPlaylists.find((p) => p.id === playlistId);
      if (!target || target.trackIds.includes(trackId)) return;
      const updated: CustomPlaylist = {
        ...target,
        trackIds: [...target.trackIds, trackId],
        updatedAt: Date.now(),
      };
      await savePlaylist(updated);
      setCustomPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));
    },
    [customPlaylists],
  );

  const handleRemoveTrackFromPlaylist = useCallback(
    async (playlistId: string, trackId: string) => {
      const target = customPlaylists.find((p) => p.id === playlistId);
      if (!target) return;
      const updated: CustomPlaylist = {
        ...target,
        trackIds: target.trackIds.filter((id) => id !== trackId),
        updatedAt: Date.now(),
      };
      await savePlaylist(updated);
      setCustomPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));
    },
    [customPlaylists],
  );

  const handleQueueNext = useCallback(
    (trackId: string) => {
      player.queueTrackNext(trackId);
      showToast('Added after current play');
    },
    [player, showToast],
  );

  const handleAddListAfterCurrentPlay = useCallback(
    (trackIds: string[]) => {
      if (trackIds.length === 0) return;
      player.queueTracksNext(trackIds);
      showToast(
        `Added ${trackIds.length} ${trackIds.length === 1 ? 'track' : 'tracks'} after current play`,
      );
    },
    [player, showToast],
  );

  const handleQueueCurrentPlay = useCallback(() => {
    const target = player.currentTrack ?? tracks[0];
    if (!target) {
      showToast('No track loaded to queue');
      return;
    }
    player.queueTrackToEnd(target.id);
    showToast(`Queued "${target.title}"`);
  }, [player, tracks, showToast]);

  const handleToggleHistoryAutoSave = useCallback(
    (enabled: boolean) => {
      setSettings((prev) => ({...prev, historyAutoSaveEnabled: enabled}));
      showToast(
        enabled
          ? 'Monthly Top 20 Auto-Save enabled'
          : 'Monthly Top 20 Auto-Save turned off',
      );
    },
    [showToast],
  );

  const handleCreateManualHistorySnapshot = useCallback(() => {
    const snapshot = createMonthlySnapshot(tracks, {isAutoSaved: false});
    if (!snapshot) {
      showToast('Play tracks within the last 30 days to save a Top 20 snapshot');
      return;
    }
    setHistorySnapshots((prev) => {
      const next = [snapshot, ...prev];
      void saveHistorySnapshotsToDB(next);
      return next;
    });
    showToast(
      `Saved Top ${snapshot.tracks.length} snapshot (${snapshot.title})`,
    );
  }, [tracks, showToast]);

  const handleDeleteHistorySnapshot = useCallback(
    (snapshotId: string) => {
      setHistorySnapshots((prev) => {
        const next = prev.filter((s) => s.id !== snapshotId);
        void saveHistorySnapshotsToDB(next);
        return next;
      });
      showToast('Monthly snapshot removed');
    },
    [showToast],
  );

  const handleToggleFavorite = useCallback(
    (trackId: string) => {
      const target = tracks.find((t) => t.id === trackId);
      if (!target) return;
      const nextFav = !target.isFavorite;
      setTracks((prev) => prev.map((t) => (t.id === trackId ? {...t, isFavorite: nextFav} : t)));
      void updateTrackMeta(trackId, (rec) => ({...rec, isFavorite: nextFav}));
      showToast(nextFav ? 'Added to favorites' : 'Removed from favorites');
    },
    [tracks, showToast],
  );

  const handleResetTrackStats = useCallback(
    (trackId: string) => {
      setTracks((prev) =>
        prev.map((t) =>
          t.id === trackId
            ? {...t, playCount: 0, totalListenSeconds: 0, lastPlayedAt: null}
            : t,
        ),
      );
      void updateTrackMeta(trackId, (rec) => ({
        ...rec,
        playCount: 0,
        totalListenSeconds: 0,
        lastPlayedAt: null,
      }));
      showToast('Track listening stats reset');
    },
    [showToast],
  );

  const handleSaveLyrics = useCallback(
    (trackId: string, lyrics: string) => {
      setTracks((prev) => prev.map((t) => (t.id === trackId ? {...t, lyrics} : t)));
      void updateTrackMeta(trackId, (rec) => ({...rec, lyrics}));
      showToast('Lyrics saved offline');
    },
    [showToast],
  );

  const handleAddBookmark = useCallback(
    (trackId: string, time: number, label: string) => {
      const bm: TrackBookmark = {
        id:
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `bm-${Date.now()}`,
        time,
        label,
        createdAt: Date.now(),
      };
      setTracks((prev) =>
        prev.map((t) => {
          if (t.id !== trackId) return t;
          const nextBookmarks = [...(t.bookmarks ?? []), bm].sort((a, b) => a.time - b.time);
          return {...t, bookmarks: nextBookmarks};
        }),
      );
      void updateTrackMeta(trackId, (rec) => {
        const nextBookmarks = [...(rec.bookmarks ?? []), bm].sort((a, b) => a.time - b.time);
        return {...rec, bookmarks: nextBookmarks};
      });
      showToast('Bookmark saved');
    },
    [showToast],
  );

  const handleDeleteBookmark = useCallback(
    (trackId: string, bookmarkId: string) => {
      setTracks((prev) =>
        prev.map((t) =>
          t.id === trackId
            ? {...t, bookmarks: (t.bookmarks ?? []).filter((b) => b.id !== bookmarkId)}
            : t,
        ),
      );
      void updateTrackMeta(trackId, (rec) => ({
        ...rec,
        bookmarks: (rec.bookmarks ?? []).filter((b) => b.id !== bookmarkId),
      }));
      showToast('Bookmark removed');
    },
    [showToast],
  );

  const handleSaveTrackMetadata = useCallback(
    (
      trackId: string,
      updates: {title: string; artist: string; album: string; genre: string; notes: string},
    ) => {
      setTracks((prev) =>
        prev.map((t) => (t.id === trackId ? {...t, ...updates} : t)),
      );
      void updateTrackMeta(trackId, (rec) => ({
        ...rec,
        ...updates,
      }));
      showToast('Track metadata updated offline');
    },
    [showToast],
  );

  const handleSaveEditedAudioAsNew = useCallback(
    async (sourceTrack: TrackMeta, wavBlob: Blob, newDuration: number) => {
      const now = Date.now();
      const id =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `cut-${now}`;
      const fileName = sanitizeDownloadName(sourceTrack.title, 'edited', 'wav');
      const newRecord: TrackRecord = {
        id,
        title: `${sourceTrack.title} (Edited)`,
        artist: sourceTrack.artist,
        album: sourceTrack.album,
        genre: sourceTrack.genre,
        notes: sourceTrack.notes,
        duration: newDuration,
        format: 'WAV',
        mimeType: 'audio/wav',
        fileSize: wavBlob.size,
        fileName,
        sourcePath: 'VaultPlay Audio Editor',
        addedAt: now,
        playCount: 0,
        totalListenSeconds: 0,
        lastPlayedAt: null,
        isFavorite: false,
        coverDataUrl: sourceTrack.coverDataUrl,
        blob: wavBlob,
      };
      const savedMeta = await saveTrack(newRecord);
      setTracks((prev) => [savedMeta, ...prev]);
      showToast(`Saved "${savedMeta.title}" to offline vault`);
    },
    [showToast],
  );

  const handleReplaceTrackAudio = useCallback(
    async (trackId: string, wavBlob: Blob, newDuration: number) => {
      const updated = await updateTrackMeta(trackId, (rec) => ({
        ...rec,
        blob: wavBlob,
        duration: newDuration,
        fileSize: wavBlob.size,
        format: 'WAV',
        mimeType: 'audio/wav',
        fileName: sanitizeDownloadName(rec.title, 'edited', 'wav'),
      }));
      if (updated) {
        setTracks((prev) => prev.map((t) => (t.id === trackId ? updated : t)));
        showToast('Updated track audio in offline library');
      }
    },
    [showToast],
  );

  const handleShareTrack = useCallback(
    async (track: TrackMeta) => {
      const summary = `${track.title} — ${track.artist} (${track.format} · ${formatDuration(track.duration)})`;
      try {
        const rawBlob = await getTrackBlob(track.id);
        if (!rawBlob) {
          showToast('Audio file not found in offline storage');
          return;
        }
        const mime =
          inferMimeFromFormat(track.format, track.fileName) ||
          (rawBlob.type && rawBlob.type !== 'application/octet-stream'
            ? rawBlob.type
            : 'audio/mpeg');
        const shareFile = new File([rawBlob], track.fileName, {type: mime});

        if (navigator.share && navigator.canShare?.({files: [shareFile]})) {
          try {
            await navigator.share({
              title: track.title,
              text: summary,
              files: [shareFile],
            });
            showToast('Shared audio file');
            return;
          } catch (err) {
            if (err instanceof Error && err.name === 'AbortError') {
              return;
            }
          }
        }

        // Fallback: download audio file and copy track details
        triggerBlobDownload(rawBlob, track.fileName);
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(summary).catch(() => {});
        }
        showToast('Audio exported & track details copied');
      } catch {
        showToast('Unable to export audio file');
      }
    },
    [showToast],
  );

  const handleTrackToolAction = useCallback(
    (action: TrackMenuToolAction, track: TrackMeta) => {
      switch (action) {
        case 'preview':
          setPreviewTrack(track);
          break;
        case 'edit':
          setEditTrack(track);
          break;
        case 'ringtone':
          setRingtoneTrack(track);
          break;
        case 'share':
          void handleShareTrack(track);
          break;
        case 'editor':
          setEditorTrack(track);
          break;
        case 'crossfade':
          setIsCrossfadeModalOpen(true);
          break;
        case 'delete':
          setDeleteTrackTarget(track);
          break;
      }
    },
    [handleShareTrack],
  );

  const handleSetTrackRepeatCount = useCallback(
    (trackId: string, count: number) => {
      const sanitized = Math.max(1, Math.min(99, Math.round(count) || 1));
      setTracks((prev) =>
        prev.map((t) => (t.id === trackId ? {...t, repeatCount: sanitized} : t)),
      );
      void updateTrackMeta(trackId, (rec) => ({...rec, repeatCount: sanitized}));
      showToast(
        sanitized > 1
          ? `Song will repeat ${sanitized}x before next`
          : 'Song repeat set to 1x',
      );
    },
    [showToast],
  );

  const handleLongPressMarkTrack = useCallback((trackId: string) => {
    setMarkedTrackIds((prev) => (prev.includes(trackId) ? prev : [...prev, trackId]));
  }, []);

  const handleToggleMarkTrack = useCallback((trackId: string) => {
    setMarkedTrackIds((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId],
    );
  }, []);

  const markedTracks = useMemo(
    () =>
      markedTrackIds
        .map((id) => tracks.find((t) => t.id === id))
        .filter((t): t is TrackMeta => Boolean(t)),
    [markedTrackIds, tracks],
  );

  const handleBatchQueueNext = useCallback(() => {
    if (markedTracks.length === 0) return;
    player.queueTracksNext(markedTracks.map((t) => t.id));
    showToast(
      `Queued ${markedTracks.length} ${markedTracks.length === 1 ? 'song' : 'songs'} next`,
    );
    setMarkedTrackIds([]);
  }, [markedTracks, player, showToast]);

  const handleBatchToggleFavorite = useCallback(() => {
    if (markedTracks.length === 0) return;
    const allFav = markedTracks.every((t) => Boolean(t.isFavorite));
    const nextFav = !allFav;
    const idSet = new Set(markedTracks.map((t) => t.id));
    setTracks((prev) =>
      prev.map((t) => (idSet.has(t.id) ? {...t, isFavorite: nextFav} : t)),
    );
    markedTracks.forEach((t) => {
      void updateTrackMeta(t.id, (rec) => ({...rec, isFavorite: nextFav}));
    });
    showToast(
      nextFav
        ? `Added ${markedTracks.length} ${markedTracks.length === 1 ? 'song' : 'songs'} to favorites`
        : `Removed ${markedTracks.length} ${
            markedTracks.length === 1 ? 'song' : 'songs'
          } from favorites`,
    );
    setMarkedTrackIds([]);
  }, [markedTracks, showToast]);

  const handleAddBatchTracksToPlaylist = useCallback(
    async (playlistId: string, trackIds: string[]) => {
      const target = customPlaylists.find((p) => p.id === playlistId);
      if (!target || trackIds.length === 0) return;
      const merged = Array.from(new Set([...target.trackIds, ...trackIds]));
      const updated: CustomPlaylist = {
        ...target,
        trackIds: merged,
        updatedAt: Date.now(),
      };
      await savePlaylist(updated);
      setCustomPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));
      setBatchPlaylistTrackIds(null);
      setMarkedTrackIds([]);
      showToast(
        `Added ${trackIds.length} ${trackIds.length === 1 ? 'song' : 'songs'} to "${target.name}"`,
      );
    },
    [customPlaylists, showToast],
  );

  const handleCreatePlaylistWithBatchTracks = useCallback(
    async (name: string, trackIds: string[]) => {
      const now = Date.now();
      const playlist: CustomPlaylist = {
        id:
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `pl-${now}`,
        name,
        description: '',
        trackIds: Array.from(new Set(trackIds)),
        createdAt: now,
        updatedAt: now,
      };
      await savePlaylist(playlist);
      setCustomPlaylists((prev) => [playlist, ...prev]);
      setBatchPlaylistTrackIds(null);
      setMarkedTrackIds([]);
      showToast(`Created "${name}" with ${playlist.trackIds.length} songs`);
    },
    [showToast],
  );

  const handleBatchSetRepeatCount = useCallback(
    (count: number) => {
      if (markedTracks.length === 0) return;
      const sanitized = Math.max(1, Math.min(99, Math.round(count) || 1));
      const idSet = new Set(markedTracks.map((t) => t.id));
      setTracks((prev) =>
        prev.map((t) => (idSet.has(t.id) ? {...t, repeatCount: sanitized} : t)),
      );
      markedTracks.forEach((t) => {
        void updateTrackMeta(t.id, (rec) => ({...rec, repeatCount: sanitized}));
      });
      setIsBatchRepeatOpen(false);
      setMarkedTrackIds([]);
      showToast(
        sanitized > 1
          ? `Set ${markedTracks.length} songs to repeat ${sanitized}x`
          : `Reset repeat to 1x on ${markedTracks.length} songs`,
      );
    },
    [markedTracks, showToast],
  );

  const handleBatchShare = useCallback(async () => {
    if (markedTracks.length === 0) return;
    if (markedTracks.length === 1) {
      await handleShareTrack(markedTracks[0]);
      setMarkedTrackIds([]);
      return;
    }
    const textList = markedTracks
      .map((t, i) => `${i + 1}. ${t.title} — ${t.artist} (${formatDuration(t.duration)})`)
      .join('\n');
    if (navigator.share) {
      try {
        await navigator.share({
          title: `VaultPlay · ${markedTracks.length} Songs`,
          text: textList,
        });
        setMarkedTrackIds([]);
        showToast(`Shared ${markedTracks.length} songs`);
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(textList).catch(() => {});
    }
    setMarkedTrackIds([]);
    showToast(`Copied ${markedTracks.length} song details`);
  }, [handleShareTrack, markedTracks, showToast]);

  const handleConfirmBatchDelete = useCallback(async () => {
    if (markedTracks.length === 0) return;
    const idsToDelete = new Set(markedTracks.map((t) => t.id));
    if (previewTrack && idsToDelete.has(previewTrack.id)) {
      setPreviewTrack(null);
    }
    for (const id of idsToDelete) {
      await deleteTrackRecord(id);
    }
    setTracks((prev) => prev.filter((t) => !idsToDelete.has(t.id)));

    const updatedPlaylists: CustomPlaylist[] = [];
    for (const pl of customPlaylists) {
      if (pl.trackIds.some((id) => idsToDelete.has(id))) {
        const nextPl = {
          ...pl,
          trackIds: pl.trackIds.filter((id) => !idsToDelete.has(id)),
          updatedAt: Date.now(),
        };
        await savePlaylist(nextPl);
        updatedPlaylists.push(nextPl);
      } else {
        updatedPlaylists.push(pl);
      }
    }
    setCustomPlaylists(updatedPlaylists);
    setIsBatchDeleteConfirmOpen(false);
    setMarkedTrackIds([]);
    showToast(`Removed ${idsToDelete.size} ${idsToDelete.size === 1 ? 'track' : 'tracks'}`);
  }, [customPlaylists, markedTracks, previewTrack, showToast]);

  const playlistSheetTrack = playlistSheetTrackId
    ? tracks.find((t) => t.id === playlistSheetTrackId) ?? null
    : null;

  const batchPlaylistTracks = useMemo(
    () =>
      batchPlaylistTrackIds
        ? batchPlaylistTrackIds
            .map((id) => tracks.find((t) => t.id === id))
            .filter((t): t is TrackMeta => Boolean(t))
        : undefined,
    [batchPlaylistTrackIds, tracks],
  );

  const [hasSubBackHandler, setHasSubBackHandler] = useState(false);
  const [backSyncTick, setBackSyncTick] = useState(0);
  const subBackHandlerRef = useRef<(() => boolean) | null>(null);
  const backGuardArmedRef = useRef(false);

  const handleRegisterSubBackHandler = useCallback((handler: (() => boolean) | null) => {
    subBackHandlerRef.current = handler;
    setHasSubBackHandler(Boolean(handler));
  }, []);

  const anyModalOpen = Boolean(
    isSettingsOpen ||
      isEqualizerOpen ||
      queueSheetTab !== null ||
      isCreatePlaylistOpen ||
      isCrossfadeModalOpen ||
      playlistSheetTrackId ||
      batchPlaylistTrackIds ||
      isBatchRepeatOpen ||
      isBatchDeleteConfirmOpen ||
      editTrack ||
      ringtoneTrack ||
      editorTrack ||
      deleteTrackTarget ||
      previewTrack ||
      player.playbackError,
  );

  const hasAndroidBackStep = Boolean(
    anyModalOpen ||
      hasSubBackHandler ||
      markedTrackIds.length > 0 ||
      selectedPlaylist !== null ||
      activeTab !== 'home',
  );

  const handleAndroidBackStepRef = useRef<() => boolean>(() => false);
  handleAndroidBackStepRef.current = () => {
    if (player.playbackError) {
      player.clearPlaybackError();
      return true;
    }
    if (isBatchDeleteConfirmOpen) {
      setIsBatchDeleteConfirmOpen(false);
      return true;
    }
    if (isBatchRepeatOpen) {
      setIsBatchRepeatOpen(false);
      return true;
    }
    if (deleteTrackTarget) {
      setDeleteTrackTarget(null);
      return true;
    }
    if (editorTrack) {
      setEditorTrack(null);
      return true;
    }
    if (ringtoneTrack) {
      setRingtoneTrack(null);
      return true;
    }
    if (editTrack) {
      setEditTrack(null);
      return true;
    }
    if (playlistSheetTrackId || batchPlaylistTrackIds) {
      setPlaylistSheetTrackId(null);
      setBatchPlaylistTrackIds(null);
      return true;
    }
    if (isCrossfadeModalOpen) {
      setIsCrossfadeModalOpen(false);
      return true;
    }
    if (isCreatePlaylistOpen) {
      setIsCreatePlaylistOpen(false);
      return true;
    }
    if (isEqualizerOpen) {
      setIsEqualizerOpen(false);
      return true;
    }
    if (queueSheetTab !== null) {
      setQueueSheetTab(null);
      return true;
    }
    if (isSettingsOpen) {
      setIsSettingsOpen(false);
      return true;
    }
    if (previewTrack) {
      setPreviewTrack(null);
      return true;
    }
    if (subBackHandlerRef.current && subBackHandlerRef.current()) {
      return true;
    }
    if (markedTrackIds.length > 0) {
      setMarkedTrackIds([]);
      return true;
    }
    if (activeTab === 'playlists' && selectedPlaylist !== null) {
      setSelectedPlaylist(null);
      return true;
    }
    if (activeTab !== 'home') {
      setActiveTab('home');
      setSelectedPlaylist(null);
      return true;
    }
    return false;
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (hasAndroidBackStep && !backGuardArmedRef.current) {
      try {
        window.history.pushState({vpBackGuard: true}, '');
        backGuardArmedRef.current = true;
      } catch {
        // Ignore history push errors in restricted contexts
      }
    }
  }, [hasAndroidBackStep, backSyncTick]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      backGuardArmedRef.current = false;
      const handled = handleAndroidBackStepRef.current();
      if (handled) {
        setBackSyncTick((t) => t + 1);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleMainTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (anyModalOpen || e.touches.length !== 1) {
      swipeStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('input, textarea, select, [role="slider"], [data-no-swipe="true"]')) {
      swipeStartRef.current = {x: 0, y: 0, blocked: true};
      return;
    }

    // Do not hijack horizontal scrolls (e.g. filter chips strip)
    let cursor: HTMLElement | null = target;
    while (cursor && cursor !== e.currentTarget) {
      if (cursor.scrollWidth > cursor.clientWidth + 4) {
        const overflowX = window.getComputedStyle(cursor).overflowX;
        if (overflowX === 'auto' || overflowX === 'scroll') {
          swipeStartRef.current = {x: 0, y: 0, blocked: true};
          return;
        }
      }
      cursor = cursor.parentElement;
    }

    const touch = e.touches[0];
    swipeStartRef.current = {x: touch.clientX, y: touch.clientY, blocked: false};
  };

  const handleMainTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || start.blocked || anyModalOpen || e.changedTouches.length === 0) return;

    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.45) return;

    const currentIdx = SWIPE_TAB_ORDER.indexOf(activeTab);
    if (currentIdx === -1) return;

    const nextIdx = dx < 0 ? currentIdx + 1 : currentIdx - 1;
    if (nextIdx >= 0 && nextIdx < SWIPE_TAB_ORDER.length) {
      const nextTab = SWIPE_TAB_ORDER[nextIdx];
      setActiveTab(nextTab);
      if (nextTab !== 'playlists') {
        setSelectedPlaylist(null);
      }
    }
  };

  const folderFallbackInputProps = {
    webkitdirectory: '',
    directory: '',
  } as React.InputHTMLAttributes<HTMLInputElement>;

  return (
    <MotionConfig reducedMotion="user">
      <div className="vp-app-shell h-[100dvh] w-full overflow-hidden bg-[#040604] text-[#F4F7F5] flex pl-safe pr-safe">
        {/* Hidden local multi-format audio & recording file picker */}
        <input
          ref={fileInputRef}
          type="file"
          accept={AUDIO_FILE_ACCEPT}
          multiple
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void importFiles(e.target.files);
            }
          }}
          className="hidden"
          aria-hidden="true"
        />

        {/* Hidden recursive folder picker fallback */}
        <input
          ref={folderFallbackInputRef}
          type="file"
          multiple
          {...folderFallbackInputProps}
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void importFiles(e.target.files);
            }
          }}
          className="hidden"
          aria-hidden="true"
        />

        {/* Responsive Navigation (Desktop Sidebar + Mobile Capsule Bar) */}
        <BottomNav
          activeTab={activeTab}
          onSelectTab={(tab) => {
            setActiveTab(tab);
            if (tab !== 'playlists') {
              setSelectedPlaylist(null);
            }
          }}
          alertCount={forgottenAlertCount}
          onAddFilesClick={() => void handleScanMusic()}
          isOnline={isOnline}
          totalTracks={tracks.length}
        />

        {/* Main Scrollable App Viewport with Horizontal Tab Swipe Navigation */}
        <main
          onTouchStart={handleMainTouchStart}
          onTouchEnd={handleMainTouchEnd}
          className={`vp-scroll-smooth h-full flex-1 min-w-0 overflow-y-auto px-4 sm:px-6 lg:px-10 pt-[calc(env(safe-area-inset-top,0px)+1.25rem)] sm:pt-[calc(env(safe-area-inset-top,0px)+1.5rem)] ${
            markedTrackIds.length > 0
              ? 'pb-[calc(11.5rem+env(safe-area-inset-bottom,0px))] lg:pb-36'
              : activeTab !== 'home' && player.currentTrack && !isMiniPlayerDismissed
                ? 'pb-[calc(11rem+env(safe-area-inset-bottom,0px))] lg:pb-28'
                : 'pb-[calc(6.75rem+env(safe-area-inset-bottom,0px))] lg:pb-10'
          }`}
        >
          <div className="w-full min-w-0 max-w-full">
            {!isLoaded ? (
              <div className="flex min-h-[50vh] items-center justify-center">
                <p className="text-sm text-[#9CA8A0]">Opening offline audio vault...</p>
              </div>
            ) : (
              <AnimatePresence mode="wait" initial={true}>
                <motion.div
                  key={activeTab}
                  initial={{opacity: 0, y: 10}}
                  animate={{opacity: 1, y: 0}}
                  exit={{opacity: 0, y: -6}}
                  transition={IOS_VIEW_TRANSITION}
                  className="w-full min-w-0 max-w-full"
                >
                  {activeTab === 'home' && (
                    <HomeView
                      tracks={tracks}
                      track={player.currentTrack}
                      queueIds={player.queueIds}
                      trackRepeatIteration={player.trackRepeatIteration}
                      isPlaying={player.isPlaying}
                      currentTime={player.currentTime}
                      duration={player.duration}
                      volume={player.volume}
                      shuffle={player.shuffle}
                      repeat={player.repeat}
                      visualizerEnabled={player.visualizerEnabled}
                      eqPreset={player.eqPreset}
                      eqGains={player.eqGains}
                      playbackRate={player.playbackRate}
                      preservesPitch={player.preservesPitch}
                      crossfadeSeconds={player.crossfadeSeconds}
                      isCrossfading={player.isCrossfading}
                      abLoop={player.abLoop}
                      alertCount={forgottenAlertCount}
                      onSelectTab={(tab) => {
                        setActiveTab(tab);
                        if (tab !== 'playlists') {
                          setSelectedPlaylist(null);
                        }
                      }}
                      onAddFilesClick={triggerFilePicker}
                      onTogglePlay={() => void player.togglePlayPause()}
                      onPrev={() => void player.playPrevious()}
                      onNext={() => void player.playNext()}
                      onSeek={player.seekTo}
                      onVolumeChange={player.setVolume}
                      onSetCrossfadeSeconds={player.setCrossfadeSeconds}
                      onToggleShuffle={player.toggleShuffle}
                      onCycleRepeat={player.cycleRepeat}
                      onToggleVisualizer={player.toggleVisualizer}
                      onSelectEqPreset={player.setEqPreset}
                      onChangeEqBand={player.setEqBandGain}
                      onSetPlaybackRate={player.setPlaybackRate}
                      onTogglePreservesPitch={player.togglePreservesPitch}
                      onSetLoopStart={player.setLoopStart}
                      onSetLoopEnd={player.setLoopEnd}
                      onClearABLoop={player.clearABLoop}
                      onToggleFavorite={handleToggleFavorite}
                      onAddToPlaylist={(id) => setPlaylistSheetTrackId(id)}
                      onResetTrackStats={handleResetTrackStats}
                      onDeleteTrack={(id) => void handleDeleteTrack(id)}
                      onRequestDeleteTrack={(t) => setDeleteTrackTarget(t)}
                      onShareTrack={(t) => void handleShareTrack(t)}
                      onSaveLyrics={handleSaveLyrics}
                      onAddBookmark={handleAddBookmark}
                      onDeleteBookmark={handleDeleteBookmark}
                      onSetTrackRepeatCount={handleSetTrackRepeatCount}
                      onOpenQueue={(tab = 'queue') => setQueueSheetTab(tab)}
                      onOpenSettings={() => setIsSettingsOpen(true)}
                      onOpenEqualizer={() => setIsEqualizerOpen(true)}
                      sleepTimerLabel={sleepTimerLabel}
                      onRegisterBackHandler={handleRegisterSubBackHandler}
                    />
                  )}

                  {activeTab === 'playlists' && (
                    <PlaylistsView
                      tracks={tracks}
                      customPlaylists={customPlaylists}
                      selectedPlaylistSelection={selectedPlaylist}
                      onSelectPlaylist={setSelectedPlaylist}
                      currentTrackId={player.currentTrack?.id ?? null}
                      isPlaying={player.isPlaying}
                      onPlayTrack={handlePlayTrackAndRestoreMiniPlayer}
                      onQueueNext={handleQueueNext}
                      onAddToPlaylist={(id) => setPlaylistSheetTrackId(id)}
                      onOpenCreateModal={() => setIsCreatePlaylistOpen(true)}
                      onDeleteCustomPlaylist={(id) => void handleDeletePlaylist(id)}
                      onRemoveTrackFromPlaylist={(plId, tId) =>
                        void handleRemoveTrackFromPlaylist(plId, tId)
                      }
                      onAddTrackToCustomPlaylist={(plId, tId) =>
                        void handleAddTrackToCustomPlaylist(plId, tId)
                      }
                      onTrackAction={handleTrackToolAction}
                      crossfadeSeconds={player.crossfadeSeconds}
                      onOpenCrossfade={() => setIsCrossfadeModalOpen(true)}
                      onAddListAfterCurrentPlay={handleAddListAfterCurrentPlay}
                      onQueueCurrentPlay={handleQueueCurrentPlay}
                      historySnapshots={historySnapshots}
                      historyAutoSaveEnabled={settings.historyAutoSaveEnabled}
                      onToggleHistoryAutoSave={handleToggleHistoryAutoSave}
                      onSaveHistorySnapshotNow={handleCreateManualHistorySnapshot}
                      onDeleteHistorySnapshot={handleDeleteHistorySnapshot}
                      markedTrackIds={markedTrackIds}
                      onLongPressMarkTrack={handleLongPressMarkTrack}
                      onToggleMarkTrack={handleToggleMarkTrack}
                      onSetTrackRepeatCount={handleSetTrackRepeatCount}
                      onRegisterBackHandler={handleRegisterSubBackHandler}
                    />
                  )}

                  {activeTab === 'alerts' && (
                    <AlertsView
                      tracks={tracks}
                      forgottenDays={settings.forgottenDays}
                      dismissedAlertIds={settings.dismissedAlertTrackIds}
                      onChangeForgottenDays={(days) =>
                        setSettings((prev) => ({...prev, forgottenDays: days}))
                      }
                      onPlayTrack={handlePlayTrackAndRestoreMiniPlayer}
                      onQueueNext={handleQueueNext}
                      onAddToPlaylist={(id) => setPlaylistSheetTrackId(id)}
                      onDismissAlert={(trackId) =>
                        setSettings((prev) => ({
                          ...prev,
                          dismissedAlertTrackIds: prev.dismissedAlertTrackIds.includes(trackId)
                            ? prev.dismissedAlertTrackIds
                            : [...prev.dismissedAlertTrackIds, trackId],
                        }))
                      }
                      onRestoreAlerts={() =>
                        setSettings((prev) => ({...prev, dismissedAlertTrackIds: []}))
                      }
                    />
                  )}

                  {activeTab === 'library' && (
                    <LibraryView
                      tracks={tracks}
                      currentTrackId={player.currentTrack?.id ?? null}
                      isPlaying={player.isPlaying}
                      isImporting={isImporting}
                      isScanning={isScanningStorage}
                      linkedFolders={linkedFolders}
                      supportsAutoScan={supportsDirectoryPicker() || supportsNativeMediaStore()}
                      onAddFilesClick={triggerFilePicker}
                      onDropFiles={(files) => void importFiles(files)}
                      onScanMusic={() => void handleScanMusic()}
                      onPickStorageFolder={() => void handlePickStorageFolder()}
                      onGrantFolderPermission={(id) => void handleGrantFolderPermission(id)}
                      onUnlinkFolder={(id) => void handleUnlinkStorageFolder(id)}
                      onPlayTrack={handlePlayTrackAndRestoreMiniPlayer}
                      onQueueNext={handleQueueNext}
                      onAddToPlaylist={(id) => setPlaylistSheetTrackId(id)}
                      onToggleFavorite={handleToggleFavorite}
                      onTrackAction={handleTrackToolAction}
                      crossfadeSeconds={player.crossfadeSeconds}
                      markedTrackIds={markedTrackIds}
                      onLongPressMarkTrack={handleLongPressMarkTrack}
                      onToggleMarkTrack={handleToggleMarkTrack}
                      onSetTrackRepeatCount={handleSetTrackRepeatCount}
                      onRegisterBackHandler={handleRegisterSubBackHandler}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            )}
          </div>
        </main>

      {/* Hold-Song Marking Multi-Select Batch Action Bar */}
      {markedTracks.length > 0 && (
        <div
          role="region"
          aria-label="Marked songs batch actions"
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] left-4 right-4 z-40 lg:bottom-4 lg:left-72 lg:right-8"
        >
          <div className="mx-auto max-w-4xl rounded-full border border-[#00FF66]/45 bg-[#080D0A]/95 px-3 py-2 shadow-2xl backdrop-blur-2xl flex items-center justify-between gap-2 overflow-x-auto">
            <div className="flex items-center gap-2 shrink-0 pl-1">
              <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#00FF66] px-3 text-xs font-bold text-[#040604] whitespace-nowrap">
                <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{markedTracks.length} marked</span>
              </span>
              <button
                type="button"
                onClick={() => setMarkedTrackIds([])}
                className="min-h-[34px] rounded-full border border-[#10B981]/25 bg-[#040604]/80 px-2.5 text-[11px] font-semibold text-[#9CA8A0] hover:text-[#F4F7F5] whitespace-nowrap"
              >
                Clear
              </button>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleBatchQueueNext}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#10B981]/30 bg-[#040604]/80 px-3 text-xs font-medium text-[#F4F7F5] hover:border-[#00FF66]/55 hover:text-[#00FF66] whitespace-nowrap"
              >
                <PlusCircle className="h-3.5 w-3.5 text-[#00FF66]" aria-hidden="true" />
                <span>Queue Next</span>
              </button>
              <button
                type="button"
                onClick={handleBatchToggleFavorite}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#10B981]/30 bg-[#040604]/80 px-3 text-xs font-medium text-[#F4F7F5] hover:border-[#00FF66]/55 hover:text-[#00FF66] whitespace-nowrap"
              >
                <Heart className="h-3.5 w-3.5 text-[#00FF66]" aria-hidden="true" />
                <span>Favorite</span>
              </button>
              <button
                type="button"
                onClick={() => setBatchPlaylistTrackIds(markedTracks.map((t) => t.id))}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#10B981]/30 bg-[#040604]/80 px-3 text-xs font-medium text-[#F4F7F5] hover:border-[#00FF66]/55 hover:text-[#00FF66] whitespace-nowrap"
              >
                <ListPlus className="h-3.5 w-3.5 text-[#00FF66]" aria-hidden="true" />
                <span>Playlist</span>
              </button>
              <button
                type="button"
                onClick={() => setIsBatchRepeatOpen(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#10B981]/30 bg-[#040604]/80 px-3 text-xs font-medium text-[#F4F7F5] hover:border-[#00FF66]/55 hover:text-[#00FF66] whitespace-nowrap"
              >
                <Repeat className="h-3.5 w-3.5 text-[#00FF66]" aria-hidden="true" />
                <span>Repeat</span>
              </button>
              <button
                type="button"
                onClick={() => void handleBatchShare()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#10B981]/30 bg-[#040604]/80 px-3 text-xs font-medium text-[#F4F7F5] hover:border-[#00FF66]/55 hover:text-[#00FF66] whitespace-nowrap"
              >
                <Share2 className="h-3.5 w-3.5 text-[#10B981]" aria-hidden="true" />
                <span>Share</span>
              </button>
              <button
                type="button"
                onClick={() => setIsBatchDeleteConfirmOpen(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#10B981]/30 bg-[#040604]/80 px-3 text-xs font-medium text-[#9CA8A0] hover:border-[#00FF66]/55 hover:text-[#00FF66] whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Persistent Mini-Player (hidden while Home is active or dismissed via left swipe) */}
      {activeTab !== 'home' && !isMiniPlayerDismissed && (
        <MiniPlayer
          track={player.currentTrack}
          isPlaying={player.isPlaying}
          currentTime={player.currentTime}
          duration={player.duration}
          onTogglePlay={() => void player.togglePlayPause()}
          onPrev={() => void player.playPrevious()}
          onNext={() => void player.playNext()}
          onExpand={() => setActiveTab('home')}
          onOpenQueue={() => setQueueSheetTab('queue')}
          onDismiss={() => setIsMiniPlayerDismissed(true)}
        />
      )}

      {/* Isolated Track Preview Bar (preserves active main playback state) */}
      <PreviewPlayBar track={previewTrack} onClose={() => setPreviewTrack(null)} />

      {/* Edit Track Metadata Modal */}
      <TrackEditModal
        track={editTrack}
        onClose={() => setEditTrack(null)}
        onSave={handleSaveTrackMetadata}
      />

      {/* Ringtone Cutter & Device Guide Modal */}
      <RingtoneModal
        track={ringtoneTrack}
        onClose={() => setRingtoneTrack(null)}
        onExported={(msg) => showToast(msg)}
      />

      {/* Offline Web Audio API Cutter / Trimmer Modal */}
      <AudioEditorModal
        track={editorTrack}
        onClose={() => setEditorTrack(null)}
        onSaveAsNew={handleSaveEditedAudioAsNew}
        onReplaceOriginal={handleReplaceTrackAudio}
        onToast={showToast}
      />

      {/* Permanent Delete Confirmation Modal */}
      <DeleteConfirmModal
        track={deleteTrackTarget}
        onClose={() => setDeleteTrackTarget(null)}
        onConfirmDelete={(id) => void handleDeleteTrack(id)}
      />

      {/* Crossfade Transition Modal */}
      <CrossfadeModal
        isOpen={isCrossfadeModalOpen}
        crossfadeSeconds={player.crossfadeSeconds}
        isCrossfading={player.isCrossfading}
        onChangeCrossfade={player.setCrossfadeSeconds}
        onClose={() => setIsCrossfadeModalOpen(false)}
      />

      {/* Add to Playlist Sheet (Single Track or Marked Batch) */}
      <AddToPlaylistSheet
        track={playlistSheetTrack}
        batchTracks={batchPlaylistTracks}
        playlists={customPlaylists}
        onClose={() => {
          setPlaylistSheetTrackId(null);
          setBatchPlaylistTrackIds(null);
        }}
        onToggleTrackInPlaylist={(plId, tId) => void handleToggleTrackInPlaylist(plId, tId)}
        onCreatePlaylistWithTrack={(name, tId) => void handleCreatePlaylist(name, '', tId)}
        onAddBatchTracksToPlaylist={(plId, ids) =>
          void handleAddBatchTracksToPlaylist(plId, ids)
        }
        onCreatePlaylistWithBatchTracks={(name, ids) =>
          void handleCreatePlaylistWithBatchTracks(name, ids)
        }
      />

      {/* Batch Repeat Before Next Picker */}
      {isBatchRepeatOpen && markedTracks.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/80 backdrop-blur-md p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Set repeat count for marked songs"
          onClick={() => setIsBatchRepeatOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-6 shadow-2xl pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-[#F4F7F5]">Repeat Before Next</h3>
                <p className="mt-0.5 text-xs text-[#9CA8A0]">
                  Apply play count per track across {markedTracks.length} marked{' '}
                  {markedTracks.length === 1 ? 'song' : 'songs'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsBatchRepeatOpen(false)}
                aria-label="Close batch repeat picker"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-4 gap-2">
              {[1, 2, 3, 5].map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => handleBatchSetRepeatCount(count)}
                  className="min-h-[44px] rounded-full border border-[#10B981]/30 bg-[#040604]/80 text-sm font-semibold font-mono-tabular text-[#F4F7F5] hover:border-[#00FF66] hover:bg-[#00FF66] hover:text-[#040604] transition-colors"
                >
                  {count}x
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = parseInt(batchCustomRepeatInput, 10);
                if (!Number.isNaN(parsed) && parsed >= 1) {
                  handleBatchSetRepeatCount(parsed);
                }
              }}
              className="mt-4 flex items-center gap-2"
            >
              <input
                type="number"
                min={1}
                max={99}
                value={batchCustomRepeatInput}
                onChange={(e) => setBatchCustomRepeatInput(e.target.value)}
                aria-label="Custom repeat count"
                className="min-h-[44px] flex-1 rounded-full border border-[#10B981]/25 bg-[#040604] px-4 text-sm font-mono-tabular text-[#F4F7F5] focus:border-[#00FF66] focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[44px] rounded-full bg-[#00FF66] px-5 text-xs font-semibold text-[#040604] hover:opacity-90 whitespace-nowrap"
              >
                Apply Custom
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Batch Delete Confirmation Modal */}
      {isBatchDeleteConfirmOpen && markedTracks.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/85 backdrop-blur-md p-0 sm:p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="batch-delete-title"
          onClick={() => setIsBatchDeleteConfirmOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-6 shadow-2xl pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />
            <h3 id="batch-delete-title" className="text-lg font-bold text-[#F4F7F5]">
              Delete {markedTracks.length} Marked{' '}
              {markedTracks.length === 1 ? 'Song' : 'Songs'}?
            </h3>
            <p className="mt-2 text-sm text-[#9CA8A0] leading-relaxed">
              This will permanently remove the selected offline audio files from device storage
              and any custom playlists.
            </p>
            <div className="mt-5 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsBatchDeleteConfirmOpen(false)}
                className="min-h-[44px] flex-1 rounded-full border border-[#10B981]/30 bg-[#040604]/80 px-4 text-sm font-medium text-[#F4F7F5] hover:border-[#00FF66]/55"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmBatchDelete()}
                className="min-h-[44px] flex-1 rounded-full bg-[#00FF66] px-4 text-sm font-semibold text-[#040604] hover:opacity-90"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Playback Queue & Saved Queues Sheet */}
      <PlaybackQueueModal
        isOpen={queueSheetTab !== null}
        initialTab={queueSheetTab ?? 'queue'}
        onClose={() => setQueueSheetTab(null)}
        tracks={tracks}
        currentTrack={player.currentTrack}
        isPlaying={player.isPlaying}
        queueIds={player.queueIds}
        shuffle={player.shuffle}
        savedQueues={player.savedQueues}
        activeQueueId={player.activeQueueId}
        stopAfterTrackId={stopAfterTrackId}
        onPlayTrackFromQueue={(id) =>
          handlePlayTrackAndRestoreMiniPlayer(id, player.queueIds)
        }
        onPlayAfterCurrent={handleQueueNext}
        onToggleStopAfterTrack={handleToggleStopAfterTrack}
        onShareTrack={(t) => void handleShareTrack(t)}
        onRemoveFromQueue={(id) => {
          player.removeFromQueue(id);
          showToast('Removed from queue');
        }}
        onClearUpcomingQueue={player.clearUpcomingQueue}
        onSelectSavedQueue={(queueId) => player.selectSavedQueue(queueId)}
        onCreateSavedQueue={(name) => {
          player.createSavedQueue(name);
          showToast('Created new queue');
        }}
        onRenameSavedQueue={player.renameSavedQueue}
        onTogglePinSavedQueue={(queueId) => {
          const target = player.savedQueues.find((q) => q.id === queueId);
          player.togglePinSavedQueue(queueId);
          if (target) {
            showToast(target.pinned ? `Unpinned "${target.name}"` : `Pinned "${target.name}"`);
          }
        }}
        onDeleteSavedQueue={(queueId) => {
          player.deleteSavedQueue(queueId);
          showToast('Queue deleted');
        }}
        onRemoveAllOtherQueues={() => {
          player.removeAllOtherQueues();
          showToast('Removed all other queues');
        }}
      />

      {/* Create Playlist Modal */}
      <CreatePlaylistModal
        isOpen={isCreatePlaylistOpen}
        onClose={() => setIsCreatePlaylistOpen(false)}
        onCreate={(name, desc) => void handleCreatePlaylist(name, desc)}
      />

      {/* Full Settings Screen */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={(updater) => setSettings((prev) => updater(prev))}
        onResetTheme={handleResetTheme}
        eqEnabled={player.eqEnabled}
        bassBoost={player.bassBoost}
        surroundSound={player.surroundSound}
        preampDb={player.preampDb}
        onOpenEqualizer={() => setIsEqualizerOpen(true)}
        sleepMode={sleepMode}
        sleepRemainingSec={sleepRemainingSec}
        sleepSongsRemaining={sleepSongsRemaining}
        onSetSleepTimer={handleSetSleepTimer}
        tracksCount={tracks.length}
        playlistsCount={customPlaylists.length}
        snapshotsCount={historySnapshots.length}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        currentTrack={player.currentTrack}
        isPlaying={player.isPlaying}
        currentTime={player.currentTime}
        duration={player.duration}
        onTogglePlay={() => void player.togglePlayPause()}
        onPrev={() => void player.playPrevious()}
        onNext={() => void player.playNext()}
      />

      {/* Dedicated Full Equalizer & DSP Screen */}
      <EqualizerModal
        isOpen={isEqualizerOpen}
        onClose={() => setIsEqualizerOpen(false)}
        eqEnabled={player.eqEnabled}
        onToggleEqEnabled={player.toggleEqEnabled}
        bassBoost={player.bassBoost}
        onChangeBassBoost={player.setBassBoost}
        surroundSound={player.surroundSound}
        onChangeSurroundSound={player.setSurroundSound}
        preampMode={player.preampMode}
        onChangePreampMode={player.setPreampMode}
        preampDb={player.preampDb}
        onChangePreampDb={player.setPreampDb}
        volume={player.volume}
        onChangeVolume={player.setVolume}
        channelMode={player.channelMode}
        onChangeChannelMode={player.setChannelMode}
        virtualizer={player.virtualizer}
        onChangeVirtualizer={player.setVirtualizer}
        balance={player.balance}
        onChangeBalance={player.setBalance}
        eqPreset={player.eqPreset}
        eqGains={player.eqGains}
        onSelectEqPreset={player.setEqPreset}
        onChangeEqBand={player.setEqBandGain}
        visualizerEnabled={player.visualizerEnabled}
        onToggleVisualizer={player.toggleVisualizer}
      />

      {/* Unsupported Codec / Container Dark-Glass Notice */}
      {player.playbackError && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-[#040604]/85 backdrop-blur-md p-0 sm:p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="codec-error-title"
          onClick={player.clearPlaybackError}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#00FF66]/40 bg-[#080D0A]/96 p-6 shadow-2xl pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#00FF66]/40 bg-[#040604] text-[#00FF66]">
                  <AlertCircle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#00FF66] font-mono-tabular">
                    {player.playbackError.format} Decoder Notice
                  </p>
                  <h3 id="codec-error-title" className="text-base font-bold text-[#F4F7F5]">
                    Unable to Decode Audio File
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={player.clearPlaybackError}
                aria-label="Dismiss codec notice"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 rounded-3xl border border-[#10B981]/20 bg-[#040604]/80 p-3.5 text-xs space-y-1.5">
              <p className="truncate font-semibold text-[#F4F7F5]">
                {player.playbackError.title}
              </p>
              <p className="truncate font-mono-tabular text-[#9CA8A0]">
                {player.playbackError.fileName}
              </p>
              <p className="font-mono-tabular text-[#10B981]">
                Format: {player.playbackError.format} · MIME: {player.playbackError.mimeType}
              </p>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[#9CA8A0]">
              {player.playbackError.reason}
            </p>

            <div className="mt-5 flex items-center gap-3">
              {player.queueIds.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    player.clearPlaybackError();
                    void player.playNext();
                  }}
                  className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full bg-[#00FF66] px-4 text-sm font-semibold text-[#040604] transition-opacity hover:opacity-90"
                >
                  <SkipForward className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Skip to Next</span>
                </button>
              )}
              <button
                type="button"
                onClick={player.clearPlaybackError}
                className="min-h-[44px] flex-1 rounded-full border border-[#10B981]/30 bg-[#040604]/80 px-4 text-sm font-medium text-[#F4F7F5] hover:border-[#00FF66]/55 hover:text-[#00FF66]"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offline Connectivity Banner */}
      <OfflineIndicator />

      {/* Non-intrusive Offline Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="vp-sheet-in pointer-events-none fixed top-[calc(env(safe-area-inset-top,0px)+1rem)] left-1/2 z-[70] max-w-[calc(100vw-2rem)] -translate-x-1/2 truncate rounded-full border border-[#00FF66]/45 bg-[#080D0A]/95 px-4 py-2.5 text-xs font-semibold text-[#00FF66] shadow-2xl backdrop-blur-xl"
        >
          {toastMessage}
        </div>
      )}
    </div>
    </MotionConfig>
  );
}
