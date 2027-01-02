import React, { useId } from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { Moon, Sun } from 'lucide-react';
import { ThemeMode } from '../../types';
import {
  SPRING_MORPH,
  SPRING_TACTILE,
  TACTILE_TAP,
} from '../../motion/springs';
import { useSpecularSheen } from '../../hooks/useSpecularSheen';

interface ThemeSegmentedSwitchProps {
  value: ThemeMode;
  isDarkActive?: boolean;
  onChange: (next: ThemeMode) => void;
  collapsed?: boolean;
}

const OPTIONS: { id: 'light' | 'dark'; label: string; icon: React.ReactNode }[] = [
  { id: 'light', label: 'Light', icon: <Sun className="h-3.5 w-3.5" /> },
  { id: 'dark', label: 'Dark', icon: <Moon className="h-3.5 w-3.5" /> },
];

/**
 * Compact 2-state sliding segmented switch (Light / Dark)
 * for the sidebar and mobile drawer footer. System mode remains in Settings.
 */
export const ThemeSegmentedSwitch: React.FC<ThemeSegmentedSwitchProps> = ({
  value,
  isDarkActive = false,
  onChange,
  collapsed = false,
}) => {
  const prefersReduced = useReducedMotion();
  const groupId = useId();
  const { sheenStyle, handlers } = useSpecularSheen<HTMLDivElement>({ radius: 110 });
  const effectiveMode: 'light' | 'dark' =
    value === 'system' ? (isDarkActive ? 'dark' : 'light') : value;

  if (collapsed) {
    const nextMode: 'light' | 'dark' = effectiveMode === 'dark' ? 'light' : 'dark';
    const current = OPTIONS.find((o) => o.id === effectiveMode) || OPTIONS[0];
    return (
      <motion.button
        whileTap={prefersReduced ? undefined : TACTILE_TAP}
        transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
        type="button"
        onClick={() => onChange(nextMode)}
        title={`Theme: ${value === 'system' ? `System (${current.label})` : current.label} (click to switch to ${nextMode === 'dark' ? 'Dark' : 'Light'})`}
        aria-label={`Theme mode: ${current.label}. Switch to ${nextMode}`}
        className="ld-glass-control flex h-9 w-full items-center justify-center rounded-lg border border-[var(--border-muted)] bg-[var(--surface-elevated)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
      >
        {current.icon}
      </motion.button>
    );
  }

  return (
    <LayoutGroup id={`theme-switch-${groupId}`}>
      <div
        role="radiogroup"
        aria-label="Appearance mode"
        {...handlers}
        className="ld-segmented relative grid grid-cols-2 overflow-hidden rounded-xl border border-[var(--border-muted)] bg-[var(--surface-elevated)] p-1"
      >
        <motion.span
          aria-hidden="true"
          style={sheenStyle}
          className="ld-specular-sheen pointer-events-none absolute inset-0 z-0 rounded-[inherit] transition-opacity duration-200"
        />
        {OPTIONS.map((opt) => {
          const active = effectiveMode === opt.id;
          return (
            <motion.button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              whileTap={prefersReduced ? undefined : TACTILE_TAP}
              transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
              onClick={() => onChange(opt.id)}
              title={`${opt.label} mode`}
              className={`relative z-10 flex h-7 items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'text-[var(--accent-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="theme-segmented-thumb"
                  transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                  className="ld-segmented-thumb absolute inset-0 -z-10 rounded-lg bg-[var(--accent-primary)] shadow-sm"
                  aria-hidden="true"
                />
              )}
              <span className="shrink-0">{opt.icon}</span>
              <span>{opt.label}</span>
            </motion.button>
          );
        })}
      </div>
    </LayoutGroup>
  );
};
