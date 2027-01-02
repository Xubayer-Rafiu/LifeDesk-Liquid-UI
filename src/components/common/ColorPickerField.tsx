import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, Pencil, Pipette, X } from 'lucide-react';
import { POPOVER_OPTIC_VARIANTS, SPRING_MODAL } from '../../motion/springs';

export interface ColorPresetOption {
  value: string;
  label?: string;
}

export interface ColorPickerFieldProps {
  /** Current saved HEX color (#RRGGBB). */
  value: string;
  /** Called during dragging/editing (throttled via requestAnimationFrame) for smooth live preview. */
  onChange?: (hex: string) => void;
  /** Called when the user finishes selecting (pointer release, preset click, valid HEX entry/blur). */
  onCommit?: (hex: string) => void;
  /** Optional predefined color presets shown as convenient one-click swatches. */
  presets?: (string | ColorPresetOption)[];
  /** Accessible label for the color picker control. */
  ariaLabel?: string;
  /** Compact inline mode hides the inline HEX input on the trigger (it still appears inside the popover). */
  compact?: boolean;
  /** Hide the inline HEX input beside the trigger swatch (default false). */
  hideInlineHex?: boolean;
  /** Optional custom swatch shape class (e.g., rounded-full or rounded-lg). */
  swatchShapeClass?: string;
  /** Optional size class for preset swatches. */
  presetSizeClass?: string;
  /** Place the inline trigger swatch button directly next to presets on the same row. */
  inlineWithPresets?: boolean;
  /** Optional label text inside trigger button when no inline HEX input is shown. */
  triggerLabel?: string;
  /** Optional extra wrapper className. */
  className?: string;
}

interface HSV {
  h: number; // 0..360
  s: number; // 0..1
  v: number; // 0..1
}

const COMPLETE_HEX_RE = /^#[0-9A-F]{6}$/;
const SHORT_HEX_RE = /^#([0-9A-F]{3})$/;

