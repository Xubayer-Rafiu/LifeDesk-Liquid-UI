import { AlarmSoundId } from '../types';

export const BUILTIN_SOUNDS: { id: AlarmSoundId; label: string; description: string }[] = [
  { id: 'chime', label: 'Chime', description: 'Clear descending harmonic chime' },
  { id: 'bell', label: 'Bell', description: 'Warm classic desk bell ring' },
  { id: 'digital', label: 'Digital', description: 'Crisp triple-beep alert' },
  { id: 'gentle', label: 'Gentle', description: 'Soft rising ambient tones' },
  { id: 'pulse', label: 'Pulse', description: 'Steady rhythmic focus alert' },
];

let sharedCtx: AudioContext | null = null;
let activeLoopInterval: number | null = null;
let activeAudioElement: HTMLAudioElement | null = null;
let activeOscillators = new Set<OscillatorNode>();

let masterEnabled = true;
let masterVolume = 0.8;

export function setMasterAudioConfig(enabled: boolean, volume: number): void {
  masterEnabled = enabled;
  masterVolume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.8));
  if (activeAudioElement) {
    activeAudioElement.volume = masterEnabled ? masterVolume : 0;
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
export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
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

/**
 * Play a built-in notification/alarm sound (or custom uploaded audio) once.
 */
export function playSoundOnce(
  soundId: AlarmSoundId,
  customDataUrl?: string | null,
  options?: { force?: boolean; volume?: number }
): void {
  if (!options?.force && !masterEnabled) return;
  const vol = options?.volume ?? masterVolume;
  if (vol <= 0) return;

  if (soundId === 'custom' && customDataUrl) {
    try {
      if (activeAudioElement) {
        activeAudioElement.pause();
        activeAudioElement.currentTime = 0;
        activeAudioElement = null;
      }
      const audio = new Audio(customDataUrl);
      audio.volume = vol;
      activeAudioElement = audio;
      audio.onended = () => {
        if (activeAudioElement === audio) activeAudioElement = null;
      };
      void audio.play().catch(() => {
        playToneFallback('chime', vol);
      });
      return;
    } catch {
      // fall through
    }
  }

  playToneFallback(soundId, vol);
}

function playToneFallback(soundId: AlarmSoundId, vol: number): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  switch (soundId) {
    case 'bell':
      playTone(ctx, 880, 0, 0.9, 'triangle', 0.35, vol);
      playTone(ctx, 1760, 0, 0.6, 'sine', 0.16, vol);
      playTone(ctx, 880, 0.45, 0.9, 'triangle', 0.28, vol);
      break;
    case 'digital':
      playTone(ctx, 1046.5, 0, 0.12, 'square', 0.16, vol);
      playTone(ctx, 1046.5, 0.18, 0.12, 'square', 0.16, vol);
      playTone(ctx, 1046.5, 0.36, 0.12, 'square', 0.16, vol);
      break;
    case 'gentle':
      playTone(ctx, 392, 0, 0.65, 'sine', 0.22, vol);
      playTone(ctx, 493.88, 0.25, 0.65, 'sine', 0.22, vol);
      playTone(ctx, 587.33, 0.5, 0.9, 'sine', 0.25, vol);
      break;
    case 'pulse':
      playTone(ctx, 660, 0, 0.2, 'triangle', 0.28, vol);
      playTone(ctx, 880, 0.28, 0.25, 'triangle', 0.32, vol);
      break;
    case 'chime':
    default:
      playTone(ctx, 783.99, 0, 0.5, 'sine', 0.3, vol);
      playTone(ctx, 659.25, 0.18, 0.55, 'sine', 0.28, vol);
      playTone(ctx, 523.25, 0.36, 0.85, 'sine', 0.32, vol);
      break;
  }
}

export function startAlarmLoop(soundId: AlarmSoundId, customDataUrl?: string | null): void {
  stopAlarmLoop();
  if (!masterEnabled || masterVolume <= 0) return;

  if (soundId === 'custom' && customDataUrl) {
    try {
      const audio = new Audio(customDataUrl);
      audio.loop = true;
      audio.volume = masterVolume;
      activeAudioElement = audio;
      void audio.play().catch(() => {
        playToneFallback('chime', masterVolume);
        activeLoopInterval = window.setInterval(() => {
          if (masterEnabled && masterVolume > 0) playToneFallback('chime', masterVolume);
        }, 2200);
      });
      return;
    } catch {
      // fall through
    }
  }

  playToneFallback(soundId, masterVolume);
  const period = soundId === 'digital' ? 1400 : soundId === 'pulse' ? 1100 : 2200;
  activeLoopInterval = window.setInterval(() => {
    if (masterEnabled && masterVolume > 0) {
      playToneFallback(soundId, masterVolume);
    }
  }, period);
}

export function stopAlarmLoop(): void {
  if (activeLoopInterval !== null) {
    window.clearInterval(activeLoopInterval);
    activeLoopInterval = null;
  }
  if (activeAudioElement) {
    activeAudioElement.pause();
    activeAudioElement.currentTime = 0;
    activeAudioElement = null;
  }
  stopActiveOscillators();
}

export function disposeAudio(): void {
  stopAlarmLoop();
  if (sharedCtx) {
    try {
      void sharedCtx.close();
    } catch {
      // ignore
    }
    sharedCtx = null;
  }
}
