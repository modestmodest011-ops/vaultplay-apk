import type {
  AppSettings,
  CustomPlaylist,
  MonthlyHistorySnapshot,
  PersistedPlaybackState,
  TrackMeta,
} from '../types/music';
import {sanitizeMonthlySnapshots} from './historySnapshots';
import {
  DEFAULT_APP_SETTINGS,
  getAllPlaylists,
  getAllTrackMeta,
  getHistorySnapshotsFromDB,
  getPlayerStateFromDB,
  loadSettings,
  saveHistorySnapshotsToDB,
  savePlayerStateToDB,
  savePlaylist,
  saveSettings,
  updateTrackMeta,
} from './storage';

export interface VaultPlayBackupPayload {
  app: 'VaultPlay';
  version: 1;
  exportedAt: number;
  settings: AppSettings;
  playbackState: PersistedPlaybackState;
  tracksMeta: TrackMeta[];
  playlists: CustomPlaylist[];
  historySnapshots: MonthlyHistorySnapshot[];
  extraLocalStorage: Record<string, string>;
}

export interface RestoreBackupSummary {
  restoredTracksCount: number;
  playlistsCount: number;
  snapshotsCount: number;
  settings: AppSettings;
  tracksMeta: TrackMeta[];
  playlists: CustomPlaylist[];
  historySnapshots: MonthlyHistorySnapshot[];
}

export async function createVaultPlayBackup(): Promise<VaultPlayBackupPayload> {
  const [tracksMeta, playlists, playbackState, historySnapshots] = await Promise.all([
    getAllTrackMeta(),
    getAllPlaylists(),
    getPlayerStateFromDB(),
    getHistorySnapshotsFromDB(),
  ]);

  const extraLocalStorage: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('vaultplay_')) {
        const val = localStorage.getItem(key);
        if (val !== null) {
          extraLocalStorage[key] = val;
        }
      }
    }
  } catch {
    // Ignore localStorage read errors
  }

  return {
    app: 'VaultPlay',
    version: 1,
    exportedAt: Date.now(),
    settings: loadSettings(),
    playbackState,
    tracksMeta,
    playlists,
    historySnapshots,
    extraLocalStorage,
  };
}

export async function restoreVaultPlayBackup(rawJson: string): Promise<RestoreBackupSummary> {
  const parsed = JSON.parse(rawJson) as Partial<VaultPlayBackupPayload>;
  if (!parsed || parsed.app !== 'VaultPlay' || typeof parsed.version !== 'number') {
    throw new Error('Invalid VaultPlay backup file.');
  }

  // Restore extra vaultplay_* localStorage entries (captures, preferences, etc.)
  if (parsed.extraLocalStorage && typeof parsed.extraLocalStorage === 'object') {
    for (const [key, val] of Object.entries(parsed.extraLocalStorage)) {
      if (key.startsWith('vaultplay_') && typeof val === 'string') {
        try {
          localStorage.setItem(key, val);
        } catch {
          // Ignore quota error
        }
      }
    }
  }

  // Restore settings
  const nextSettings: AppSettings = {
    ...DEFAULT_APP_SETTINGS,
    ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}),
  };
  saveSettings(nextSettings);

  // Restore playback / EQ state
  if (parsed.playbackState && typeof parsed.playbackState === 'object') {
    await savePlayerStateToDB(parsed.playbackState);
  }

  // Restore custom playlists
  const incomingPlaylists = Array.isArray(parsed.playlists) ? parsed.playlists : [];
  for (const pl of incomingPlaylists) {
    if (pl && typeof pl.id === 'string' && typeof pl.name === 'string') {
      await savePlaylist({
        id: pl.id,
        name: pl.name,
        description: typeof pl.description === 'string' ? pl.description : '',
        trackIds: Array.isArray(pl.trackIds) ? pl.trackIds.filter((id) => typeof id === 'string') : [],
        createdAt: typeof pl.createdAt === 'number' ? pl.createdAt : Date.now(),
        updatedAt: typeof pl.updatedAt === 'number' ? pl.updatedAt : Date.now(),
      });
    }
  }

  // Restore monthly history snapshots
  const nextSnapshots = sanitizeMonthlySnapshots(parsed.historySnapshots);
  if (nextSnapshots.length > 0) {
    await saveHistorySnapshotsToDB(nextSnapshots);
  }

  // Restore track metadata & listening stats for matching existing local files (preserving blobs)
  const existingTracks = await getAllTrackMeta();
  const incomingTracks = Array.isArray(parsed.tracksMeta) ? parsed.tracksMeta : [];
  let restoredTracksCount = 0;

  for (const inc of incomingTracks) {
    if (!inc || typeof inc.id !== 'string') continue;
    const match =
      existingTracks.find((t) => t.id === inc.id) ??
      existingTracks.find((t) => t.fileName === inc.fileName && t.fileSize === inc.fileSize);
    if (!match) continue;

    await updateTrackMeta(match.id, (rec) => ({
      ...rec,
      title: typeof inc.title === 'string' ? inc.title : rec.title,
      artist: typeof inc.artist === 'string' ? inc.artist : rec.artist,
      album: typeof inc.album === 'string' ? inc.album : rec.album,
      genre: typeof inc.genre === 'string' ? inc.genre : rec.genre,
      notes: typeof inc.notes === 'string' ? inc.notes : rec.notes,
      playCount: typeof inc.playCount === 'number' ? inc.playCount : rec.playCount,
      totalListenSeconds:
        typeof inc.totalListenSeconds === 'number' ? inc.totalListenSeconds : rec.totalListenSeconds,
      lastPlayedAt: inc.lastPlayedAt !== undefined ? inc.lastPlayedAt : rec.lastPlayedAt,
      isFavorite: typeof inc.isFavorite === 'boolean' ? inc.isFavorite : rec.isFavorite,
      lyrics: typeof inc.lyrics === 'string' ? inc.lyrics : rec.lyrics,
      bookmarks: Array.isArray(inc.bookmarks) ? inc.bookmarks : rec.bookmarks,
      repeatCount:
        typeof inc.repeatCount === 'number' && Number.isFinite(inc.repeatCount)
          ? Math.max(1, Math.min(99, Math.round(inc.repeatCount)))
          : rec.repeatCount,
    }));
    restoredTracksCount++;
  }

  const [tracksMeta, playlists, historySnapshots] = await Promise.all([
    getAllTrackMeta(),
    getAllPlaylists(),
    getHistorySnapshotsFromDB(),
  ]);

  return {
    restoredTracksCount,
    playlistsCount: playlists.length,
    snapshotsCount: historySnapshots.length,
    settings: nextSettings,
    tracksMeta,
    playlists,
    historySnapshots,
  };
}
