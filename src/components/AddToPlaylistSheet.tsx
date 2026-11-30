import React, {useState} from 'react';
import {Check, ListMusic, Plus, X} from 'lucide-react';
import type {CustomPlaylist, TrackMeta} from '../types/music';

interface AddToPlaylistSheetProps {
  track: TrackMeta | null;
  batchTracks?: TrackMeta[];
  playlists: CustomPlaylist[];
  onClose: () => void;
  onToggleTrackInPlaylist: (playlistId: string, trackId: string) => void;
  onCreatePlaylistWithTrack: (name: string, trackId: string) => void;
  onAddBatchTracksToPlaylist?: (playlistId: string, trackIds: string[]) => void;
  onCreatePlaylistWithBatchTracks?: (name: string, trackIds: string[]) => void;
}

export const AddToPlaylistSheet: React.FC<AddToPlaylistSheetProps> = ({
  track,
  batchTracks,
  playlists,
  onClose,
  onToggleTrackInPlaylist,
  onCreatePlaylistWithTrack,
  onAddBatchTracksToPlaylist,
  onCreatePlaylistWithBatchTracks,
}) => {
  const [newName, setNewName] = useState('');

  const isBatchMode = Boolean(batchTracks && batchTracks.length > 0);
  const targetTracks = isBatchMode ? batchTracks! : track ? [track] : [];
  if (targetTracks.length === 0) return null;

  const targetIds = targetTracks.map((t) => t.id);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    if (isBatchMode) {
      if (onCreatePlaylistWithBatchTracks) {
        onCreatePlaylistWithBatchTracks(trimmed, targetIds);
      } else {
        onCreatePlaylistWithTrack(trimmed, targetIds[0]);
      }
    } else if (track) {
      onCreatePlaylistWithTrack(trimmed, track.id);
    }
    setNewName('');
    onClose();
  };

  return (
    <div
      className="vp-backdrop-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/80 backdrop-blur-md p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-playlist-title"
      onClick={onClose}
    >
      <div
        className="vp-sheet-in w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-6 shadow-2xl pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 id="add-playlist-title" className="text-lg font-semibold text-[#F4F7F5]">
              {isBatchMode
                ? `Add ${targetTracks.length} Marked ${
                    targetTracks.length === 1 ? 'Song' : 'Songs'
                  } to Playlist`
                : 'Add to Playlist'}
            </h3>
            <p className="mt-0.5 truncate text-xs text-[#9CA8A0]">
              {isBatchMode
                ? targetTracks.length === 1
                  ? `${targetTracks[0].title} · ${targetTracks[0].artist}`
                  : `${targetTracks[0].title} and ${targetTracks.length - 1} more`
                : `${track!.title} · ${track!.artist}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close playlist picker"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="mt-4 flex items-center gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New playlist name..."
            className="min-h-[44px] flex-1 rounded-full border border-[#10B981]/25 bg-[#040604] px-4 text-sm text-[#F4F7F5] placeholder-[#5F6E65] focus:border-[#00FF66] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!newName.trim()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#00FF66] px-4 text-xs font-semibold text-[#040604] disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Create</span>
          </button>
        </form>

        <div className="mt-4 max-h-64 space-y-2 overflow-y-auto pr-1">
          {playlists.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#9CA8A0]">
              No custom playlists yet. Create one above to save{' '}
              {isBatchMode ? 'these tracks' : 'this track'}.
            </p>
          ) : (
            playlists.map((pl) => {
              const included = isBatchMode
                ? targetIds.every((id) => pl.trackIds.includes(id))
                : pl.trackIds.includes(targetIds[0]);
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    if (isBatchMode) {
                      onAddBatchTracksToPlaylist?.(pl.id, targetIds);
                    } else if (track) {
                      onToggleTrackInPlaylist(pl.id, track.id);
                    }
                  }}
                  className={`flex w-full min-h-[52px] items-center justify-between gap-3 rounded-full border px-4 py-2.5 text-left transition-colors ${
                    included
                      ? 'border-[#00FF66]/50 bg-[#00FF66]/10'
                      : 'border-[#10B981]/15 bg-[#040604]/60 hover:border-[#10B981]/35'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <ListMusic
                      className={`h-4 w-4 shrink-0 ${
                        included ? 'text-[#00FF66]' : 'text-[#10B981]'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#F4F7F5]">{pl.name}</p>
                      <p className="text-xs text-[#9CA8A0] font-mono-tabular">
                        {pl.trackIds.length} {pl.trackIds.length === 1 ? 'track' : 'tracks'}
                      </p>
                    </div>
                  </div>
                  <div
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                      included
                        ? 'border-[#00FF66] bg-[#00FF66] text-[#040604]'
                        : 'border-[#10B981]/30'
                    }`}
                  >
                    {included && <Check className="h-4 w-4 stroke-[2.5]" />}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
