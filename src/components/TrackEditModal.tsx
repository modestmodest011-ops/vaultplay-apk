import React, {useEffect, useState} from 'react';
import {Check, X} from 'lucide-react';
import type {TrackMeta} from '../types/music';

interface TrackEditModalProps {
  track: TrackMeta | null;
  onClose: () => void;
  onSave: (
    trackId: string,
    updates: {
      title: string;
      artist: string;
      album: string;
      genre: string;
      notes: string;
    },
  ) => void;
}

export const TrackEditModal: React.FC<TrackEditModalProps> = ({track, onClose, onSave}) => {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [genre, setGenre] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!track) return;
    setTitle(track.title);
    setArtist(track.artist);
    setAlbum(track.album);
    setGenre(track.genre ?? '');
    setNotes(track.notes ?? '');
  }, [track]);

  useEffect(() => {
    if (!track) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [track, onClose]);

  if (!track) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(track.id, {
      title: title.trim() || track.title,
      artist: artist.trim() || 'Local Recording',
      album: album.trim() || 'Device Library',
      genre: genre.trim(),
      notes: notes.trim(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/80 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-6 shadow-2xl pb-safe"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-track-title"
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#00FF66]">Offline Metadata</p>
            <h2 id="edit-track-title" className="mt-0.5 text-lg font-bold text-[#F4F7F5]">
              Edit Track Info
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close track metadata editor"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          <div>
            <label htmlFor="edit-title" className="block text-xs font-medium text-[#9CA8A0]">
              Track Title
            </label>
            <input
              id="edit-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-full border border-[#10B981]/25 bg-[#040604] px-4 text-sm text-[#F4F7F5] focus:border-[#00FF66] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="edit-artist" className="block text-xs font-medium text-[#9CA8A0]">
                Artist / Speaker
              </label>
              <input
                id="edit-artist"
                type="text"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-full border border-[#10B981]/25 bg-[#040604] px-4 text-sm text-[#F4F7F5] focus:border-[#00FF66] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="edit-album" className="block text-xs font-medium text-[#9CA8A0]">
                Album / Folder
              </label>
              <input
                id="edit-album"
                type="text"
                value={album}
                onChange={(e) => setAlbum(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-full border border-[#10B981]/25 bg-[#040604] px-4 text-sm text-[#F4F7F5] focus:border-[#00FF66] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="edit-genre" className="block text-xs font-medium text-[#9CA8A0]">
              Genre / Tag
            </label>
            <input
              id="edit-genre"
              type="text"
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              placeholder="e.g., Afrobeats, Lecture, Voice Note"
              className="mt-1.5 min-h-[44px] w-full rounded-full border border-[#10B981]/25 bg-[#040604] px-4 text-sm text-[#F4F7F5] placeholder-[#5F6E65] focus:border-[#00FF66] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="edit-notes" className="block text-xs font-medium text-[#9CA8A0]">
              Notes
            </label>
            <textarea
              id="edit-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Personal notes saved offline in IndexedDB..."
              className="mt-1.5 w-full rounded-2xl border border-[#10B981]/25 bg-[#040604] p-3.5 text-sm text-[#F4F7F5] placeholder-[#5F6E65] focus:border-[#00FF66] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] flex-1 rounded-full border border-[#10B981]/25 bg-[#040604] px-4 text-sm font-medium text-[#9CA8A0] hover:text-[#F4F7F5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full bg-[#00FF66] px-4 text-sm font-semibold text-[#040604] hover:opacity-90"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Save Changes</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
