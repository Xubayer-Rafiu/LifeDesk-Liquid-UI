// Screen Wake Lock helper to keep Android/tablet screens awake during active workouts or timers.
// Gracefully degrades on browsers or battery modes that do not support navigator.wakeLock.

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: 'release', listener: () => void) => void;
}

let activeSentinel: WakeLockSentinelLike | null = null;

export function isWakeLockSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof (navigator as unknown as { wakeLock?: { request?: unknown } }).wakeLock?.request ===
      'function'
  );
}

export async function acquireWakeLock(): Promise<boolean> {
  if (!isWakeLockSupported()) return false;
  if (activeSentinel && !activeSentinel.released) return true;
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return false;

  try {
    const wakeLock = (
      navigator as unknown as {
        wakeLock: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      }
    ).wakeLock;
    const sentinel = await wakeLock.request('screen');
    activeSentinel = sentinel;
    sentinel.addEventListener('release', () => {
      if (activeSentinel === sentinel) {
        activeSentinel = null;
      }
    });
    return true;
  } catch {
    return false;
  }
}

export async function releaseWakeLock(): Promise<void> {
  const current = activeSentinel;
  activeSentinel = null;
  if (current && !current.released) {
    try {
      await current.release();
    } catch {
      // ignore
    }
  }
}
