import React, {useState} from 'react';
import {X} from 'lucide-react';

interface CreatePlaylistModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (name: string, description: string) => void;
}

export const CreatePlaylistModal: React.FC<CreatePlaylistModalProps> = ({
  isOpen,
  onClose,
  onCreate,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onCreate(trimmed, description.trim());
    setName('');
    setDescription('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040604]/80 backdrop-blur-md p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-playlist-title"
    >
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#10B981]/30 bg-[#080D0A]/98 p-6 shadow-2xl pb-safe">
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#10B981]/30 sm:hidden" />

        <div className="flex items-center justify-between gap-4">
          <h3 id="create-playlist-title" className="text-lg font-semibold text-[#F4F7F5]">
            Create Offline Playlist
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close create playlist modal"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#9CA8A0] hover:bg-[#10B981]/15 hover:text-[#F4F7F5]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="playlist-name-input" className="block text-xs font-medium text-[#9CA8A0]">
              Playlist Name
            </label>
            <input
              id="playlist-name-input"
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Late Night Drive, Gym Focus..."
              className="mt-1.5 min-h-[44px] w-full rounded-full border border-[#10B981]/25 bg-[#040604] px-4 text-sm text-[#F4F7F5] placeholder-[#5F6E65] focus:border-[#00FF66] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="playlist-desc-input" className="block text-xs font-medium text-[#9CA8A0]">
              Description (Optional)
            </label>
            <input
              id="playlist-desc-input"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Curated offline mix"
              className="mt-1.5 min-h-[44px] w-full rounded-full border border-[#10B981]/25 bg-[#040604] px-4 text-sm text-[#F4F7F5] placeholder-[#5F6E65] focus:border-[#00FF66] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-full border border-[#10B981]/25 px-5 text-sm font-medium text-[#9CA8A0] hover:text-[#F4F7F5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="min-h-[44px] rounded-full bg-[#00FF66] px-5 text-sm font-semibold text-[#040604] transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              Create Playlist
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
