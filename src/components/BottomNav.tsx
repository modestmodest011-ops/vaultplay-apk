import React from 'react';
import {Disc3, Library, ListMusic, Play, Plus, Users} from 'lucide-react';
import {motion} from 'motion/react';
import type {NavTab} from '../types/music';
import {IOS_TAB_PILL_SPRING} from '../utils/motion';
import {PWAInstallButton} from './PWAInstallButton';

const LeftPlayIcon: React.FC<{className?: string; 'aria-hidden'?: boolean}> = ({
  className = '',
  'aria-hidden': ariaHidden,
}) => <Play className={`${className} -scale-x-100`} aria-hidden={ariaHidden} />;

interface BottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  alertCount: number;
  onAddFilesClick: () => void;
  isOnline: boolean;
  totalTracks: number;
  hideMobileBar?: boolean;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{className?: string; 'aria-hidden'?: boolean}>;
}> = [
  {id: 'home', label: 'Play', icon: LeftPlayIcon},
  {id: 'playlists', label: 'Playlists', icon: ListMusic},
  {id: 'library', label: 'Library', icon: Library},
  {id: 'alerts', label: 'Community', icon: Users},
];

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onSelectTab,
  alertCount,
  onAddFilesClick,
  isOnline,
  totalTracks,
  hideMobileBar = false,
}) => {
  return (
    <>
      {/* Desktop Left Sidebar Rail */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-[#10B981]/15 lg:bg-[#080D0A]/75 lg:backdrop-blur-xl lg:p-6">
        <div>
          <div className="flex items-center gap-3 pb-8">
            <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#00FF66]/40 bg-[#040604]">
              <Disc3 className="h-5 w-5 text-[#00FF66]" aria-hidden={true} />
            </div>
            <div>
              <span className="block text-lg font-bold tracking-tight text-[#F4F7F5] whitespace-nowrap">
                VaultPlay
              </span>
              <span className="block text-xs text-[#9CA8A0] tabular-nums">
                {totalTracks} local tracks · {isOnline ? 'Offline ready' : 'Offline mode'}
              </span>
            </div>
          </div>

          <nav aria-label="Primary navigation" className="space-y-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  whileTap={{scale: 0.97}}
                  onClick={() => onSelectTab(item.id)}
                  className={`relative flex w-full min-h-[44px] items-center justify-between rounded-full px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'text-[#00FF66]'
                      : 'text-[#9CA8A0] hover:bg-[#10B981]/10 hover:text-[#F4F7F5]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="vp-desktop-tab-pill"
                      transition={IOS_TAB_PILL_SPRING}
                      className="pointer-events-none absolute inset-0 rounded-full border vp-nav-pill-active-h"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-3">
                    <Icon className="h-5 w-5 shrink-0" aria-hidden={true} />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'alerts' && alertCount > 0 && (
                    <span className="relative z-10 font-mono-tabular text-xs font-semibold text-[#00FF66]">
                      {alertCount}
                    </span>
                  )}
                </motion.button>
              );
            })}
          </nav>

          <motion.button
            type="button"
            whileTap={{scale: 0.97}}
            onClick={onAddFilesClick}
            className="mt-6 flex w-full min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#00FF66] px-4 py-2.5 text-sm font-semibold text-[#040604] transition-opacity hover:opacity-90 whitespace-nowrap"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden={true} />
            <span>Scan Music</span>
          </motion.button>

          <PWAInstallButton variant="full" className="mt-3" />
        </div>

        <div className="space-y-3 border-t border-[#10B981]/15 pt-5">
          <p className="text-xs leading-relaxed text-[#5F6E65]">
            Stored locally on this device. Zero cloud sync required.
          </p>
        </div>
      </aside>

      {/* Mobile Floating Capsule Navigation Bar */}
      {!hideMobileBar && (
        <nav
          aria-label="Mobile navigation"
          className="fixed bottom-3 left-3 right-3 z-40 rounded-full border border-[#10B981]/30 bg-[#080D0A]/90 p-1.5 backdrop-blur-2xl vp-nav-shell pb-safe lg:hidden"
        >
          <div className="grid grid-cols-4 items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  whileTap={{scale: 0.93}}
                  onClick={() => onSelectTab(item.id)}
                  className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-full px-2 py-1.5 transition-colors ${
                    isActive
                      ? 'text-[#00FF66]'
                      : 'text-[#9CA8A0] hover:bg-[#10B981]/10 hover:text-[#F4F7F5]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="vp-mobile-tab-pill"
                      transition={IOS_TAB_PILL_SPRING}
                      className="pointer-events-none absolute inset-0 rounded-full border vp-nav-pill-active"
                      aria-hidden="true"
                    />
                  )}
                  <div className="relative z-10">
                    <Icon className="h-[19px] w-[19px]" aria-hidden={true} />
                    {item.id === 'alerts' && alertCount > 0 && (
                      <span className="absolute -top-1.5 -right-3 font-mono-tabular text-[10px] font-bold text-[#00FF66]">
                        {alertCount > 99 ? '99+' : alertCount}
                      </span>
                    )}
                  </div>
                  <span className="relative z-10 text-[11px] font-medium tracking-tight whitespace-nowrap">
                    {item.label}
                  </span>
                </motion.button>
              );
            })}
          </div>
        </nav>
      )}
    </>
  );
};
