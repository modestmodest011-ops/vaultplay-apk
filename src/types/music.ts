export interface TrackBookmark {
  id: string;
  time: number;
  label: string;
  createdAt: number;
}

export interface TrackRecord {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre?: string;
  notes?: string;
  duration: number;
  format: string;
  mimeType?: string;
  fileSize: number;
  fileName: string;
  sourcePath?: string;
  addedAt: number;
  playCount: number;
  totalListenSeconds: number;
  lastPlayedAt: number | null;
  isFavorite?: boolean;
  lyrics?: string;
  bookmarks?: TrackBookmark[];
  repeatCount?: number;
  coverDataUrl: string | null;
  blob: Blob;
}

export type TrackMeta = Omit<TrackRecord, 'blob'>;

export type TrackMenuToolAction =
  | 'preview'
  | 'edit'
  | 'ringtone'
  | 'share'
  | 'editor'
  | 'crossfade'
  | 'delete';

export interface CustomPlaylist {
  id: string;
  name: string;
  description: string;
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface SavedQueue {
  id: string;
  name: string;
  trackIds: string[];
  updatedAt: number;
  contextKey?: string;
  pinned?: boolean;
}

export interface QueuePlayContext {
  contextKey: string;
  name: string;
}

export type SmartPlaylistId = 'heavy-rotation' | 'unplayed-forgotten' | 'recently-added';

export type BuiltinPlaylistId =
  | 'all'
  | 'favorite'
  | 'recently-added'
  | 'recently-played'
  | 'most-played'
  | 'not-played'
  | 'history';

export type PlaylistSelection =
  | {type: 'builtin'; id: BuiltinPlaylistId}
  | {type: 'custom'; id: string};

export interface SmartPlaylistInfo {
  id: SmartPlaylistId;
  name: string;
  subtitle: string;
  description: string;
  coverImage: string;
  tracks: TrackMeta[];
}

export type NavTab = 'home' | 'playlists' | 'alerts' | 'library';

export type RepeatMode = 'off' | 'all' | 'one';

export type EqPresetId = 'flat' | 'deep-bass' | 'vocal' | 'studio' | 'sub-boost' | 'custom';

export type PreampMode = 'headroom' | 'off' | 'boost' | 'custom';

export type AudioChannelMode = 'stereo' | 'mono';

export type SleepTimerMode =
  | 'off'
  | '15'
  | '30'
  | '45'
  | '60'
  | 'end-of-track'
  | 'custom'
  | 'songs';

export interface MonthlyHistorySnapshotTrack {
  trackId: string;
  title: string;
  artist: string;
  format: string;
  duration: number;
  playCount: number;
  totalListenSeconds: number;
}

export interface MonthlyHistorySnapshot {
  id: string;
  periodKey: string;
  title: string;
  dateRangeLabel: string;
  createdAt: number;
  updatedAt: number;
  isAutoSaved: boolean;
  tracks: MonthlyHistorySnapshotTrack[];
}

export interface AppSettings {
  forgottenDays: number;
  dismissedAlertTrackIds: string[];
  historyAutoSaveEnabled: boolean;
  accentColor: string;
  textColor: string;
  followDeviceTheme: boolean;
  backgroundBrightness: number;
  glassIntensity: number;
  lockScreenControlsEnabled: boolean;
  notificationControlsEnabled: boolean;
  lockScreenArtworkEnabled: boolean;
  widgetStyle: 'compact' | 'full';
  widgetShowArtwork: boolean;
  widgetShowProgress: boolean;
}

export interface ABLoopState {
  start: number | null;
  end: number | null;
  active: boolean;
}

export interface PersistedPlaybackState {
  lastTrackId: string | null;
  queueIds: string[];
  savedQueues?: SavedQueue[];
  activeQueueId?: string;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  visualizerEnabled: boolean;
  eqEnabled: boolean;
  eqPreset: EqPresetId;
  eqGains: number[];
  bassBoost: number;
  surroundSound: number;
  preampMode: PreampMode;
  preampDb: number;
  channelMode: AudioChannelMode;
  virtualizer: number;
  balance: number;
  playbackRate: number;
  preservesPitch: boolean;
  crossfadeSeconds: number;
}
