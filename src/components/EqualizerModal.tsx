import React, {useCallback, useEffect, useState} from 'react';
import {
  ArrowLeft,
  Bluetooth,
  ChevronDown,
  ChevronUp,
  Headphones,
  RefreshCw,
  SlidersHorizontal,
  Speaker,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {AudioChannelMode, EqPresetId, PreampMode} from '../types/music';
import {EQ_BANDS, EQ_PRESETS} from '../hooks/useAudioPlayer';
import {RotaryKnob} from './RotaryKnob';

interface AudioOutputInfo {
  label: string;
  isBluetooth: boolean;
  isHeadphones: boolean;
}

interface EqualizerModalProps {
  isOpen: boolean;
  onClose: () => void;
  eqEnabled: boolean;
  onToggleEqEnabled: () => void;
  bassBoost: number;
  onChangeBassBoost: (val: number) => void;
  surroundSound: number;
  onChangeSurroundSound: (val: number) => void;
  preampMode: PreampMode;
  onChangePreampMode: (mode: PreampMode) => void;
  preampDb: number;
  onChangePreampDb: (db: number) => void;
  volume: number;
  onChangeVolume: (val: number) => void;
  channelMode: AudioChannelMode;
  onChangeChannelMode: (mode: AudioChannelMode) => void;
  virtualizer: number;
  onChangeVirtualizer: (val: number) => void;
  balance: number;
  onChangeBalance: (val: number) => void;
  eqPreset: EqPresetId;
  eqGains: number[];
  onSelectEqPreset: (presetId: Exclude<EqPresetId, 'custom'>) => void;
  onChangeEqBand: (index: number, db: number) => void;
  visualizerEnabled: boolean;
  onToggleVisualizer: () => void;
}

const PREAMP_MODES: Array<{id: PreampMode; label: string; sub: string}> = [
  {id: 'headroom', label: 'Headroom', sub: '-6 dB'},
  {id: 'off', label: 'Off', sub: '0 dB'},
  {id: 'boost', label: 'Boost', sub: '+2 dB'},
];

export const EqualizerModal: React.FC<EqualizerModalProps> = ({
  isOpen,
  onClose,
  eqEnabled,
  onToggleEqEnabled,
  bassBoost,
  onChangeBassBoost,
  surroundSound,
  onChangeSurroundSound,
  preampMode,
  onChangePreampMode,
  preampDb,
  onChangePreampDb,
  volume,
  onChangeVolume,
  channelMode,
  onChangeChannelMode,
  virtualizer,
  onChangeVirtualizer,
  balance,
  onChangeBalance,
  eqPreset,
  eqGains,
  onSelectEqPreset,
  onChangeEqBand,
  visualizerEnabled,
  onToggleVisualizer,
}) => {
  const [outputDevice, setOutputDevice] = useState<AudioOutputInfo>({
    label: 'Device Speaker',
    isBluetooth: false,
    isHeadphones: false,
  });
  const [rightDialMode, setRightDialMode] = useState<'virtualizer' | 'balance'>('virtualizer');
  const [showBands, setShowBands] = useState(false);

  const detectAudioOutput = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outputs = devices.filter((d) => d.kind === 'audiooutput' && d.label.trim().length > 0);
      if (outputs.length === 0) {
        setOutputDevice({
          label: 'Device Speaker',
          isBluetooth: false,
          isHeadphones: false,
        });
        return;
      }

      const preferred =
        outputs.find((d) => /bluetooth|airpods|buds|wf-|wh-|bose|sony|beats|jbl/i.test(d.label)) ??
        outputs.find((d) => /headphone|headset|usb|dac|earphone/i.test(d.label)) ??
        outputs.find((d) => d.deviceId === 'default') ??
        outputs[0];

      const rawLabel = preferred.label.replace(/^Default\s*-\s*/i, '').trim() || 'Device Speaker';
      const isBluetooth = /bluetooth|airpods|buds|wireless|wf-|wh-|beats|bose|jbl/i.test(rawLabel);
      const isHeadphones = !isBluetooth && /headphone|headset|earphone|usb|dac/i.test(rawLabel);

      setOutputDevice({
        label: rawLabel.length > 26 ? `${rawLabel.slice(0, 24)}…` : rawLabel,
        isBluetooth,
        isHeadphones,
      });
    } catch {
      // Fall back gracefully without interrupting playback
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    void detectAudioOutput();

    const mediaDevices = navigator.mediaDevices;
    const handleDeviceChange = () => {
      void detectAudioOutput();
    };
    mediaDevices?.addEventListener?.('devicechange', handleDeviceChange);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);

    return () => {
      mediaDevices?.removeEventListener?.('devicechange', handleDeviceChange);
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, detectAudioOutput, onClose]);

  if (!isOpen) return null;

  const preampPct = ((preampDb + 12) / 18) * 100;
  const volumePct = Math.round(volume * 100);

  return (
    <div
      className="vp-fullscreen-in vp-scroll-smooth fixed inset-0 z-50 flex flex-col bg-[#040604]/96 backdrop-blur-2xl overflow-y-auto pt-safe pb-safe"
      role="dialog"
      aria-modal="true"
      aria-labelledby="full-eq-title"
    >
      <div className="mx-auto w-full max-w-2xl px-4 sm:px-6 py-5 space-y-5">
        {/* Top Header: Back Button, "Equalizer" Title, Connected Audio Device Badge & Master Toggle */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back from Equalizer"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#10B981]/30 bg-[#080D0A]/90 text-[#F4F7F5] transition-colors hover:border-[#00FF66] hover:text-[#00FF66]"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h1 id="full-eq-title" className="truncate text-xl sm:text-2xl font-bold text-[#F4F7F5]">
                Equalizer
              </h1>
              <button
                type="button"
                onClick={() => void detectAudioOutput()}
                title="Tap to refresh connected audio output device"
                className="mt-0.5 inline-flex max-w-full items-center gap-1.5 rounded-full border border-[#10B981]/30 bg-[#080D0A]/90 px-2.5 py-0.5 text-[11px] font-medium text-[#10B981] hover:border-[#00FF66]/60 hover:text-[#00FF66]"
              >
                {outputDevice.isBluetooth ? (
                  <Bluetooth className="h-3 w-3 shrink-0 text-[#00FF66]" aria-hidden="true" />
                ) : outputDevice.isHeadphones ? (
                  <Headphones className="h-3 w-3 shrink-0 text-[#00FF66]" aria-hidden="true" />
                ) : (
                  <Speaker className="h-3 w-3 shrink-0 text-[#10B981]" aria-hidden="true" />
                )}
                <span className="truncate">{outputDevice.label}</span>
                <RefreshCw className="h-2.5 w-2.5 shrink-0 opacity-70" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="text-xs font-mono-tabular font-semibold text-[#9CA8A0]">
              {eqEnabled ? 'On' : 'Off'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={eqEnabled}
              aria-label="Master Equalizer Switch"
              onClick={onToggleEqEnabled}
              className={`relative inline-flex h-9 w-16 items-center rounded-full border p-1 transition-colors focus-visible:outline-2 focus-visible:outline-[#00FF66] ${
                eqEnabled
                  ? 'border-[#00FF66] bg-[#00FF66]/20'
                  : 'border-[#10B981]/30 bg-[#080D0A]'
              }`}
              style={eqEnabled ? {boxShadow: 'var(--vp-glow-sm)'} : undefined}
            >
              <span
                className={`inline-block h-6 w-6 rounded-full transition-transform ${
                  eqEnabled ? 'translate-x-7 bg-[#00FF66]' : 'translate-x-0 bg-[#5F6E65]'
                }`}
              />
            </button>
          </div>
        </header>

        {/* Top Dial Section: Bass Boost (0%-100%) + Surround Sound (0%-100%) */}
        <section
          aria-label="Bass Boost and Surround Sound dials"
          className="rounded-[2rem] border border-[#10B981]/25 bg-[#080D0A]/85 p-5 sm:p-6 backdrop-blur-xl"
        >
          <div className="grid grid-cols-2 gap-4 items-center justify-items-center">
            <RotaryKnob
              label="Bass Boost"
              value={bassBoost}
              min={0}
              max={100}
              step={1}
              unit="%"
              disabled={!eqEnabled}
              size={118}
              onChange={onChangeBassBoost}
            />
            <RotaryKnob
              label="Surround Sound"
              value={surroundSound}
              min={0}
              max={100}
              step={1}
              unit="%"
              disabled={!eqEnabled}
              size={118}
              onChange={onChangeSurroundSound}
            />
          </div>
        </section>

        {/* Preamp Segmented Pill Selector + Fine-Tune Preamp Slider */}
        <section
          aria-label="Preamp settings"
          className="rounded-[2rem] border border-[#10B981]/25 bg-[#080D0A]/85 p-5 space-y-4 backdrop-blur-xl"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#F4F7F5]">Preamp</h2>
              <p className="text-xs text-[#9CA8A0]">Input gain staging before EQ filters</p>
            </div>
            <span className="rounded-full border border-[#00FF66]/40 bg-[#040604] px-3 py-1 font-mono-tabular text-xs font-bold text-[#00FF66]">
              {preampDb > 0 ? `+${preampDb.toFixed(1)} dB` : `${preampDb.toFixed(1)} dB`}
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Preamp mode"
            className="grid grid-cols-3 gap-1.5 rounded-full border border-[#10B981]/25 bg-[#040604]/85 p-1"
          >
            {PREAMP_MODES.map((m) => {
              const active = preampMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onChangePreampMode(m.id)}
                  className={`min-h-[42px] rounded-full px-2 text-xs font-semibold transition-all whitespace-nowrap ${
                    active
                      ? 'bg-[#00FF66] text-[#040604]'
                      : 'text-[#9CA8A0] hover:text-[#F4F7F5]'
                  }`}
                  style={active ? {boxShadow: 'var(--vp-glow-sm)'} : undefined}
                >
                  {m.label} ({m.sub})
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#9CA8A0]">
              <span>-12 dB</span>
              <span>0 dB</span>
              <span>+6 dB</span>
            </div>
            <input
              type="range"
              min={-12}
              max={6}
              step={0.5}
              value={preampDb}
              disabled={!eqEnabled}
              onChange={(e) => onChangePreampDb(Number(e.target.value))}
              aria-label="Preamp fine-tune gain in decibels"
              className="vault-range w-full disabled:opacity-45"
              style={{
                background: `linear-gradient(to right, var(--vp-secondary) 0%, var(--vp-accent) ${preampPct}%, rgba(var(--vp-secondary-rgb), 0.22) ${preampPct}%, rgba(var(--vp-secondary-rgb), 0.22) 100%)`,
                height: '6px',
                borderRadius: '9999px',
              }}
            />
          </div>
        </section>

        {/* Smooth Output Volume Slider */}
        <section
          aria-label="Master Volume"
          className="rounded-full border border-[#10B981]/25 bg-[#080D0A]/85 px-5 py-3.5 backdrop-blur-xl"
        >
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={() => onChangeVolume(volume > 0 ? 0 : 0.9)}
              aria-label={volume === 0 ? 'Unmute output' : 'Mute output'}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#10B981]/25 bg-[#040604] text-[#00FF66] hover:border-[#00FF66]"
            >
              {volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <div className="flex-1 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#F4F7F5]">Volume</span>
                <span className="font-mono-tabular font-bold text-[#00FF66]">{volumePct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={volume}
                onChange={(e) => onChangeVolume(Number(e.target.value))}
                aria-label="Equalizer master volume"
                className="vault-range w-full"
                style={{
                  background: `linear-gradient(to right, var(--vp-secondary) 0%, var(--vp-accent) ${volumePct}%, rgba(var(--vp-secondary-rgb), 0.22) ${volumePct}%, rgba(var(--vp-secondary-rgb), 0.22) 100%)`,
                  height: '6px',
                  borderRadius: '9999px',
                }}
              />
            </div>
          </div>
        </section>

        {/* Bottom Section: Stereo / Mono Selector on Left + Virtualizer / Balance Rotary Knob on Right */}
        <section
          aria-label="Stereo Mono and Spatializer controls"
          className="rounded-[2rem] border border-[#10B981]/25 bg-[#080D0A]/85 p-5 backdrop-blur-xl"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-center">
            <div className="space-y-3">
              <div>
                <h2 className="text-sm font-bold text-[#F4F7F5]">Channel Output</h2>
                <p className="text-xs text-[#9CA8A0]">Switch wide stereo separation or summed mono</p>
              </div>
              <div
                role="radiogroup"
                aria-label="Audio channel mode"
                className="grid grid-cols-2 gap-1.5 rounded-full border border-[#10B981]/25 bg-[#040604]/90 p-1"
              >
                {(['stereo', 'mono'] as const).map((mode) => {
                  const active = channelMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onChangeChannelMode(mode)}
                      className={`min-h-[42px] rounded-full px-4 text-xs font-semibold capitalize transition-all ${
                        active
                          ? 'bg-[#00FF66] text-[#040604]'
                          : 'text-[#9CA8A0] hover:text-[#F4F7F5]'
                      }`}
                      style={active ? {boxShadow: 'var(--vp-glow-sm)'} : undefined}
                    >
                      {mode}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2 rounded-full border border-[#10B981]/20 bg-[#040604]/80 px-4 py-2">
                <span className="text-xs font-medium text-[#9CA8A0]">Spectrum Bars</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={visualizerEnabled}
                  onClick={onToggleVisualizer}
                  className={`min-h-[32px] min-w-[60px] rounded-full px-3 text-xs font-semibold transition-colors ${
                    visualizerEnabled
                      ? 'bg-[#00FF66] text-[#040604]'
                      : 'border border-[#10B981]/25 bg-[#080D0A] text-[#9CA8A0]'
                  }`}
                >
                  {visualizerEnabled ? 'On' : 'Off'}
                </button>
              </div>
            </div>

            <div className="flex flex-col items-center gap-3">
              <div className="inline-flex rounded-full border border-[#10B981]/25 bg-[#040604]/90 p-1">
                <button
                  type="button"
                  onClick={() => setRightDialMode('virtualizer')}
                  className={`min-h-[32px] rounded-full px-3 text-[11px] font-semibold transition-colors ${
                    rightDialMode === 'virtualizer'
                      ? 'bg-[#00FF66] text-[#040604]'
                      : 'text-[#9CA8A0] hover:text-[#F4F7F5]'
                  }`}
                >
                  Virtualizer
                </button>
                <button
                  type="button"
                  onClick={() => setRightDialMode('balance')}
                  className={`min-h-[32px] rounded-full px-3 text-[11px] font-semibold transition-colors ${
                    rightDialMode === 'balance'
                      ? 'bg-[#00FF66] text-[#040604]'
                      : 'text-[#9CA8A0] hover:text-[#F4F7F5]'
                  }`}
                >
                  Balance L/R
                </button>
              </div>

              {rightDialMode === 'virtualizer' ? (
                <RotaryKnob
                  label="Virtualizer"
                  value={virtualizer}
                  min={0}
                  max={100}
                  step={1}
                  unit="%"
                  disabled={!eqEnabled}
                  size={110}
                  onChange={onChangeVirtualizer}
                />
              ) : (
                <RotaryKnob
                  label="L / R Balance"
                  value={balance}
                  min={-100}
                  max={100}
                  step={5}
                  bipolar={true}
                  disabled={!eqEnabled}
                  size={110}
                  formatValue={(val) =>
                    val === 0 ? 'Center' : val < 0 ? `L ${Math.abs(Math.round(val))}%` : `R ${Math.round(val)}%`
                  }
                  onChange={onChangeBalance}
                />
              )}
            </div>
          </div>
        </section>

        {/* Expandable 5-Band EQ & Presets Drawer */}
        <section className="rounded-[2rem] border border-[#10B981]/25 bg-[#080D0A]/85 p-4 sm:p-5 backdrop-blur-xl">
          <button
            type="button"
            onClick={() => setShowBands((prev) => !prev)}
            aria-expanded={showBands}
            className="flex w-full min-h-[44px] items-center justify-between gap-3 rounded-full px-2 text-left"
          >
            <span className="flex items-center gap-2.5">
              <SlidersHorizontal className="h-4 w-4 text-[#00FF66]" aria-hidden="true" />
              <span className="text-sm font-bold text-[#F4F7F5]">
                5-Band Frequency Curves &amp; Presets
              </span>
            </span>
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#00FF66]">
              <span className="capitalize">{eqPreset}</span>
              {showBands ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </span>
          </button>

          {showBands && (
            <div className="mt-4 space-y-4 border-t border-[#10B981]/15 pt-4">
              <div className="flex flex-wrap gap-2">
                {EQ_PRESETS.map((preset) => {
                  const active = eqPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectEqPreset(preset.id)}
                      className={`min-h-[38px] rounded-full px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#00FF66] text-[#040604]'
                          : 'border border-[#10B981]/25 bg-[#040604]/80 text-[#9CA8A0] hover:text-[#F4F7F5]'
                      }`}
                    >
                      {preset.name}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-3 rounded-3xl border border-[#10B981]/20 bg-[#040604]/75 p-4">
                {EQ_BANDS.map((band, idx) => {
                  const db = eqGains[idx] ?? 0;
                  const pct = ((db + 12) / 24) * 100;
                  return (
                    <div key={band.label} className="flex items-center gap-3">
                      <span className="w-12 text-xs font-mono-tabular text-[#9CA8A0]">
                        {band.label}
                      </span>
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        step={1}
                        value={db}
                        disabled={!eqEnabled}
                        onChange={(e) => onChangeEqBand(idx, Number(e.target.value))}
                        aria-label={`${band.label} band gain`}
                        className="vault-range flex-1 disabled:opacity-45"
                        style={{
                          background: `linear-gradient(to right, var(--vp-secondary) 0%, var(--vp-accent) ${pct}%, rgba(var(--vp-secondary-rgb), 0.2) ${pct}%, rgba(var(--vp-secondary-rgb), 0.2) 100%)`,
                          height: '5px',
                          borderRadius: '9999px',
                        }}
                      />
                      <span className="w-12 text-right text-xs font-mono-tabular text-[#00FF66]">
                        {db > 0 ? `+${db}dB` : `${db}dB`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
