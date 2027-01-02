import { AlarmSoundId, BuiltInAlarmSoundId } from '../types';

export interface BuiltInSoundOption {
  id: BuiltInAlarmSoundId;
  label: string;
  description: string;
  fileName: string;
  src: string;
}

export const DEFAULT_ALARM_SOUND_ID: BuiltInAlarmSoundId = 'classic-alarm';

export const BUILTIN_SOUNDS: BuiltInSoundOption[] = [
  {
    id: 'classic-short-alarm',
    label: 'Classic Short Alarm',
    description: 'Crisp brief alarm ring',
    fileName: 'classic-short-alarm-993.wav',
    src: '/sounds/classic-short-alarm-993.wav',
  },
  {
    id: 'classic-alarm',
    label: 'Classic Alarm',
    description: 'Traditional ringing alarm bell',
    fileName: 'classic-alarm-995.wav',
    src: '/sounds/classic-alarm-995.wav',
  },
  {
    id: 'morning-clock-alarm',
    label: 'Morning Clock Alarm',
    description: 'Clear morning clock chime',
    fileName: 'morning-clock-alarm-1003.wav',
    src: '/sounds/morning-clock-alarm-1003.wav',
  },
  {
    id: 'digital-clock-alarm-buzzer',
    label: 'Digital Clock Alarm Buzzer',
    description: 'Sharp electronic buzzer pulse',
    fileName: 'digital-clock-digital-alarm-buzzer-992.wav',
    src: '/sounds/digital-clock-digital-alarm-buzzer-992.wav',
  },
  {
    id: 'vintage-warning-alarm',
    label: 'Vintage Warning Alarm',
    description: 'Retro rhythmic warning tone',
    fileName: 'vintage-warning-alarm-990.wav',
    src: '/sounds/vintage-warning-alarm-990.wav',
  },
  {
    id: 'facility-alarm',
    label: 'Facility Alarm',
    description: 'Sustained facility alert siren',
    fileName: 'facility-alarm-sound-999.wav',
    src: '/sounds/facility-alarm-sound-999.wav',
  },
  {
    id: 'sound-alert-in-hall',
    label: 'Sound Alert in Hall',
    description: 'Resonant echoing hall chime',
    fileName: 'sound-alert-in-hall-1006.wav',
    src: '/sounds/sound-alert-in-hall-1006.wav',
  },
  {
    id: 'slot-machine-payout-alarm',
    label: 'Slot Machine Payout Alarm',
    description: 'Bright celebratory payout chime',
    fileName: 'slot-machine-payout-alarm-1996.wav',
    src: '/sounds/slot-machine-payout-alarm-1996.wav',
  },
];

const BUILTIN_SOUND_MAP = new Map<BuiltInAlarmSoundId, BuiltInSoundOption>(
  BUILTIN_SOUNDS.map((s) => [s.id, s])
);

export function normalizeAlarmSoundId(
  soundId: unknown,
  hasCustomSound = false
): AlarmSoundId {
  if (soundId === 'custom' && hasCustomSound) {
    return 'custom';
  }
  if (typeof soundId === 'string' && BUILTIN_SOUND_MAP.has(soundId as BuiltInAlarmSoundId)) {
    return soundId as BuiltInAlarmSoundId;
  }
  return DEFAULT_ALARM_SOUND_ID;
}

export function getBuiltInSoundOption(soundId: unknown): BuiltInSoundOption {
  if (typeof soundId === 'string') {
    const match = BUILTIN_SOUND_MAP.get(soundId as BuiltInAlarmSoundId);
    if (match) return match;
  }
  return BUILTIN_SOUND_MAP.get(DEFAULT_ALARM_SOUND_ID)!;
}

export function getAlarmSoundLabel(
  soundId: unknown,
  customSoundName?: string | null
): string {
  if (soundId === 'custom') {
    return customSoundName ? `Custom (${customSoundName})` : 'Custom Audio';
  }
  return getBuiltInSoundOption(soundId).label;
}

