import {useCallback, useEffect, useRef, useState} from 'react';
import type {
  ABLoopState,
  EqPresetId,
  PreampMode,
  QueuePlayContext,
  RepeatMode,
  SavedQueue,
  TrackMeta,
} from '../types/music';
import {inferMimeFromFormat} from '../utils/audioMetadata';
import {
  DEFAULT_EQ_GAINS,
  MAX_SAVED_QUEUES,
  getPlayerStateFromDB,
  getTrackBlob,
  loadPlaybackState,
  savePlayerStateToDB,
} from '../utils/storage';

const PLAY_COUNT_MIN_ACTIVE_SECONDS = 60;

function evictQueuesToCap(list: SavedQueue[], protectedId: string): SavedQueue[] {
  if (list.length <= MAX_SAVED_QUEUES) {
    return list;
  }

  const removeIds = new Set<string>();
  const unpinnedEvictable = [...list]
    .filter((q) => q.id !== protectedId && !q.pinned)
    .sort((a, b) => a.updatedAt - b.updatedAt);

  for (const q of unpinnedEvictable) {
    if (list.length - removeIds.size <= MAX_SAVED_QUEUES) break;
    removeIds.add(q.id);
  }

  if (list.length - removeIds.size > MAX_SAVED_QUEUES) {
    const pinnedEvictable = [...list]
      .filter((q) => q.id !== protectedId && !removeIds.has(q.id))
      .sort((a, b) => a.updatedAt - b.updatedAt);
    for (const q of pinnedEvictable) {
      if (list.length - removeIds.size <= MAX_SAVED_QUEUES) break;
      removeIds.add(q.id);
    }
  }

  return list.filter((q) => !removeIds.has(q.id));
}

export interface PlaybackErrorInfo {
  trackId: string;
  title: string;
  format: string;
  fileName: string;
  mimeType: string;
  reason: string;
}

export const EQ_BANDS = [
  {label: '60Hz', freq: 60, type: 'lowshelf' as BiquadFilterType},
  {label: '230Hz', freq: 230, type: 'peaking' as BiquadFilterType},
  {label: '910Hz', freq: 910, type: 'peaking' as BiquadFilterType},
  {label: '3.6kHz', freq: 3600, type: 'peaking' as BiquadFilterType},
  {label: '14kHz', freq: 14000, type: 'highshelf' as BiquadFilterType},
];

export const EQ_PRESETS: Array<{id: Exclude<EqPresetId, 'custom'>; name: string; gains: number[]}> = [
  {id: 'flat', name: 'Flat', gains: [0, 0, 0, 0, 0]},
  {id: 'deep-bass', name: 'Deep Bass', gains: [6, 4, 0, 1, 2]},
  {id: 'vocal', name: 'Vocal Clarity', gains: [-2, 0, 4, 5, 2]},
  {id: 'studio', name: 'Studio Crisp', gains: [2, 1, 0, 3, 4]},
  {id: 'sub-boost', name: 'Sub Boost', gains: [8, 5, -1, 0, 1]},
];

export const CROSSFADE_PRESETS = [0, 2, 4, 6, 8, 10];

interface DeckState {
  index: 0 | 1;
  audio: HTMLAudioElement;
  objectUrl: string | null;
  sourceNode: MediaElementAudioSourceNode | null;
  gainNode: GainNode | null;
  fadeGain: number;
  trackId: string | null;
}

interface ActiveCrossfade {
  outgoingIndex: 0 | 1;
  incomingIndex: 0 | 1;
  startedAt: number;
  durationMs: number;
}

export interface MediaSessionOptions {
  lockScreenControlsEnabled: boolean;
  notificationControlsEnabled: boolean;
  lockScreenArtworkEnabled: boolean;
}

interface UseAudioPlayerOptions {
  tracks: TrackMeta[];
  onRecordPlayStart: (trackId: string) => void;
  onAddListenTime: (trackId: string, seconds: number) => void;
  onUpdateTrackDuration?: (trackId: string, duration: number) => void;
  mediaSessionOptions?: MediaSessionOptions;
  sleepAtEndOfTrack?: boolean;
  sleepStopAfterCurrentTrack?: boolean;
  onSleepEndOfTrackTriggered?: () => void;
  onNaturalSongFinish?: () => boolean;
  stopAfterTrackId?: string | null;
  onStopAfterTrackTriggered?: (trackId: string) => void;
}

interface DspNodes {
  inputGain: GainNode;
  preampGain: GainNode;
  bassBoostFilter: BiquadFilterNode;
  virtualizerShelf: BiquadFilterNode;
  splitter: ChannelSplitterNode;
  merger: ChannelMergerNode;
  llGain: GainNode;
  rrGain: GainNode;
  lrGain: GainNode;
  rlGain: GainNode;
  surroundDelayL: DelayNode;
  surroundDelayR: DelayNode;
  surroundDelayGainL: GainNode;
  surroundDelayGainR: GainNode;
  panner: StereoPannerNode;
}

