import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { SPRING_TACTILE, TACTILE_TAP } from '../../motion/springs';

interface AnimatedSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  id?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  variant?: 'accent' | 'clock';
  className?: string;
}

/**
 * Unified, critically damped spring-animated toggle switch.
 * Responds synchronously on click with GPU-only thumb translation, smooth track
 * color interpolation, and subtle tactile press feedback.
 */
export const AnimatedSwitch: React.FC<AnimatedSwitchProps> = ({
  checked,
  onChange,
  id,
  ariaLabel,
  ariaLabelledBy,
  disabled = false,
  size = 'md',
  variant = 'accent',
  className = '',
}) => {
  const prefersReduced = useReducedMotion();
  const isSm = size === 'sm';

  // Symmetric inset geometry so left/right gap matches cleanly
  const offX = isSm ? 3 : 4;
  const onX = isSm ? 19 : 24;

  const trackColors =
    variant === 'clock'
      ? checked
        ? 'bg-[var(--dn-accent,var(--accent-primary))]'
        : 'bg-[var(--dn-control-border,var(--border-muted))]'
      : checked
      ? 'bg-[var(--accent-primary)]'
      : 'bg-[var(--border-muted)]';

  return (
    <motion.button
      type="button"
      id={id}
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      whileTap={prefersReduced || disabled ? undefined : TACTILE_TAP}
      transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
      className={`relative inline-flex shrink-0 items-center rounded-full transition-[background-color,box-shadow] duration-200 ease-out cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--surface-card)] disabled:opacity-50 disabled:cursor-not-allowed ${
        isSm ? 'h-5 w-9' : 'h-6 w-11'
      } ${trackColors} ${checked && !disabled ? 'ld-clock-switch-glow' : ''} ${className}`}
    >
      <motion.span
        layout
        aria-hidden="true"
        initial={false}
        animate={{ x: checked ? onX : offX }}
        whileTap={prefersReduced || disabled ? undefined : { scaleX: 1.16, scaleY: 0.9 }}
        transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
        className={`pointer-events-none inline-block rounded-full bg-white shadow-sm ${
          isSm ? 'h-3.5 w-3.5' : 'h-4 w-4'
        }`}
      />
    </motion.button>
  );
};