export function getAlarmSoundUrl(
  soundId: unknown,
  customDataUrl?: string | null
): string {
  if (soundId === 'custom' && customDataUrl) {
    return customDataUrl;
  }
  const opt = getBuiltInSoundOption(soundId);
  if (typeof window === 'undefined') return opt.src;
  const basePath = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
  const relPath = `${basePath}/sounds/${opt.fileName}`;
  try {
    return new URL(relPath, window.location.origin).href;
  } catch {
    return opt.src;
  }
}

let sharedCtx: AudioContext | null = null;
let activeBufferSource: AudioBufferSourceNode | null = null;
let activeBufferGain: GainNode | null = null;
let activeAudioElement: HTMLAudioElement | null = null;
let activeOscillators = new Set<OscillatorNode>();
let playbackToken = 0;

// Isolated preview playback channel so outside-click / toggle stopping never interferes
// with real ringing alarms, timers, or countdown beeps.
let previewBufferSource: AudioBufferSourceNode | null = null;
let previewBufferGain: GainNode | null = null;
let previewAudioElement: HTMLAudioElement | null = null;
let previewToken = 0;

export interface SoundPreviewState {
  ownerId: string | null;
  soundId: AlarmSoundId | null;
  isPlaying: boolean;
}

let previewState: SoundPreviewState = {
  ownerId: null,
  soundId: null,
  isPlaying: false,
};

const previewListeners = new Set<() => void>();

function notifyPreviewListeners(): void {
  previewListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // ignore subscriber errors
    }
  });
}

function setPreviewState(next: SoundPreviewState): void {
  if (
    previewState.ownerId === next.ownerId &&
    previewState.soundId === next.soundId &&
    previewState.isPlaying === next.isPlaying
  ) {
    return;
  }
  previewState = next;
  notifyPreviewListeners();
}

export function getSoundPreviewState(): SoundPreviewState {
  return previewState;
}

export function subscribeSoundPreview(listener: () => void): () => void {
  previewListeners.add(listener);
  return () => {
    previewListeners.delete(listener);
  };
}

const decodedBufferCache = new Map<string, AudioBuffer>();
const inflightDecodes = new Map<string, Promise<AudioBuffer | null>>();

let masterEnabled = true;
let masterVolume = 0.8;

export function setMasterAudioConfig(enabled: boolean, volume: number): void {
  masterEnabled = enabled;
  masterVolume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.8));
  const effectiveVol = masterEnabled ? masterVolume : 0;
  if (activeAudioElement) {
    activeAudioElement.volume = effectiveVol;
  }
  if (activeBufferGain && sharedCtx) {
    try {
      activeBufferGain.gain.setValueAtTime(effectiveVol, sharedCtx.currentTime);
    } catch {
      // ignore closed context
    }
  }
  if (previewAudioElement) {
    previewAudioElement.volume = masterVolume;
  }
  if (previewBufferGain && sharedCtx) {
    try {
      previewBufferGain.gain.setValueAtTime(masterVolume, sharedCtx.currentTime);
    } catch {
      // ignore closed context
    }
  }
}

export function getMasterAudioConfig(): { enabled: boolean; volume: number } {
  return { enabled: masterEnabled, volume: masterVolume };
}

function getAudioContext(): AudioContext | null {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    if (!sharedCtx || sharedCtx.state === 'closed') {
      sharedCtx = new Ctx();
    }
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

/**
 * Call on user interaction (e.g. clicking Start or Preview) to satisfy browser autoplay rules.
 */
export function unlockAudio(preloadSoundId?: AlarmSoundId): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  if (preloadSoundId && preloadSoundId !== 'custom') {
    void ensureDecodedBuffer(getAlarmSoundUrl(preloadSoundId));
  }
}

function stopActiveOscillators(): void {
  activeOscillators.forEach((osc) => {
    try {
      osc.stop();
      osc.disconnect();
    } catch {
      // oscillator already stopped
    }
  });
  activeOscillators.clear();
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'sine',
  peakGain = 0.25,
  volumeMultiplier = 1
) {
  const effectivePeak = Math.max(0.0002, Math.min(1, peakGain * volumeMultiplier));
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);

  const startAt = ctx.currentTime + startOffset;
  const endAt = startAt + duration;

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(effectivePeak, startAt + Math.min(0.015, duration * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.0001, endAt);

  osc.connect(gain);
  gain.connect(ctx.destination);

  activeOscillators.add(osc);
  osc.onended = () => {
    activeOscillators.delete(osc);
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      // ignore
    }
  };

  osc.start(startAt);
  osc.stop(endAt + 0.02);
}

