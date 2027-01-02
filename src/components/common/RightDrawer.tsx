import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import {
  DRAWER_VARIANTS,
  OPTIC_FADE_TRANSITION,
  SPRING_MODAL,
  SPRING_TACTILE,
  TACTILE_TAP,
} from '../../motion/springs';

interface RightDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  ariaLabel?: string;
  widthClass?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Right-side live editing drawer.
 * Portaled to document.body so it escapes ancestor overflow, opacity/transform
 * stacking contexts, CSS zoom, and shell header/sidebar z-index layers.
 */
export const RightDrawer: React.FC<RightDrawerProps> = ({
  open,
  onClose,
  title,
  subtitle,
  ariaLabel,
  widthClass = 'sm:w-[440px]',
  footer,
  children,
}) => {
  const prefersReduced = useReducedMotion();
  const panelRef = useRef<HTMLElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const timer = window.setTimeout(() => {
      const panel = panelRef.current;
      const body = bodyRef.current;
      if (!panel) return;
      // Do not steal focus if user already interacted with a control inside the drawer
      if (panel.contains(document.activeElement)) return;
      const scope = body || panel;
      const target =
        scope.querySelector<HTMLElement>('[data-autofocus]') ||
        scope.querySelector<HTMLElement>(
          'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)'
        );
      target?.focus({ preventScroll: true });
    }, 50);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus?.({ preventScroll: true });
    };
  }, [open]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[70] flex justify-end"
          role="presentation"
        >
          {/* Minimal transparent click-outside catcher — NO heavy dim or blur */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={prefersReduced ? { duration: 0 } : OPTIC_FADE_TRANSITION}
            onClick={onClose}
            aria-hidden="true"
            className="fixed inset-0 z-0 bg-black/12 dark:bg-black/28 backdrop-blur-[1.5px] pointer-events-auto"
          />

          <motion.aside
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel || title}
            initial={prefersReduced ? { opacity: 0, x: 0 } : DRAWER_VARIANTS.initial}
            animate={DRAWER_VARIANTS.animate}
            exit={prefersReduced ? { opacity: 0, x: 0 } : DRAWER_VARIANTS.exit}
            transition={prefersReduced ? { duration: 0 } : SPRING_MODAL}
            className={`ld-drawer-surface relative z-10 flex h-full w-full ${widthClass} max-w-[100vw] flex-col border-l border-[var(--border-muted)] bg-[var(--surface-card)] text-[var(--text-primary)] shadow-2xl pointer-events-auto will-change-transform`}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border-muted)] px-4 sm:px-5 pt-[calc(1rem+env(safe-area-inset-top,0px))] sm:pt-4 pb-3.5 sm:pb-4">
              <div className="min-w-0">
                <h2 className="font-display text-base font-semibold tracking-tight text-[var(--text-primary)] truncate">
                  {title}
                </h2>
                {subtitle && (
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)] leading-relaxed">
                    {subtitle}
                  </p>
                )}
              </div>
              <motion.button
                type="button"
                onClick={onClose}
                whileTap={prefersReduced ? undefined : TACTILE_TAP}
                transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                aria-label="Close drawer"
                className="flex h-9 w-9 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </motion.button>
            </div>

            {/* Scrollable Body */}
            <div ref={bodyRef} className="ld-scroll-region flex-1 min-h-0 px-4 sm:px-5 py-4">
              {children}
            </div>

            {/* Optional Sticky Footer */}
            {footer && (
              <div className="ld-drawer-footer shrink-0 border-t border-[var(--border-muted)] bg-[var(--surface-card)] px-4 sm:px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))]">
                {footer}
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
