import type {
  AppSettings,
  CustomPlaylist,
  MonthlyHistorySnapshot,
  PersistedPlaybackState,
  SavedQueue,
  TrackMeta,
  TrackRecord,
} from '../types/music';
import {sanitizeMonthlySnapshots} from './historySnapshots';

const DB_NAME = 'VaultPlayOfflineDB';
const DB_VERSION = 3;
const TRACKS_STORE = 'tracks';
const PLAYLISTS_STORE = 'playlists';
const PLAYER_STATE_STORE = 'playerState';
const FOLDER_HANDLES_STORE = 'folderHandles';
const PLAYER_STATE_KEY = 'current';
const HISTORY_SNAPSHOTS_IDB_KEY = 'historySnapshots';

const SETTINGS_KEY = 'vaultplay_settings_v1';
const PLAYBACK_FALLBACK_KEY = 'vaultplay_playback_v1';
const HISTORY_SNAPSHOTS_FALLBACK_KEY = 'vaultplay_history_snapshots_v1';

export const DEFAULT_EQ_GAINS = [0, 0, 0, 0, 0];
export const MAX_SAVED_QUEUES = 10;

export const DEFAULT_PLAYBACK_STATE: PersistedPlaybackState = {
  lastTrackId: null,
  queueIds: [],
  savedQueues: [],
  activeQueueId: 'default-queue',
  volume: 0.9,
  shuffle: false,
  repeat: 'off',
  visualizerEnabled: true,
  eqEnabled: true,
  eqPreset: 'flat',
  eqGains: [...DEFAULT_EQ_GAINS],
  bassBoost: 0,
  surroundSound: 0,
  preampMode: 'off',
  preampDb: 0,
  channelMode: 'stereo',
  virtualizer: 0,
  balance: 0,
  playbackRate: 1,
  preservesPitch: true,
  crossfadeSeconds: 0,
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(TRACKS_STORE)) {
        db.createObjectStore(TRACKS_STORE, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(PLAYLISTS_STORE)) {
        db.createObjectStore(PLAYLISTS_STORE, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(PLAYER_STATE_STORE)) {
        db.createObjectStore(PLAYER_STATE_STORE, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(FOLDER_HANDLES_STORE)) {
        db.createObjectStore(FOLDER_HANDLES_STORE, {keyPath: 'id'});
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

function stripBlob(record: TrackRecord): TrackMeta {
  const {blob: _blob, ...meta} = record;
  return {
    ...meta,
    isFavorite: Boolean(meta.isFavorite),
    sourcePath: meta.sourcePath || 'Device Storage',
    bookmarks: Array.isArray(meta.bookmarks) ? meta.bookmarks : [],
    repeatCount:
      typeof meta.repeatCount === 'number' && Number.isFinite(meta.repeatCount)
        ? Math.max(1, Math.min(99, Math.round(meta.repeatCount)))
        : 1,
  };
}

export async function getAllTrackMeta(): Promise<TrackMeta[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TRACKS_STORE, 'readonly');
    const store = tx.objectStore(TRACKS_STORE);
    const req = store.getAll();
    req.onsuccess = () => {
      const records = (req.result as TrackRecord[]) || [];
      resolve(records.map(stripBlob));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getTrackBlob(id: string): Promise<Blob | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TRACKS_STORE, 'readonly');
    const store = tx.objectStore(TRACKS_STORE);
    const req = store.get(id);
    req.onsuccess = () => {
      const rec = req.result as TrackRecord | undefined;
      resolve(rec?.blob ?? null);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveTrack(record: TrackRecord): Promise<TrackMeta> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TRACKS_STORE, 'readwrite');
    const store = tx.objectStore(TRACKS_STORE);
    const req = store.put(record);
    req.onsuccess = () => resolve(stripBlob(record));
    req.onerror = () => reject(req.error);
  });
}

export async function updateTrackMeta(
  id: string,
  updater: (current: TrackRecord) => TrackRecord,
): Promise<TrackMeta | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TRACKS_STORE, 'readwrite');
    const store = tx.objectStore(TRACKS_STORE);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const current = getReq.result as TrackRecord | undefined;
      if (!current) {
        resolve(null);
        return;
      }
      const updated = updater(current);
      const putReq = store.put(updated);
      putReq.onsuccess = () => resolve(stripBlob(updated));
      putReq.onerror = () => reject(putReq.error);
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