/**
 * Short beep played on each second of the pre-start preparation countdown (10, 9, 8...).
 */
export function playCountdownBeep(options?: { force?: boolean; volume?: number }): void {
  if (!options?.force && !masterEnabled) return;
  const vol = options?.volume ?? masterVolume;
  if (vol <= 0) return;

  const ctx = getAudioContext();
  if (!ctx) return;
  // Crisp short tick so it never overlaps across seconds
  playTone(ctx, 740, 0, 0.085, 'sine', 0.34, vol);
}

/**
 * Distinct starting beep played right as the actual stopwatch or timer begins.
 */
export function playStartBeep(options?: { force?: boolean; volume?: number }): void {
  if (!options?.force && !masterEnabled) return;
  const vol = options?.volume ?? masterVolume;
  if (vol <= 0) return;

  const ctx = getAudioContext();
  if (!ctx) return;
  playTone(ctx, 1046.5, 0, 0.14, 'triangle', 0.32, vol);
  playTone(ctx, 1396.91, 0.11, 0.26, 'sine', 0.38, vol);
}

async function ensureDecodedBuffer(url: string): Promise<AudioBuffer | null> {
  if (!url || url.startsWith('data:')) return null;
  const cached = decodedBufferCache.get(url);
  if (cached) return cached;

  const inflight = inflightDecodes.get(url);
  if (inflight) return inflight;

  const ctx = getAudioContext();
  if (!ctx) return null;

  const task = fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    })
    .then((buf) => ctx.decodeAudioData(buf))
    .then((decoded) => {
      decodedBufferCache.set(url, decoded);
      return decoded;
    })
    .catch(() => null)
    .finally(() => {
      inflightDecodes.delete(url);
    });

  inflightDecodes.set(url, task);
  return task;
}

