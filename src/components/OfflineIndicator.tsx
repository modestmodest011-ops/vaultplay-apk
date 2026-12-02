import React from 'react';
import {useOnlineStatus} from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed top-[calc(env(safe-area-inset-top,0px)+0.75rem)] right-3 z-50 flex items-center gap-2 rounded-full border border-[#00FF66]/40 bg-[#080D0A]/95 px-3 py-1.5 text-[11px] font-semibold text-[#00FF66] shadow-xl backdrop-blur-xl"
    >
      <span className="h-2 w-2 rounded-full bg-[#00FF66] animate-pulse" aria-hidden="true" />
      <span>Offline Mode · Local Vault Active</span>
    </div>
  );
};
