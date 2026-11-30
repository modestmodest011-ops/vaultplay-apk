import type {
  MonthlyHistorySnapshot,
  MonthlyHistorySnapshotTrack,
  TrackMeta,
} from '../types/music';

export const MAX_MONTHLY_SNAPSHOT_TRACKS = 20;
export const MONTHLY_CYCLE_DAYS = 30;

export function getMonthlyPeriodKey(timestamp = Date.now()): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function formatMonthTitle(timestamp = Date.now()): string {
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

export function formatShortDateTitle(timestamp = Date.now()): string {
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function getCycleDateRangeLabel(now = Date.now(), days = MONTHLY_CYCLE_DAYS): string {
  const start = new Date(now - days * 24 * 60 * 60 * 1000);
  const end = new Date(now);
  const fmt = (d: Date) =>
    d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  return `${fmt(start)} – ${fmt(end)}`;
}

export function buildTop20SnapshotTracks(
  tracks: TrackMeta[],
  windowDays = MONTHLY_CYCLE_DAYS,
  now = Date.now(),
): MonthlyHistorySnapshotTrack[] {
  const cutoffMs = now - windowDays * 24 * 60 * 60 * 1000;

  const recentPlayed = tracks
    .filter(
      (t) =>
        t.playCount > 0 &&
        (t.lastPlayedAt !== null ? t.lastPlayedAt >= cutoffMs : t.addedAt >= cutoffMs),
    )
    .sort((a, b) => {
      if (b.playCount !== a.playCount) return b.playCount - a.playCount;
      if (b.totalListenSeconds !== a.totalListenSeconds) {
        return b.totalListenSeconds - a.totalListenSeconds;
      }
      return (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0);
    })
    .slice(0, MAX_MONTHLY_SNAPSHOT_TRACKS);

  return recentPlayed.map((t) => ({
    trackId: t.id,
    title: t.title,
    artist: t.artist,
    format: t.format,
    duration: t.duration,
    playCount: t.playCount,
    totalListenSeconds: t.totalListenSeconds,
  }));
}

export function createMonthlySnapshot(
  tracks: TrackMeta[],
  options: {isAutoSaved: boolean; now?: number; customId?: string},
): MonthlyHistorySnapshot | null {
  const now = options.now ?? Date.now();
  const topTracks = buildTop20SnapshotTracks(tracks, MONTHLY_CYCLE_DAYS, now);
  if (topTracks.length === 0) return null;

  const periodKey = getMonthlyPeriodKey(now);
  const id =
    options.customId ??
    (options.isAutoSaved
      ? `auto-${periodKey}`
      : `manual-${now}-${Math.random().toString(36).slice(2, 6)}`);

  return {
    id,
    periodKey,
    title: options.isAutoSaved ? formatMonthTitle(now) : formatShortDateTitle(now),
    dateRangeLabel: options.isAutoSaved
      ? `Top 20 of the Month · ${getCycleDateRangeLabel(now)}`
      : `Top 20 Snapshot · ${getCycleDateRangeLabel(now)}`,
    createdAt: now,
    updatedAt: now,
    isAutoSaved: options.isAutoSaved,
    tracks: topTracks.slice(0, MAX_MONTHLY_SNAPSHOT_TRACKS),
  };
}

export function sanitizeMonthlySnapshots(raw: unknown): MonthlyHistorySnapshot[] {
  if (!Array.isArray(raw)) return [];
  const valid: MonthlyHistorySnapshot[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<MonthlyHistorySnapshot>;
    if (typeof obj.id !== 'string' || typeof obj.title !== 'string') continue;
    const rawTracks = Array.isArray(obj.tracks) ? obj.tracks : [];
    const tracks: MonthlyHistorySnapshotTrack[] = rawTracks
      .filter((t): t is MonthlyHistorySnapshotTrack =>
        Boolean(t && typeof t === 'object' && typeof t.trackId === 'string' && typeof t.title === 'string'),
      )
      .slice(0, MAX_MONTHLY_SNAPSHOT_TRACKS)
      .map((t) => ({
        trackId: t.trackId,
        title: t.title,
        artist: typeof t.artist === 'string' ? t.artist : 'Unknown Artist',
        format: typeof t.format === 'string' ? t.format : 'AUDIO',
        duration: typeof t.duration === 'number' && Number.isFinite(t.duration) ? t.duration : 0,
        playCount: typeof t.playCount === 'number' && Number.isFinite(t.playCount) ? t.playCount : 0,
        totalListenSeconds:
          typeof t.totalListenSeconds === 'number' && Number.isFinite(t.totalListenSeconds)
            ? t.totalListenSeconds
            : 0,
      }));

    valid.push({
      id: obj.id,
      periodKey: typeof obj.periodKey === 'string' ? obj.periodKey : getMonthlyPeriodKey(obj.createdAt),
      title: obj.title,
      dateRangeLabel:
        typeof obj.dateRangeLabel === 'string' ? obj.dateRangeLabel : 'Top 20 of the Month',
      createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
      updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
      isAutoSaved: Boolean(obj.isAutoSaved),
      tracks,
    });
  }

  return valid.sort((a, b) => b.updatedAt - a.updatedAt);
}