export function normalizePickerHex(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned) return null;
  const withHash = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
  if (COMPLETE_HEX_RE.test(withHash)) return withHash;
  const short = SHORT_HEX_RE.exec(withHash);
  if (short) {
    const [r, g, b] = short[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return null;
}

function clamp(n: number, min: number, max: number): number {
  return n < min ? min : n > max ? max : n;
}

function hexToHsv(hex: string): HSV {
  const norm = normalizePickerHex(hex) ?? '#6366F1';
  const r = parseInt(norm.slice(1, 3), 16) / 255;
  const g = parseInt(norm.slice(3, 5), 16) / 255;
  const b = parseInt(norm.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

function hsvToHex({ h, s, v }: HSV): string {
  const c = v * s;
  const hp = ((h % 360) + 360) % 360 / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hp >= 0 && hp < 1) [r1, g1, b1] = [c, x, 0];
  else if (hp < 2) [r1, g1, b1] = [x, c, 0];
  else if (hp < 3) [r1, g1, b1] = [0, c, x];
  else if (hp < 4) [r1, g1, b1] = [0, x, c];
  else if (hp < 5) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  const m = v - c;
  const toByte = (n: number) =>
    Math.round(clamp((n + m) * 255, 0, 255))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toByte(r1)}${toByte(g1)}${toByte(b1)}`;
}

function getContrastIconColor(hex: string): string {
  const norm = normalizePickerHex(hex) ?? '#6366F1';
  const r = parseInt(norm.slice(1, 3), 16);
  const g = parseInt(norm.slice(3, 5), 16);
  const b = parseInt(norm.slice(5, 7), 16);
  // Relative perceptual luminance (YIQ)
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness >= 160 ? '#0F172A' : '#FFFFFF';
}

const POPOVER_WIDTH = 248;
const POPOVER_HEIGHT_ESTIMATE = 260;

/**
 * Reusable, lightweight, lag-free color picker with 2D saturation/brightness pad,
 * hue slider, synchronized HEX input, live swatch preview, and optional presets.
 *
 * Uses internal HSV state + requestAnimationFrame coalescing during dragging so
 * parent components and IndexedDB are never flooded on every pointer move.
 */
export const ColorPickerField: React.FC<ColorPickerFieldProps> = React.memo(({
  value,
  onChange,
  onCommit,
  presets,
  ariaLabel = 'Color picker',
  compact = false,
  hideInlineHex = false,
  swatchShapeClass = 'rounded-lg',
  presetSizeClass = 'h-6 w-6 rounded-full',
  inlineWithPresets = false,
  triggerLabel,
  className = '',
}) => {
  const prefersReduced = useReducedMotion();
  const safeValue = useMemo(() => normalizePickerHex(value) ?? '#6366F1', [value]);
  const [open, setOpen] = useState(false);
  const [hsv, setHsv] = useState<HSV>(() => hexToHsv(safeValue));
  const [hexDraft, setHexDraft] = useState<string>(safeValue);
  const [inlineDraft, setInlineDraft] = useState<string>(safeValue);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const padRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLDivElement>(null);
  const draggingPadRef = useRef(false);
  const draggingHueRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const pendingHexRef = useRef<string | null>(null);
  const lastEmittedHexRef = useRef<string>(safeValue);
  const hsvRef = useRef<HSV>(hsv);
  hsvRef.current = hsv;

  // Sync local state when external prop changes while not actively dragging
  useEffect(() => {
    if (draggingPadRef.current || draggingHueRef.current) return;
    if (safeValue !== lastEmittedHexRef.current || !open) {
      setHsv(hexToHsv(safeValue));
      setHexDraft(safeValue);
      setInlineDraft(safeValue);
      lastEmittedHexRef.current = safeValue;
    }
  }, [safeValue, open]);

  // Cancel any queued rAF on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const normalizedPresets = useMemo<ColorPresetOption[]>(() => {
    if (!presets || presets.length === 0) return [];
    return presets.map((p) => (typeof p === 'string' ? { value: p, label: p } : p));
  }, [presets]);

  const flushPendingChange = useCallback(() => {
    rafRef.current = null;
    const next = pendingHexRef.current;
    pendingHexRef.current = null;
    if (!next) return;
    if (next === lastEmittedHexRef.current) return;
    lastEmittedHexRef.current = next;
    onChange?.(next);
  }, [onChange]);

  const schedulePreviewEmit = useCallback(
    (hex: string) => {
      pendingHexRef.current = hex;
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(flushPendingChange);
      }
    },
    [flushPendingChange]
  );

  const commitHex = useCallback(
    (hex: string) => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      pendingHexRef.current = null;
      lastEmittedHexRef.current = hex;
      onChange?.(hex);
      onCommit?.(hex);
    },
    [onChange, onCommit]
  );

  // Position floating popover safely within viewport
  const updatePopoverPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;

    let left = rect.left;
    if (left + POPOVER_WIDTH > vw - margin) {
      left = Math.max(margin, vw - POPOVER_WIDTH - margin);
    }

    let top = rect.bottom + 8;
    if (top + POPOVER_HEIGHT_ESTIMATE > vh - margin) {
      const aboveTop = rect.top - POPOVER_HEIGHT_ESTIMATE - 8;
      if (aboveTop >= margin) {
        top = aboveTop;
      } else {
        top = Math.max(margin, vh - POPOVER_HEIGHT_ESTIMATE - margin);
      }
    }

    setPopoverPos({ top, left });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePopoverPosition();
    const onResizeOrScroll = () => updatePopoverPosition();
    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);
    return () => {
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
    };
  }, [open, updatePopoverPosition]);

  // Close popover on outside pointerdown or Escape key
  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target) || triggerRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside, true);
    document.addEventListener('keydown', handleKey, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutside, true);
      document.removeEventListener('keydown', handleKey, true);
    };
  }, [open]);

  const applyPadPointer = useCallback(
    (clientX: number, clientY: number, isFinal: boolean) => {
      const pad = padRef.current;
      if (!pad) return;
      const rect = pad.getBoundingClientRect();
      const s = clamp((clientX - rect.left) / rect.width, 0, 1);
      const v = clamp(1 - (clientY - rect.top) / rect.height, 0, 1);
      const nextHsv: HSV = { h: hsvRef.current.h, s, v };
      const nextHex = hsvToHex(nextHsv);
      setHsv(nextHsv);
      setHexDraft(nextHex);
      setInlineDraft(nextHex);
      if (isFinal) {
        commitHex(nextHex);
      } else {
        schedulePreviewEmit(nextHex);
      }
    },
    [commitHex, schedulePreviewEmit]
  );

  const applyHuePointer = useCallback(
    (clientX: number, isFinal: boolean) => {
      const bar = hueRef.current;
      if (!bar) return;
      const rect = bar.getBoundingClientRect();
      const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
      const nextHsv: HSV = { h: ratio * 360, s: hsvRef.current.s, v: hsvRef.current.v };
      const nextHex = hsvToHex(nextHsv);
      setHsv(nextHsv);
      setHexDraft(nextHex);
      setInlineDraft(nextHex);
      if (isFinal) {
        commitHex(nextHex);
      } else {
        schedulePreviewEmit(nextHex);
      }
    },
    [commitHex, schedulePreviewEmit]
  );

  const handlePadPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      draggingPadRef.current = true;
      applyPadPointer(e.clientX, e.clientY, false);
    },
    [applyPadPointer]
  );

  const handlePadPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggingPadRef.current) return;
      applyPadPointer(e.clientX, e.clientY, false);
    },
    [applyPadPointer]
  );

  const handlePadPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggingPadRef.current) return;
      draggingPadRef.current = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if capture was already released
      }
      applyPadPointer(e.clientX, e.clientY, true);
    },
    [applyPadPointer]
  );

  const handleHuePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      draggingHueRef.current = true;
      applyHuePointer(e.clientX, false);
    },
    [applyHuePointer]
  );

  const handleHuePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggingHueRef.current) return;
      applyHuePointer(e.clientX, false);
    },
    [applyHuePointer]
  );

  const handleHuePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggingHueRef.current) return;
      draggingHueRef.current = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if capture was already released
      }
      applyHuePointer(e.clientX, true);
    },
    [applyHuePointer]
  );

  const handleHexInputChange = useCallback(
    (rawInput: string, fromPopover: boolean) => {
      let formatted = rawInput.toUpperCase().replace(/[^#0-9A-F]/g, '');
      if (formatted && !formatted.startsWith('#')) {
        formatted = `#${formatted}`;
      }
      if (formatted.length > 7) formatted = formatted.slice(0, 7);

      if (fromPopover) setHexDraft(formatted);
      else setInlineDraft(formatted);

      if (COMPLETE_HEX_RE.test(formatted)) {
        const nextHsv = hexToHsv(formatted);
        setHsv(nextHsv);
        setHexDraft(formatted);
        setInlineDraft(formatted);
        commitHex(formatted);
      }
    },
    [commitHex]
  );

  const handleHexInputBlur = useCallback(
    (currentDraft: string) => {
      const norm = normalizePickerHex(currentDraft);
      if (norm) {
        setHsv(hexToHsv(norm));
        setHexDraft(norm);
        setInlineDraft(norm);
        if (norm !== lastEmittedHexRef.current) {
          commitHex(norm);
        }
      } else {
        setHexDraft(lastEmittedHexRef.current);
        setInlineDraft(lastEmittedHexRef.current);
      }
    },
    [commitHex]
  );

  const handlePresetClick = useCallback(
    (presetHex: string) => {
      const norm = normalizePickerHex(presetHex) ?? presetHex.toUpperCase();
      setHsv(hexToHsv(norm));
      setHexDraft(norm);
      setInlineDraft(norm);
      commitHex(norm);
    },
    [commitHex]
  );

  const activeHex = useMemo(() => hsvToHex(hsv), [hsv]);
  const hueColor = useMemo(() => hsvToHex({ h: hsv.h, s: 1, v: 1 }), [hsv.h]);
  const iconColor = useMemo(() => getContrastIconColor(activeHex), [activeHex]);
  const matchesPreset = useMemo(() => {
    if (normalizedPresets.length === 0) return false;
    return normalizedPresets.some(
      (p) => (normalizePickerHex(p.value) ?? p.value.toUpperCase()) === activeHex
    );
  }, [normalizedPresets, activeHex]);
  const isInlineSwatchTrigger = Boolean(inlineWithPresets && normalizedPresets.length > 0 && !triggerLabel);
  const showInlineHex = !compact && !hideInlineHex;

  const triggerButton = (
    <button
      ref={triggerRef}
      type="button"
      onClick={() => setOpen((prev) => !prev)}
      aria-label={ariaLabel}
      aria-expanded={open}
      aria-haspopup="dialog"
      title={`Custom color (${activeHex})`}
      style={isInlineSwatchTrigger ? { backgroundColor: activeHex } : undefined}
      className={`relative inline-flex shrink-0 cursor-pointer items-center justify-center transition-[transform,border-color,box-shadow] duration-150 focus:outline-none ${
        triggerLabel
          ? 'h-9 gap-2 rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--focus-ring)] focus:border-[var(--focus-ring)]'
          : isInlineSwatchTrigger
          ? `${presetSizeClass} p-0 hover:scale-105 ${
              !matchesPreset || open
                ? 'ring-2 ring-offset-2 ring-[var(--focus-ring)] ring-offset-[var(--surface-card)] scale-105'
                : 'border border-black/10 dark:border-white/15'
            }`
          : `h-8 w-10 overflow-hidden border border-[var(--input-border)] bg-[var(--app-background)] p-0 shadow-xs hover:border-[var(--focus-ring)] focus:border-[var(--focus-ring)] ${swatchShapeClass}`
      }`}
    >
      {isInlineSwatchTrigger ? (
        <Pencil
          className="h-3 w-3 pointer-events-none drop-shadow-[0_0.5px_1px_rgba(0,0,0,0.28)]"
          style={{ color: iconColor }}
          aria-hidden="true"
        />
      ) : (
        <>
          <span
            className={
              triggerLabel
                ? `relative inline-flex h-5 w-5 shrink-0 items-center justify-center border border-black/15 dark:border-white/20 ${swatchShapeClass}`
                : 'relative inline-flex h-full w-full items-center justify-center'
            }
            style={{ backgroundColor: activeHex }}
            aria-hidden="true"
          >
            <Pencil
              className="h-2.5 w-2.5 pointer-events-none drop-shadow-[0_0.5px_1px_rgba(0,0,0,0.28)]"
              style={{ color: iconColor }}
            />
          </span>
          {triggerLabel && <span>{triggerLabel}</span>}
        </>
      )}
    </button>
  );

  const popoverNode =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                key="color-picker-popover"
                ref={popoverRef}
                role="dialog"
                aria-label={ariaLabel}
                initial={prefersReduced ? { opacity: 0 } : POPOVER_OPTIC_VARIANTS.initial}
                animate={POPOVER_OPTIC_VARIANTS.animate}
                exit={prefersReduced ? { opacity: 0 } : POPOVER_OPTIC_VARIANTS.exit}
                transition={prefersReduced ? { duration: 0 } : SPRING_MODAL}
                style={{
                  position: 'fixed',
                  top: popoverPos.top,
                  left: popoverPos.left,
                  width: POPOVER_WIDTH,
                  zIndex: 9999,
                }}
                className="ld-popover origin-top-left rounded-xl border border-[var(--border-muted)] bg-[var(--surface-elevated)] p-3 shadow-2xl select-none"
              >
            {/* Header */}
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-primary)]">
                <Pipette className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Custom Color</span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close color picker"
                className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* 2D Saturation / Brightness Pad */}
            <div
              ref={padRef}
              onPointerDown={handlePadPointerDown}
              onPointerMove={handlePadPointerMove}
              onPointerUp={handlePadPointerUp}
              onPointerCancel={handlePadPointerUp}
              role="application"
              aria-label="Saturation and brightness picker"
              className="relative h-36 w-full cursor-crosshair overflow-hidden rounded-lg border border-black/15 dark:border-white/15 touch-none"
              style={{
                backgroundColor: hueColor,
                backgroundImage:
                  'linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)',
              }}
            >
              <span
                className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
                style={{
                  left: `${hsv.s * 100}%`,
                  top: `${(1 - hsv.v) * 100}%`,
                  backgroundColor: activeHex,
                }}
                aria-hidden="true"
              />
            </div>

            {/* Hue Slider */}
            <div
              ref={hueRef}
              onPointerDown={handleHuePointerDown}
              onPointerMove={handleHuePointerMove}
              onPointerUp={handleHuePointerUp}
              onPointerCancel={handleHuePointerUp}
              role="slider"
              tabIndex={0}
              aria-label="Hue"
              aria-valuemin={0}
              aria-valuemax={360}
              aria-valuenow={Math.round(hsv.h)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  const nextHsv = { ...hsvRef.current, h: (hsvRef.current.h + 355) % 360 };
                  const nextHex = hsvToHex(nextHsv);
                  setHsv(nextHsv);
                  setHexDraft(nextHex);
                  setInlineDraft(nextHex);
                  commitHex(nextHex);
                } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  const nextHsv = { ...hsvRef.current, h: (hsvRef.current.h + 5) % 360 };
                  const nextHex = hsvToHex(nextHsv);
                  setHsv(nextHsv);
                  setHexDraft(nextHex);
                  setInlineDraft(nextHex);
                  commitHex(nextHex);
                }
              }}
              className="relative mt-2.5 h-3.5 w-full cursor-pointer rounded-full border border-black/15 dark:border-white/15 touch-none focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              style={{
                background:
                  'linear-gradient(to right, #FF0000 0%, #FFFF00 17%, #00FF00 33%, #00FFFF 50%, #0000FF 67%, #FF00FF 83%, #FF0000 100%)',
              }}
            >
              <span
                className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
                style={{
                  left: `${(clamp(hsv.h, 0, 360) / 360) * 100}%`,
                  backgroundColor: hueColor,
                }}
                aria-hidden="true"
              />
            </div>

            {/* Live Preview Swatch + HEX Input */}
            <div className="mt-3 flex items-center gap-2">
              <span
                className="h-8 w-8 shrink-0 rounded-lg border border-black/15 dark:border-white/20"
                style={{ backgroundColor: activeHex }}
                aria-hidden="true"
              />
              <input
                type="text"
                value={hexDraft}
                maxLength={7}
                spellCheck={false}
                autoCapitalize="characters"
                aria-label={`${ariaLabel} hex code`}
                onChange={(e) => handleHexInputChange(e.target.value, true)}
                onBlur={() => handleHexInputBlur(hexDraft)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleHexInputBlur(hexDraft);
                    setOpen(false);
                  }
                }}
                className="min-w-0 flex-1 rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-1.5 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  handleHexInputBlur(hexDraft);
                  setOpen(false);
                }}
                aria-label="Apply color"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Preset Swatches inside popover (if provided) */}
            {normalizedPresets.length > 0 && (
              <div className="mt-3 border-t border-[var(--border-muted)] pt-2.5">
                <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                  Presets
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {normalizedPresets.map((p) => {
                    const pNorm = normalizePickerHex(p.value) ?? p.value.toUpperCase();
                    const isSelected = activeHex === pNorm;
                    return (
                      <button
                        key={pNorm}
                        type="button"
                        title={p.label || pNorm}
                        aria-label={p.label ? `Preset ${p.label}` : `Preset ${pNorm}`}
                        onClick={() => handlePresetClick(pNorm)}
                        className={`h-6 w-6 rounded-full border border-black/15 dark:border-white/20 cursor-pointer transition-transform hover:scale-110 ${
                          isSelected
                            ? 'ring-2 ring-offset-2 ring-[var(--focus-ring)] ring-offset-[var(--surface-elevated)]'
                            : ''
                        }`}
                        style={{ backgroundColor: pNorm }}
                      />
                    );
                  })}
                </div>
              </div>
            )}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <div className={`space-y-2 ${className}`}>
      {normalizedPresets.length > 0 && inlineWithPresets ? (
        <div className="flex flex-wrap items-center gap-2">
          {normalizedPresets.map((p) => {
            const pNorm = normalizePickerHex(p.value) ?? p.value.toUpperCase();
            const isSelected = activeHex === pNorm;
            return (
              <button
                key={pNorm}
                type="button"
                title={p.label || pNorm}
                aria-label={p.label || pNorm}
                onClick={() => handlePresetClick(pNorm)}
                className={`${presetSizeClass} shrink-0 cursor-pointer transition-transform hover:scale-105 ${
                  isSelected
                    ? 'ring-2 ring-offset-2 ring-[var(--focus-ring)] ring-offset-[var(--surface-card)] scale-105'
                    : 'border border-black/10 dark:border-white/15'
                }`}
                style={{ backgroundColor: pNorm }}
              />
            );
          })}
          {triggerButton}
          {showInlineHex && (
            <input
              type="text"
              value={inlineDraft}
              maxLength={7}
              spellCheck={false}
              autoCapitalize="characters"
              aria-label={`${ariaLabel} hex code`}
              onChange={(e) => handleHexInputChange(e.target.value, false)}
              onBlur={() => handleHexInputBlur(inlineDraft)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleHexInputBlur(inlineDraft);
                }
              }}
              className="w-[5.75rem] rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2 py-1 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
            />
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {triggerButton}
          {showInlineHex && (
            <input
              type="text"
              value={inlineDraft}
              maxLength={7}
              spellCheck={false}
              autoCapitalize="characters"
              aria-label={`${ariaLabel} hex code`}
              onChange={(e) => handleHexInputChange(e.target.value, false)}
              onBlur={() => handleHexInputBlur(inlineDraft)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleHexInputBlur(inlineDraft);
                }
              }}
              className="w-24 rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] px-2.5 py-1.5 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
            />
          )}
        </div>
      )}
      {popoverNode}
    </div>
  );
});
