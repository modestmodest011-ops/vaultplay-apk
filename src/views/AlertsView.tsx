import React from 'react';
import {
  BellOff,
  BellRing,
  Clock,
  ListPlus,
  Play,
  PlusCircle,
  RotateCcw,
} from 'lucide-react';
import type {QueuePlayContext, TrackMeta} from '../types/music';
import {formatListeningTime, formatRelativeTime} from '../utils/audioMetadata';
import {isTrackForgotten} from '../utils/smartPlaylists';
import {TrackArtwork} from '../components/TrackArtwork';

interface AlertsViewProps {
  tracks: TrackMeta[];
  forgottenDays: number;
  dismissedAlertIds: string[];
  onChangeForgottenDays: (days: number) => void;
  onPlayTrack: (trackId: string, queueIds?: string[], queueContext?: QueuePlayContext) => void;
  onQueueNext: (trackId: string) => void;
  onAddToPlaylist: (trackId: string) => void;
  onDismissAlert: (trackId: string) => void;
  onRestoreAlerts: () => void;
}

const THRESHOLD_OPTIONS = [
  {label: 'Never Played', days: 0},
  {label: '7+ Days', days: 7},
  {label: '14+ Days', days: 14},
  {label: '30+ Days', days: 30},
];

export const AlertsView: React.FC<AlertsViewProps> = ({
  tracks,
  forgottenDays,
  dismissedAlertIds,
  onChangeForgottenDays,
  onPlayTrack,
  onQueueNext,
  onAddToPlaylist,
  onDismissAlert,
  onRestoreAlerts,
}) => {
  const now = Date.now();
  const totalListenSeconds = tracks.reduce((acc, t) => acc + t.totalListenSeconds, 0);
  const totalPlays = tracks.reduce((acc, t) => acc + t.playCount, 0);

  const forgottenAlerts = [...tracks]
    .filter((t) => isTrackForgotten(t, forgottenDays, now) && !dismissedAlertIds.includes(t.id))
    .sort((a, b) => {
      if (a.playCount === 0 && b.playCount > 0) return -1;
      if (b.playCount === 0 && a.playCount > 0) return 1;
      return (a.lastPlayedAt ?? a.addedAt) - (b.lastPlayedAt ?? b.addedAt);
    });

  const heavyAlerts = [...tracks]
    .filter((t) => t.playCount > 0)
    .sort((a, b) => {
      if (b.totalListenSeconds !== a.totalListenSeconds) {
        return b.totalListenSeconds - a.totalListenSeconds;
      }
      return b.playCount - a.playCount;
    })
    .slice(0, 10);

  return (
    <div className="w-full min-w-0 max-w-full space-y-8 overflow-x-hidden">
      <header className="min-w-0 space-y-4">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F7F5]">
              Smart Music Alerts
            </h1>
            <p className="mt-1 truncate text-xs sm:text-sm text-[#9CA8A0]">
              Offline listening intelligence · {totalPlays} total plays ·{' '}
              {formatListeningTime(totalListenSeconds)} total duration
            </p>
          </div>

          {dismissedAlertIds.length > 0 && (
            <button
              type="button"
              onClick={onRestoreAlerts}
              className="inline-flex min-h-[40px] max-w-full shrink-0 items-center gap-1.5 rounded-full border border-[#10B981]/25 bg-[#080D0A]/80 px-4 text-xs font-medium text-[#9CA8A0] hover:border-[#00FF66]/45 hover:text-[#00FF66]"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Restore Dismissed ({dismissedAlertIds.length})</span>
            </button>
          )}
        </div>

        {/* Forgotten Threshold Filter Bar */}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-[#9CA8A0] mr-1">Dormant Window:</span>
          <div className="flex max-w-full flex-wrap items-center gap-1.5 rounded-2xl sm:rounded-full border border-[#10B981]/20 bg-[#080D0A]/90 p-1">
            {THRESHOLD_OPTIONS.map((opt) => {
              const active = forgottenDays === opt.days;
              return (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => onChangeForgottenDays(opt.days)}
                  className={`min-h-[36px] rounded-full px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#00FF66] text-[#040604]'
                      : 'text-[#9CA8A0] hover:text-[#F4F7F5]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {tracks.length === 0 ? (
        <div className="w-full min-w-0 rounded-3xl border border-[#10B981]/20 bg-[#080D0A]/80 p-8 text-center">
          <p className="text-sm text-[#9CA8A0]">
            Add local MP3 or WAV files to start generating offline listening alerts.
          </p>
        </div>
      ) : (
        <div className="min-w-0 space-y-10">
          {/* Section A: Unplayed or Dormant Track Alerts */}
          <section aria-labelledby="forgotten-alerts-heading" className="min-w-0 space-y-4">
            <div className="flex min-w-0 items-center justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <BellRing className="h-5 w-5 shrink-0 text-[#00FF66]" aria-hidden="true" />
                <h2
                  id="forgotten-alerts-heading"
                  className="truncate text-lg font-bold tracking-tight text-[#F4F7F5]"
                >
                  Unplayed &amp; Forgotten
                </h2>
              </div>
              <span className="shrink-0 text-xs font-mono-tabular text-[#00FF66]">
                {forgottenAlerts.length} {forgottenAlerts.length === 1 ? 'track' : 'tracks'}
              </span>
            </div>

            {forgottenAlerts.length === 0 ? (
              <div className="w-full min-w-0 rounded-3xl border border-[#10B981]/20 bg-[#080D0A]/75 p-6 text-sm text-[#9CA8A0]">
                Every active track in your library has been played within your selected rotation
                window.
              </div>
            ) : (
              <div className="grid w-full min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
                {forgottenAlerts.map((track) => (
                  <article
                    key={track.id}
                    className="flex w-full min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-3xl border border-[#00FF66]/30 bg-[#080D0A]/88 p-4 sm:p-5 backdrop-blur-xl"
                  >
                    <div className="flex w-full min-w-0 items-center justify-between gap-3">
                      <span className="min-w-0 truncate text-xs font-semibold text-[#00FF66]">
                        {track.playCount === 0
                          ? 'Never Played'
                          : `Silent ${formatRelativeTime(track.lastPlayedAt).replace(' ago', '')}`}
                      </span>
                      <span className="min-w-0 shrink-0 truncate text-xs text-[#9CA8A0] font-mono-tabular">
                        Added {formatRelativeTime(track.addedAt)}
                      </span>
                    </div>

                    <div className="flex w-full min-w-0 items-center gap-3.5">
                      <TrackArtwork
                        title={track.title}
                        coverDataUrl={track.coverDataUrl}
                        size="lg"
                      />
                      <div className="min-w-0 flex-1 overflow-hidden">
                        <h3 className="truncate text-base font-bold text-[#F4F7F5]">
                          {track.title}
                        </h3>
                        <p className="mt-0.5 truncate text-xs text-[#9CA8A0]">
                          {track.artist || 'Unknown Artist'} · {track.format}
                        </p>
                        <p className="mt-1 truncate text-xs text-[#5F6E65] font-mono-tabular">
                          {track.playCount} plays · {formatListeningTime(track.totalListenSeconds)}
                        </p>
                      </div>
                    </div>

                    <div className="flex w-full min-w-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onPlayTrack(
                            track.id,
                            forgottenAlerts.map((t) => t.id),
                            {
                              contextKey: 'community:forgotten',
                              name: 'Community · Unplayed & Forgotten',
                            },
                          )
                        }
                        className="flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-[#00FF66] px-4 text-sm font-semibold text-[#040604] transition-opacity hover:opacity-90"
                      >
                        <Play className="h-4 w-4 shrink-0 fill-current" aria-hidden="true" />
                        <span className="truncate">Play Now</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onAddToPlaylist(track.id)}
                        aria-label={`Add ${track.title} to playlist`}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#10B981]/25 bg-[#040604]/70 text-[#9CA8A0] hover:border-[#00FF66]/50 hover:text-[#00FF66]"
                      >
                        <ListPlus className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onDismissAlert(track.id)}
                        aria-label={`Dismiss alert for ${track.title}`}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#10B981]/20 bg-[#040604]/70 text-[#5F6E65] hover:text-[#F4F7F5]"
                      >
                        <BellOff className="h-4 w-4" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Section B: Tracks Played the Longest & Most Frequently */}
          <section aria-labelledby="heavy-alerts-heading" className="min-w-0 space-y-4">
            <div className="flex min-w-0 items-center justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <Clock className="h-5 w-5 shrink-0 text-[#10B981]" aria-hidden="true" />
                <h2
                  id="heavy-alerts-heading"
                  className="truncate text-lg font-bold tracking-tight text-[#F4F7F5]"
                >
                  Most Played &amp; Longest Listened
                </h2>
              </div>
              <span className="shrink-0 text-xs font-mono-tabular text-[#10B981]">
                Top {heavyAlerts.length}
              </span>
            </div>

            {heavyAlerts.length === 0 ? (
              <div className="w-full min-w-0 rounded-3xl border border-[#10B981]/20 bg-[#080D0A]/75 p-6 text-sm text-[#9CA8A0]">
                Play tracks in your library to see listening duration and heavy rotation alerts
                appear here automatically.
              </div>
            ) : (
              <div className="grid w-full min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
                {heavyAlerts.map((track, idx) => {
                  const maxSec = heavyAlerts[0]?.totalListenSeconds || 1;
                  const barPct = Math.max(
                    8,
                    Math.min(100, (track.totalListenSeconds / maxSec) * 100),
                  );

                  return (
                    <article
                      key={track.id}
                      className="flex w-full min-w-0 flex-col justify-between gap-3.5 overflow-hidden rounded-3xl border border-[#10B981]/25 bg-[#080D0A]/85 p-4 sm:p-5 backdrop-blur-xl"
                    >
                      <div className="flex w-full min-w-0 items-center justify-between gap-3">
                        <span className="min-w-0 truncate font-mono-tabular text-xs font-semibold text-[#10B981]">
                          0{idx + 1}. Heavy Rotation
                        </span>
                        <span className="min-w-0 shrink-0 truncate font-mono-tabular text-xs font-semibold text-[#00FF66]">
                          {track.playCount} {track.playCount === 1 ? 'play' : 'plays'} ·{' '}
                          {formatListeningTime(track.totalListenSeconds)}
                        </span>
                      </div>

                      <div className="flex w-full min-w-0 items-center gap-3.5">
                        <TrackArtwork
                          title={track.title}
                          coverDataUrl={track.coverDataUrl}
                          size="lg"
                        />
                        <div className="min-w-0 flex-1 overflow-hidden">
                          <h3 className="truncate text-base font-bold text-[#F4F7F5]">
                            {track.title}
                          </h3>
                          <p className="mt-0.5 truncate text-xs text-[#9CA8A0]">
                            {track.artist || 'Unknown Artist'} · Last played{' '}
                            {formatRelativeTime(track.lastPlayedAt)}
                          </p>
                          {/* Relative listening time meter */}
                          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#10B981]/15">
                            <div
                              className="h-full rounded-full bg-[#00FF66]"
                              style={{width: `${barPct}%`}}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex w-full min-w-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onPlayTrack(
                              track.id,
                              heavyAlerts.map((t) => t.id),
                              {
                                contextKey: 'community:heavy',
                                name: 'Community · Heavy Rotation',
                              },
                            )
                          }
                          className="flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-2 rounded-full border border-[#10B981]/35 bg-[#040604]/80 px-4 text-sm font-semibold text-[#F4F7F5] transition-colors hover:border-[#00FF66] hover:text-[#00FF66]"
                        >
                          <Play className="h-4 w-4 shrink-0 fill-current" aria-hidden="true" />
                          <span className="truncate">Play Again</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onQueueNext(track.id)}
                          aria-label={`Queue ${track.title} next`}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#10B981]/25 bg-[#040604]/70 text-[#9CA8A0] hover:border-[#00FF66]/50 hover:text-[#00FF66]"
                        >
                          <PlusCircle className="h-4 w-4" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
