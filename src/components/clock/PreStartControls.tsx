import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { Check, Volume2, VolumeX } from 'lucide-react';
import { AnimatedSwitch } from '../common/AnimatedSwitch';
import { VIEW_TRANSITION } from '../../lib/motion';
import { SPRING_MORPH, SPRING_TACTILE } from '../../motion/springs';
import { useSpecularSheen } from '../../hooks/useSpecularSheen';

export const PRE_START_PRESETS = [3, 5, 10, 15, 30];

interface PreStartControlsProps {
  idPrefix: string;
  enabled: boolean;
  seconds: number;
  savedDefaultSeconds: number;
  soundEnabled: boolean;
  disabled?: boolean;
  onToggleEnabled: (enabled: boolean) => void;
  onChangeSeconds: (seconds: number) => void;
  onSaveAsDefault: (seconds: number) => void;
  onToggleSound: () => void;
}

export const PreStartControls: React.FC<PreStartControlsProps> = ({
  idPrefix,
  enabled,
  seconds,
  savedDefaultSeconds,
  soundEnabled,
  disabled = false,
  onToggleEnabled,
  onChangeSeconds,
  onSaveAsDefault,
  onToggleSound,
}) => {
  const prefersReduced = useReducedMotion();
  const [customDraft, setCustomDraft] = useState(String(seconds));
  const [justSaved, setJustSaved] = useState(false);
  const savedTimerRef = useRef<number | null>(null);
  const { sheenStyle, handlers: sheenHandlers } = useSpecularSheen<HTMLDivElement>({
    radius: 240,
    disabled,
  });

  useEffect(() => {
    setCustomDraft(String(seconds));
  }, [seconds]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  const commitCustom = (raw: string) => {
    const num = Math.round(Number(raw));
    if (!Number.isFinite(num) || num < 1) {
      setCustomDraft(String(seconds));
      return;
    }
    const clamped = Math.min(300, num);
    setCustomDraft(String(clamped));
    onChangeSeconds(clamped);
  };

  const handleSaveDefault = () => {
    onSaveAsDefault(seconds);
    setJustSaved(true);
    if (savedTimerRef.current !== null) {
      window.clearTimeout(savedTimerRef.current);
    }
    savedTimerRef.current = window.setTimeout(() => setJustSaved(false), 1800);
  };

  const isDefault = seconds === savedDefaultSeconds;

  return (
    <motion.div
      onPointerMove={sheenHandlers.onPointerMove}
      onPointerEnter={sheenHandlers.onPointerEnter}
      onPointerLeave={sheenHandlers.onPointerLeave}
      className="ld-clock-glass-card relative overflow-hidden rounded-xl border p-4"
    >
      <motion.span
        aria-hidden="true"
        style={sheenStyle}
        className="pointer-events-none absolute inset-0 z-0 rounded-[inherit] transition-opacity duration-200"
      />

      <div className="relative z-[1]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AnimatedSwitch
              id={`${idPrefix}-prestart-toggle`}
              checked={enabled}
              onChange={onToggleEnabled}
              disabled={disabled}
              size="sm"
              variant="clock"
            />
            <label
              htmlFor={`${idPrefix}-prestart-toggle`}
              className="text-xs font-semibold text-[var(--dn-text,var(--text-primary))] cursor-pointer"
            >
              Pre-Start Countdown
            </label>
            <span className="text-xs text-[var(--dn-subtle,var(--text-secondary))] tabular-nums">
              {enabled ? `${seconds}s delay before start` : 'Starts immediately'}
            </span>
          </div>

          <motion.button
            type="button"
            onClick={onToggleSound}
            whileTap={prefersReduced ? undefined : { scale: 0.95 }}
            transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
            title={soundEnabled ? 'Mute countdown and alert sounds' : 'Unmute sounds'}
            className="ld-clock-selector inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[var(--dn-text-strong,var(--text-strong))] transition-[border-color,color] duration-150 cursor-pointer whitespace-nowrap shrink-0"
          >
            <AnimatePresence mode="wait" initial={false}>
              {soundEnabled ? (
                <motion.span
                  key="sound-on"
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={
                    prefersReduced
                      ? { opacity: 0, transition: { duration: 0 } }
                      : { opacity: 0, y: -3, transition: { duration: 0.1 } }
                  }
                  transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                  className="inline-flex items-center gap-1.5"
                >
                  <Volume2 className="h-3.5 w-3.5 text-[var(--dn-data-text,var(--accent-teal))]" />
                  <span>Sound On</span>
                </motion.span>
              ) : (
                <motion.span
                  key="sound-muted"
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={
                    prefersReduced
                      ? { opacity: 0, transition: { duration: 0 } }
                      : { opacity: 0, y: -3, transition: { duration: 0.1 } }
                  }
                  transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                  className="inline-flex items-center gap-1.5"
                >
                  <VolumeX className="h-3.5 w-3.5 text-[var(--dn-subtle,var(--text-secondary))]" />
                  <span>Muted</span>
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>
        </div>

        <AnimatePresence initial={false}>
          {enabled && (
            <motion.div
              key="prestart-presets"
              initial={prefersReduced ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={prefersReduced ? { duration: 0 } : VIEW_TRANSITION}
              className="overflow-hidden"
            >
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-[var(--glass-border,var(--dn-border,var(--border-muted)))]">
                <LayoutGroup id={`prestart-presets-${idPrefix}`}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {PRE_START_PRESETS.map((preset) => {
                      const active = seconds === preset;
                      return (
                        <motion.button
                          key={preset}
                          type="button"
                          disabled={disabled}
                          whileTap={prefersReduced || disabled ? undefined : { scale: 0.94 }}
                          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                          onClick={() => onChangeSeconds(preset)}
                          aria-pressed={active}
                          className={`relative overflow-hidden min-h-[40px] min-w-[44px] sm:min-h-0 sm:min-w-0 rounded-md px-3 py-1.5 sm:px-2.5 sm:py-1 text-xs font-mono tabular-nums font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                            active
                              ? 'text-[var(--dn-accent-fg,var(--accent-primary-fg))]'
                              : 'ld-clock-selector text-[var(--dn-text-strong,var(--text-strong))]'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="countdown-preset-pill"
                              transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                              aria-hidden="true"
                              className="ld-clock-accent-pill absolute inset-0 rounded-md"
                            />
                          )}
                          <span className="relative z-10">{preset}s</span>
                        </motion.button>
                      );
                    })}

                    <div className="flex items-center gap-1.5 ml-1">
                      <input
                        type="number"
                        inputMode="numeric"
                        step={1}
                        min={1}
                        max={300}
                        disabled={disabled}
                        aria-label="Custom pre-start seconds"
                        value={customDraft}
                        onChange={(e) => {
                          setCustomDraft(e.target.value);
                          const n = Math.round(Number(e.target.value));
                          if (Number.isFinite(n) && n >= 1 && n <= 300) {
                            onChangeSeconds(n);
                          }
                        }}
                        onBlur={(e) => commitCustom(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            commitCustom(customDraft);
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                        className="ld-clock-glass-input w-16 rounded-md border px-2 py-1 text-center font-mono tabular-nums text-xs text-[var(--dn-text,var(--text-primary))] transition-[border-color,box-shadow,background-color] duration-150 focus:outline-none disabled:opacity-40"
                      />
                      <span className="text-xs text-[var(--dn-subtle,var(--text-secondary))]">sec</span>
                    </div>
                  </div>
                </LayoutGroup>

                <motion.button
                  type="button"
                  disabled={disabled}
                  whileTap={prefersReduced || disabled ? undefined : { scale: 0.96 }}
                  transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                  onClick={handleSaveDefault}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--dn-data-text,var(--accent-teal))] hover:underline cursor-pointer disabled:opacity-40 whitespace-nowrap"
                >
                  {justSaved ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[var(--color-success-text)]" />
                      <span className="text-[var(--color-success-text)]">Saved default</span>
                    </>
                  ) : isDefault ? (
                    <span className="text-[var(--dn-subtle,var(--text-secondary))]">
                      Default ({savedDefaultSeconds}s)
                    </span>
                  ) : (
                    <span>Save {seconds}s as default</span>
                  )}
                </motion.button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
};

