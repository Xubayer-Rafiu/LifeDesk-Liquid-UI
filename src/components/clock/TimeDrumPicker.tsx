import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { SPRING_TACTILE } from '../../motion/springs';

interface TimeDrumPickerProps {
  value: number;
  min: number;
  max: number;
  label: string;
  caption?: string;
  size?: 'md' | 'lg';
  onChange: (next: number) => void;
  format?: (val: number) => string;
}

function wrapValue(val: number, min: number, max: number): number {
  const span = max - min + 1;
  return ((((val - min) % span) + span) % span) + min;
}

/**
 * 3-row vertical drum picker for Hours / Minutes / Seconds.
 * Uses native non-passive wheel & touchmove listeners so scrolling changes
 * the selected time without scrolling the enclosing popup or page.
 * Supports mouse wheel, touchpad momentum, touch swipe, click steppers,
 * keyboard arrows, and click-to-type direct numeric entry.
 */
export const TimeDrumPicker = React.memo<TimeDrumPickerProps>(({
  value,
  min,
  max,
  label,
  caption,
  size = 'lg',
  onChange,
  format = (v: number) => String(v).padStart(2, '0'),
}) => {
  const prefersReduced = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const minRef = useRef(min);
  const maxRef = useRef(max);
  const dragStartY = useRef<number | null>(null);
  const wheelAccum = useRef(0);
  const lastWheelAt = useRef(0);

  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const selectAllOnMountRef = useRef(true);
  const stepDirRef = useRef<1 | -1>(1);

  valueRef.current = value;
  onChangeRef.current = onChange;
  minRef.current = min;
  maxRef.current = max;

  const maxDigits = Math.max(2, String(max).length);

  const step = (delta: number) => {
    stepDirRef.current = delta >= 0 ? 1 : -1;
    const nextVal = wrapValue(valueRef.current + delta, minRef.current, maxRef.current);
    valueRef.current = nextVal;
    onChangeRef.current(nextVal);
  };

  useEffect(() => {
    if (!isEditing) return;
    const raf = requestAnimationFrame(() => {
      const inp = inputRef.current;
      if (!inp) return;
      inp.focus();
      if (selectAllOnMountRef.current) {
        inp.select();
      } else {
        const len = inp.value.length;
        inp.setSelectionRange(len, len);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [isEditing]);

  // Exit edit mode safely if external value changes out from under us (e.g. preset clicked)
  useEffect(() => {
    setIsEditing(false);
  }, [value]);

  const startEditing = (seedDigit?: string) => {
    if (seedDigit !== undefined) {
      selectAllOnMountRef.current = false;
      const num = parseInt(seedDigit, 10);
      setDraft(Number.isFinite(num) && num > max ? String(max) : seedDigit);
    } else {
      selectAllOnMountRef.current = true;
      setDraft(format(value));
    }
    setIsEditing(true);
  };

  const commitDraft = () => {
    setIsEditing(false);
    if (!draft) return;
    const parsed = parseInt(draft, 10);
    if (!Number.isFinite(parsed)) return;
    if (parsed < min) {
      // Revert invalid below-min values (e.g., typing 0 in 1..12 hour mode) if zero, otherwise clamp
      if (parsed === 0 && min > 0) return;
      onChangeRef.current(min);
      return;
    }
    const clamped = Math.min(max, Math.max(min, parsed));
    if (clamped !== valueRef.current) {
      onChangeRef.current(clamped);
    }
  };

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      // Always lock scrolling inside the picker so the popup or page never moves.
      e.preventDefault();
      e.stopPropagation();

      if (e.deltaY === 0) return;

      const now = performance.now();
      // Reset partial trackpad accumulation after a brief pause
      if (now - lastWheelAt.current > 180) {
        wheelAccum.current = 0;
      }
      lastWheelAt.current = now;

      // Normalize delta across pixel, line, and page wheel modes
      const normalizedDelta =
        e.deltaMode === 1 ? e.deltaY * 18 : e.deltaMode === 2 ? e.deltaY * 100 : e.deltaY;

      wheelAccum.current += normalizedDelta;

      const threshold = 24;
      if (Math.abs(wheelAccum.current) >= threshold) {
        setIsEditing(false);
        const direction = wheelAccum.current > 0 ? 1 : -1;
        step(direction);
        wheelAccum.current = 0;
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      dragStartY.current = e.touches[0].clientY;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (dragStartY.current === null || e.touches.length !== 1) return;
      // Prevent parent modal/page scroll while dragging over the drum numbers
      e.preventDefault();
      e.stopPropagation();

      const currentY = e.touches[0].clientY;
      const dy = dragStartY.current - currentY;
      const stepPx = 26;
      if (Math.abs(dy) >= stepPx) {
        setIsEditing(false);
        const direction = dy > 0 ? 1 : -1;
        step(direction);
        dragStartY.current = currentY;
      }
    };

    const handleTouchEnd = () => {
      dragStartY.current = null;
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    el.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('wheel', handleWheel);
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
      el.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, []);

  const prev = wrapValue(value - 1, min, max);
  const next = wrapValue(value + 1, min, max);

  const isMd = size === 'md';
  const widthCls = isMd ? 'w-[72px] sm:w-[82px]' : 'w-[84px] sm:w-[96px]';
  const activeHeightCls = isMd ? 'h-12 sm:h-14' : 'h-14 sm:h-16';
  const activeTextCls = isMd ? 'text-3xl sm:text-4xl' : 'text-4xl sm:text-5xl';
  const adjHeightCls = isMd ? 'h-7 sm:h-8' : 'h-8 sm:h-9';
  const adjTextCls = isMd ? 'text-lg sm:text-xl' : 'text-xl sm:text-2xl';
  const chevronWrapCls = isMd ? 'h-6 w-12' : 'h-7 w-16';

  return (
    <div
      ref={rootRef}
      className="flex flex-col items-center select-none touch-none overscroll-contain rounded-2xl px-1 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dn-data)]"
      role="spinbutton"
      tabIndex={isEditing ? -1 : 0}
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuetext={`${format(value)} ${label.toLowerCase()}`}
      onKeyDown={(e) => {
        if (isEditing) return;
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          step(1);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          step(-1);
        } else if (e.key === 'PageUp') {
          e.preventDefault();
          step(Math.min(5, Math.max(1, Math.round((max - min + 1) / 12))));
        } else if (e.key === 'PageDown') {
          e.preventDefault();
          step(-Math.min(5, Math.max(1, Math.round((max - min + 1) / 12))));
        } else if (e.key === 'Home') {
          e.preventDefault();
          onChangeRef.current(min);
        } else if (e.key === 'End') {
          e.preventDefault();
          onChangeRef.current(max);
        } else if (e.key === 'Enter' || e.key === 'F2') {
          e.preventDefault();
          startEditing();
        } else if (
          /^[0-9]$/.test(e.key) &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey
        ) {
          e.preventDefault();
          startEditing(e.key);
        }
      }}
    >
      <motion.button
        type="button"
        onClick={() => step(-1)}
        whileTap={prefersReduced ? undefined : { scale: 0.9 }}
        transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
        aria-label={`Previous ${label}`}
        tabIndex={-1}
        className={`mb-0.5 flex ${chevronWrapCls} items-center justify-center rounded-lg text-[var(--dn-dim)] hover:text-[var(--dn-text)] hover:bg-[var(--dn-surface-hover)] transition-colors cursor-pointer`}
      >
        <ChevronUp className="h-4 w-4" />
      </motion.button>

      {/* Previous muted value */}
      <button
        type="button"
        onClick={() => step(-1)}
        tabIndex={-1}
        className={`${adjHeightCls} ${widthCls} text-center tabular-nums ${adjTextCls} font-medium text-[var(--dn-dim)] hover:text-[var(--dn-muted)] dark:text-[var(--accent-secondary)] dark:opacity-35 dark:hover:opacity-70 transition-colors cursor-pointer`}
      >
        {format(prev)}
      </button>

      {/* Selected value framed by primary accent brackets — click or press digits to type directly */}
      <div
        onClick={() => {
          if (!isEditing) startEditing();
        }}
        title={`Click to type ${label.toLowerCase()}`}
        className={`relative my-0.5 flex ${activeHeightCls} ${widthCls} items-center justify-center overflow-hidden border-y-2 border-[var(--dn-accent)] bg-[var(--dn-accent-soft)]/50 rounded-sm cursor-text`}
      >
        {isEditing ? (
          <input
            ref={inputRef}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={maxDigits}
            data-drum-input="true"
            aria-label={`${label} numeric input`}
            value={draft}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/\D/g, '').slice(0, maxDigits);
              if (cleaned === '') {
                setDraft('');
                return;
              }
              const parsed = parseInt(cleaned, 10);
              if (Number.isFinite(parsed) && parsed > max) {
                setDraft(String(max));
              } else {
                setDraft(cleaned);
              }
            }}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                e.preventDefault();
                commitDraft();
                rootRef.current?.focus();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setIsEditing(false);
                rootRef.current?.focus();
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                commitDraft();
                step(1);
                rootRef.current?.focus();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                commitDraft();
                step(-1);
                rootRef.current?.focus();
              }
            }}
            className={`h-full w-full select-text bg-transparent text-center tabular-nums ${activeTextCls} font-bold tracking-tight text-[var(--dn-text)] dark:text-[var(--accent-secondary)] focus:outline-none`}
          />
        ) : prefersReduced ? (
          <span className={`ld-clock-digits ld-glass-num-md tabular-nums ${activeTextCls} font-bold tracking-tight text-[var(--dn-text)] dark:text-[var(--accent-secondary)]`}>
            {format(value)}
          </span>
        ) : (
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={value}
              initial={{ opacity: 0, y: stepDirRef.current * 9, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{
                opacity: 0,
                y: -stepDirRef.current * 9,
                scale: 0.94,
                transition: { duration: 0.1, ease: 'easeOut' },
              }}
              transition={SPRING_TACTILE}
              className={`ld-clock-digits ld-glass-num-md tabular-nums ${activeTextCls} font-bold tracking-tight text-[var(--dn-text)] dark:text-[var(--accent-secondary)]`}
            >
              {format(value)}
            </motion.span>
          </AnimatePresence>
        )}
      </div>

      {/* Next muted value */}
      <button
        type="button"
        onClick={() => step(1)}
        tabIndex={-1}
        className={`${adjHeightCls} ${widthCls} text-center tabular-nums ${adjTextCls} font-medium text-[var(--dn-dim)] hover:text-[var(--dn-muted)] dark:text-[var(--accent-secondary)] dark:opacity-35 dark:hover:opacity-70 transition-colors cursor-pointer`}
      >
        {format(next)}
      </button>

      <motion.button
        type="button"
        onClick={() => step(1)}
        whileTap={prefersReduced ? undefined : { scale: 0.9 }}
        transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
        aria-label={`Next ${label}`}
        tabIndex={-1}
        className={`mt-0.5 flex ${chevronWrapCls} items-center justify-center rounded-lg text-[var(--dn-dim)] hover:text-[var(--dn-text)] hover:bg-[var(--dn-surface-hover)] transition-colors cursor-pointer`}
      >
        <ChevronDown className="h-4 w-4" />
      </motion.button>

      {caption && (
        <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--dn-subtle)]">
          {caption}
        </span>
      )}
    </div>
  );
});
TimeDrumPicker.displayName = 'TimeDrumPicker';
