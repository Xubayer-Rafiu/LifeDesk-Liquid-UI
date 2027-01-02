import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { BACKDROP_TRANSITION } from '../../lib/motion';
import { SPRING_MODAL, SPRING_TACTILE } from '../../motion/springs';

interface ClockModalShellProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  headerRight?: React.ReactNode;
  leftPane: React.ReactNode;
  rightPane: React.ReactNode;
  footer?: React.ReactNode;
  ariaLabel?: string;
}

/**
 * Shared horizontal desktop-friendly popup shell for New/Edit Alarm,
 * Quick Timer Setup, and Custom Timer dialogs.
 * Stacks cleanly into a scrollable bottom sheet on small screens.
 */
export const ClockModalShell: React.FC<ClockModalShellProps> = ({
  open,
  title,
  subtitle,
  onClose,
  onSubmit,
  headerRight,
  leftPane,
  rightPane,
  footer,
  ariaLabel,
}) => {
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const target = e.target as HTMLElement | null;
        if (target?.dataset?.drumInput === 'true') return;
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="clock-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={prefersReduced ? { duration: 0 } : BACKDROP_TRANSITION}
          className="ld-modal-backdrop fixed inset-0 z-[80] flex items-end md:items-center justify-center md:p-6 backdrop-blur-[4px] overscroll-contain"
          style={{ backgroundColor: 'var(--dn-backdrop)' }}
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel || title}
          onClick={onClose}
        >
          <motion.form
            key="clock-modal-panel"
            onSubmit={onSubmit}
            initial={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, y: 18, scale: 0.975 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, y: 12, scale: 0.985 }
            }
            transition={prefersReduced ? { duration: 0 } : SPRING_MODAL}
            className="dark-night-clock dn-modal-surface relative flex w-full flex-col overflow-hidden rounded-t-3xl md:rounded-3xl md:max-w-[780px] max-h-[92dvh] md:max-h-[88dvh] shadow-2xl border border-[var(--dn-border)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-[var(--dn-control-border)] md:hidden shrink-0" />

            {/* Sticky header */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--dn-border)] px-5 py-3.5 md:px-6 md:py-4">
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold tracking-tight text-[var(--dn-text)] truncate">
                  {title}
                </h3>
                {subtitle && (
                  <p className="text-[11px] text-[var(--dn-subtle)] truncate mt-0.5">{subtitle}</p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {headerRight}
                <motion.button
                  type="button"
                  whileTap={prefersReduced ? undefined : { scale: 0.92 }}
                  transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                  onClick={onClose}
                  aria-label={`Close ${title}`}
                  className="ld-clock-selector flex h-9 w-9 items-center justify-center rounded-full text-[var(--dn-muted)] hover:text-[var(--dn-text)] transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </motion.button>
              </div>
            </div>

            {/* Body: horizontal two-pane on desktop, stacked on mobile */}
            <div className="flex-1 overflow-y-auto overscroll-contain">
              <div className="grid grid-cols-1 md:grid-cols-[minmax(285px,320px)_1fr]">
                {/* Left pane: Time Drum Picker */}
                <div className="flex flex-col items-center justify-center gap-3 border-b md:border-b-0 md:border-r border-[var(--dn-border)] bg-[var(--dn-surface-alt)] px-5 py-5 md:px-6 md:py-6">
                  {leftPane}
                </div>

                {/* Right pane: Controls & Settings */}
                <div className="flex flex-col gap-4 px-5 py-5 md:px-6 md:py-6">
                  {rightPane}
                </div>
              </div>
            </div>

            {/* Sticky footer */}
            {footer && (
              <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-[var(--dn-border)] bg-[var(--dn-surface-alt)] px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] md:px-6 md:py-3.5 md:pb-3.5">
                {footer}
              </div>
            )}
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
