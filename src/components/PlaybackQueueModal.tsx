import React, {useEffect, useState} from 'react';
import {
  Check,
  CircleStop,
  MoreVertical,
  Pencil,
  Pin,
  PlusCircle,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import type {SavedQueue, TrackMeta} from '../types/music';
import {formatDuration} from '../utils/audioMetadata';
import {MAX_SAVED_QUEUES} from '../utils/storage';
import {TrackArtwork} from './TrackArtwork';

interface PlaybackQueueModalProps {
  isOpen: boolean;
  initialTab?: 'queue' | 'queues';
  onClose: () => void;
  tracks: TrackMeta[];
  currentTrack: TrackMeta | null;
  isPlaying: boolean;
  queueIds: string[];
  shuffle: boolean;
  savedQueues: SavedQueue[];
  activeQueueId: string;
  stopAfterTrackId: string | null;
  onPlayTrackFromQueue: (trackId: string) => void;
  onPlayAfterCurrent: (trackId: string) => void;
  onToggleStopAfterTrack: (trackId: string) => void;
  onShareTrack: (track: TrackMeta) => void;
  onRemoveFromQueue: (trackId: string) => void;
  onClearUpcomingQueue: () => void;
  onSelectSavedQueue: (queueId: string) => void;
  onCreateSavedQueue?: (name?: string) => void;
  onRenameSavedQueue: (queueId: string, name: string) => void;
  onTogglePinSavedQueue: (queueId: string) => void;
  onDeleteSavedQueue: (queueId: string) => void;
  onRemoveAllOtherQueues: () => void;
}

export const PlaybackQueueModal: React.FC<PlaybackQueueModalProps> = ({
  isOpen,
  onClose,
  tracks,
  currentTrack,
  isPlaying,
  queueIds,
  shuffle,
  savedQueues,
  activeQueueId,
  stopAfterTrackId,
  onPlayTrackFromQueue,
  onPlayAfterCurrent,
  onToggleStopAfterTrack,
  onShareTrack,
  onRemoveFromQueue,
  onClearUpcomingQueue,
  onSelectSavedQueue,
  onRenameSavedQueue,
  onTogglePinSavedQueue,
  onDeleteSavedQueue,
  onRemoveAllOtherQueues,
}) => {
  const [editingQueueId, setEditingQueueId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [menuTrackId, setMenuTrackId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setEditingQueueId(null);
      setMenuTrackId(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (menuTrackId) {
          setMenuTrackId(null);
        } else if (editingQueueId) {
          setEditingQueueId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, menuTrackId, editingQueueId, onClose]);

  if (!isOpen) return null;

  const trackMap = new Map<string, TrackMeta>(tracks.map((t) => [t.id, t]));
  const resolvedQueue = queueIds
    .map((id, idx) => ({id, idx, meta: trackMap.get(id)}))
    .filter((entry): entry is {id: string; idx: number; meta: TrackMeta} => Boolean(entry.meta));

  const menuTrack = menuTrackId ? trackMap.get(menuTrackId) ?? null : null;

  const startRename = (q: SavedQueue) => {
    setEditingQueueId(q.id);
    setEditingName(q.name);
  };

  const commitRename = () => {
    if (editingQueueId && editingName.trim()) {
      onRenameSavedQueue(editingQueueId, editingName.trim());
    }
    setEditingQueueId(null);
  };

  return (
    <div
      className="vp-backdrop-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/80 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="vp-sheet-in flex max-h-[86vh] w-full max-w-md flex-col rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-5 sm:p-6 shadow-2xl pb-safe"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="queue-drawer-title"
      >
        <div className="mx-auto mb-3.5 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

        {/* Clean Drawer Header + Clear / Close Controls */}
        <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-[#10B981]/15">
          <div className="min-w-0">
            <h3 id="queue-drawer-title" className="text-lg font-bold text-[#F4F7F5]">
              Queues ({savedQueues.length}/{MAX_SAVED_QUEUES})
            </h3>
            <p className="truncate text-xs text-[#9CA8A0] font-mono-tabular">
              {resolvedQueue.length} {resolvedQueue.length === 1 ? 'track' : 'tracks'} ·{' '}
              {shuffle ? 'Shuffle On' : 'In Order'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {resolvedQueue.length > 1 && (
              <button
                type="button"
                onClick={onClearUpcomingQueue}
                className="min-h-[36px] rounded-full border border-[#10B981]/25 bg-[#040604]/75 px-3 text-xs font-medium text-[#9CA8A0] hover:border-[#00FF66]/45 hover:text-[#00FF66] whitespace-nowrap"
              >
                Clear Up Next
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close queue drawer"
              className="flex h-10 w-10 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* 1-10 Custom Queue Slots */}
        <div className="mt-3 space-y-2">
          <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
            {savedQueues.map((q, index) => {
              const isSelected = q.id === activeQueueId;
              const isEditing = editingQueueId === q.id;
              const validCount = q.trackIds.filter((id) => trackMap.has(id)).length;

              return (
                <div
                  key={q.id}
                  className={`flex min-h-[50px] items-center justify-between gap-2 rounded-full border px-3.5 py-1.5 transition-colors ${
                    isSelected
                      ? 'border-[#00FF66]/55 bg-[#00FF66]/12'
                      : 'border-[#10B981]/18 bg-[#040604]/75 hover:border-[#10B981]/40'
                  }`}
                >
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitRename();
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2"
                    >
                      <span className="font-mono-tabular text-xs font-bold text-[#00FF66] shrink-0">
                        {index + 1}.
                      </span>
                      <input
                        type="text"
                        autoFocus
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        aria-label={`Rename ${q.name}`}
                        className="min-h-[34px] min-w-0 flex-1 rounded-full border border-[#00FF66]/55 bg-[#080D0A] px-3 text-sm text-[#F4F7F5] focus:outline-none"
                      />
                      <button
                        type="submit"
                        aria-label="Save queue name"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#00FF66] text-[#040604]"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingQueueId(null)}
                        aria-label="Cancel rename"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#9CA8A0] hover:text-[#F4F7F5]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onSelectSavedQueue(q.id)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left rounded-full"
                      >
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono-tabular text-xs font-bold ${
                            isSelected
                              ? 'bg-[#00FF66] text-[#040604]'
                              : 'border border-[#10B981]/25 bg-[#080D0A] text-[#9CA8A0]'
                          }`}
                        >
                          {index + 1}.
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p
                              className={`truncate text-sm font-semibold ${
                                isSelected ? 'text-[#00FF66]' : 'text-[#F4F7F5]'
                              }`}
                            >
                              {q.name}
                            </p>
                            {q.pinned && (
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[#10B981]/40 bg-[#040604]/80 px-1.5 py-0.5 text-[10px] font-semibold text-[#10B981] whitespace-nowrap">
                                <Pin className="h-2.5 w-2.5" aria-hidden="true" />
                                Pinned
                              </span>
                            )}
                          </div>
                          <p className="truncate text-[11px] font-mono-tabular text-[#9CA8A0]">
                            {validCount} {validCount === 1 ? 'track' : 'tracks'}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onTogglePinSavedQueue(q.id)}
                          aria-label={q.pinned ? `Unpin ${q.name}` : `Pin ${q.name}`}
                          aria-pressed={Boolean(q.pinned)}
                          className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                            q.pinned
                              ? 'text-[#00FF66]'
                              : 'text-[#9CA8A0] hover:text-[#00FF66]'
                          }`}
                        >
                          <Pin className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startRename(q)}
                          aria-label={`Rename ${q.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full text-[#9CA8A0] hover:text-[#00FF66]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSavedQueue(q.id)}
                          aria-label={`Remove ${q.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full text-[#5F6E65] hover:text-[#F4F7F5]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {savedQueues.length > 1 && (
            <button
              type="button"
              onClick={onRemoveAllOtherQueues}
              className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-full border border-[#10B981]/25 bg-[#040604]/80 px-4 text-[11px] font-bold tracking-wider text-[#9CA8A0] transition-colors hover:border-[#00FF66]/55 hover:text-[#00FF66]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>REMOVE ALL OTHER QUEUES</span>
            </button>
          )}
        </div>

        {/* Active Tracks List */}
        <div className="mt-3.5 flex min-h-0 flex-1 flex-col border-t border-[#10B981]/15 pt-3">
          <div className="mb-2 flex items-center justify-between gap-2 px-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#9CA8A0]">
              Tracks ({resolvedQueue.length})
            </p>
          </div>

          <div className="min-h-[160px] flex-1 space-y-2 overflow-y-auto pr-1">
            {resolvedQueue.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#9CA8A0]">Queue is empty.</p>
            ) : (
              resolvedQueue.map(({id, idx, meta}) => {
                const isCurrent = currentTrack?.id === id;
                const isStopAfter = stopAfterTrackId === id;
                return (
                  <div
                    key={`${id}-${idx}`}
                    className={`flex min-h-[58px] items-center justify-between gap-2 rounded-full border px-3 py-2 transition-colors ${
                      isCurrent
                        ? 'border-[#00FF66]/55 bg-[#00FF66]/12'
                        : 'border-[#10B981]/18 bg-[#040604]/75'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrackFromQueue(id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left rounded-full"
                    >
                      <TrackArtwork
                        title={meta.title}
                        coverDataUrl={meta.coverDataUrl}
                        size="sm"
                        circular={true}
                        isPlaying={isCurrent && isPlaying}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p
                            className={`truncate text-sm font-semibold ${
                              isCurrent ? 'text-[#00FF66]' : 'text-[#F4F7F5]'
                            }`}
                          >
                            {meta.title}
                          </p>
                          {isStopAfter && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#00FF66]/45 bg-[#040604]/85 px-2 py-0.5 text-[10px] font-bold text-[#00FF66] whitespace-nowrap">
                              <CircleStop className="h-2.5 w-2.5" aria-hidden="true" />
                              Stop after
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-[#9CA8A0] font-mono-tabular">
                          {meta.artist} · {formatDuration(meta.duration)}
                          {(meta.repeatCount ?? 1) > 1 ? ` · Repeat ${meta.repeatCount}x` : ''}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMenuTrackId(id)}
                      aria-label={`Queue options for ${meta.title}`}
                      aria-expanded={menuTrackId === id}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-transparent border-0 text-[#9CA8A0] transition-colors hover:text-[#00FF66]"
                    >
                      <MoreVertical className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Queued Track Three-Dot (⋮) Action Sheet */}
      {menuTrack && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-[#040604]/80 backdrop-blur-md p-0 sm:p-4"
          onClick={(e) => {
            e.stopPropagation();
            setMenuTrackId(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-5 shadow-2xl pb-safe"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Queue options for ${menuTrack.title}`}
          >
            <div className="mx-auto mb-3.5 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

            <div className="flex items-center justify-between gap-3 border-b border-[#10B981]/15 pb-3">
              <div className="flex min-w-0 items-center gap-3">
                <TrackArtwork
                  title={menuTrack.title}
                  coverDataUrl={menuTrack.coverDataUrl}
                  size="sm"
                  circular={true}
                  isPlaying={currentTrack?.id === menuTrack.id && isPlaying}
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#F4F7F5]">{menuTrack.title}</p>
                  <p className="truncate text-xs text-[#9CA8A0]">
                    {menuTrack.artist} · {menuTrack.format} · {formatDuration(menuTrack.duration)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMenuTrackId(null)}
                aria-label="Close queued track options"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 space-y-1">
              <button
                type="button"
                disabled={currentTrack?.id === menuTrack.id}
                onClick={() => {
                  const tid = menuTrack.id;
                  setMenuTrackId(null);
                  onPlayAfterCurrent(tid);
                }}
                className="flex w-full min-h-[46px] items-center justify-between gap-3 rounded-full px-4 text-left text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66] disabled:opacity-40"
              >
                <span className="flex items-center gap-3">
                  <PlusCircle className="h-4 w-4 text-[#00FF66]" aria-hidden="true" />
                  <span>Play after current</span>
                </span>
                {currentTrack?.id === menuTrack.id && (
                  <span className="text-[11px] text-[#9CA8A0]">Playing now</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  const tid = menuTrack.id;
                  setMenuTrackId(null);
                  onToggleStopAfterTrack(tid);
                }}
                className={`flex w-full min-h-[46px] items-center justify-between gap-3 rounded-full px-4 text-left text-sm font-medium transition-colors ${
                  stopAfterTrackId === menuTrack.id
                    ? 'bg-[#00FF66]/14 text-[#00FF66]'
                    : 'text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <CircleStop className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                  <span>Stop after this song</span>
                </span>
                {stopAfterTrackId === menuTrack.id && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#00FF66]">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Active
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = menuTrack;
                  setMenuTrackId(null);
                  onShareTrack(target);
                }}
                className="flex w-full min-h-[46px] items-center gap-3 rounded-full px-4 text-left text-sm font-medium text-[#F4F7F5] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
              >
                <Share2 className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                <span>Share</span>
              </button>

              <div className="my-1.5 border-t border-[#10B981]/15" />

              <button
                type="button"
                onClick={() => {
                  const tid = menuTrack.id;
                  setMenuTrackId(null);
                  onRemoveFromQueue(tid);
                }}
                className="flex w-full min-h-[46px] items-center justify-between gap-3 rounded-full px-4 text-left text-sm font-medium text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#00FF66]"
              >
                <span className="flex items-center gap-3">
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>Delete</span>
                </span>
                <span className="text-[11px] text-[#9CA8A0]">From queue</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
