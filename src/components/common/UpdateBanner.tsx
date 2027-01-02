import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { RefreshCw, X } from 'lucide-react';
import { SPRING_MODAL, SPRING_TACTILE, TACTILE_TAP } from '../../motion/springs';

interface UpdateBannerProps {
  needRefresh: boolean;
  offlineReady: boolean;
  hasActiveTimerOrStopwatch: boolean;
  onApplyUpdate: () => void;
  onDismissUpdate: () => void;
  onDismissOfflineReady: () => void;
}

export const UpdateBanner: React.FC<UpdateBannerProps> = ({
  needRefresh,
  offlineReady,
  hasActiveTimerOrStopwatch,
  onApplyUpdate,
  onDismissUpdate,
  onDismissOfflineReady,
}) => {
  const prefersReduced = useReducedMotion();

  return (
    <AnimatePresence mode="wait" initial={false}>
      {needRefresh ? (
        <motion.div
          key="update-ready-banner"
          role="status"
          aria-live="polite"
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.985 }}
          transition={prefersReduced ? { duration: 0 } : SPRING_MODAL}
          className="ld-floating-bar ld-frosted-popover fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 right-3 left-3 md:left-auto md:max-w-sm z-40 rounded-2xl border border-[var(--accent-primary)]/40 bg-[var(--surface-card)] p-4 shadow-xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Update ready for LifeDesk
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {hasActiveTimerOrStopwatch
                  ? 'A timer or stopwatch is active. Reload after finishing so your session is not interrupted. Your saved data stays intact.'
                  : 'A newer version is cached and ready. Reload whenever convenient — your local data will not be cleared.'}
              </p>
            </div>
            <motion.button
              type="button"
              whileTap={prefersReduced ? undefined : TACTILE_TAP}
              transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
              onClick={onDismissUpdate}
              className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer shrink-0"
              aria-label="Dismiss update notification"
            >
              <X className="h-4 w-4" />
            </motion.button>
          </div>

          <div className="mt-3 flex items-center justify-end gap-2">
            <motion.button
              type="button"
              whileTap={prefersReduced ? undefined : TACTILE_TAP}
              transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
              onClick={onDismissUpdate}
              className="ld-glass-control rounded-lg border border-[var(--input-border)] px-3 py-1.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              Later
            </motion.button>
            <motion.button
              type="button"
              whileTap={prefersReduced ? undefined : TACTILE_TAP}
              transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
              onClick={onApplyUpdate}
              className="ld-glass-primary inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {hasActiveTimerOrStopwatch ? 'Reload Anyway' : 'Update Now'}
            </motion.button>
          </div>
        </motion.div>
      ) : offlineReady ? (
        <motion.div
          key="offline-ready-banner"
          role="status"
          aria-live="polite"
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.985 }}
          transition={prefersReduced ? { duration: 0 } : SPRING_MODAL}
          className="ld-floating-bar ld-frosted-popover fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 right-3 left-3 md:left-auto md:max-w-sm z-40 flex items-center justify-between gap-3 rounded-2xl border border-[var(--color-success-border)] bg-[var(--surface-card)] px-4 py-3 shadow-lg"
        >
          <span className="text-xs font-medium text-[var(--text-primary)]">
            LifeDesk is cached and ready to work offline.
          </span>
          <motion.button
            type="button"
            whileTap={prefersReduced ? undefined : TACTILE_TAP}
            transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
            onClick={onDismissOfflineReady}
            className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer shrink-0"
            aria-label="Dismiss offline ready notice"
          >
            <X className="h-3.5 w-3.5" />
          </motion.button>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
};
