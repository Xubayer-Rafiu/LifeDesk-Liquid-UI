import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { Check, ChevronDown } from 'lucide-react';
import { AlarmSoundId } from '../../types';
import {
  POPOVER_OPTIC_VARIANTS,
  SPRING_MODAL,
  SPRING_MORPH,
  SPRING_TACTILE,
} from '../../motion/springs';

export interface GlassSoundOption {
  id: AlarmSoundId;
  label: string;
}

interface GlassSoundSelectProps {
  value: AlarmSoundId;
  options: GlassSoundOption[];
  ariaLabel: string;
  layoutNamespace: string;
  onChange: (nextSoundId: AlarmSoundId) => void;
}

/**
 * Accessible Liquid Glass sound dropdown replacing native <select> so open/focus
 * states and active selection highlights animate smoothly with theme-bound
 * `--glass-*` tokens.
 */
export const GlassSoundSelect: React.FC<GlassSoundSelectProps> = ({
  value,
  options,
  ariaLabel,
  layoutNamespace,
  onChange,
}) => {
  const prefersReduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const selectedOption = options.find((opt) => opt.id === value) ?? options[0];

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open]);

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const idx = options.findIndex((o) => o.id === value);
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      const nextIdx = (idx + delta + options.length) % options.length;
      if (options[nextIdx]) onChange(options[nextIdx].id);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setOpen((prev) => !prev);
    }
  };

  return (
    <div ref={rootRef} className="relative flex-1 min-w-0">
      <motion.button
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={listboxId}
        whileTap={prefersReduced ? undefined : { scale: 0.988 }}
        transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className="ld-clock-glass-input flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium text-[var(--dn-text)] transition-[border-color,box-shadow,background-color] duration-150 focus:outline-none cursor-pointer"
      >
        <span className="truncate">{selectedOption?.label ?? 'Select sound'}</span>
        <motion.span
          aria-hidden="true"
          animate={{ rotate: open ? 180 : 0 }}
          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
          className="flex shrink-0 items-center text-[var(--dn-muted)]"
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </motion.span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            variants={POPOVER_OPTIC_VARIANTS}
            initial={prefersReduced ? { opacity: 0 } : 'initial'}
            animate="animate"
            exit={prefersReduced ? { opacity: 0 } : 'exit'}
            transition={prefersReduced ? { duration: 0 } : SPRING_MODAL}
            className="ld-clock-glass-popover absolute left-0 right-0 z-50 mt-1.5 max-h-56 overflow-y-auto rounded-xl border p-1 origin-top"
          >
            <LayoutGroup id={`glass-sound-${layoutNamespace}`}>
              <div className="space-y-0.5">
                {options.map((opt) => {
                  const active = opt.id === value;
                  return (
                    <motion.button
                      key={opt.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                      transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                      onClick={() => {
                        onChange(opt.id);
                        setOpen(false);
                      }}
                      className={`relative flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                        active
                          ? 'font-semibold text-[var(--dn-data-fg)]'
                          : 'font-medium text-[var(--dn-text-strong)] hover:bg-[var(--dn-surface-hover)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId={`glass-sound-active-${layoutNamespace}`}
                          transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                          aria-hidden="true"
                          className="ld-clock-selector-pill absolute inset-0 rounded-lg"
                        />
                      )}
                      <span className="relative z-10 truncate">{opt.label}</span>
                      {active && (
                        <Check className="relative z-10 h-3.5 w-3.5 shrink-0" />
                      )}
                    </motion.button>
                  );
                })}
              </div>
            </LayoutGroup>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
