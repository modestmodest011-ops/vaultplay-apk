import React, {useEffect, useRef, useState} from 'react';
import {
  ArrowLeft,
  Bell,
  Check,
  Download,
  Lock,
  Moon,
  Palette,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  AppSettings,
  SleepTimerMode,
  TrackMeta,
} from '../types/music';
import {formatDuration} from '../utils/audioMetadata';
import {APP_VERSION_CODE, APP_VERSION_NAME} from '../version';
import {PWAInstallButton} from './PWAInstallButton';
import {TrackArtwork} from './TrackArtwork';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (updater: (prev: AppSettings) => AppSettings) => void;
  onResetTheme: () => void;
  // Equalizer shortcut summary
  eqEnabled: boolean;
  bassBoost: number;
  surroundSound: number;
  preampDb: number;
  onOpenEqualizer: () => void;
  // Sleep timer
  sleepMode: SleepTimerMode;
  sleepRemainingSec: number | null;
  sleepSongsRemaining: number | null;
  onSetSleepTimer: (mode: SleepTimerMode, customValue?: number) => void;
  // Backup & restore
  tracksCount: number;
  playlistsCount: number;
  snapshotsCount: number;
  onExportBackup: () => Promise<void>;
  onImportBackup: (file: File) => Promise<{summary: string}>;
  // Home widget live preview controls
  currentTrack: TrackMeta | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
}

const ACCENT_PRESETS: Array<{name: string; hex: string}> = [
  {name: 'Neon Green', hex: '#00FF66'},
  {name: 'Emerald Mint', hex: '#10B981'},
  {name: 'Ice Cyan', hex: '#38BDF8'},
  {name: 'Ultraviolet', hex: '#A855F7'},
  {name: 'Amber Gold', hex: '#F59E0B'},
  {name: 'Crimson Pulse', hex: '#F43F5E'},
];

const TEXT_COLOR_PRESETS: Array<{name: string; hex: string}> = [
  {name: 'Auto / Ice White', hex: '#F4F7F5'},
  {name: 'Neon Mint', hex: '#A7F3D0'},
  {name: 'Sky Ice', hex: '#BAE6FD'},
  {name: 'Warm Ivory', hex: '#FEF3C7'},
  {name: 'Deep Obsidian', hex: '#0A130D'},
];

const SLEEP_PRESETS: Array<{mode: SleepTimerMode; label: string}> = [
  {mode: 'off', label: 'Off'},
  {mode: '15', label: '15m'},
  {mode: '30', label: '30m'},
  {mode: '45', label: '45m'},
  {mode: '60', label: '60m'},
  {mode: 'end-of-track', label: 'End of Track'},
];

