import React, { useState, useEffect } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { MotionModal } from './MotionModal';
import { BUTTON_TAP, MICRO_TRANSITION } from '../../lib/motion';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  requireText?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  requireText,
  onConfirm,
  onCancel,
}) => {
  const prefersReduced = useReducedMotion();
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (open) setTyped('');
  }, [open]);

  const canConfirm = !requireText || typed.trim() === requireText;

  return (
    <MotionModal open={open} onClose={onCancel} maxWidthClass="sm:max-w-md" ariaLabel={title}>
      <h3 className="text-base font-semibold text-[var(--text-primary)]">
        {title}
      </h3>
      <p className="mt-2 text-sm text-[var(--text-secondary)]">{description}</p>

      {requireText && (
        <div className="mt-4">
          <label className="block text-xs font-medium text-[var(--text-strong)] mb-1.5">
            Type <span className="font-mono font-semibold">{requireText}</span> to confirm
          </label>
          <input
            type="text"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
            autoFocus
          />
        </div>
      )}

      <div className="mt-6 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
        <motion.button
          whileTap={prefersReduced ? undefined : BUTTON_TAP}
          transition={prefersReduced ? { duration: 0 } : MICRO_TRANSITION}
          type="button"
          onClick={onCancel}
          className="min-h-[42px] sm:min-h-0 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
        >
          {cancelLabel}
        </motion.button>
        <motion.button
          whileTap={prefersReduced ? undefined : BUTTON_TAP}
          transition={prefersReduced ? { duration: 0 } : MICRO_TRANSITION}
          type="button"
          disabled={!canConfirm}
          onClick={onConfirm}
          className={`min-h-[42px] sm:min-h-0 rounded-lg px-4 py-2 text-xs font-medium transition-[background-color,opacity] duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
            danger
              ? 'bg-[var(--color-error)] text-[var(--color-error-fg)] hover:opacity-90'
              : 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)]'
          }`}
        >
          {confirmLabel}
        </motion.button>
      </div>
    </MotionModal>
  );
};