function stopActiveMedia(): void {
  if (activeBufferSource) {
    try {
      activeBufferSource.onended = null;
      activeBufferSource.stop();
      activeBufferSource.disconnect();
    } catch {
      // already stopped
    }
    activeBufferSource = null;
  }
  if (activeBufferGain) {
    try {
      activeBufferGain.disconnect();
    } catch {
      // ignore
    }
    activeBufferGain = null;
  }
  if (activeAudioElement) {
    try {
      activeAudioElement.onended = null;
      activeAudioElement.pause();
      activeAudioElement.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudioElement = null;
  }
}

function startBufferPlayback(
  ctx: AudioContext,
  buffer: AudioBuffer,
  volume: number,
  loop: boolean,
  token: number
): boolean {
  if (token !== playbackToken) return false;
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = loop;
    gain.gain.setValueAtTime(Math.max(0, Math.min(1, volume)), ctx.currentTime);
    source.connect(gain);
    gain.connect(ctx.destination);
    activeBufferSource = source;
    activeBufferGain = gain;
    source.onended = () => {
      if (activeBufferSource === source) {
        activeBufferSource = null;
      }
      if (activeBufferGain === gain) {
        activeBufferGain = null;
      }
      try {
        source.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    };
    source.start(0);
    return true;
  } catch {
    return false;
  }
}

function startElementPlayback(
  url: string,
  volume: number,
  loop: boolean,
  token: number,
  fallbackUrl?: string
): void {
  if (token !== playbackToken) return;
  try {
    const audio = new Audio(url);
    audio.loop = loop;
    audio.volume = Math.max(0, Math.min(1, volume));
    activeAudioElement = audio;
    audio.onended = () => {
      if (activeAudioElement === audio) {
        activeAudioElement = null;
      }
    };
    void audio.play().catch(() => {
      if (activeAudioElement === audio) {
        activeAudioElement = null;
      }
      if (fallbackUrl && fallbackUrl !== url && token === playbackToken) {
        startElementPlayback(fallbackUrl, volume, loop, token);
      }
    });
  } catch {
    if (fallbackUrl && fallbackUrl !== url && token === playbackToken) {
      startElementPlayback(fallbackUrl, volume, loop, token);
    }
  }
}

function playResolvedUrl(
  url: string,
  volume: number,
  loop: boolean,
  fallbackUrl?: string
): void {
  stopActiveMedia();
  const token = ++playbackToken;
  const ctx = getAudioContext();
  const cachedBuffer = ctx ? decodedBufferCache.get(url) : undefined;

  if (ctx && cachedBuffer && startBufferPlayback(ctx, cachedBuffer, volume, loop, token)) {
    return;
  }

  // Stream immediately via HTMLAudioElement so the first playback has zero fetch-and-decode wait,
  // while warming the AudioBuffer cache in the background for instant future plays & sample-accurate loops.
  startElementPlayback(url, volume, loop, token, fallbackUrl);
  if (!url.startsWith('data:')) {
    void ensureDecodedBuffer(url);
  }
}

/**
 * Play a built-in WAV alarm/timer sound (or custom uploaded audio) once.
 */
export function playSoundOnce(
  soundId: AlarmSoundId,
  customDataUrl?: string | null,
  options?: { force?: boolean; volume?: number }
): void {
  if (!options?.force && !masterEnabled) return;
  const vol = Math.max(0, Math.min(1, options?.volume ?? masterVolume));
  if (vol <= 0) return;

  const hasCustom = Boolean(customDataUrl);
  const resolvedId = normalizeAlarmSoundId(soundId, hasCustom);
  const defaultUrl = getAlarmSoundUrl(DEFAULT_ALARM_SOUND_ID);
  const targetUrl = getAlarmSoundUrl(resolvedId, customDataUrl);

  playResolvedUrl(targetUrl, vol, false, defaultUrl);
}

function stopPreviewMedia(): void {
  if (previewBufferSource) {
    try {
      previewBufferSource.onended = null;
      previewBufferSource.stop();
      previewBufferSource.disconnect();
    } catch {
      // already stopped
    }
    previewBufferSource = null;
  }
  if (previewBufferGain) {
    try {
      previewBufferGain.disconnect();
    } catch {
      // ignore
    }
    previewBufferGain = null;
  }
  if (previewAudioElement) {
    try {
      previewAudioElement.onended = null;
      previewAudioElement.onerror = null;
      previewAudioElement.pause();
      previewAudioElement.currentTime = 0;
      previewAudioElement.src = '';
    } catch {
      // ignore
    }
    previewAudioElement = null;
  }
}

function finishPreviewIfCurrent(token: number): void {
  if (token !== previewToken) return;
  stopPreviewMedia();
  setPreviewState({ ownerId: null, soundId: null, isPlaying: false });
}

function startPreviewBufferPlayback(
  ctx: AudioContext,
  buffer: AudioBuffer,
  volume: number,
  token: number
): boolean {
  if (token !== previewToken) return false;
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = false;
    gain.gain.setValueAtTime(Math.max(0, Math.min(1, volume)), ctx.currentTime);
    source.connect(gain);
    gain.connect(ctx.destination);
    previewBufferSource = source;
    previewBufferGain = gain;
    source.onended = () => {
      if (previewBufferSource === source) {
        previewBufferSource = null;
      }
      if (previewBufferGain === gain) {
        previewBufferGain = null;
      }
      try {
        source.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
      if (token === previewToken) {
        setPreviewState({ ownerId: null, soundId: null, isPlaying: false });
      }
    };
    source.start(0);
    return true;
  } catch {
    return false;
  }
}

function startPreviewElementPlayback(
  url: string,
  volume: number,
  token: number,
  fallbackUrl?: string
): void {
  if (token !== previewToken) return;
  try {
    const audio = new Audio(url);
    audio.loop = false;
    audio.volume = Math.max(0, Math.min(1, volume));
    previewAudioElement = audio;
    const handleFailure = () => {
      if (previewAudioElement === audio) {
        previewAudioElement.onended = null;
        previewAudioElement.onerror = null;
        previewAudioElement = null;
      }
      if (fallbackUrl && fallbackUrl !== url && token === previewToken) {
        startPreviewElementPlayback(fallbackUrl, volume, token);
      } else {
        finishPreviewIfCurrent(token);
      }
    };
    audio.onended = () => {
      if (previewAudioElement === audio) {
        previewAudioElement.onended = null;
        previewAudioElement.onerror = null;
        previewAudioElement = null;
      }
      if (token === previewToken) {
        setPreviewState({ ownerId: null, soundId: null, isPlaying: false });
      }
    };
    audio.onerror = handleFailure;
    void audio.play().catch(handleFailure);
  } catch {
    if (fallbackUrl && fallbackUrl !== url && token === previewToken) {
      startPreviewElementPlayback(fallbackUrl, volume, token);
    } else {
      finishPreviewIfCurrent(token);
    }
  }
}

/**
 * Play a sound preview on the dedicated preview channel.
 * Immediately stops any prior preview and invalidates stale async playback requests.
 * Never interrupts or shares state with real alarm/timer audio.
 */
export function playSoundPreview(
  ownerId: string,
  soundId: AlarmSoundId,
  customDataUrl?: string | null,
  options?: { volume?: number }
): void {
  const vol = Math.max(0, Math.min(1, options?.volume ?? masterVolume));
  stopPreviewMedia();
  const token = ++previewToken;

  if (vol <= 0) {
    setPreviewState({ ownerId: null, soundId: null, isPlaying: false });
    return;
  }

  const hasCustom = Boolean(customDataUrl);
  const resolvedId = normalizeAlarmSoundId(soundId, hasCustom);
  const defaultUrl = getAlarmSoundUrl(DEFAULT_ALARM_SOUND_ID);
  const targetUrl = getAlarmSoundUrl(resolvedId, customDataUrl);

  setPreviewState({ ownerId, soundId: resolvedId, isPlaying: true });

  const ctx = getAudioContext();
  const cachedBuffer = ctx ? decodedBufferCache.get(targetUrl) : undefined;
  if (ctx && cachedBuffer && startPreviewBufferPlayback(ctx, cachedBuffer, vol, token)) {
    return;
  }

  startPreviewElementPlayback(targetUrl, vol, token, targetUrl !== defaultUrl ? defaultUrl : undefined);
  if (!targetUrl.startsWith('data:')) {
    void ensureDecodedBuffer(targetUrl);
  }
}

/**
 * Immediately stop the active sound preview without affecting any real alarm or timer audio.
 * If ownerId is supplied, only stops when that owner started the active preview.
 */
export function stopSoundPreview(ownerId?: string): void {
  if (ownerId && previewState.ownerId !== ownerId) return;
  previewToken++;
  stopPreviewMedia();
  setPreviewState({ ownerId: null, soundId: null, isPlaying: false });
}

/**
 * Start looping the selected alarm/timer sound until dismissed or snoozed.
 */
export function startAlarmLoop(soundId: AlarmSoundId, customDataUrl?: string | null): void {
  stopSoundPreview();
  stopAlarmLoop();
  if (!masterEnabled || masterVolume <= 0) return;

  const hasCustom = Boolean(customDataUrl);
  const resolvedId = normalizeAlarmSoundId(soundId, hasCustom);
  const defaultUrl = getAlarmSoundUrl(DEFAULT_ALARM_SOUND_ID);
  const targetUrl = getAlarmSoundUrl(resolvedId, customDataUrl);

  playResolvedUrl(targetUrl, masterVolume, true, defaultUrl);
}

export function stopAlarmLoop(): void {
  playbackToken++;
  stopActiveMedia();
  stopActiveOscillators();
}

export function disposeAudio(): void {
  stopSoundPreview();
  stopAlarmLoop();
  decodedBufferCache.clear();
  inflightDecodes.clear();
  if (sharedCtx) {
    try {
      void sharedCtx.close();
    } catch {
      // ignore
    }
    sharedCtx = null;
  }
}