const SONG_SLEEP_PRESETS = [1, 3, 5, 10];

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onResetTheme,
  eqEnabled,
  bassBoost,
  surroundSound,
  preampDb,
  onOpenEqualizer,
  sleepMode,
  sleepRemainingSec,
  sleepSongsRemaining,
  onSetSleepTimer,
  tracksCount,
  playlistsCount,
  snapshotsCount,
  onExportBackup,
  onImportBackup,
  currentTrack,
  isPlaying,
  currentTime,
  duration,
  onTogglePlay,
  onPrev,
  onNext,
}) => {
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const [customSleepMinutes, setCustomSleepMinutes] = useState('25');
  const [customSleepSongs, setCustomSleepSongs] = useState('3');
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [isBackingUp, setIsBackingUp] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleExport = async () => {
    setIsBackingUp(true);
    setBackupStatus(null);
    try {
      await onExportBackup();
      setBackupStatus('VaultPlay offline backup JSON downloaded.');
    } catch {
      setBackupStatus('Unable to export backup right now.');
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleRestoreFile = async (file: File) => {
    setIsBackingUp(true);
    setBackupStatus(null);
    try {
      const res = await onImportBackup(file);
      setBackupStatus(res.summary);
    } catch (err) {
      setBackupStatus(err instanceof Error ? err.message : 'Invalid backup file.');
    } finally {
      setIsBackingUp(false);
      if (backupInputRef.current) {
        backupInputRef.current.value = '';
      }
    }
  };

  const brightnessPct = Math.round(settings.backgroundBrightness);
  const glassPct = Math.round(settings.glassIntensity);
  const trackDur = duration || currentTrack?.duration || 0;
  const widgetProgress = trackDur > 0 ? Math.min(100, (currentTime / trackDur) * 100) : 0;

  return (
    <div
      className="vp-fullscreen-in vp-scroll-smooth fixed inset-0 z-50 flex flex-col bg-[#040604]/96 backdrop-blur-2xl overflow-y-auto pt-safe pb-safe"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vaultplay-settings-title"
    >
      <input
        ref={backupInputRef}
        type="file"
        accept=".json,application/json"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleRestoreFile(f);
        }}
        className="hidden"
        aria-hidden="true"
      />

      <div className="mx-auto w-full max-w-2xl px-4 sm:px-6 py-5 space-y-5">
        {/* Top Header */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back from Settings"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#10B981]/30 bg-[#080D0A]/90 text-[#F4F7F5] transition-colors hover:border-[#00FF66] hover:text-[#00FF66]"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#00FF66]">VaultPlay Preferences</p>
              <h1 id="vaultplay-settings-title" className="truncate text-xl sm:text-2xl font-bold text-[#F4F7F5]">
                Settings
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onResetTheme}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#10B981]/25 bg-[#080D0A]/90 px-4 text-xs font-semibold text-[#9CA8A0] hover:border-[#00FF66]/55 hover:text-[#00FF66] whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Theme</span>
            </button>
          </div>
        </header>

        {/* 1. Theme & Mirror / Glass Customizer */}
        <section
          aria-labelledby="settings-theme-heading"
          className="rounded-[2rem] border border-[#10B981]/25 bg-[#080D0A]/85 p-5 space-y-4 backdrop-blur-xl"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#00FF66]/35 bg-[#040604] text-[#00FF66]">
                <Palette className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 id="settings-theme-heading" className="text-sm sm:text-base font-bold text-[#F4F7F5]">
                  Theme &amp; Mirror Glass
                </h2>
                <p className="text-xs text-[#9CA8A0]">
                  Accent color, canvas brightness &amp; glassmorphism reflection
                </p>
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#10B981]/30 bg-[#040604] px-3 py-1.5">
              <input
                type="color"
                value={settings.accentColor}
                onChange={(e) =>
                  onUpdateSettings((prev) => ({...prev, accentColor: e.target.value.toUpperCase()}))
                }
                aria-label="Pick custom accent color"
                className="h-6 w-6 cursor-pointer rounded-full border-0 bg-transparent p-0"
              />
              <span className="font-mono-tabular text-xs font-semibold text-[#F4F7F5]">
                {settings.accentColor.toUpperCase()}
              </span>
            </label>
          </div>

          {/* Preset Accent Capsules */}
          <div className="flex flex-wrap gap-2">
            {ACCENT_PRESETS.map((preset) => {
              const selected = settings.accentColor.toUpperCase() === preset.hex.toUpperCase();
              return (
                <button
                  key={preset.hex}
                  type="button"
                  onClick={() =>
                    onUpdateSettings((prev) => ({...prev, accentColor: preset.hex}))
                  }
                  className={`inline-flex min-h-[38px] items-center gap-2 rounded-full border px-3.5 text-xs font-semibold transition-all whitespace-nowrap ${
                    selected
                      ? 'border-[#00FF66] bg-[#00FF66]/15 text-[#F4F7F5]'
                      : 'border-[#10B981]/20 bg-[#040604]/80 text-[#9CA8A0] hover:text-[#F4F7F5]'
                  }`}
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full border border-white/25"
                    style={{backgroundColor: preset.hex}}
                    aria-hidden="true"
                  />
                  <span>{preset.name}</span>
                  {selected && <Check className="h-3.5 w-3.5 text-[#00FF66]" aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          {/* Custom Text Color Picker & Presets */}
          <div className="space-y-2.5 rounded-3xl border border-[#10B981]/20 bg-[#040604]/80 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#F4F7F5]">App Text Color</p>
                <p className="text-[11px] text-[#9CA8A0]">
                  Customize primary &amp; muted text contrast across the app
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#10B981]/30 bg-[#080D0A] px-3 py-1.5">
                <input
                  type="color"
                  value={settings.textColor}
                  onChange={(e) =>
                    onUpdateSettings((prev) => ({...prev, textColor: e.target.value.toUpperCase()}))
                  }
                  aria-label="Pick custom app text color"
                  className="h-5 w-5 cursor-pointer rounded-full border-0 bg-transparent p-0"
                />
                <span className="font-mono-tabular text-[11px] font-semibold text-[#F4F7F5]">
                  {settings.textColor.toUpperCase()}
                </span>
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {TEXT_COLOR_PRESETS.map((preset) => {
                const selected = settings.textColor.toUpperCase() === preset.hex.toUpperCase();
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() =>
                      onUpdateSettings((prev) => ({...prev, textColor: preset.hex}))
                    }
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition-all whitespace-nowrap ${
                      selected
                        ? 'border-[#00FF66] bg-[#00FF66]/15 text-[#F4F7F5]'
                        : 'border-[#10B981]/20 bg-[#080D0A]/90 text-[#9CA8A0] hover:text-[#F4F7F5]'
                    }`}
                  >
                    <span
                      className="h-3 w-3 rounded-full border border-white/25"
                      style={{backgroundColor: preset.hex}}
                      aria-hidden="true"
                    />
                    <span>{preset.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Adapt to Device System Theme Toggle */}
          <div className="flex items-center justify-between gap-3 rounded-full border border-[#10B981]/20 bg-[#040604]/80 px-4 py-3">
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-[#F4F7F5]">
                Adapt to Device System Theme
              </p>
              <p className="truncate text-[11px] text-[#9CA8A0]">
                Automatically match OS dark or bright appearance
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.followDeviceTheme}
              onClick={() =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  followDeviceTheme: !prev.followDeviceTheme,
                }))
              }
              className={`min-h-[36px] min-w-[60px] shrink-0 rounded-full px-3 text-xs font-semibold transition-colors ${
                settings.followDeviceTheme
                  ? 'bg-[#00FF66] text-[#040604]'
                  : 'border border-[#10B981]/25 bg-[#080D0A] text-[#9CA8A0]'
              }`}
            >
              {settings.followDeviceTheme ? 'On' : 'Off'}
            </button>
          </div>

          {/* Dark-to-Bright Canvas Brightness Slider */}
          <div className="space-y-1.5 rounded-full border border-[#10B981]/20 bg-[#040604]/80 px-4 py-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#F4F7F5]">Background Brightness (Dark to Bright)</span>
              <span className="font-mono-tabular font-bold text-[#00FF66]">{brightnessPct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={2}
              value={brightnessPct}
              onChange={(e) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  backgroundBrightness: Number(e.target.value),
                }))
              }
              aria-label="Background brightness from dark to bright"
              className="vault-range w-full"
              style={{
                background: `linear-gradient(to right, var(--vp-secondary) 0%, var(--vp-accent) ${brightnessPct}%, rgba(var(--vp-secondary-rgb), 0.22) ${brightnessPct}%, rgba(var(--vp-secondary-rgb), 0.22) 100%)`,
                height: '6px',
                borderRadius: '9999px',
              }}
            />
          </div>

          {/* Mirror / Glass Intensity Slider */}
          <div className="space-y-1.5 rounded-full border border-[#10B981]/20 bg-[#040604]/80 px-4 py-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#F4F7F5]">Mirror &amp; Glass Reflection Intensity</span>
              <span className="font-mono-tabular font-bold text-[#00FF66]">{glassPct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={2}
              value={glassPct}
              onChange={(e) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  glassIntensity: Number(e.target.value),
                }))
              }
              aria-label="Mirror glass blur and sheen intensity"
              className="vault-range w-full"
              style={{
                background: `linear-gradient(to right, var(--vp-secondary) 0%, var(--vp-accent) ${glassPct}%, rgba(var(--vp-secondary-rgb), 0.22) ${glassPct}%, rgba(var(--vp-secondary-rgb), 0.22) 100%)`,
                height: '6px',
                borderRadius: '9999px',
              }}
            />
          </div>
        </section>

        {/* 2. Audio Equalizer Shortcut */}
        <section
          aria-label="Equalizer shortcut"
          className="rounded-full border border-[#00FF66]/35 bg-[#080D0A]/90 px-5 py-3.5 backdrop-blur-xl"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#00FF66]/45 bg-[#040604] text-[#00FF66]">
                <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold text-[#F4F7F5]">Audio Equalizer &amp; DSP</h2>
                <p className="truncate text-xs font-mono-tabular text-[#9CA8A0]">
                  {eqEnabled
                    ? `On · Bass ${bassBoost}% · Surround ${surroundSound}% · Preamp ${preampDb > 0 ? `+${preampDb}` : preampDb} dB`
                    : 'Equalizer bypassed'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenEqualizer();
              }}
              className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-full bg-[#00FF66] px-4 text-xs font-bold text-[#040604] hover:opacity-90 whitespace-nowrap"
            >
              <span>Open Equalizer</span>
            </button>
          </div>
        </section>

        {/* 3. Sleep Timer */}
        <section
          aria-labelledby="settings-sleep-heading"
          className="rounded-[2rem] border border-[#10B981]/25 bg-[#080D0A]/85 p-5 space-y-4 backdrop-blur-xl"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#00FF66]/35 bg-[#040604] text-[#00FF66]">
                <Moon className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 id="settings-sleep-heading" className="text-sm sm:text-base font-bold text-[#F4F7F5]">
                  Sleep Timer
                </h2>
                <p className="text-xs text-[#9CA8A0]">
                  Fades out gently &amp; pauses playback automatically
                </p>
              </div>
            </div>

            <span
              className={`rounded-full border px-3 py-1 font-mono-tabular text-xs font-bold whitespace-nowrap ${
                sleepMode === 'off'
                  ? 'border-[#10B981]/25 bg-[#040604] text-[#9CA8A0]'
                  : 'border-[#00FF66]/55 bg-[#00FF66]/15 text-[#00FF66]'
              }`}
            >
              {sleepMode === 'off'
                ? 'Off'
                : sleepMode === 'end-of-track'
                  ? 'After Track'
                  : sleepMode === 'songs'
                    ? `${sleepSongsRemaining ?? 0} ${(sleepSongsRemaining ?? 0) === 1 ? 'song' : 'songs'} left`
                    : sleepRemainingSec !== null
                      ? formatCountdown(sleepRemainingSec)
                      : 'Active'}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {SLEEP_PRESETS.map((preset) => {
              const active = sleepMode === preset.mode;
              return (
                <button
                  key={preset.mode}
                  type="button"
                  onClick={() => onSetSleepTimer(preset.mode)}
                  className={`min-h-[40px] rounded-full px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#00FF66] text-[#040604]'
                      : 'border border-[#10B981]/25 bg-[#040604]/80 text-[#9CA8A0] hover:text-[#F4F7F5]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const mins = Math.max(1, Math.min(360, Number(customSleepMinutes) || 15));
              onSetSleepTimer('custom', mins);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="number"
              min={1}
              max={360}
              value={customSleepMinutes}
              onChange={(e) => setCustomSleepMinutes(e.target.value)}
              aria-label="Custom sleep timer minutes"
              className="min-h-[44px] w-28 rounded-full border border-[#10B981]/25 bg-[#040604] px-4 text-sm font-mono-tabular text-[#F4F7F5] focus:border-[#00FF66] focus:outline-none"
            />
            <span className="text-xs text-[#9CA8A0] whitespace-nowrap">minutes</span>
            <button
              type="submit"
              className="ml-auto inline-flex min-h-[44px] items-center rounded-full border border-[#00FF66]/45 bg-[#00FF66]/12 px-4 text-xs font-semibold text-[#00FF66] hover:bg-[#00FF66] hover:text-[#040604] whitespace-nowrap"
            >
              Set Custom Timer
            </button>
          </form>

          {/* Sleep Timer by Song Count */}
          <div className="space-y-3 border-t border-[#10B981]/15 pt-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#F4F7F5]">Pause After Song Count</p>
              <span className="text-[11px] text-[#9CA8A0]">Stop automatically after N songs</span>
            </div>

            <div className="flex flex-wrap gap-2">
              {SONG_SLEEP_PRESETS.map((cnt) => {
                const active = sleepMode === 'songs' && sleepSongsRemaining === cnt;
                return (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => onSetSleepTimer('songs', cnt)}
                    className={`min-h-[38px] rounded-full px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#00FF66] text-[#040604]'
                        : 'border border-[#10B981]/25 bg-[#040604]/80 text-[#9CA8A0] hover:text-[#F4F7F5]'
                    }`}
                  >
                    {cnt} {cnt === 1 ? 'Song' : 'Songs'}
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const songs = Math.max(1, Math.min(200, Number(customSleepSongs) || 3));
                onSetSleepTimer('songs', songs);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="number"
                min={1}
                max={200}
                value={customSleepSongs}
                onChange={(e) => setCustomSleepSongs(e.target.value)}
                aria-label="Custom sleep timer song count"
                className="min-h-[44px] w-28 rounded-full border border-[#10B981]/25 bg-[#040604] px-4 text-sm font-mono-tabular text-[#F4F7F5] focus:border-[#00FF66] focus:outline-none"
              />
              <span className="text-xs text-[#9CA8A0] whitespace-nowrap">songs</span>
              <button
                type="submit"
                className="ml-auto inline-flex min-h-[44px] items-center rounded-full border border-[#00FF66]/45 bg-[#00FF66]/12 px-4 text-xs font-semibold text-[#00FF66] hover:bg-[#00FF66] hover:text-[#040604] whitespace-nowrap"
              >
                Set Songs Timer
              </button>
            </form>
          </div>
        </section>

        {/* 4. VaultPlay Lock Screen & Notification Settings */}
        <section
          aria-labelledby="settings-lockscreen-heading"
          className="rounded-[2rem] border border-[#10B981]/25 bg-[#080D0A]/85 p-5 space-y-4 backdrop-blur-xl"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#00FF66]/35 bg-[#040604] text-[#00FF66]">
              <Lock className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="settings-lockscreen-heading" className="text-sm sm:text-base font-bold text-[#F4F7F5]">
                VaultPlay Lock Screen &amp; Notification
              </h2>
              <p className="text-xs text-[#9CA8A0]">
                OS Media Session controls, shade actions &amp; cover artwork
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {(
              [
                {
                  key: 'lockScreenControlsEnabled',
                  label: 'Lock Screen Media Controls',
                  desc: 'Play, pause & skip from device lock screen',
                  icon: Lock,
                },
                {
                  key: 'notificationControlsEnabled',
                  label: 'Notification Bar Playback Controls',
                  desc: 'Show transport controls in system notification shade',
                  icon: Bell,
                },
                {
                  key: 'lockScreenArtworkEnabled',
                  label: 'Lock Screen Artwork Display',
                  desc: 'Display track cover art on lock screen card',
                  icon: Sparkles,
                },
              ] as const
            ).map((item) => {
              const enabled = settings[item.key];
              const Icon = item.icon;
              return (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 rounded-full border border-[#10B981]/20 bg-[#040604]/80 px-4 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="truncate text-xs sm:text-sm font-semibold text-[#F4F7F5]">
                        {item.label}
                      </p>
                      <p className="truncate text-[11px] text-[#9CA8A0]">{item.desc}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    onClick={() =>
                      onUpdateSettings((prev) => ({...prev, [item.key]: !prev[item.key]}))
                    }
                    className={`min-h-[36px] min-w-[60px] shrink-0 rounded-full px-3 text-xs font-semibold transition-colors ${
                      enabled
                        ? 'bg-[#00FF66] text-[#040604]'
                        : 'border border-[#10B981]/25 bg-[#080D0A] text-[#9CA8A0]'
                    }`}
                  >
                    {enabled ? 'On' : 'Off'}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Lock Screen Notification Preview */}
          <div className="rounded-3xl border border-[#10B981]/20 bg-[#040604]/90 p-3.5">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#10B981]">
              Lock Screen / Notification Preview
            </p>
            <div className="flex items-center justify-between gap-3 rounded-full border border-[#10B981]/25 bg-[#080D0A]/90 px-3.5 py-2">
              <div className="flex min-w-0 items-center gap-2.5">
                {settings.lockScreenArtworkEnabled && (
                  <TrackArtwork
                    title={currentTrack?.title ?? 'VaultPlay Offline'}
                    coverDataUrl={currentTrack?.coverDataUrl}
                    size="sm"
                    isPlaying={isPlaying}
                    className="rounded-full"
                  />
                )}
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[#F4F7F5]">
                    {currentTrack?.title ?? 'Ready to Play Offline'}
                  </p>
                  <p className="truncate text-[11px] text-[#9CA8A0]">
                    VaultPlay · {currentTrack?.artist ?? 'Local Vault'}
                  </p>
                </div>
              </div>
              {settings.lockScreenControlsEnabled || settings.notificationControlsEnabled ? (
                <div className="flex items-center gap-1.5 shrink-0 text-[#00FF66]">
                  <SkipBack className="h-3.5 w-3.5" aria-hidden="true" />
                  {isPlaying ? (
                    <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  )}
                  <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
              ) : (
                <span className="text-[11px] text-[#5F6E65] whitespace-nowrap">Hidden</span>
              )}
            </div>
          </div>
        </section>

        {/* 5. Backup & Restore */}
        <section
          aria-labelledby="settings-backup-heading"
          className="rounded-[2rem] border border-[#10B981]/25 bg-[#080D0A]/85 p-5 space-y-4 backdrop-blur-xl"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 id="settings-backup-heading" className="text-sm sm:text-base font-bold text-[#F4F7F5]">
                Backup &amp; Restore
              </h2>
              <p className="text-xs text-[#9CA8A0]">
                Export or restore play counts, favorites, lyrics, playlists, snapshots &amp; settings
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-xs font-mono-tabular text-[#10B981]">
            <span className="rounded-full border border-[#10B981]/25 bg-[#040604] px-3 py-1">
              {tracksCount} tracks
            </span>
            <span className="rounded-full border border-[#10B981]/25 bg-[#040604] px-3 py-1">
              {playlistsCount} playlists
            </span>
            <span className="rounded-full border border-[#10B981]/25 bg-[#040604] px-3 py-1">
              {snapshotsCount} monthly snapshots
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isBackingUp}
              onClick={() => void handleExport()}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full bg-[#00FF66] px-4 text-xs sm:text-sm font-semibold text-[#040604] hover:opacity-90 disabled:opacity-45"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Export Backup (.json)</span>
            </button>
            <button
              type="button"
              disabled={isBackingUp}
              onClick={() => backupInputRef.current?.click()}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full border border-[#10B981]/35 bg-[#040604] px-4 text-xs sm:text-sm font-semibold text-[#F4F7F5] hover:border-[#00FF66] hover:text-[#00FF66] disabled:opacity-45"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Restore Backup</span>
            </button>
          </div>

          {backupStatus && (
            <p
              role="status"
              className="rounded-full border border-[#00FF66]/40 bg-[#00FF66]/10 px-4 py-2 text-xs font-medium text-[#00FF66]"
            >
              {backupStatus}
            </p>
          )}
        </section>

        {/* 6. Home Screen Widget Setup */}
        <section
          aria-labelledby="settings-widget-heading"
          className="rounded-[2rem] border border-[#10B981]/25 bg-[#080D0A]/85 p-5 space-y-4 backdrop-blur-xl"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#00FF66]/35 bg-[#040604] text-[#00FF66]">
                <Smartphone className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 id="settings-widget-heading" className="text-sm sm:text-base font-bold text-[#F4F7F5]">
                  Home Screen Widget Setup
                </h2>
                <p className="text-xs text-[#9CA8A0]">
                  Customize capsule launcher widget &amp; pin VaultPlay offline
                </p>
              </div>
            </div>

            <div className="inline-flex rounded-full border border-[#10B981]/25 bg-[#040604] p-1">
              {(['compact', 'full'] as const).map((style) => {
                const active = settings.widgetStyle === style;
                return (
                  <button
                    key={style}
                    type="button"
                    onClick={() => onUpdateSettings((prev) => ({...prev, widgetStyle: style}))}
                    className={`min-h-[32px] rounded-full px-3 text-xs font-semibold capitalize transition-colors ${
                      active ? 'bg-[#00FF66] text-[#040604]' : 'text-[#9CA8A0] hover:text-[#F4F7F5]'
                    }`}
                  >
                    {style}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings((prev) => ({...prev, widgetShowArtwork: !prev.widgetShowArtwork}))
              }
              className={`min-h-[38px] rounded-full border px-4 text-xs font-semibold transition-colors ${
                settings.widgetShowArtwork
                  ? 'border-[#00FF66]/55 bg-[#00FF66]/15 text-[#00FF66]'
                  : 'border-[#10B981]/25 bg-[#040604] text-[#9CA8A0]'
              }`}
            >
              Show Artwork: {settings.widgetShowArtwork ? 'On' : 'Off'}
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings((prev) => ({...prev, widgetShowProgress: !prev.widgetShowProgress}))
              }
              className={`min-h-[38px] rounded-full border px-4 text-xs font-semibold transition-colors ${
                settings.widgetShowProgress
                  ? 'border-[#00FF66]/55 bg-[#00FF66]/15 text-[#00FF66]'
                  : 'border-[#10B981]/25 bg-[#040604] text-[#9CA8A0]'
              }`}
            >
              Show Progress: {settings.widgetShowProgress ? 'On' : 'Off'}
            </button>
          </div>

          {/* Live Interactive Pill Widget Card */}
          <div className="rounded-[2rem] border border-[#00FF66]/40 bg-[#040604]/90 p-4 space-y-3 vp-card-glow">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                {settings.widgetShowArtwork && (
                  <TrackArtwork
                    title={currentTrack?.title ?? 'VaultPlay'}
                    coverDataUrl={currentTrack?.coverDataUrl}
                    size={settings.widgetStyle === 'full' ? 'md' : 'sm'}
                    isPlaying={isPlaying}
                    className="rounded-full"
                  />
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#F4F7F5]">
                    {currentTrack?.title ?? 'VaultPlay Capsule Widget'}
                  </p>
                  <p className="truncate text-xs text-[#9CA8A0]">
                    {currentTrack
                      ? `${currentTrack.artist} · ${formatDuration(currentTime)}`
                      : 'Tap Play to launch offline music'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {settings.widgetStyle === 'full' && (
                  <button
                    type="button"
                    onClick={onPrev}
                    aria-label="Widget previous track"
                    className="flex h-9 w-9 items-center justify-center rounded-full text-[#F4F7F5] hover:text-[#00FF66]"
                  >
                    <SkipBack className="h-4 w-4 fill-current" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onTogglePlay}
                  aria-label={isPlaying ? 'Widget pause' : 'Widget play'}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-[#00FF66] text-[#040604]"
                >
                  {isPlaying ? (
                    <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="h-4 w-4 fill-current ml-0.5" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onNext}
                  aria-label="Widget next track"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[#F4F7F5] hover:text-[#00FF66]"
                >
                  <SkipForward className="h-4 w-4 fill-current" aria-hidden="true" />
                </button>
              </div>
            </div>

            {settings.widgetShowProgress && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#10B981]/20">
                <div
                  className="h-full rounded-full bg-[#00FF66] transition-[width] duration-200"
                  style={{width: `${widgetProgress}%`}}
                />
              </div>
            )}
          </div>
        </section>

        <p className="pb-2 text-center font-mono-tabular text-[11px] text-[#5F6E65]">
          VaultPlay v{APP_VERSION_NAME} (Build {APP_VERSION_CODE})
        </p>
      </div>
    </div>
  );
};
