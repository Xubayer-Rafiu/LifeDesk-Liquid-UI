import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlarmClock, BellRing, Timer, X } from 'lucide-react';
import { ActiveAlert } from '../../types';
import { BACKDROP_TRANSITION, SPRING_SHEET } from '../../lib/motion';

interface AlertModalProps {
  alert: ActiveAlert | null;
  onDismiss: () => void;
  onSnooze?: () => void;
}

export const AlertModal: React.FC<AlertModalProps> = ({ alert, onDismiss, onSnooze }) => {
  const prefersReduced = useReducedMotion();
  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {alert && (
        <motion.div
          key="alert-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={prefersReduced ? { duration: 0 } : BACKDROP_TRANSITION}
          className="ld-modal-backdrop fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/55 sm:p-4 backdrop-blur-[4px]"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="active-alert-title"
        >
          <motion.div
            key="alert-modal-card"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.985 }}
            transition={prefersReduced ? { duration: 0 } : SPRING_SHEET}
            className="ld-modal-surface w-full sm:max-w-sm rounded-t-2xl sm:rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:pb-6 shadow-2xl"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border-muted)] sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-primary)]/15 shrink-0">
                  {alert.kind === 'alarm' ? (
                    <AlarmClock className="h-6 w-6 text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]" />
                  ) : alert.kind === 'timer' ? (
                    <Timer className="h-6 w-6 text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]" />
                  ) : (
                    <BellRing className="h-6 w-6 text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]" />
                  )}
                </div>
                <div>
                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    {alert.kind === 'alarm'
                      ? 'Alarm ringing'
                      : alert.kind === 'timer'
                      ? 'Timer complete'
                      : 'Event reminder'}
                  </p>
                  <h3 id="active-alert-title" className="text-lg font-semibold text-[var(--text-primary)]">
                    {alert.title}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismiss}
                className="flex h-10 w-10 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                aria-label="Dismiss"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-sm text-[var(--text-strong)]">{alert.subtitle}</p>

            <div className="mt-6 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
              {alert.kind === 'alarm' && onSnooze && (alert.snoozeMinutes ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={onSnooze}
                  className="min-h-[44px] sm:min-h-0 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-4 py-2 text-sm sm:text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  Snooze {alert.snoozeMinutes}m
                </button>
              )}
              <button
                type="button"
                onClick={onDismiss}
                className="min-h-[44px] sm:min-h-0 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm sm:text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
