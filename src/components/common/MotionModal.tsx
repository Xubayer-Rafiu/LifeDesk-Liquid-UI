import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { OPTIC_FADE_TRANSITION, SPRING_MODAL } from '../../motion/springs';

interface MotionModalProps {
  open: boolean;
  onClose: () => void;
  maxWidthClass?: string;
  children: React.ReactNode;
  ariaLabel?: string;
  mobileSheet?: boolean;
}

export const MotionModal: React.FC<MotionModalProps> = ({
  open,
  onClose,
  maxWidthClass = 'sm:max-w-lg',
  children,
  ariaLabel,
  mobileSheet = true,
}) => {
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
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
          key="motion-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={prefersReduced ? { duration: 0 } : OPTIC_FADE_TRANSITION}
          className={`ld-modal-backdrop fixed inset-0 z-[80] flex ${
            mobileSheet ? 'items-end sm:items-center sm:p-4' : 'items-center p-4'
          } justify-center bg-black/45 backdrop-blur-[4px]`}
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          onClick={onClose}
        >
          <motion.div
            initial={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, y: mobileSheet ? 24 : 10, scale: mobileSheet ? 1 : 0.97 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, y: mobileSheet ? 16 : 6, scale: mobileSheet ? 1 : 0.98 }
            }
            transition={prefersReduced ? { duration: 0 } : SPRING_MODAL}
            className={`ld-modal-surface w-full ${maxWidthClass} max-h-[90dvh] overflow-y-auto ${
              mobileSheet
                ? 'rounded-t-2xl sm:rounded-xl pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:pb-6'
                : 'rounded-xl pb-6'
            } border border-[var(--border-muted)] bg-[var(--surface-card)] p-5 sm:p-6 shadow-2xl`}
            onClick={(e) => e.stopPropagation()}
          >
            {mobileSheet && (
              <div className="mx-auto -mt-1 mb-3 h-1 w-10 rounded-full bg-[var(--border-muted)] sm:hidden" />
            )}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
