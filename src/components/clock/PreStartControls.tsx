import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, Volume2, VolumeX } from 'lucide-react';
import { AnimatedSwitch } from '../common/AnimatedSwitch';
import { VIEW_TRANSITION } from '../../lib/motion';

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
    <div className="rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4">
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
          <span className="text-xs text-[var(--dn-subtle,var(--text-secondary))]">
            {enabled ? `${seconds}s delay before start` : 'Starts immediately'}
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleSound}
          title={soundEnabled ? 'Mute countdown and alert sounds' : 'Unmute sounds'}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--dn-control-border,var(--input-border))] bg-[var(--dn-surface-subtle,transparent)] px-2.5 py-1 text-xs font-medium text-[var(--dn-text-strong,var(--text-strong))] hover:bg-[var(--dn-surface-hover,var(--surface-hover))] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {soundEnabled ? (
            <>
              <Volume2 className="h-3.5 w-3.5 text-[var(--dn-data-text,var(--accent-teal))]" />
              Sound On
            </>
          ) : (
            <>
              <VolumeX className="h-3.5 w-3.5 text-[var(--dn-subtle,var(--text-secondary))]" />
              Muted
            </>
          )}
        </button>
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
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-[var(--dn-border,var(--border-muted))]">
              <div className="flex flex-wrap items-center gap-1.5">
                {PRE_START_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={disabled}
                    onClick={() => onChangeSeconds(preset)}
                    className={`min-h-[40px] min-w-[44px] sm:min-h-0 sm:min-w-0 rounded-md px-3 py-1.5 sm:px-2.5 sm:py-1 text-xs font-mono tabular-nums font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                      seconds === preset
                        ? 'bg-[var(--dn-accent,var(--accent-primary))] text-[var(--dn-accent-fg,var(--accent-primary-fg))]'
                        : 'bg-[var(--dn-surface-subtle,var(--surface-elevated))] text-[var(--dn-text-strong,var(--text-strong))] hover:bg-[var(--dn-surface-hover,var(--surface-hover))]'
                    }`}
                  >
                    {preset}s
                  </button>
                ))}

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
                    className="w-16 rounded-md border border-[var(--dn-input-border,var(--input-border))] bg-[var(--dn-input-bg,var(--app-background))] px-2 py-1 text-center font-mono tabular-nums text-xs text-[var(--dn-text,var(--text-primary))] focus:border-[var(--dn-data,var(--focus-ring))] focus:outline-none disabled:opacity-40"
                  />
                  <span className="text-xs text-[var(--dn-subtle,var(--text-secondary))]">sec</span>
                </div>
              </div>

              <button
                type="button"
                disabled={disabled}
                onClick={handleSaveDefault}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--dn-data-text,var(--accent-teal))] hover:underline cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                {justSaved ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--color-success-text)]" />
                    <span className="text-[var(--color-success-text)]">Saved default</span>
                  </>
                ) : isDefault ? (
                  <span className="text-[var(--dn-subtle,var(--text-secondary))]">Default ({savedDefaultSeconds}s)</span>
                ) : (
                  <span>Save {seconds}s as default</span>
                )}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
