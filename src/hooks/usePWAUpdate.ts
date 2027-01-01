import { useCallback, useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

export interface PWAUpdateState {
  needRefresh: boolean;
  offlineReady: boolean;
  checking: boolean;
  swRegistered: boolean;
  swError: string | null;
  lastCheckedAt: string | null;
  applyUpdate: () => Promise<void>;
  dismissUpdate: () => void;
  dismissOfflineReady: () => void;
  checkForUpdates: () => Promise<'updated' | 'up-to-date' | 'offline' | 'unsupported'>;
}

let swRegistration: ServiceWorkerRegistration | null = null;
let updateSWFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
let updateIntervalId: number | null = null;
let initialized = false;

type Listener = () => void;
const listeners = new Set<Listener>();

const sharedState = {
  needRefresh: false,
  offlineReady: false,
  swRegistered: false,
  swError: null as string | null,
  lastCheckedAt: null as string | null,
};

function emit() {
  listeners.forEach((fn) => fn());
}

function ensureRegistered() {
  if (initialized || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  initialized = true;

  // Packaged Electron serves bundled local assets directly; skip PWA Service Worker
  // registration inside Electron so shutdown never stalls on SW teardown or stale caches.
  if (window.electronAPI?.isElectron) {
    void navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((reg) => reg.unregister())))
      .catch(() => {
        // ignore
      });
    return;
  }

  try {
    updateSWFn = registerSW({
      immediate: true,
      onNeedRefresh() {
        sharedState.needRefresh = true;
        emit();
      },
      onOfflineReady() {
        sharedState.offlineReady = true;
        emit();
      },
      onRegisteredSW(_swUrl, registration) {
        swRegistration = registration || null;
        sharedState.swRegistered = Boolean(registration);
        emit();
        if (registration) {
          // Periodically check for updates while online without interrupting active sessions
          if (updateIntervalId !== null) {
            window.clearInterval(updateIntervalId);
          }
          updateIntervalId = window.setInterval(() => {
            if (navigator.onLine) {
              void registration.update().catch(() => {
                // Silent failure when offline or server unreachable
              });
            }
          }, 60 * 60 * 1000);
        }
      },
      onRegisterError(err) {
        sharedState.swError = err instanceof Error ? err.message : 'Service worker registration failed';
        emit();
      },
    });
  } catch (err) {
    sharedState.swError = err instanceof Error ? err.message : 'Unable to register service worker';
    emit();
  }
}

export function initServiceWorker() {
  ensureRegistered();
}

export function usePWAUpdate(): PWAUpdateState {
  const [, setTick] = useState(0);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const listener = () => setTick((t) => t + 1);
    listeners.add(listener);
    ensureRegistered();
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const applyUpdate = useCallback(async () => {
    if (updateSWFn) {
      await updateSWFn(true);
    } else if (swRegistration?.waiting) {
      swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
      window.location.reload();
    } else {
      window.location.reload();
    }
  }, []);

  const dismissUpdate = useCallback(() => {
    sharedState.needRefresh = false;
    emit();
  }, []);

  const dismissOfflineReady = useCallback(() => {
    sharedState.offlineReady = false;
    emit();
  }, []);

  const checkForUpdates = useCallback(async () => {
    if (
      typeof window === 'undefined' ||
      window.electronAPI?.isElectron ||
      typeof navigator === 'undefined' ||
      !('serviceWorker' in navigator)
    ) {
      return 'unsupported' as const;
    }
    if (!navigator.onLine) {
      return 'offline' as const;
    }
    setChecking(true);
    try {
      const reg = swRegistration || (await navigator.serviceWorker.getRegistration());
      if (!reg) {
        sharedState.lastCheckedAt = new Date().toISOString();
        emit();
        return 'unsupported' as const;
      }
      swRegistration = reg;
      await reg.update();
      sharedState.lastCheckedAt = new Date().toISOString();
      emit();
      if (reg.waiting || sharedState.needRefresh) {
        sharedState.needRefresh = true;
        emit();
        return 'updated' as const;
      }
      return 'up-to-date' as const;
    } catch {
      return 'offline' as const;
    } finally {
      setChecking(false);
    }
  }, []);

  return {
    needRefresh: sharedState.needRefresh,
    offlineReady: sharedState.offlineReady,
    checking,
    swRegistered: sharedState.swRegistered,
    swError: sharedState.swError,
    lastCheckedAt: sharedState.lastCheckedAt,
    applyUpdate,
    dismissUpdate,
    dismissOfflineReady,
    checkForUpdates,
  };
}
