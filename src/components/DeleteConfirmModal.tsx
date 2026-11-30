import React, {useEffect} from 'react';
import {Trash2, X} from 'lucide-react';
import type {TrackMeta} from '../types/music';
import {formatBytes, formatDuration} from '../utils/audioMetadata';

interface DeleteConfirmModalProps {
  track: TrackMeta | null;
  onClose: () => void;
  onConfirmDelete: (trackId: string) => void;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  track,
  onClose,
  onConfirmDelete,
}) => {
  useEffect(() => {
    if (!track) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [track, onClose]);

  if (!track) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/85 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-6 shadow-2xl pb-safe"
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-confirm-title"
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#00FF66]/40 bg-[#040604] text-[#00FF66]">
              <Trash2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#00FF66]">IndexedDB Storage</p>
              <h2 id="delete-confirm-title" className="text-lg font-bold text-[#F4F7F5]">
                Delete Track?
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cancel delete"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-3xl border border-[#10B981]/20 bg-[#040604]/80 px-4 py-3.5 text-xs space-y-1">
          <p className="truncate font-semibold text-[#F4F7F5]">{track.title}</p>
          <p className="truncate text-[#9CA8A0]">
            {track.artist} · {track.format} · {formatDuration(track.duration)} ·{' '}
            {formatBytes(track.fileSize)}
          </p>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-[#9CA8A0]">
          This removes the audio file, stored audio blob, stats, and playlist links from
          VaultPlay&apos;s offline storage on this device.
        </p>

        <div className="mt-5 flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] flex-1 rounded-full border border-[#10B981]/30 bg-[#040604] px-4 text-sm font-medium text-[#F4F7F5] hover:border-[#00FF66]/55"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              const id = track.id;
              onClose();
              onConfirmDelete(id);
            }}
            className="min-h-[44px] flex-1 rounded-full bg-[#00FF66] px-4 text-sm font-semibold text-[#040604] hover:opacity-90"
          >
            Delete Permanently
          </button>
        </div>
      </div>
    </div>
  );
};
