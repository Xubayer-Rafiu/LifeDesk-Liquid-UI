import { useCallback, useEffect, useId, useRef, useSyncExternalStore } from 'react';
import { AlarmSoundId } from '../types';
import {
  getSoundPreviewState,
  playSoundPreview,
  stopSoundPreview,
  subscribeSoundPreview,
  unlockAudio,
} from '../lib/audio';

interface UseSoundPreviewOptions {
  /** Currently selected sound ID for this picker. */
  soundId: AlarmSoundId;
  /** Optional custom uploaded audio data URL. */
  customSoundDataUrl?: string | null;
  /** Playback volume (0..1). */
  volume: number;
  /** When false (e.g. parent modal closed), stops any preview started by this picker. */
  active?: boolean;
}

/**
 * Shared sound preview controller implementing:
 * - Single Play/Stop toggle state synchronized with real playback (including natural end)
 * - Automatic switch-and-play when selecting a different sound option
 * - Immediate stop on any outside pointer interaction (mouse/touch/pen, portal-safe)
 * - Automatic stop when the picker closes or unmounts
 * - Zero interference with real alarm/timer playback
 */
export function useSoundPreview({
  soundId,
  customSoundDataUrl,
  volume,
  active = true,
}: UseSoundPreviewOptions) {
  const ownerId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const soundIdRef = useRef(soundId);
  const customUrlRef = useRef(customSoundDataUrl);
  const volumeRef = useRef(volume);
  soundIdRef.current = soundId;
  customUrlRef.current = customSoundDataUrl;
  volumeRef.current = volume;

  const previewState = useSyncExternalStore(
    subscribeSoundPreview,
    getSoundPreviewState,
    getSoundPreviewState
  );
  const isPlaying = previewState.isPlaying && previewState.ownerId === ownerId;

  const stopPreview = useCallback(() => {
    stopSoundPreview(ownerId);
  }, [ownerId]);

  const togglePreview = useCallback(() => {
    const current = getSoundPreviewState();
    if (current.isPlaying && current.ownerId === ownerId) {
      stopSoundPreview(ownerId);
      return;
    }
    unlockAudio(soundIdRef.current);
    playSoundPreview(ownerId, soundIdRef.current, customUrlRef.current, {
      volume: volumeRef.current,
    });
  }, [ownerId]);

  const previewSelectedSound = useCallback(
    (nextSoundId: AlarmSoundId) => {
      unlockAudio(nextSoundId);
      playSoundPreview(ownerId, nextSoundId, customUrlRef.current, {
        volume: volumeRef.current,
      });
    },
    [ownerId]
  );

  // Stop playback when clicking/tapping anywhere outside the active preview container.
  useEffect(() => {
    if (!isPlaying) return;

    const handleOutsidePointerDown = (event: PointerEvent) => {
      const container = containerRef.current;
      if (!container) {
        stopSoundPreview(ownerId);
        return;
      }
      const target = event.target;
      if (target instanceof Node && container.contains(target)) {
        return;
      }
      if (typeof event.composedPath === 'function' && event.composedPath().includes(container)) {
        return;
      }
      stopSoundPreview(ownerId);
    };

    document.addEventListener('pointerdown', handleOutsidePointerDown, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown, true);
    };
  }, [isPlaying, ownerId]);

  // Stop preview when the containing modal/panel closes.
  useEffect(() => {
    if (!active) {
      stopSoundPreview(ownerId);
    }
  }, [active, ownerId]);

  // Stop preview on unmount (e.g. route navigation).
  useEffect(() => {
    return () => {
      stopSoundPreview(ownerId);
    };
  }, [ownerId]);

  return {
    containerRef,
    isPlaying,
    togglePreview,
    previewSelectedSound,
    stopPreview,
  };
}