export function useAudioPlayer({
  tracks,
  onRecordPlayStart,
  onAddListenTime,
  onUpdateTrackDuration,
  mediaSessionOptions,
  sleepAtEndOfTrack = false,
  sleepStopAfterCurrentTrack = false,
  onSleepEndOfTrackTriggered,
  onNaturalSongFinish,
  stopAfterTrackId = null,
  onStopAfterTrackTriggered,
}: UseAudioPlayerOptions) {
  const initial = useRef(loadPlaybackState());

  const initialQueues: SavedQueue[] =
    initial.current.savedQueues && initial.current.savedQueues.length > 0
      ? initial.current.savedQueues
      : [
          {
            id: initial.current.activeQueueId || 'default-queue',
            name: 'Main Queue',
            trackIds: initial.current.queueIds,
            updatedAt: Date.now(),
          },
        ];
  const initialActiveQId =
    initialQueues.find((q) => q.id === initial.current.activeQueueId)?.id ?? initialQueues[0].id;

  const [queueIds, setQueueIds] = useState<string[]>(initial.current.queueIds);
  const [savedQueues, setSavedQueues] = useState<SavedQueue[]>(initialQueues);
  const [activeQueueId, setActiveQueueId] = useState<string>(initialActiveQId);
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(initial.current.lastTrackId);
  const [trackRepeatIteration, setTrackRepeatIteration] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingTrack, setIsLoadingTrack] = useState(false);
  const [isCrossfading, setIsCrossfading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(initial.current.volume);
  const [shuffle, setShuffle] = useState(initial.current.shuffle);
  const [repeat, setRepeat] = useState<RepeatMode>(initial.current.repeat);
  const [visualizerEnabled, setVisualizerEnabled] = useState(initial.current.visualizerEnabled);
  const [eqEnabled, setEqEnabledState] = useState<boolean>(initial.current.eqEnabled);
  const [eqPreset, setEqPresetState] = useState<EqPresetId>(initial.current.eqPreset);
  const [eqGains, setEqGainsState] = useState<number[]>(initial.current.eqGains);
  const [bassBoost, setBassBoostState] = useState<number>(initial.current.bassBoost);
  const [surroundSound, setSurroundSoundState] = useState<number>(initial.current.surroundSound);
  const [preampMode, setPreampModeState] = useState(initial.current.preampMode);
  const [preampDb, setPreampDbState] = useState<number>(initial.current.preampDb);
  const [channelMode, setChannelModeState] = useState(initial.current.channelMode);
  const [virtualizer, setVirtualizerState] = useState<number>(initial.current.virtualizer);
  const [balance, setBalanceState] = useState<number>(initial.current.balance);
  const [playbackRate, setPlaybackRateState] = useState<number>(initial.current.playbackRate);
  const [preservesPitch, setPreservesPitchState] = useState<boolean>(initial.current.preservesPitch);
  const [crossfadeSeconds, setCrossfadeSecondsState] = useState<number>(
    initial.current.crossfadeSeconds,
  );
  const [abLoop, setAbLoop] = useState<ABLoopState>({start: null, end: null, active: false});
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);
  const [playbackError, setPlaybackError] = useState<PlaybackErrorInfo | null>(null);
  const [stateHydrated, setStateHydrated] = useState(false);

  const decksRef = useRef<[DeckState, DeckState] | null>(null);
  const activeDeckIndexRef = useRef<0 | 1>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const eqFiltersRef = useRef<BiquadFilterNode[]>([]);
  const dspNodesRef = useRef<DspNodes | null>(null);
  const graphBrokenRef = useRef(false);

  const crossfadeStateRef = useRef<ActiveCrossfade | null>(null);
  const crossfadeTimerRef = useRef<number | null>(null);
  const autoCrossfadedKeyRef = useRef<string | null>(null);
  const loadRequestIdRef = useRef(0);

  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;

  const queueIdsRef = useRef(queueIds);
  queueIdsRef.current = queueIds;

  const savedQueuesRef = useRef(savedQueues);
  savedQueuesRef.current = savedQueues;

  const activeQueueIdRef = useRef(activeQueueId);
  activeQueueIdRef.current = activeQueueId;

  const currentTrackIdRef = useRef(currentTrackId);
  currentTrackIdRef.current = currentTrackId;

  const trackRepeatIterationRef = useRef(trackRepeatIteration);
  trackRepeatIterationRef.current = trackRepeatIteration;

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  const shuffleRef = useRef(shuffle);
  shuffleRef.current = shuffle;

  const repeatRef = useRef(repeat);
  repeatRef.current = repeat;

  const eqEnabledRef = useRef(eqEnabled);
  eqEnabledRef.current = eqEnabled;

  const eqGainsRef = useRef(eqGains);
  eqGainsRef.current = eqGains;

  const bassBoostRef = useRef(bassBoost);
  bassBoostRef.current = bassBoost;

  const surroundSoundRef = useRef(surroundSound);
  surroundSoundRef.current = surroundSound;

  const preampDbRef = useRef(preampDb);
  preampDbRef.current = preampDb;

  const channelModeRef = useRef(channelMode);
  channelModeRef.current = channelMode;

  const virtualizerRef = useRef(virtualizer);
  virtualizerRef.current = virtualizer;

  const balanceRef = useRef(balance);
  balanceRef.current = balance;

  const playbackRateRef = useRef(playbackRate);
  playbackRateRef.current = playbackRate;

  const preservesPitchRef = useRef(preservesPitch);
  preservesPitchRef.current = preservesPitch;

  const crossfadeSecondsRef = useRef(crossfadeSeconds);
  crossfadeSecondsRef.current = crossfadeSeconds;

  const abLoopRef = useRef(abLoop);
  abLoopRef.current = abLoop;

  const sleepAtEndOfTrackRef = useRef(sleepAtEndOfTrack);
  sleepAtEndOfTrackRef.current = sleepAtEndOfTrack;

  const sleepStopAfterCurrentTrackRef = useRef(sleepStopAfterCurrentTrack);
  sleepStopAfterCurrentTrackRef.current = sleepStopAfterCurrentTrack;

  const onSleepEndOfTrackTriggeredRef = useRef(onSleepEndOfTrackTriggered);
  onSleepEndOfTrackTriggeredRef.current = onSleepEndOfTrackTriggered;

  const onNaturalSongFinishRef = useRef(onNaturalSongFinish);
  onNaturalSongFinishRef.current = onNaturalSongFinish;

  const stopAfterTrackIdRef = useRef(stopAfterTrackId);
  stopAfterTrackIdRef.current = stopAfterTrackId;

  const onStopAfterTrackTriggeredRef = useRef(onStopAfterTrackTriggered);
  onStopAfterTrackTriggeredRef.current = onStopAfterTrackTriggered;

  const onRecordPlayStartRef = useRef(onRecordPlayStart);
  onRecordPlayStartRef.current = onRecordPlayStart;

  const onAddListenTimeRef = useRef(onAddListenTime);
  onAddListenTimeRef.current = onAddListenTime;

  const onUpdateTrackDurationRef = useRef(onUpdateTrackDuration);
  onUpdateTrackDurationRef.current = onUpdateTrackDuration;

  const sessionPlaySecondsRef = useRef(0);
  const sessionPlayRecordedRef = useRef(false);
  const pendingListenSecondsRef = useRef(0);
  const activeListeningTrackIdRef = useRef<string | null>(null);

  const getActiveDeck = useCallback((): DeckState | null => {
    const decks = decksRef.current;
    if (!decks) return null;
    return decks[activeDeckIndexRef.current];
  }, []);

  const applyDeckGain = useCallback(
    (deck: DeckState, fadeGain: number, masterVolume: number, immediate = false) => {
      const clampedFade = Math.max(0, Math.min(1, fadeGain));
      const clampedMaster = Math.max(0, Math.min(1, masterVolume));
      deck.fadeGain = clampedFade;
      const effective = Math.max(0, Math.min(1, clampedFade * clampedMaster));

      const ctx = audioCtxRef.current;
      if (deck.gainNode && ctx && !graphBrokenRef.current) {
        deck.audio.volume = 1;
        try {
          const now = ctx.currentTime;
          deck.gainNode.gain.cancelScheduledValues(now);
          if (immediate || ctx.state !== 'running') {
            deck.gainNode.gain.setValueAtTime(effective, now);
          } else {
            deck.gainNode.gain.setTargetAtTime(effective, now, 0.015);
          }
          return;
        } catch {
          // Fall back to element volume below
        }
      }

      try {
        deck.audio.volume = effective;
      } catch {
        // Ignore read-only volume environments (e.g. iOS Safari without AudioContext)
      }
    },
    [],
  );

  const releaseDeckMedia = useCallback(
    (deck: DeckState) => {
      deck.audio.pause();
      deck.audio.removeAttribute('src');
      deck.audio.load();
      if (deck.objectUrl) {
        URL.revokeObjectURL(deck.objectUrl);
        deck.objectUrl = null;
      }
      deck.trackId = null;
      applyDeckGain(deck, 1, volumeRef.current, true);
    },
    [applyDeckGain],
  );

  const stopCrossfade = useCallback(
    (finalizeOutgoing = true) => {
      if (crossfadeTimerRef.current !== null) {
        window.clearInterval(crossfadeTimerRef.current);
        crossfadeTimerRef.current = null;
      }
      const activeFade = crossfadeStateRef.current;
      crossfadeStateRef.current = null;
      setIsCrossfading(false);

      const decks = decksRef.current;
      if (!decks) return;

      if (activeFade && finalizeOutgoing) {
        const outgoing = decks[activeFade.outgoingIndex];
        if (outgoing && activeFade.outgoingIndex !== activeDeckIndexRef.current) {
          releaseDeckMedia(outgoing);
        }
      }

      const active = decks[activeDeckIndexRef.current];
      if (active) {
        applyDeckGain(active, 1, volumeRef.current, true);
      }
    },
    [applyDeckGain, releaseDeckMedia],
  );

  const reportDecodeError = useCallback(
    (trackId: string) => {
      stopCrossfade(true);
      const meta = tracksRef.current.find((t) => t.id === trackId);
      const fmt = meta?.format || 'AUDIO';
      const fileName = meta?.fileName || 'Unknown file';
      const mimeType = meta?.mimeType || 'Unknown MIME';
      const reason =
        fmt === 'LEC' || fmt === 'AMR'
          ? `This device browser cannot natively decode the codec inside this .${fmt} recording container. Supported playback depends on your OS decoders (MP3, WAV, M4A/AAC, OGG, OPUS, WEBM, FLAC). Convert the file to M4A, MP3, or WAV for universal offline playback.`
          : `This browser audio engine could not decode this ${fmt} file (${mimeType}). The file may use an unsupported codec or proprietary wrapper.`;

      setIsPlaying(false);
      setIsLoadingTrack(false);
      setPlaybackError({
        trackId,
        title: meta?.title || fileName,
        format: fmt,
        fileName,
        mimeType,
        reason,
      });
    },
    [stopCrossfade],
  );

  const clearPlaybackError = useCallback(() => {
    setPlaybackError(null);
  }, []);

  const flushListenTime = useCallback(() => {
    const tid = activeListeningTrackIdRef.current;
    const delta = pendingListenSecondsRef.current;
    if (tid && delta > 0) {
      pendingListenSecondsRef.current = 0;
      onAddListenTimeRef.current(tid, delta);
    }
  }, []);

  const applyDspSettingsToNodes = useCallback(() => {
    const enabled = eqEnabledRef.current;
    const gains = eqGainsRef.current;
    const ctx = audioCtxRef.current;
    const dsp = dspNodesRef.current;

    eqFiltersRef.current.forEach((filter, idx) => {
      filter.gain.value = enabled ? (gains[idx] ?? 0) : 0;
    });

    if (!dsp || !ctx) return;
    const now = ctx.currentTime;

    // Preamp GainNode (dB -> linear)
    const preampLinear = enabled ? Math.pow(10, preampDbRef.current / 20) : 1;
    dsp.preampGain.gain.setTargetAtTime(preampLinear, now, 0.015);

    // Bass Boost (85Hz low-shelf up to +12 dB)
    const bassDb = enabled ? (bassBoostRef.current / 100) * 12 : 0;
    dsp.bassBoostFilter.gain.setTargetAtTime(bassDb, now, 0.015);

    // Virtualizer spatial presence shelf (8kHz up to +6.5 dB)
    const virtRatio = enabled ? virtualizerRef.current / 100 : 0;
    dsp.virtualizerShelf.gain.setTargetAtTime(virtRatio * 6.5, now, 0.015);

    // Stereo / Mono + Surround widening matrix
    if (channelModeRef.current === 'mono') {
      dsp.llGain.gain.setTargetAtTime(0.5, now, 0.015);
      dsp.rrGain.gain.setTargetAtTime(0.5, now, 0.015);
      dsp.lrGain.gain.setTargetAtTime(0.5, now, 0.015);
      dsp.rlGain.gain.setTargetAtTime(0.5, now, 0.015);
      dsp.surroundDelayGainL.gain.setTargetAtTime(0, now, 0.015);
      dsp.surroundDelayGainR.gain.setTargetAtTime(0, now, 0.015);
    } else {
      const surroundRatio = enabled ? surroundSoundRef.current / 100 : 0;
      const combinedWidth = Math.min(1, surroundRatio * 0.8 + virtRatio * 0.35);
      const sideMix = combinedWidth * 0.28;
      const norm = 1 / (1 + sideMix);
      dsp.llGain.gain.setTargetAtTime((1 + sideMix) * norm, now, 0.015);
      dsp.rrGain.gain.setTargetAtTime((1 + sideMix) * norm, now, 0.015);
      dsp.lrGain.gain.setTargetAtTime(-sideMix * norm, now, 0.015);
      dsp.rlGain.gain.setTargetAtTime(-sideMix * norm, now, 0.015);

      const delayBlend = enabled ? Math.min(0.24, surroundRatio * 0.16 + virtRatio * 0.14) : 0;
      dsp.surroundDelayGainL.gain.setTargetAtTime(delayBlend, now, 0.015);
      dsp.surroundDelayGainR.gain.setTargetAtTime(delayBlend, now, 0.015);
    }

    // Stereo Panner Balance (-1 to +1)
    const pan = enabled ? Math.max(-1, Math.min(1, balanceRef.current / 100)) : 0;
    dsp.panner.pan.setTargetAtTime(pan, now, 0.015);
  }, []);

  const ensureAudioGraph = useCallback(() => {
    const decks = decksRef.current;
    if (!decks || graphBrokenRef.current) return;

    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      if (!AudioCtx) return;

      try {
        const ctx = new AudioCtx();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.78;

        const inputGain = ctx.createGain();
        inputGain.gain.value = 1;

        const preampGain = ctx.createGain();
        const bassBoostFilter = ctx.createBiquadFilter();
        bassBoostFilter.type = 'lowshelf';
        bassBoostFilter.frequency.value = 85;

        const virtualizerShelf = ctx.createBiquadFilter();
        virtualizerShelf.type = 'highshelf';
        virtualizerShelf.frequency.value = 7800;

        const filters = EQ_BANDS.map((band, idx) => {
          const filter = ctx.createBiquadFilter();
          filter.type = band.type;
          filter.frequency.value = band.freq;
          if (band.type === 'peaking') {
            filter.Q.value = 1.1;
          }
          filter.gain.value = eqEnabledRef.current ? (eqGainsRef.current[idx] ?? 0) : 0;
          return filter;
        });

        inputGain.connect(preampGain);
        preampGain.connect(bassBoostFilter);
        bassBoostFilter.connect(filters[0]);
        for (let i = 0; i < filters.length - 1; i++) {
          filters[i].connect(filters[i + 1]);
        }
        filters[filters.length - 1].connect(virtualizerShelf);

        // Channel splitter / merger for Stereo/Mono & Surround spatial widening
        const splitter = ctx.createChannelSplitter(2);
        const merger = ctx.createChannelMerger(2);
        const llGain = ctx.createGain();
        const rrGain = ctx.createGain();
        const lrGain = ctx.createGain();
        const rlGain = ctx.createGain();

        const surroundDelayL = ctx.createDelay(0.05);
        surroundDelayL.delayTime.value = 0.011;
        const surroundDelayR = ctx.createDelay(0.05);
        surroundDelayR.delayTime.value = 0.017;
        const surroundDelayGainL = ctx.createGain();
        const surroundDelayGainR = ctx.createGain();

        const panner = ctx.createStereoPanner();

        virtualizerShelf.connect(splitter);
        splitter.connect(llGain, 0);
        splitter.connect(lrGain, 0);
        splitter.connect(rrGain, 1);
        splitter.connect(rlGain, 1);

        llGain.connect(merger, 0, 0);
        rlGain.connect(merger, 0, 0);
        rrGain.connect(merger, 0, 1);
        lrGain.connect(merger, 0, 1);

        // Subtle Haas surround cross-delay branch
        splitter.connect(surroundDelayL, 1);
        surroundDelayL.connect(surroundDelayGainL);
        surroundDelayGainL.connect(merger, 0, 0);

        splitter.connect(surroundDelayR, 0);
        surroundDelayR.connect(surroundDelayGainR);
        surroundDelayGainR.connect(merger, 0, 1);

        merger.connect(panner);
        panner.connect(analyser);
        analyser.connect(ctx.destination);

        for (const deck of decks) {
          const src = ctx.createMediaElementSource(deck.audio);
          const gainNode = ctx.createGain();
          gainNode.gain.setValueAtTime(
            Math.max(0, Math.min(1, deck.fadeGain * volumeRef.current)),
            ctx.currentTime,
          );
          deck.audio.volume = 1;
          src.connect(gainNode);
          gainNode.connect(inputGain);
          deck.sourceNode = src;
          deck.gainNode = gainNode;
        }

        audioCtxRef.current = ctx;
        eqFiltersRef.current = filters;
        dspNodesRef.current = {
          inputGain,
          preampGain,
          bassBoostFilter,
          virtualizerShelf,
          splitter,
          merger,
          llGain,
          rrGain,
          lrGain,
          rlGain,
          surroundDelayL,
          surroundDelayR,
          surroundDelayGainL,
          surroundDelayGainR,
          panner,
        };
        applyDspSettingsToNodes();
        setAnalyserNode(analyser);
      } catch {
        graphBrokenRef.current = true;
      }
    }

    if (audioCtxRef.current?.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
  }, [applyDspSettingsToNodes]);

  // Hydrate full player state (queue, savedQueues, EQ, DSP, visualizer, crossfade, last track) from IndexedDB
  useEffect(() => {
    let mounted = true;
    getPlayerStateFromDB()
      .then((persisted) => {
        if (!mounted) return;
        setQueueIds(persisted.queueIds);
        const restoredQueues: SavedQueue[] =
          persisted.savedQueues && persisted.savedQueues.length > 0
            ? persisted.savedQueues
            : [
                {
                  id: persisted.activeQueueId || 'default-queue',
                  name: 'Main Queue',
                  trackIds: persisted.queueIds,
                  updatedAt: Date.now(),
                },
              ];
        const restoredActiveId =
          restoredQueues.find((q) => q.id === persisted.activeQueueId)?.id ??
          restoredQueues[0].id;
        setSavedQueues(restoredQueues);
        savedQueuesRef.current = restoredQueues;
        setActiveQueueId(restoredActiveId);
        activeQueueIdRef.current = restoredActiveId;
        setCurrentTrackId(persisted.lastTrackId);
        setVolumeState(persisted.volume);
        volumeRef.current = persisted.volume;
        setShuffle(persisted.shuffle);
        setRepeat(persisted.repeat);
        setVisualizerEnabled(persisted.visualizerEnabled);
        setEqEnabledState(persisted.eqEnabled);
        eqEnabledRef.current = persisted.eqEnabled;
        setEqPresetState(persisted.eqPreset);
        setEqGainsState(persisted.eqGains);
        eqGainsRef.current = persisted.eqGains;
        setBassBoostState(persisted.bassBoost);
        bassBoostRef.current = persisted.bassBoost;
        setSurroundSoundState(persisted.surroundSound);
        surroundSoundRef.current = persisted.surroundSound;
        setPreampModeState(persisted.preampMode);
        setPreampDbState(persisted.preampDb);
        preampDbRef.current = persisted.preampDb;
        setChannelModeState(persisted.channelMode);
        channelModeRef.current = persisted.channelMode;
        setVirtualizerState(persisted.virtualizer);
        virtualizerRef.current = persisted.virtualizer;
        setBalanceState(persisted.balance);
        balanceRef.current = persisted.balance;
        setPlaybackRateState(persisted.playbackRate);
        setPreservesPitchState(persisted.preservesPitch);
        setCrossfadeSecondsState(persisted.crossfadeSeconds);

        applyDspSettingsToNodes();

        const active = getActiveDeck();
        if (active) {
          applyDeckGain(active, active.fadeGain, persisted.volume, true);
          active.audio.playbackRate = persisted.playbackRate;
          const aud = active.audio as HTMLAudioElement & {
            preservesPitch?: boolean;
            webkitPreservesPitch?: boolean;
          };
          aud.preservesPitch = persisted.preservesPitch;
          aud.webkitPreservesPitch = persisted.preservesPitch;
        }
        setStateHydrated(true);
      })
      .catch(() => {
        if (mounted) setStateHydrated(true);
      });
    return () => {
      mounted = false;
    };
  }, [applyDeckGain, applyDspSettingsToNodes, getActiveDeck]);

  // Keep active queue entry synchronized with current queueIds
  useEffect(() => {
    if (!stateHydrated) return;
    setSavedQueues((prev) => {
      const targetId = activeQueueIdRef.current;
      const idx = prev.findIndex((q) => q.id === targetId);
      if (idx === -1) {
        return evictQueuesToCap(
          [
            {
              id: targetId,
              name: 'Main Queue',
              trackIds: queueIds,
              updatedAt: Date.now(),
            },
            ...prev,
          ],
          targetId,
        );
      }
      const existing = prev[idx];
      if (
        existing.trackIds.length === queueIds.length &&
        existing.trackIds.every((id, i) => id === queueIds[i])
      ) {
        return prev;
      }
      return prev.map((q) =>
        q.id === targetId ? {...q, trackIds: queueIds, updatedAt: Date.now()} : q,
      );
    });
  }, [stateHydrated, queueIds, activeQueueId]);

  // Persist playback preferences & queue to IndexedDB once hydrated
  useEffect(() => {
    if (!stateHydrated) return;
    void savePlayerStateToDB({
      lastTrackId: currentTrackId,
      queueIds,
      savedQueues,
      activeQueueId,
      volume,
      shuffle,
      repeat,
      visualizerEnabled,
      eqEnabled,
      eqPreset,
      eqGains,
      bassBoost,
      surroundSound,
      preampMode,
      preampDb,
      channelMode,
      virtualizer,
      balance,
      playbackRate,
      preservesPitch,
      crossfadeSeconds,
    });
  }, [
    stateHydrated,
    currentTrackId,
    queueIds,
    savedQueues,
    activeQueueId,
    volume,
    shuffle,
    repeat,
    visualizerEnabled,
    eqEnabled,
    eqPreset,
    eqGains,
    bassBoost,
    surroundSound,
    preampMode,
    preampDb,
    channelMode,
    virtualizer,
    balance,
    playbackRate,
    preservesPitch,
    crossfadeSeconds,
  ]);

  // Auto-cue last played or first library track on startup, and clear invalid IDs
  useEffect(() => {
    if (!stateHydrated) return;

    if (tracks.length === 0) {
      if (currentTrackId) {
        flushListenTime();
        stopCrossfade(true);
        const active = getActiveDeck();
        if (active) {
          releaseDeckMedia(active);
        }
        setIsPlaying(false);
        setCurrentTrackId(null);
        setCurrentTime(0);
        setDuration(0);
      }
      return;
    }

    const validIds = new Set(tracks.map((t) => t.id));
    if (queueIds.some((id) => !validIds.has(id))) {
      setQueueIds((prev) => prev.filter((id) => validIds.has(id)));
    }

    if (!currentTrackId || !validIds.has(currentTrackId)) {
      flushListenTime();
      stopCrossfade(true);
      const active = getActiveDeck();
      if (active) {
        releaseDeckMedia(active);
      }
      setIsPlaying(false);
      setCurrentTime(0);

      const lastPlayed = [...tracks]
        .filter((t) => t.lastPlayedAt !== null)
        .sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0))[0];
      const fallbackTrack = lastPlayed ?? tracks[0];
      setCurrentTrackId(fallbackTrack.id);
      setDuration(fallbackTrack.duration || 0);
      if (queueIds.length === 0) {
        setQueueIds(tracks.map((t) => t.id));
      }
    } else if (!isPlaying && duration === 0) {
      const cued = tracks.find((t) => t.id === currentTrackId);
      if (cued && cued.duration > 0) {
        setDuration(cued.duration);
      }
    }
  }, [
    stateHydrated,
    tracks,
    currentTrackId,
    queueIds,
    isPlaying,
    duration,
    flushListenTime,
    stopCrossfade,
    getActiveDeck,
    releaseDeckMedia,
  ]);

  const beginCrossfadeRamp = useCallback(
    (outgoingDeck: DeckState, incomingDeck: DeckState, durationMs: number) => {
      if (crossfadeTimerRef.current !== null) {
        window.clearInterval(crossfadeTimerRef.current);
        crossfadeTimerRef.current = null;
      }

      const safeDurationMs = Math.max(350, durationMs);
      const startedAt = performance.now();
      crossfadeStateRef.current = {
        outgoingIndex: outgoingDeck.index,
        incomingIndex: incomingDeck.index,
        startedAt,
        durationMs: safeDurationMs,
      };
      setIsCrossfading(true);

      const step = () => {
        const state = crossfadeStateRef.current;
        const decks = decksRef.current;
        if (!state || !decks) {
          if (crossfadeTimerRef.current !== null) {
            window.clearInterval(crossfadeTimerRef.current);
            crossfadeTimerRef.current = null;
          }
          return;
        }

        const elapsed = performance.now() - state.startedAt;
        const p = Math.min(1, Math.max(0, elapsed / state.durationMs));
        // Equal-power cosine/sine blend prevents mid-transition loudness dips
        const outGain = Math.cos(p * (Math.PI / 2));
        const inGain = Math.sin(p * (Math.PI / 2));

        const outDeck = decks[state.outgoingIndex];
        const inDeck = decks[state.incomingIndex];
        applyDeckGain(outDeck, outGain, volumeRef.current, false);
        applyDeckGain(inDeck, inGain, volumeRef.current, false);

        if (p >= 1) {
          stopCrossfade(true);
        }
      };

      step();
      crossfadeTimerRef.current = window.setInterval(step, 40);
    },
    [applyDeckGain, stopCrossfade],
  );

  const loadAndPlayTrack = useCallback(
    async (
      trackId: string,
      shouldPlay: boolean,
      options?: {crossfadeDuration?: number; recordOutgoingPlay?: boolean},
    ) => {
      const decks = decksRef.current;
      if (!decks) return;

      const reqId = ++loadRequestIdRef.current;
      const currentDeck = decks[activeDeckIndexRef.current];
      const requestedFade = options?.crossfadeDuration ?? 0;

      const canCrossfade =
        shouldPlay &&
        requestedFade > 0 &&
        Boolean(currentDeck.audio.src) &&
        !currentDeck.audio.paused &&
        !currentDeck.audio.ended &&
        Boolean(currentDeck.trackId);

      if (!canCrossfade) {
        stopCrossfade(true);
      } else if (crossfadeStateRef.current) {
        // Finish/cut any previous third-wheel outgoing deck before starting a fresh crossfade
        const oldOutgoing = decks[crossfadeStateRef.current.outgoingIndex];
        if (oldOutgoing && oldOutgoing.index !== currentDeck.index) {
          releaseDeckMedia(oldOutgoing);
        }
        if (crossfadeTimerRef.current !== null) {
          window.clearInterval(crossfadeTimerRef.current);
          crossfadeTimerRef.current = null;
        }
        crossfadeStateRef.current = null;
        setIsCrossfading(false);
        applyDeckGain(currentDeck, 1, volumeRef.current, true);
      }

      if (
        options?.recordOutgoingPlay &&
        activeListeningTrackIdRef.current &&
        sessionPlaySecondsRef.current >= PLAY_COUNT_MIN_ACTIVE_SECONDS &&
        !sessionPlayRecordedRef.current
      ) {
        sessionPlayRecordedRef.current = true;
        onRecordPlayStartRef.current(activeListeningTrackIdRef.current);
      }
      flushListenTime();

      setPlaybackError(null);
      setAbLoop({start: null, end: null, active: false});
      autoCrossfadedKeyRef.current = null;

      const meta = tracksRef.current.find((t) => t.id === trackId);
      setIsLoadingTrack(true);

      try {
        const rawBlob = await getTrackBlob(trackId);
        if (reqId !== loadRequestIdRef.current) {
          return;
        }
        if (!rawBlob) {
          setIsLoadingTrack(false);
          if (!canCrossfade) {
            setIsPlaying(false);
          }
          return;
        }

        let playableBlob = rawBlob;
        if (!rawBlob.type || rawBlob.type === 'application/octet-stream') {
          const inferred = meta ? inferMimeFromFormat(meta.format, meta.fileName) : null;
          if (inferred) {
            playableBlob = new Blob([rawBlob], {type: inferred});
          }
        }

        const targetIndex: 0 | 1 = canCrossfade
          ? activeDeckIndexRef.current === 0
            ? 1
            : 0
          : activeDeckIndexRef.current;
        const targetDeck = decks[targetIndex];
        const outgoingDeck = canCrossfade ? currentDeck : null;

        if (targetDeck.objectUrl) {
          URL.revokeObjectURL(targetDeck.objectUrl);
          targetDeck.objectUrl = null;
        }
        targetDeck.audio.pause();

        const url = URL.createObjectURL(playableBlob);
        targetDeck.objectUrl = url;
        targetDeck.trackId = trackId;
        targetDeck.audio.src = url;
        targetDeck.audio.playbackRate = playbackRateRef.current;
        const aud = targetDeck.audio as HTMLAudioElement & {
          preservesPitch?: boolean;
          webkitPreservesPitch?: boolean;
        };
        aud.preservesPitch = preservesPitchRef.current;
        aud.webkitPreservesPitch = preservesPitchRef.current;
        targetDeck.audio.load();

        if (canCrossfade) {
          // Ensure AudioContext/GainNodes exist BEFORE starting dual playback
          ensureAudioGraph();
          applyDeckGain(targetDeck, 0, volumeRef.current, true);
        } else {
          applyDeckGain(targetDeck, 1, volumeRef.current, true);
        }

        activeDeckIndexRef.current = targetIndex;
        activeListeningTrackIdRef.current = trackId;
        sessionPlaySecondsRef.current = 0;
        sessionPlayRecordedRef.current = false;
        trackRepeatIterationRef.current = 1;
        setTrackRepeatIteration(1);

        setCurrentTrackId(trackId);
        setCurrentTime(0);
        setDuration(meta && meta.duration > 0 ? meta.duration : 0);

        if (shouldPlay) {
          ensureAudioGraph();
          try {
            await targetDeck.audio.play();
            if (reqId !== loadRequestIdRef.current) return;
            setIsPlaying(true);

            if (canCrossfade && outgoingDeck) {
              const outRate = outgoingDeck.audio.playbackRate || 1;
              const outRemaining =
                Number.isFinite(outgoingDeck.audio.duration) && outgoingDeck.audio.duration > 0
                  ? Math.max(0.4, (outgoingDeck.audio.duration - outgoingDeck.audio.currentTime) / outRate)
                  : requestedFade;
              const fadeDurationMs = Math.max(
                400,
                Math.min(requestedFade, outRemaining) * 1000,
              );
              beginCrossfadeRamp(outgoingDeck, targetDeck, fadeDurationMs);
            } else {
              applyDeckGain(targetDeck, 1, volumeRef.current, true);
            }
          } catch (playErr) {
            if (reqId !== loadRequestIdRef.current) return;
            const errName = playErr instanceof Error ? playErr.name : '';

            // Fallback: if browser blocks simultaneous dual-element playback, stop outgoing and play solo at full volume
            if (canCrossfade && outgoingDeck && errName !== 'AbortError') {
              releaseDeckMedia(outgoingDeck);
              applyDeckGain(targetDeck, 1, volumeRef.current, true);
              try {
                await targetDeck.audio.play();
                if (reqId !== loadRequestIdRef.current) return;
                setIsPlaying(true);
                return;
              } catch (soloErr) {
                const soloErrName = soloErr instanceof Error ? soloErr.name : '';
                if (soloErrName !== 'AbortError') {
                  reportDecodeError(trackId);
                } else {
                  setIsPlaying(false);
                }
                return;
              }
            }

            setIsPlaying(false);
            if (errName !== 'AbortError') {
              reportDecodeError(trackId);
            }
          }
        } else {
          setIsPlaying(false);
        }
      } catch (err) {
        if (reqId !== loadRequestIdRef.current) return;
        setIsPlaying(false);
        const errName = err instanceof Error ? err.name : '';
        if (errName !== 'AbortError') {
          reportDecodeError(trackId);
        }
      } finally {
        if (reqId === loadRequestIdRef.current) {
          setIsLoadingTrack(false);
        }
      }
    },
    [
      applyDeckGain,
      beginCrossfadeRamp,
      ensureAudioGraph,
      flushListenTime,
      releaseDeckMedia,
      reportDecodeError,
      stopCrossfade,
    ],
  );

  const playTrack = useCallback(
    async (trackId: string, customQueueIds?: string[], queueContext?: QueuePlayContext) => {
      if (customQueueIds && customQueueIds.length > 0) {
        const nextQueueIds = [...customQueueIds];
        setQueueIds(nextQueueIds);

        if (queueContext) {
          const cleanName = queueContext.name.trim().slice(0, 60) || 'Playlist Queue';
          const cleanKey = queueContext.contextKey.trim();
          const now = Date.now();
          const existingMatch = savedQueuesRef.current.find((q) => q.contextKey === cleanKey);

          if (existingMatch) {
            activeQueueIdRef.current = existingMatch.id;
            setActiveQueueId(existingMatch.id);
            setSavedQueues((prev) =>
              prev.map((q) =>
                q.id === existingMatch.id
                  ? {...q, name: cleanName, trackIds: nextQueueIds, updatedAt: now}
                  : q,
              ),
            );
          } else {
            const newId =
              typeof crypto !== 'undefined' && crypto.randomUUID
                ? `queue-${crypto.randomUUID()}`
                : `queue-${now}-${Math.random().toString(36).slice(2, 7)}`;
            const newQueue: SavedQueue = {
              id: newId,
              name: cleanName,
              contextKey: cleanKey,
              trackIds: nextQueueIds,
              updatedAt: now,
            };
            activeQueueIdRef.current = newId;
            setActiveQueueId(newId);
            setSavedQueues((prev) => evictQueuesToCap([...prev, newQueue], newId));
          }
        }
      } else if (queueIdsRef.current.length === 0 || !queueIdsRef.current.includes(trackId)) {
        setQueueIds(tracksRef.current.map((t) => t.id));
      }

      const active = getActiveDeck();
      if (currentTrackIdRef.current === trackId && active?.audio.src) {
        ensureAudioGraph();
        if (active.audio.paused) {
          applyDeckGain(active, 1, volumeRef.current, true);
          try {
            await active.audio.play();
            setIsPlaying(true);
          } catch {
            setIsPlaying(false);
          }
        }
        return;
      }

      await loadAndPlayTrack(trackId, true, {crossfadeDuration: 0});
    },
    [applyDeckGain, ensureAudioGraph, getActiveDeck, loadAndPlayTrack],
  );

  const togglePlayPause = useCallback(async () => {
    const active = getActiveDeck();
    if (!active) return;

    if (!currentTrackIdRef.current) {
      const first = tracksRef.current[0];
      if (first) {
        await playTrack(first.id);
      }
      return;
    }

    if (!active.audio.src) {
      await loadAndPlayTrack(currentTrackIdRef.current, true);
      return;
    }

    if (active.audio.paused) {
      ensureAudioGraph();
      applyDeckGain(active, 1, volumeRef.current, true);
      try {
        await active.audio.play();
        setPlaybackError(null);
        setIsPlaying(true);
      } catch (err) {
        setIsPlaying(false);
        const errName = err instanceof Error ? err.name : '';
        if (errName !== 'AbortError' && currentTrackIdRef.current) {
          reportDecodeError(currentTrackIdRef.current);
        }
      }
    } else {
      stopCrossfade(true);
      active.audio.pause();
      setIsPlaying(false);
      flushListenTime();
    }
  }, [
    applyDeckGain,
    ensureAudioGraph,
    flushListenTime,
    getActiveDeck,
    loadAndPlayTrack,
    playTrack,
    reportDecodeError,
    stopCrossfade,
  ]);

  const getEffectiveQueue = useCallback(() => {
    const existingIds = new Set(tracksRef.current.map((t) => t.id));
    const filtered = queueIdsRef.current.filter((id) => existingIds.has(id));
    return filtered.length > 0 ? filtered : tracksRef.current.map((t) => t.id);
  }, []);

  const resolveNextTrackId = useCallback(
    (autoAdvance: boolean): string | null => {
      const queue = getEffectiveQueue();
      if (queue.length === 0) return null;

      const currentIdx = currentTrackIdRef.current
        ? queue.indexOf(currentTrackIdRef.current)
        : -1;

      if (shuffleRef.current && queue.length > 1) {
        const candidates = queue.filter((id) => id !== currentTrackIdRef.current);
        return candidates[Math.floor(Math.random() * candidates.length)];
      }

      const nextIdx = currentIdx + 1;
      if (nextIdx < queue.length) {
        return queue[nextIdx];
      }
      if (repeatRef.current === 'all' || !autoAdvance) {
        return queue[0];
      }
      return null;
    },
    [getEffectiveQueue],
  );

  const playNext = useCallback(
    async (autoAdvance = false, overrideCrossfadeSeconds?: number) => {
      const queue = getEffectiveQueue();
      if (queue.length === 0) return;

      const active = getActiveDeck();
      if (autoAdvance && repeatRef.current === 'one' && currentTrackIdRef.current) {
        stopCrossfade(true);
        if (active) {
          active.audio.currentTime = 0;
          sessionPlaySecondsRef.current = 0;
          sessionPlayRecordedRef.current = false;
          applyDeckGain(active, 1, volumeRef.current, true);
          try {
            await active.audio.play();
            setIsPlaying(true);
          } catch {
            setIsPlaying(false);
          }
        }
        return;
      }

      const nextId = resolveNextTrackId(autoAdvance);
      if (!nextId) {
        stopCrossfade(true);
        setIsPlaying(false);
        flushListenTime();
        return;
      }

      // Crossfade triggers only when natural end-of-track auto-advance passes an explicit fade duration
      const fadeSeconds =
        autoAdvance && overrideCrossfadeSeconds !== undefined ? overrideCrossfadeSeconds : 0;

      if (
        autoAdvance &&
        fadeSeconds > 0 &&
        stopAfterTrackIdRef.current &&
        currentTrackIdRef.current === stopAfterTrackIdRef.current
      ) {
        stopCrossfade(true);
        setIsPlaying(false);
        flushListenTime();
        onStopAfterTrackTriggeredRef.current?.(currentTrackIdRef.current);
        return;
      }

      if (autoAdvance && fadeSeconds > 0 && onNaturalSongFinishRef.current?.()) {
        stopCrossfade(true);
        setIsPlaying(false);
        flushListenTime();
        return;
      }

      await loadAndPlayTrack(nextId, true, {
        crossfadeDuration: fadeSeconds,
        recordOutgoingPlay: autoAdvance,
      });
    },
    [
      applyDeckGain,
      flushListenTime,
      getActiveDeck,
      getEffectiveQueue,
      loadAndPlayTrack,
      resolveNextTrackId,
      stopCrossfade,
    ],
  );

  const playPrevious = useCallback(async () => {
    const active = getActiveDeck();
    if (active && active.audio.currentTime > 3) {
      active.audio.currentTime = 0;
      setCurrentTime(0);
      autoCrossfadedKeyRef.current = null;
      return;
    }

    const queue = getEffectiveQueue();
    if (queue.length === 0) return;

    const currentIdx = currentTrackIdRef.current
      ? queue.indexOf(currentTrackIdRef.current)
      : 0;
    const prevIdx = currentIdx <= 0 ? queue.length - 1 : currentIdx - 1;

    await loadAndPlayTrack(queue[prevIdx], true, {crossfadeDuration: 0});
  }, [getActiveDeck, getEffectiveQueue, loadAndPlayTrack]);

  const seekTo = useCallback(
    (seconds: number) => {
      const active = getActiveDeck();
      if (!active) return;
      const maxDur =
        Number.isFinite(active.audio.duration) && active.audio.duration > 0
          ? active.audio.duration
          : seconds;
      const clamped = Math.max(0, Math.min(seconds, maxDur));
      active.audio.currentTime = clamped;
      setCurrentTime(clamped);
      autoCrossfadedKeyRef.current = null;
    },
    [getActiveDeck],
  );

  const setVolume = useCallback(
    (val: number) => {
      const clamped = Math.max(0, Math.min(1, val));
      volumeRef.current = clamped;
      setVolumeState(clamped);
      const decks = decksRef.current;
      if (!decks) return;

      for (const deck of decks) {
        if (deck.index === activeDeckIndexRef.current || crossfadeStateRef.current) {
          applyDeckGain(deck, deck.fadeGain, clamped, true);
        }
      }
    },
    [applyDeckGain],
  );

  const setCrossfadeSeconds = useCallback((seconds: number) => {
    const clamped = Math.max(0, Math.min(12, Math.round(seconds)));
    crossfadeSecondsRef.current = clamped;
    setCrossfadeSecondsState(clamped);
  }, []);

  const queueTrackNext = useCallback((trackId: string) => {
    setQueueIds((prev) => {
      const base =
        prev.length > 0
          ? prev.filter((id) => id !== trackId)
          : tracksRef.current.map((t) => t.id).filter((id) => id !== trackId);
      const currIdx = currentTrackIdRef.current ? base.indexOf(currentTrackIdRef.current) : -1;
      const insertAt = currIdx >= 0 ? currIdx + 1 : 0;
      const next = [...base];
      next.splice(insertAt, 0, trackId);
      return next;
    });
  }, []);

  const queueTracksNext = useCallback((trackIds: string[]) => {
    if (trackIds.length === 0) return;
    const incomingSet = new Set(trackIds);
    setQueueIds((prev) => {
      const currId = currentTrackIdRef.current;
      const base =
        prev.length > 0
          ? prev.filter((id) => id === currId || !incomingSet.has(id))
          : tracksRef.current
              .map((t) => t.id)
              .filter((id) => id === currId || !incomingSet.has(id));
      const currIdx = currId ? base.indexOf(currId) : -1;
      const insertAt = currIdx >= 0 ? currIdx + 1 : 0;
      const toInsert = trackIds.filter((id) => id !== currId || currIdx < 0);
      if (toInsert.length === 0) return base;
      const next = [...base];
      next.splice(insertAt, 0, ...toInsert);
      return next;
    });
  }, []);

  const queueTrackToEnd = useCallback((trackId: string) => {
    setQueueIds((prev) => {
      const base =
        prev.length > 0 ? [...prev] : tracksRef.current.map((t) => t.id);
      const currId = currentTrackIdRef.current;
      if (trackId === currId) {
        if (!base.includes(trackId)) {
          return [...base, trackId];
        }
        return base;
      }
      const filtered = base.filter((id) => id !== trackId);
      return [...filtered, trackId];
    });
  }, []);

  const removeFromQueue = useCallback(
    (trackId: string) => {
      const currentList = queueIdsRef.current;
      const removedIdx = currentList.indexOf(trackId);
      const nextList = currentList.filter((id) => id !== trackId);
      setQueueIds(nextList);

      if (trackId === currentTrackIdRef.current) {
        if (nextList.length > 0) {
          const fallbackIdx =
            removedIdx >= 0 ? Math.min(removedIdx, nextList.length - 1) : 0;
          const nextTrackId = nextList[fallbackIdx];
          void loadAndPlayTrack(nextTrackId, isPlayingRef.current, {crossfadeDuration: 0});
        } else {
          stopCrossfade(true);
          const active = getActiveDeck();
          if (active) {
            active.audio.pause();
          }
          setIsPlaying(false);
          flushListenTime();
        }
      }
    },
    [flushListenTime, getActiveDeck, loadAndPlayTrack, stopCrossfade],
  );

  const moveQueueItem = useCallback((fromIndex: number, toIndex: number) => {
    setQueueIds((prev) => {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.length ||
        toIndex >= prev.length ||
        fromIndex === toIndex
      ) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }, []);

  const clearUpcomingQueue = useCallback(() => {
    setQueueIds((prev) => {
      const currId = currentTrackIdRef.current;
      return currId && prev.includes(currId) ? [currId] : [];
    });
  }, []);

  const createSavedQueue = useCallback(
    (name?: string, trackIdsOverride?: string[]) => {
      const nextIndex = Math.min(MAX_SAVED_QUEUES, savedQueuesRef.current.length + 1);
      const cleanName = (name ?? '').trim() || `Queue ${nextIndex}`;
      const existingValid = new Set(tracksRef.current.map((t) => t.id));
      const baseIds = trackIdsOverride
        ? trackIdsOverride.filter((id) => existingValid.has(id))
        : queueIdsRef.current.length > 0
          ? [...queueIdsRef.current]
          : tracksRef.current.map((t) => t.id);
      const id =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? `queue-${crypto.randomUUID()}`
          : `queue-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const newQueue: SavedQueue = {
        id,
        name: cleanName,
        trackIds: baseIds,
        updatedAt: Date.now(),
      };
      activeQueueIdRef.current = id;
      setActiveQueueId(id);
      setQueueIds(baseIds);
      setSavedQueues((prev) => evictQueuesToCap([...prev, newQueue], id));
      return newQueue;
    },
    [],
  );

  const selectSavedQueue = useCallback(
    (queueId: string) => {
      const target = savedQueuesRef.current.find((q) => q.id === queueId);
      if (!target) return;
      const existingIds = new Set(tracksRef.current.map((t) => t.id));
      const validTrackIds = target.trackIds.filter((id) => existingIds.has(id));
      activeQueueIdRef.current = target.id;
      setActiveQueueId(target.id);
      setQueueIds(validTrackIds);
      setSavedQueues((prev) =>
        prev.map((q) => (q.id === target.id ? {...q, updatedAt: Date.now()} : q)),
      );
      if (
        validTrackIds.length > 0 &&
        (!currentTrackIdRef.current || !validTrackIds.includes(currentTrackIdRef.current))
      ) {
        void loadAndPlayTrack(validTrackIds[0], isPlayingRef.current, {crossfadeDuration: 0});
      }
    },
    [loadAndPlayTrack],
  );

  const renameSavedQueue = useCallback((queueId: string, name: string) => {
    const clean = name.trim().slice(0, 60);
    if (!clean) return;
    setSavedQueues((prev) =>
      prev.map((q) => (q.id === queueId ? {...q, name: clean, updatedAt: Date.now()} : q)),
    );
  }, []);

  const togglePinSavedQueue = useCallback((queueId: string) => {
    setSavedQueues((prev) =>
      prev.map((q) => (q.id === queueId ? {...q, pinned: !q.pinned} : q)),
    );
  }, []);

  const deleteSavedQueue = useCallback(
    (queueId: string) => {
      const currentList = savedQueuesRef.current;
      const remaining = currentList.filter((q) => q.id !== queueId);
      if (remaining.length === 0) {
        const fallback: SavedQueue = {
          id: 'default-queue',
          name: 'Main Queue',
          trackIds: [],
          updatedAt: Date.now(),
        };
        setSavedQueues([fallback]);
        activeQueueIdRef.current = fallback.id;
        setActiveQueueId(fallback.id);
        setQueueIds([]);
        return;
      }
      setSavedQueues(remaining);
      if (activeQueueIdRef.current === queueId) {
        const nextActive = remaining[0];
        activeQueueIdRef.current = nextActive.id;
        setActiveQueueId(nextActive.id);
        setQueueIds(nextActive.trackIds);
      }
    },
    [],
  );

  const removeAllOtherQueues = useCallback(() => {
    const activeId = activeQueueIdRef.current;
    setSavedQueues((prev) => {
      const active = prev.find((q) => q.id === activeId) ?? prev[0];
      return active ? [active] : [];
    });
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeat((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  }, []);

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => !prev);
  }, []);

  const toggleVisualizer = useCallback(() => {
    setVisualizerEnabled((prev) => !prev);
  }, []);

  const toggleEqEnabled = useCallback(() => {
    setEqEnabledState((prev) => {
      const next = !prev;
      eqEnabledRef.current = next;
      applyDspSettingsToNodes();
      return next;
    });
  }, [applyDspSettingsToNodes]);

  const setEqPreset = useCallback(
    (presetId: Exclude<EqPresetId, 'custom'>) => {
      const preset = EQ_PRESETS.find((p) => p.id === presetId);
      const nextGains = preset ? [...preset.gains] : [...DEFAULT_EQ_GAINS];
      setEqPresetState(presetId);
      setEqGainsState(nextGains);
      eqGainsRef.current = nextGains;
      applyDspSettingsToNodes();
    },
    [applyDspSettingsToNodes],
  );

  const setEqBandGain = useCallback(
    (bandIndex: number, db: number) => {
      const clamped = Math.max(-12, Math.min(12, db));
      setEqPresetState('custom');
      setEqGainsState((prev) => {
        const next = [...prev];
        next[bandIndex] = clamped;
        eqGainsRef.current = next;
        applyDspSettingsToNodes();
        return next;
      });
    },
    [applyDspSettingsToNodes],
  );

  const setBassBoost = useCallback(
    (pct: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(pct)));
      bassBoostRef.current = clamped;
      setBassBoostState(clamped);
      applyDspSettingsToNodes();
    },
    [applyDspSettingsToNodes],
  );

  const setSurroundSound = useCallback(
    (pct: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(pct)));
      surroundSoundRef.current = clamped;
      setSurroundSoundState(clamped);
      applyDspSettingsToNodes();
    },
    [applyDspSettingsToNodes],
  );

  const setPreampMode = useCallback(
    (mode: PreampMode) => {
      const db =
        mode === 'headroom'
          ? -6
          : mode === 'boost'
            ? 2
            : mode === 'off'
              ? 0
              : preampDbRef.current;
      setPreampModeState(mode);
      setPreampDbState(db);
      preampDbRef.current = db;
      applyDspSettingsToNodes();
    },
    [applyDspSettingsToNodes],
  );

  const setPreampDb = useCallback(
    (db: number) => {
      const clamped = Math.max(-12, Math.min(6, Math.round(db * 10) / 10));
      const matchedMode =
        Math.abs(clamped - -6) < 0.05
          ? 'headroom'
          : Math.abs(clamped) < 0.05
            ? 'off'
            : Math.abs(clamped - 2) < 0.05
              ? 'boost'
              : 'custom';
      setPreampModeState(matchedMode);
      setPreampDbState(clamped);
      preampDbRef.current = clamped;
      applyDspSettingsToNodes();
    },
    [applyDspSettingsToNodes],
  );

  const setChannelMode = useCallback(
    (mode: 'stereo' | 'mono') => {
      channelModeRef.current = mode;
      setChannelModeState(mode);
      applyDspSettingsToNodes();
    },
    [applyDspSettingsToNodes],
  );

  const setVirtualizer = useCallback(
    (pct: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(pct)));
      virtualizerRef.current = clamped;
      setVirtualizerState(clamped);
      applyDspSettingsToNodes();
    },
    [applyDspSettingsToNodes],
  );

  const setBalance = useCallback(
    (val: number) => {
      const clamped = Math.max(-100, Math.min(100, Math.round(val)));
      balanceRef.current = clamped;
      setBalanceState(clamped);
      applyDspSettingsToNodes();
    },
    [applyDspSettingsToNodes],
  );

  const pausePlayback = useCallback(() => {
    const active = getActiveDeck();
    stopCrossfade(true);
    if (active && !active.audio.paused) {
      active.audio.pause();
    }
    setIsPlaying(false);
    flushListenTime();
  }, [flushListenTime, getActiveDeck, stopCrossfade]);

  const setPlaybackRate = useCallback(
    (rate: number) => {
      const clamped = Math.max(0.5, Math.min(2, Math.round(rate * 100) / 100));
      setPlaybackRateState(clamped);
      const active = getActiveDeck();
      if (active) {
        active.audio.playbackRate = clamped;
      }
    },
    [getActiveDeck],
  );

  const togglePreservesPitch = useCallback(() => {
    setPreservesPitchState((prev) => {
      const next = !prev;
      const active = getActiveDeck();
      if (active) {
        const aud = active.audio as HTMLAudioElement & {
          preservesPitch?: boolean;
          webkitPreservesPitch?: boolean;
        };
        aud.preservesPitch = next;
        aud.webkitPreservesPitch = next;
      }
      return next;
    });
  }, [getActiveDeck]);

  const setLoopStart = useCallback(() => {
    const time = getActiveDeck()?.audio.currentTime ?? currentTime;
    setAbLoop((prev) => {
      const validEnd = prev.end !== null && prev.end > time + 0.4 ? prev.end : null;
      return {
        start: time,
        end: validEnd,
        active: validEnd !== null,
      };
    });
  }, [currentTime, getActiveDeck]);

  const setLoopEnd = useCallback(() => {
    const time = getActiveDeck()?.audio.currentTime ?? currentTime;
    setAbLoop((prev) => {
      const start = prev.start ?? 0;
      if (time <= start + 0.4) {
        return prev;
      }
      return {
        start,
        end: time,
        active: true,
      };
    });
  }, [currentTime, getActiveDeck]);

  const clearABLoop = useCallback(() => {
    setAbLoop({start: null, end: null, active: false});
  }, []);

  // Initialize dual <audio> decks & wire listeners
  useEffect(() => {
    const createDeck = (index: 0 | 1): DeckState => {
      const audio = new Audio();
      audio.preload = 'metadata';
      audio.volume = volumeRef.current;
      return {
        index,
        audio,
        objectUrl: null,
        sourceNode: null,
        gainNode: null,
        fadeGain: 1,
        trackId: null,
      };
    };

    const deck0 = createDeck(0);
    const deck1 = createDeck(1);
    const decks: [DeckState, DeckState] = [deck0, deck1];
    decksRef.current = decks;

    const cleanups: Array<() => void> = [];

    for (const deck of decks) {
      const {audio, index} = deck;

      const onTimeUpdate = () => {
        if (index !== activeDeckIndexRef.current) return;

        const t = audio.currentTime || 0;
        const loop = abLoopRef.current;
        if (loop.active && loop.start !== null && loop.end !== null && t >= loop.end) {
          audio.currentTime = loop.start;
          setCurrentTime(loop.start);
          return;
        }
        setCurrentTime(t);

        // Trigger smooth crossfade automatically before current track ends (disabled during multi-repeat or sleep end)
        const currentMeta = deck.trackId
          ? tracksRef.current.find((item) => item.id === deck.trackId)
          : undefined;
        const targetRepeats = Math.max(1, currentMeta?.repeatCount ?? 1);
        const needsMoreSelfRepeats = trackRepeatIterationRef.current < targetRepeats;
        const isStopAfterTarget = Boolean(
          stopAfterTrackIdRef.current && deck.trackId === stopAfterTrackIdRef.current,
        );

        const cfSec = crossfadeSecondsRef.current;
        if (
          cfSec > 0 &&
          !crossfadeStateRef.current &&
          !loop.active &&
          repeatRef.current !== 'one' &&
          !needsMoreSelfRepeats &&
          !isStopAfterTarget &&
          !sleepAtEndOfTrackRef.current &&
          !sleepStopAfterCurrentTrackRef.current &&
          !audio.paused &&
          !audio.ended &&
          Number.isFinite(audio.duration) &&
          audio.duration > 2.5
        ) {
          const rate = audio.playbackRate || 1;
          const totalReal = audio.duration / rate;
          const remainingReal = (audio.duration - t) / rate;
          const effectiveFade = Math.min(cfSec, Math.max(0.5, totalReal * 0.4));
          const key = `${index}:${deck.trackId ?? ''}`;

          if (remainingReal > effectiveFade + 0.5 && autoCrossfadedKeyRef.current === key) {
            autoCrossfadedKeyRef.current = null;
          } else if (
            t > 0.8 &&
            remainingReal <= effectiveFade &&
            remainingReal > 0.15 &&
            autoCrossfadedKeyRef.current !== key
          ) {
            const upcomingId = resolveNextTrackId(true);
            if (upcomingId) {
              autoCrossfadedKeyRef.current = key;
              void playNext(true, effectiveFade);
            }
          }
        }
      };

      const onLoadedMetadata = () => {
        if (index !== activeDeckIndexRef.current) return;
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setDuration(audio.duration);
          const tid = deck.trackId;
          if (tid) {
            const meta = tracksRef.current.find((t) => t.id === tid);
            if (meta && meta.duration <= 0) {
              onUpdateTrackDurationRef.current?.(tid, audio.duration);
            }
          }
        }
      };

      const onEnded = () => {
        if (index !== activeDeckIndexRef.current) {
          // Outgoing crossfade deck finished naturally — clean up silently
          releaseDeckMedia(deck);
          return;
        }
        const tid = activeListeningTrackIdRef.current;
        if (
          tid &&
          sessionPlaySecondsRef.current >= PLAY_COUNT_MIN_ACTIVE_SECONDS &&
          !sessionPlayRecordedRef.current
        ) {
          sessionPlayRecordedRef.current = true;
          onRecordPlayStartRef.current(tid);
        }
        flushListenTime();

        if (sleepAtEndOfTrackRef.current) {
          setIsPlaying(false);
          onSleepEndOfTrackTriggeredRef.current?.();
          return;
        }
        if (onNaturalSongFinishRef.current?.()) {
          setIsPlaying(false);
          return;
        }

        const currentMeta = deck.trackId
          ? tracksRef.current.find((item) => item.id === deck.trackId)
          : undefined;
        const targetRepeats = Math.max(1, currentMeta?.repeatCount ?? 1);
        const needsMoreSelfRepeats =
          repeatRef.current !== 'one' && trackRepeatIterationRef.current < targetRepeats;

        if (
          stopAfterTrackIdRef.current &&
          deck.trackId === stopAfterTrackIdRef.current &&
          !needsMoreSelfRepeats
        ) {
          setIsPlaying(false);
          onStopAfterTrackTriggeredRef.current?.(deck.trackId);
          return;
        }

        if (needsMoreSelfRepeats) {
          const nextIter = trackRepeatIterationRef.current + 1;
          trackRepeatIterationRef.current = nextIter;
          setTrackRepeatIteration(nextIter);
          stopCrossfade(true);
          audio.currentTime = 0;
          sessionPlaySecondsRef.current = 0;
          sessionPlayRecordedRef.current = false;
          autoCrossfadedKeyRef.current = null;
          applyDeckGain(deck, 1, volumeRef.current, true);
          audio.play().then(
            () => setIsPlaying(true),
            () => setIsPlaying(false),
          );
          return;
        }

        void playNext(true, 0);
      };

      const onPause = () => {
        if (index !== activeDeckIndexRef.current) return;
        setIsPlaying(false);
        flushListenTime();
      };

      const onPlay = () => {
        if (index !== activeDeckIndexRef.current) return;
        setPlaybackError(null);
        setIsPlaying(true);
      };

      const onError = () => {
        if (index !== activeDeckIndexRef.current) {
          releaseDeckMedia(deck);
          return;
        }
        const tid = deck.trackId;
        if (tid && audio.src) {
          reportDecodeError(tid);
        }
      };

      audio.addEventListener('timeupdate', onTimeUpdate);
      audio.addEventListener('loadedmetadata', onLoadedMetadata);
      audio.addEventListener('ended', onEnded);
      audio.addEventListener('pause', onPause);
      audio.addEventListener('play', onPlay);
      audio.addEventListener('error', onError);

      cleanups.push(() => {
        audio.pause();
        audio.removeEventListener('timeupdate', onTimeUpdate);
        audio.removeEventListener('loadedmetadata', onLoadedMetadata);
        audio.removeEventListener('ended', onEnded);
        audio.removeEventListener('pause', onPause);
        audio.removeEventListener('play', onPlay);
        audio.removeEventListener('error', onError);
        if (deck.objectUrl) {
          URL.revokeObjectURL(deck.objectUrl);
        }
      });
    }

    return () => {
      if (crossfadeTimerRef.current !== null) {
        window.clearInterval(crossfadeTimerRef.current);
        crossfadeTimerRef.current = null;
      }
      flushListenTime();
      cleanups.forEach((fn) => fn());
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Accurate 1-second offline listening duration & play-count ticker
  useEffect(() => {
    if (!isPlaying) return;

    const interval = window.setInterval(() => {
      const active = getActiveDeck();
      const tid = currentTrackIdRef.current;
      if (!active || active.audio.paused || active.audio.ended || !tid) return;

      activeListeningTrackIdRef.current = tid;
      sessionPlaySecondsRef.current += 1;
      pendingListenSecondsRef.current += 1;

      if (
        sessionPlaySecondsRef.current >= PLAY_COUNT_MIN_ACTIVE_SECONDS &&
        !sessionPlayRecordedRef.current
      ) {
        sessionPlayRecordedRef.current = true;
        onRecordPlayStartRef.current(tid);
      }

      if (pendingListenSecondsRef.current >= 4) {
        flushListenTime();
      }
    }, 1000);

    return () => {
      window.clearInterval(interval);
    };
  }, [isPlaying, flushListenTime, getActiveDeck]);

  // Flush listening time on page hide / unload
  useEffect(() => {
    const handleVisibilityOrUnload = () => {
      flushListenTime();
    };
    window.addEventListener('pagehide', handleVisibilityOrUnload);
    window.addEventListener('beforeunload', handleVisibilityOrUnload);
    return () => {
      window.removeEventListener('pagehide', handleVisibilityOrUnload);
      window.removeEventListener('beforeunload', handleVisibilityOrUnload);
    };
  }, [flushListenTime]);

  const currentTrack = tracks.find((t) => t.id === currentTrackId) ?? null;

  const lockControls = mediaSessionOptions?.lockScreenControlsEnabled ?? true;
  const notifControls = mediaSessionOptions?.notificationControlsEnabled ?? true;
  const showLockArtwork = mediaSessionOptions?.lockScreenArtworkEnabled ?? true;

  // Media Session API for OS lock-screen / notification bar playback controls
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;

    const mediaActive = lockControls || notifControls;
    if (!mediaActive || !currentTrack) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
      const actions: MediaSessionAction[] = [
        'play',
        'pause',
        'previoustrack',
        'nexttrack',
        'seekto',
        'seekbackward',
        'seekforward',
      ];
      actions.forEach((action) => {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          // Ignore unsupported action
        }
      });
      return;
    }

    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album,
      artwork: showLockArtwork
        ? currentTrack.coverDataUrl
          ? [{src: currentTrack.coverDataUrl, sizes: '512x512', type: 'image/jpeg'}]
          : [{src: './icon.svg', sizes: '512x512', type: 'image/svg+xml'}]
        : [],
    });
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

    navigator.mediaSession.setActionHandler('play', () => void togglePlayPause());
    navigator.mediaSession.setActionHandler('pause', () => void togglePlayPause());
    navigator.mediaSession.setActionHandler('previoustrack', () => void playPrevious());
    navigator.mediaSession.setActionHandler('nexttrack', () => void playNext(false));
    navigator.mediaSession.setActionHandler('seekbackward', (details) => {
      const offset = details.seekOffset ?? 10;
      seekTo(Math.max(0, (getActiveDeck()?.audio.currentTime ?? 0) - offset));
    });
    navigator.mediaSession.setActionHandler('seekforward', (details) => {
      const offset = details.seekOffset ?? 10;
      seekTo((getActiveDeck()?.audio.currentTime ?? 0) + offset);
    });
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        seekTo(details.seekTime);
      }
    });
  }, [
    currentTrack,
    isPlaying,
    lockControls,
    notifControls,
    showLockArtwork,
    togglePlayPause,
    playPrevious,
    playNext,
    seekTo,
    getActiveDeck,
  ]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !('setPositionState' in navigator.mediaSession)) return;
    if ((!lockControls && !notifControls) || !currentTrack) return;
    const total = duration || currentTrack.duration || 0;
    if (total <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: total,
        playbackRate: playbackRate || 1,
        position: Math.min(total, Math.max(0, currentTime)),
      });
    } catch {
      // Ignore invalid duration/position edge cases
    }
  }, [currentTrack, currentTime, duration, playbackRate, lockControls, notifControls]);

  const effectiveQueueIds = getEffectiveQueue();

  return {
    currentTrack,
    queueIds: effectiveQueueIds,
    savedQueues,
    activeQueueId,
    trackRepeatIteration,
    isPlaying,
    isLoadingTrack,
    isCrossfading,
    currentTime,
    duration,
    volume,
    shuffle,
    repeat,
    visualizerEnabled,
    eqEnabled,
    eqPreset,
    eqGains,
    bassBoost,
    surroundSound,
    preampMode,
    preampDb,
    channelMode,
    virtualizer,
    balance,
    playbackRate,
    preservesPitch,
    crossfadeSeconds,
    abLoop,
    analyserNode,
    playbackError,
    clearPlaybackError,
    playTrack,
    togglePlayPause,
    pausePlayback,
    playNext: () => playNext(false),
    playPrevious,
    seekTo,
    setVolume,
    setCrossfadeSeconds,
    queueTrackNext,
    queueTracksNext,
    queueTrackToEnd,
    removeFromQueue,
    moveQueueItem,
    clearUpcomingQueue,
    createSavedQueue,
    selectSavedQueue,
    renameSavedQueue,
    togglePinSavedQueue,
    deleteSavedQueue,
    removeAllOtherQueues,
    cycleRepeat,
    toggleShuffle,
    toggleVisualizer,
    toggleEqEnabled,
    setEqPreset,
    setEqBandGain,
    setBassBoost,
    setSurroundSound,
    setPreampMode,
    setPreampDb,
    setChannelMode,
    setVirtualizer,
    setBalance,
    setPlaybackRate,
    togglePreservesPitch,
    setLoopStart,
    setLoopEnd,
    clearABLoop,
  };
}
