import type {SmartPlaylistId, SmartPlaylistInfo, TrackMeta} from '../types/music';
import heavyRotationArt from '../assets/images/smart_heavy_rotation_1795250604264.jpg';
import unplayedForgottenArt from '../assets/images/smart_unplayed_forgotten_1795250605455.jpg';
import recentlyAddedArt from '../assets/images/smart_recently_added_1795250603930.jpg';

export const SMART_PLAYLIST_ART: Record<SmartPlaylistId, string> = {
  'heavy-rotation': heavyRotationArt,
  'unplayed-forgotten': unplayedForgottenArt,
  'recently-added': recentlyAddedArt,
};

export function isTrackForgotten(track: TrackMeta, forgottenDays: number, now = Date.now()): boolean {
  if (track.playCount === 0 || !track.lastPlayedAt) {
    return true;
  }
  if (forgottenDays <= 0) {
    return false;
  }
  const thresholdMs = forgottenDays * 24 * 60 * 60 * 1000;
  return now - track.lastPlayedAt >= thresholdMs;
}

export function buildSmartPlaylists(
  tracks: TrackMeta[],
  forgottenDays: number,
): SmartPlaylistInfo[] {
  const now = Date.now();

  // 1. Most Played / Heavy Rotation
  const heavyRotation = [...tracks]
    .filter((t) => t.playCount > 0)
    .sort((a, b) => {
      if (b.playCount !== a.playCount) return b.playCount - a.playCount;
      return b.totalListenSeconds - a.totalListenSeconds;
    })
    .slice(0, 30);

  // 2. Unplayed & Forgotten
  const unplayedForgotten = [...tracks]
    .filter((t) => isTrackForgotten(t, forgottenDays, now))
    .sort((a, b) => {
      // Never played first, then oldest lastPlayedAt
      if (a.playCount === 0 && b.playCount > 0) return -1;
      if (b.playCount === 0 && a.playCount > 0) return 1;
      const aTime = a.lastPlayedAt ?? a.addedAt;
      const bTime = b.lastPlayedAt ?? b.addedAt;
      return aTime - bTime;
    });

  // 3. Recently Added (newest 25 tracks)
  const recentlyAdded = [...tracks].sort((a, b) => b.addedAt - a.addedAt).slice(0, 25);

  return [
    {
      id: 'heavy-rotation',
      name: 'Heavy Rotation',
      subtitle: 'Most Played',
      description: 'Your highest-frequency tracks ranked by play count and total listening time.',
      coverImage: SMART_PLAYLIST_ART['heavy-rotation'],
      tracks: heavyRotation,
    },
    {
      id: 'unplayed-forgotten',
      name: 'Unplayed & Forgotten',
      subtitle: forgottenDays > 0 ? `Idle ${forgottenDays}d+` : 'Never Played',
      description: 'Tracks waiting to be rediscovered — never played or absent from recent rotation.',
      coverImage: SMART_PLAYLIST_ART['unplayed-forgotten'],
      tracks: unplayedForgotten,
    },
    {
      id: 'recently-added',
      name: 'Recently Added',
      subtitle: 'Fresh Imports',
      description: 'Latest MP3 and WAV tracks imported from your device storage.',
      coverImage: SMART_PLAYLIST_ART['recently-added'],
      tracks: recentlyAdded,
    },
  ];
}
