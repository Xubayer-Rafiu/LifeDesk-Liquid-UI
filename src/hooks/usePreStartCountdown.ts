import { useCallback, useEffect, useRef, useState } from 'react';
import { playCountdownBeep, playStartBeep, unlockAudio } from '../lib/audio';

export interface PreStartState {
  active: boolean;
  totalSeconds: number;
  remainingMs: number;
  remainingSeconds: number; // ceiled whole seconds (e.g., 10, 9, ..., 1)
  label?: string;
  targetId?: string;
}

const IDLE_STATE: PreStartState = {
  active: false,
  totalSeconds: 0,
  remainingMs: 0,
  remainingSeconds: 0,
};

/**
 * Timestamp-accurate pre-start preparation countdown.
 * Uses performance.now() paired with Date.now() + visibilitychange so tab
 * switching or throttling cannot drift the countdown or skip completion.
 */
export function usePreStartCountdown() {
  const [state, setState] = useState<PreStartState>(IDLE_STATE);

  const activeRef = useRef(false);
  const endPerfRef = useRef(0);
  const endWallRef = useRef(0);
  const totalSecRef = useRef(0);
  const lastBeepSecRef = useRef<number | null>(null);
  const onCompleteRef = useRef<(() => void) | null>(null);
  const rafRef = useRef<number | null>(null);
  const intervalRef = useRef<number | null>(null);
  const metaRef = useRef<{ label?: string; targetId?: string }>({});

  const cleanupTimers = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const cancel = useCallback(() => {
    if (!activeRef.current && rafRef.current === null && intervalRef.current === null) {
      return;
    }
    activeRef.current = false;
    onCompleteRef.current = null;
    lastBeepSecRef.current = null;
    metaRef.current = {};
    cleanupTimers();
    setState(IDLE_STATE);
  }, [cleanupTimers]);

  const computeRemainingMs = useCallback(() => {
    // Use monotonic clock, but respect wall clock if tab was suspended/throttled deeply
    const perfRem = endPerfRef.current - performance.now();
    const wallRem = endWallRef.current - Date.now();
    return Math.max(0, Math.min(perfRem, wallRem));
  }, []);

  const step = useCallback(() => {
    if (!activeRef.current) return;

    const remMs = computeRemainingMs();
    if (remMs <= 0) {
      const doneCallback = onCompleteRef.current;
      activeRef.current = false;
      onCompleteRef.current = null;
      lastBeepSecRef.current = null;
      metaRef.current = {};
      cleanupTimers();
      setState(IDLE_STATE);
      playStartBeep();
      if (doneCallback) doneCallback();
      return;
    }

    const wholeSec = Math.ceil(remMs / 1000);
    if (lastBeepSecRef.current === null || wholeSec < lastBeepSecRef.current) {
      lastBeepSecRef.current = wholeSec;
      playCountdownBeep();
    }

    setState({
      active: true,
      totalSeconds: totalSecRef.current,
      remainingMs: remMs,
      remainingSeconds: wholeSec,
      label: metaRef.current.label,
      targetId: metaRef.current.targetId,
    });
  }, [cleanupTimers, computeRemainingMs]);

  const start = useCallback(
    (
      seconds: number,
      onComplete: () => void,
      meta?: { label?: string; targetId?: string }
    ) => {
      const clamped = Math.max(1, Math.min(300, Math.round(seconds)));
      unlockAudio();
      // Cancel any existing countdown cleanly first
      cleanupTimers();

      totalSecRef.current = clamped;
      endPerfRef.current = performance.now() + clamped * 1000;
      endWallRef.current = Date.now() + clamped * 1000;
      onCompleteRef.current = onComplete;
      metaRef.current = meta || {};
      activeRef.current = true;
      lastBeepSecRef.current = clamped;

      // Immediate feedback & initial countdown beep on the starting second
      setState({
        active: true,
        totalSeconds: clamped,
        remainingMs: clamped * 1000,
        remainingSeconds: clamped,
        label: metaRef.current.label,
        targetId: metaRef.current.targetId,
      });
      playCountdownBeep();

      const loop = () => {
        if (!activeRef.current) return;
        step();
        if (activeRef.current) {
          rafRef.current = requestAnimationFrame(loop);
        }
      };
      rafRef.current = requestAnimationFrame(loop);

      // Background-tab fallback since RAF pauses when tab is hidden
      intervalRef.current = window.setInterval(() => {
        if (activeRef.current) step();
      }, 100);
    },
    [cleanupTimers, step]
  );

  // Recalculate immediately when tab returns to foreground
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible' && activeRef.current) {
        step();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      cleanupTimers();
      activeRef.current = false;
      onCompleteRef.current = null;
    };
  }, [cleanupTimers, step]);

  return {
    state,
    start,
    cancel,
  };
}