export async function deleteTrackRecord(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TRACKS_STORE, 'readwrite');
    const store = tx.objectStore(TRACKS_STORE);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function getAllPlaylists(): Promise<CustomPlaylist[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PLAYLISTS_STORE, 'readonly');
    const store = tx.objectStore(PLAYLISTS_STORE);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as CustomPlaylist[]) || [];
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function savePlaylist(playlist: CustomPlaylist): Promise<CustomPlaylist> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PLAYLISTS_STORE, 'readwrite');
    const store = tx.objectStore(PLAYLISTS_STORE);
    const req = store.put(playlist);
    req.onsuccess = () => resolve(playlist);
    req.onerror = () => reject(req.error);
  });
}

export async function deletePlaylistRecord(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PLAYLISTS_STORE, 'readwrite');
    const store = tx.objectStore(PLAYLISTS_STORE);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

function sanitizeSavedQueues(raw: unknown, activeQueueId?: string): SavedQueue[] {
  if (!Array.isArray(raw)) return [];
  const result: SavedQueue[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<SavedQueue>;
    if (typeof obj.id !== 'string' || !obj.id.trim() || seen.has(obj.id)) continue;
    seen.add(obj.id);
    result.push({
      id: obj.id,
      name:
        typeof obj.name === 'string' && obj.name.trim()
          ? obj.name.trim().slice(0, 60)
          : `Queue ${result.length + 1}`,
      trackIds: Array.isArray(obj.trackIds)
        ? obj.trackIds.filter((id): id is string => typeof id === 'string')
        : [],
      updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
      contextKey:
        typeof obj.contextKey === 'string' && obj.contextKey.trim()
          ? obj.contextKey.trim()
          : undefined,
      pinned: Boolean(obj.pinned),
    });
  }

  if (result.length <= MAX_SAVED_QUEUES) {
    return result;
  }

  const removeIds = new Set<string>();
  const evictable = [...result]
    .filter((q) => q.id !== activeQueueId && !q.pinned)
    .sort((a, b) => a.updatedAt - b.updatedAt);

  for (const q of evictable) {
    if (result.length - removeIds.size <= MAX_SAVED_QUEUES) break;
    removeIds.add(q.id);
  }

  if (result.length - removeIds.size > MAX_SAVED_QUEUES) {
    const pinnedEvictable = [...result]
      .filter((q) => q.id !== activeQueueId && !removeIds.has(q.id))
      .sort((a, b) => a.updatedAt - b.updatedAt);
    for (const q of pinnedEvictable) {
      if (result.length - removeIds.size <= MAX_SAVED_QUEUES) break;
      removeIds.add(q.id);
    }
  }

  return result.filter((q) => !removeIds.has(q.id));
}

function sanitizePlaybackState(parsed: Partial<PersistedPlaybackState> | undefined): PersistedPlaybackState {
  if (!parsed) return {...DEFAULT_PLAYBACK_STATE};
  const activeQueueId =
    typeof parsed.activeQueueId === 'string' && parsed.activeQueueId.trim()
      ? parsed.activeQueueId
      : 'default-queue';
  return {
    lastTrackId: typeof parsed.lastTrackId === 'string' ? parsed.lastTrackId : null,
    queueIds: Array.isArray(parsed.queueIds)
      ? parsed.queueIds.filter((id): id is string => typeof id === 'string')
      : [],
    savedQueues: sanitizeSavedQueues(parsed.savedQueues, activeQueueId),
    activeQueueId,
    volume: typeof parsed.volume === 'number' ? Math.min(1, Math.max(0, parsed.volume)) : 0.9,
    shuffle: Boolean(parsed.shuffle),
    repeat: parsed.repeat === 'all' || parsed.repeat === 'one' ? parsed.repeat : 'off',
    visualizerEnabled:
      typeof parsed.visualizerEnabled === 'boolean' ? parsed.visualizerEnabled : true,
    eqEnabled: typeof parsed.eqEnabled === 'boolean' ? parsed.eqEnabled : true,
    eqPreset:
      parsed.eqPreset === 'flat' ||
      parsed.eqPreset === 'deep-bass' ||
      parsed.eqPreset === 'vocal' ||
      parsed.eqPreset === 'studio' ||
      parsed.eqPreset === 'sub-boost' ||
      parsed.eqPreset === 'custom'
        ? parsed.eqPreset
        : 'flat',
    eqGains:
      Array.isArray(parsed.eqGains) && parsed.eqGains.length === 5
        ? parsed.eqGains.map((g) => (typeof g === 'number' ? Math.max(-12, Math.min(12, g)) : 0))
        : [...DEFAULT_EQ_GAINS],
    bassBoost:
      typeof parsed.bassBoost === 'number' && Number.isFinite(parsed.bassBoost)
        ? Math.max(0, Math.min(100, Math.round(parsed.bassBoost)))
        : 0,
    surroundSound:
      typeof parsed.surroundSound === 'number' && Number.isFinite(parsed.surroundSound)
        ? Math.max(0, Math.min(100, Math.round(parsed.surroundSound)))
        : 0,
    preampMode:
      parsed.preampMode === 'headroom' ||
      parsed.preampMode === 'off' ||
      parsed.preampMode === 'boost' ||
      parsed.preampMode === 'custom'
        ? parsed.preampMode
        : 'off',
    preampDb:
      typeof parsed.preampDb === 'number' && Number.isFinite(parsed.preampDb)
        ? Math.max(-12, Math.min(6, Math.round(parsed.preampDb * 10) / 10))
        : 0,
    channelMode: parsed.channelMode === 'mono' ? 'mono' : 'stereo',
    virtualizer:
      typeof parsed.virtualizer === 'number' && Number.isFinite(parsed.virtualizer)
        ? Math.max(0, Math.min(100, Math.round(parsed.virtualizer)))
        : 0,
    balance:
      typeof parsed.balance === 'number' && Number.isFinite(parsed.balance)
        ? Math.max(-100, Math.min(100, Math.round(parsed.balance)))
        : 0,
    playbackRate:
      typeof parsed.playbackRate === 'number'
        ? Math.max(0.5, Math.min(2, parsed.playbackRate))
        : 1,
    preservesPitch: typeof parsed.preservesPitch === 'boolean' ? parsed.preservesPitch : true,
    crossfadeSeconds:
      typeof parsed.crossfadeSeconds === 'number' && Number.isFinite(parsed.crossfadeSeconds)
        ? Math.max(0, Math.min(12, Math.round(parsed.crossfadeSeconds)))
        : 0,
  };
}

export async function getPlayerStateFromDB(): Promise<PersistedPlaybackState> {
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(PLAYER_STATE_STORE, 'readonly');
      const store = tx.objectStore(PLAYER_STATE_STORE);
      const req = store.get(PLAYER_STATE_KEY);
      req.onsuccess = () => {
        const res = req.result as ({id: string} & Partial<PersistedPlaybackState>) | undefined;
        if (res) {
          resolve(sanitizePlaybackState(res));
        } else {
          resolve(loadPlaybackState());
        }
      };
      req.onerror = () => resolve(loadPlaybackState());
    });
  } catch {
    return loadPlaybackState();
  }
}

export async function savePlayerStateToDB(state: PersistedPlaybackState): Promise<void> {
  savePlaybackState(state);
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(PLAYER_STATE_STORE, 'readwrite');
      const store = tx.objectStore(PLAYER_STATE_STORE);
      const req = store.put({id: PLAYER_STATE_KEY, ...state});
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // Ignore IDB write error
  }
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  forgottenDays: 14,
  dismissedAlertTrackIds: [],
  historyAutoSaveEnabled: false,
  accentColor: '#00FF66',
  textColor: '#F4F7F5',
  followDeviceTheme: false,
  backgroundBrightness: 0,
  glassIntensity: 70,
  lockScreenControlsEnabled: true,
  notificationControlsEnabled: true,
  lockScreenArtworkEnabled: true,
  widgetStyle: 'full',
  widgetShowArtwork: true,
  widgetShowProgress: true,
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      return {...DEFAULT_APP_SETTINGS};
    }
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      forgottenDays: typeof parsed.forgottenDays === 'number' ? parsed.forgottenDays : 14,
      dismissedAlertTrackIds: Array.isArray(parsed.dismissedAlertTrackIds)
        ? parsed.dismissedAlertTrackIds
        : [],
      historyAutoSaveEnabled: Boolean(parsed.historyAutoSaveEnabled),
      accentColor:
        typeof parsed.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.accentColor)
          ? parsed.accentColor
          : '#00FF66',
      textColor:
        typeof parsed.textColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.textColor)
          ? parsed.textColor
          : '#F4F7F5',
      followDeviceTheme: Boolean(parsed.followDeviceTheme),
      backgroundBrightness:
        typeof parsed.backgroundBrightness === 'number' && Number.isFinite(parsed.backgroundBrightness)
          ? Math.max(0, Math.min(100, Math.round(parsed.backgroundBrightness)))
          : 0,
      glassIntensity:
        typeof parsed.glassIntensity === 'number' && Number.isFinite(parsed.glassIntensity)
          ? Math.max(0, Math.min(100, Math.round(parsed.glassIntensity)))
          : 70,
      lockScreenControlsEnabled:
        typeof parsed.lockScreenControlsEnabled === 'boolean'
          ? parsed.lockScreenControlsEnabled
          : true,
      notificationControlsEnabled:
        typeof parsed.notificationControlsEnabled === 'boolean'
          ? parsed.notificationControlsEnabled
          : true,
      lockScreenArtworkEnabled:
        typeof parsed.lockScreenArtworkEnabled === 'boolean'
          ? parsed.lockScreenArtworkEnabled
          : true,
      widgetStyle: parsed.widgetStyle === 'compact' ? 'compact' : 'full',
      widgetShowArtwork:
        typeof parsed.widgetShowArtwork === 'boolean' ? parsed.widgetShowArtwork : true,
      widgetShowProgress:
        typeof parsed.widgetShowProgress === 'boolean' ? parsed.widgetShowProgress : true,
    };
  } catch {
    return {...DEFAULT_APP_SETTINGS};
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPlaybackState(): PersistedPlaybackState {
  try {
    const raw = localStorage.getItem(PLAYBACK_FALLBACK_KEY);
    if (!raw) return {...DEFAULT_PLAYBACK_STATE};
    return sanitizePlaybackState(JSON.parse(raw) as Partial<PersistedPlaybackState>);
  } catch {
    return {...DEFAULT_PLAYBACK_STATE};
  }
}

export function savePlaybackState(state: PersistedPlaybackState): void {
  try {
    localStorage.setItem(PLAYBACK_FALLBACK_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadHistorySnapshotsFallback(): MonthlyHistorySnapshot[] {
  try {
    const raw = localStorage.getItem(HISTORY_SNAPSHOTS_FALLBACK_KEY);
    if (!raw) return [];
    return sanitizeMonthlySnapshots(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveHistorySnapshotsFallback(snapshots: MonthlyHistorySnapshot[]): void {
  try {
    localStorage.setItem(
      HISTORY_SNAPSHOTS_FALLBACK_KEY,
      JSON.stringify(sanitizeMonthlySnapshots(snapshots)),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export async function getHistorySnapshotsFromDB(): Promise<MonthlyHistorySnapshot[]> {
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(PLAYER_STATE_STORE, 'readonly');
      const store = tx.objectStore(PLAYER_STATE_STORE);
      const req = store.get(HISTORY_SNAPSHOTS_IDB_KEY);
      req.onsuccess = () => {
        const res = req.result as {id: string; snapshots?: unknown} | undefined;
        if (res && Array.isArray(res.snapshots)) {
          resolve(sanitizeMonthlySnapshots(res.snapshots));
        } else {
          resolve(loadHistorySnapshotsFallback());
        }
      };
      req.onerror = () => resolve(loadHistorySnapshotsFallback());
    });
  } catch {
    return loadHistorySnapshotsFallback();
  }
}

export async function saveHistorySnapshotsToDB(
  snapshots: MonthlyHistorySnapshot[],
): Promise<void> {
  const sanitized = sanitizeMonthlySnapshots(snapshots);
  saveHistorySnapshotsFallback(sanitized);
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(PLAYER_STATE_STORE, 'readwrite');
      const store = tx.objectStore(PLAYER_STATE_STORE);
      const req = store.put({id: HISTORY_SNAPSHOTS_IDB_KEY, snapshots: sanitized});
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // Ignore IDB write error
  }
}

export interface SavedFolderHandleRecord {
  id: string;
  name: string;
  handle: FileSystemDirectoryHandle;
  addedAt: number;
  lastScannedAt: number | null;
}

export async function getAllFolderHandles(): Promise<SavedFolderHandleRecord[]> {
  try {
    const db = await openDB();
    if (!db.objectStoreNames.contains(FOLDER_HANDLES_STORE)) return [];
    return await new Promise((resolve) => {
      const tx = db.transaction(FOLDER_HANDLES_STORE, 'readonly');
      const store = tx.objectStore(FOLDER_HANDLES_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as SavedFolderHandleRecord[]) || [];
        items.sort((a, b) => a.addedAt - b.addedAt);
        resolve(items);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function saveFolderHandleRecord(
  record: SavedFolderHandleRecord,
): Promise<SavedFolderHandleRecord> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(FOLDER_HANDLES_STORE, 'readwrite');
    const store = tx.objectStore(FOLDER_HANDLES_STORE);
    const req = store.put(record);
    req.onsuccess = () => resolve(record);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteFolderHandleRecord(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(FOLDER_HANDLES_STORE, 'readwrite');
    const store = tx.objectStore(FOLDER_HANDLES_STORE);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

