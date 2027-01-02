import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Pipette,
  RotateCcw,
} from 'lucide-react';
import { getContrastRatio, getReadableOnColor, normalizeHex } from '../../lib/themes';
import {
  THEME_TOKEN_BY_KEY,
  THEME_TOKEN_CONFIG,
  ThemeColorTokens,
  ThemeTokenKey,
} from '../../lib/themeTokenConfig';

export interface ThemeTokenInspectorProps {
  mode: 'light' | 'dark';
  selectedToken: ThemeTokenKey | null;
  currentColors: ThemeColorTokens;
  defaultColors: ThemeColorTokens;
  overriddenTokens?: Partial<Record<ThemeTokenKey, boolean>>;
  recentSwatches: string[];
  onSelectToken: (token: ThemeTokenKey | null) => void;
  onPreviewColor: (token: ThemeTokenKey, hex: string) => void;
  onCommitColor: (token: ThemeTokenKey, hex: string) => void;
  onResetToken: (token: ThemeTokenKey) => void;
  onFixTextContrast: () => void;
}

const VALID_HEX_INPUT_RE = /^#?(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function tryNormalizeHexInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!VALID_HEX_INPUT_RE.test(trimmed)) return null;
  return normalizeHex(trimmed, '');
}

function formatRatio(ratio: number): string {
  return `${ratio.toFixed(2)}:1`;
}

export const ThemeTokenInspector: React.FC<ThemeTokenInspectorProps> = React.memo(({
  mode,
  selectedToken,
  currentColors,
  defaultColors,
  overriddenTokens,
  recentSwatches,
  onSelectToken,
  onPreviewColor,
  onCommitColor,
  onResetToken,
  onFixTextContrast,
}) => {
  const meta = selectedToken ? THEME_TOKEN_BY_KEY[selectedToken] : null;
  const activeHex = selectedToken ? currentColors[selectedToken] : '#6366F1';
  const defaultHex = selectedToken ? defaultColors[selectedToken] : '#6366F1';
  const isSessionOverridden = Boolean(selectedToken && overriddenTokens?.[selectedToken]);
  const isEdited = Boolean(
    selectedToken &&
      (activeHex.toUpperCase() !== defaultHex.toUpperCase() || isSessionOverridden)
  );

  const [hexDraft, setHexDraft] = useState<string>(activeHex);
  const [invalidInputHint, setInvalidInputHint] = useState(false);

  // Coalesce native color picker input events to animation frames while dragging
  const rafRef = useRef<number | null>(null);
  const pendingPreviewRef = useRef<{ token: ThemeTokenKey; hex: string } | null>(null);
  const onPreviewRef = useRef(onPreviewColor);
  onPreviewRef.current = onPreviewColor;

  useEffect(() => {
    setHexDraft(activeHex);
    setInvalidInputHint(false);
  }, [activeHex, selectedToken]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const schedulePreview = useCallback((token: ThemeTokenKey, hex: string) => {
    pendingPreviewRef.current = { token, hex };
    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        const pending = pendingPreviewRef.current;
        pendingPreviewRef.current = null;
        if (pending) {
          onPreviewRef.current(pending.token, pending.hex);
        }
      });
    }
  }, []);

  const flushAndCommit = useCallback(
    (token: ThemeTokenKey, hex: string) => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      pendingPreviewRef.current = null;
      onCommitColor(token, hex);
    },
    [onCommitColor]
  );

  const handleNativeColorInput = useCallback(
    (e: React.FormEvent<HTMLInputElement>) => {
      if (!selectedToken) return;
      const nextHex = e.currentTarget.value.toUpperCase();
      setHexDraft(nextHex);
      setInvalidInputHint(false);
      schedulePreview(selectedToken, nextHex);
    },
    [selectedToken, schedulePreview]
  );

  const handleNativeColorChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (!selectedToken) return;
      const nextHex = e.target.value.toUpperCase();
      setHexDraft(nextHex);
      setInvalidInputHint(false);
      flushAndCommit(selectedToken, nextHex);
    },
    [selectedToken, flushAndCommit]
  );

  const handleHexChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (!selectedToken) return;
      const raw = e.target.value;
      const sanitized = raw.toUpperCase().replace(/[^#0-9A-F]/g, '').slice(0, 7);
      setHexDraft(sanitized);

      const fullMatch = /^#?[0-9A-F]{6}$/.exec(sanitized.trim());
      if (fullMatch) {
        const normalized = normalizeHex(sanitized, activeHex);
        setInvalidInputHint(false);
        flushAndCommit(selectedToken, normalized);
      } else {
        setInvalidInputHint(sanitized.length > 0);
      }
    },
    [selectedToken, activeHex, flushAndCommit]
  );

  const commitHexDraft = useCallback(() => {
    if (!selectedToken) return;
    const normalized = tryNormalizeHexInput(hexDraft);
    if (normalized) {
      setHexDraft(normalized);
      setInvalidInputHint(false);
      if (normalized !== activeHex.toUpperCase()) {
        flushAndCommit(selectedToken, normalized);
      }
    } else {
      // Reject invalid strings safely without breaking active state
      setHexDraft(activeHex);
      setInvalidInputHint(false);
    }
  }, [selectedToken, hexDraft, activeHex, flushAndCommit]);

  const handleHexKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitHexDraft();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setHexDraft(activeHex);
        setInvalidInputHint(false);
      }
    },
    [commitHexDraft, activeHex]
  );

  const presetSwatches = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const { key } of THEME_TOKEN_CONFIG) {
      const hex = defaultColors[key].toUpperCase();
      if (!seen.has(hex)) {
        seen.add(hex);
        out.push(hex);
      }
    }
    return out;
  }, [defaultColors]);

  const filteredRecentSwatches = useMemo(() => {
    const presetSet = new Set(presetSwatches);
    return recentSwatches
      .map((s) => s.toUpperCase())
      .filter((s, idx, arr) => arr.indexOf(s) === idx && !presetSet.has(s))
      .slice(0, 6);
  }, [recentSwatches, presetSwatches]);

  const contrastReport = useMemo(() => {
    const textOnCard = getContrastRatio(currentColors.textMain, currentColors.cardBg);
    const textOnCanvas = getContrastRatio(currentColors.textMain, currentColors.canvasBg);
    const textOnAccent = getContrastRatio(currentColors.textMain, currentColors.primaryAccent);
    const buttonInk = getReadableOnColor(currentColors.primaryAccent);
    const buttonInkOnAccent = getContrastRatio(buttonInk, currentColors.primaryAccent);

    return {
      textOnCard,
      textOnCanvas,
      textOnAccent,
      buttonInk,
      buttonInkOnAccent,
      needsTextFix: textOnCard < 4.5 || textOnCanvas < 4.5,
    };
  }, [currentColors]);

  const currentIdx = selectedToken
    ? THEME_TOKEN_CONFIG.findIndex((item) => item.key === selectedToken)
    : -1;

  const stepToken = useCallback(
    (delta: -1 | 1) => {
      const count = THEME_TOKEN_CONFIG.length;
      const baseIdx = currentIdx >= 0 ? currentIdx : 0;
      const nextIdx = (baseIdx + delta + count) % count;
      onSelectToken(THEME_TOKEN_CONFIG[nextIdx].key);
    },
    [currentIdx, onSelectToken]
  );

  if (!selectedToken || !meta) {
    return (
      <aside
        aria-label="Theme token inspector"
        className="ld-inner-tile flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[var(--border-muted)] bg-[var(--app-background)] p-5 text-center"
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]">
          <Pipette className="h-4.5 w-4.5" />
        </div>
        <div className="space-y-1 max-w-xs">
          <h4 className="text-xs font-semibold text-[var(--text-primary)]">
            No Color Token Selected
          </h4>
          <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
            Click any region in the live canvas or select a token from the strip to edit its color, swatches, and contrast.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onSelectToken('primaryAccent')}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer whitespace-nowrap"
        >
          Inspect Primary Accent
        </button>
      </aside>
    );
  }

  return (
    <aside
      aria-label="Theme token inspector"
      className="ld-inner-tile flex flex-col justify-between gap-4 rounded-xl border border-[var(--border-muted)] bg-[var(--app-background)] p-4"
    >
      {/* Header: Section · Token + Prev/Next */}
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
              <span className="font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]">
                {meta.groupTitle}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[10px]">{meta.cssVar}</span>
            </div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                {meta.label}
              </h4>
              {isEdited && (
                <span className="rounded bg-[var(--accent-primary)]/14 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] whitespace-nowrap">
                  {isSessionOverridden ? 'Overridden' : 'Edited'}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => stepToken(-1)}
              aria-label="Previous color token"
              title="Previous color token"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-1 font-mono text-[10px] text-[var(--text-secondary)] tabular-nums">
              {currentIdx + 1}/{THEME_TOKEN_CONFIG.length}
            </span>
            <button
              type="button"
              onClick={() => stepToken(1)}
              aria-label="Next color token"
              title="Next color token"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <p className="text-[11px] leading-snug text-[var(--text-secondary)]">
          {meta.hint}
        </p>
      </div>

      {/* Native Color Picker + Hex Text Input + Per-Token Reset */}
      <div className="space-y-2 border-t border-[var(--border-muted)]/70 pt-3">
        <div className="flex items-center gap-2.5">
          <label
            className="relative flex h-10 w-12 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-[var(--input-border)] shadow-xs focus-within:ring-2 focus-within:ring-[var(--focus-ring)]"
            style={{ backgroundColor: activeHex }}
            title={`Pick ${meta.label} color`}
          >
            <input
              type="color"
              value={activeHex}
              onInput={handleNativeColorInput}
              onChange={handleNativeColorChange}
              aria-label={`${meta.label} color picker`}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
            <Pipette
              className="h-3.5 w-3.5 pointer-events-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.3)]"
              style={{ color: getReadableOnColor(activeHex) }}
              aria-hidden="true"
            />
          </label>

          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={hexDraft}
              maxLength={7}
              spellCheck={false}
              autoCapitalize="characters"
              aria-label={`${meta.label} hex value`}
              onChange={handleHexChange}
              onBlur={commitHexDraft}
              onKeyDown={handleHexKeyDown}
              placeholder="#RRGGBB"
              className={`h-10 w-full rounded-lg border bg-[var(--surface-card)] px-3 font-mono text-xs font-medium text-[var(--text-primary)] tabular-nums focus:outline-none ${
                invalidInputHint
                  ? 'border-[var(--color-warning)] focus:border-[var(--color-warning)]'
                  : 'border-[var(--input-border)] focus:border-[var(--focus-ring)]'
              }`}
            />
          </div>

          <button
            type="button"
            disabled={!isEdited}
            onClick={() => onResetToken(selectedToken)}
            title={`Reset ${meta.label} to ${defaultHex}`}
            aria-label={`Reset ${meta.label} to ${defaultHex}`}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] px-2.5 text-[11px] font-medium text-[var(--text-strong)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--text-secondary)]">
          <span className="font-mono tabular-nums">
            Baseline ({mode}): {defaultHex}
          </span>
          {invalidInputHint && (
            <span className="text-[var(--color-warning-text)]">
              Enter 3 or 6 hex digits (#RGB / #RRGGBB)
            </span>
          )}
        </div>
      </div>

      {/* Quick Swatches: Preset Palette + Recent Edits */}
      <div className="space-y-2.5 border-t border-[var(--border-muted)]/70 pt-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Preset Swatches
            </span>
            <span className="text-[10px] text-[var(--text-secondary)]">
              One-click apply
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {presetSwatches.map((hex) => {
              const selected = activeHex.toUpperCase() === hex;
              return (
                <button
                  key={hex}
                  type="button"
                  onClick={() => flushAndCommit(selectedToken, hex)}
                  title={`Apply ${hex}`}
                  aria-label={`Apply preset swatch ${hex}`}
                  className={`h-6 w-6 rounded-md border border-black/15 dark:border-white/20 transition-transform hover:scale-110 cursor-pointer ${
                    selected
                      ? 'ring-2 ring-[var(--focus-ring)] ring-offset-1 ring-offset-[var(--app-background)] scale-105'
                      : ''
                  }`}
                  style={{ backgroundColor: hex }}
                />
              );
            })}
          </div>
        </div>

        {filteredRecentSwatches.length > 0 && (
          <div className="space-y-1.5">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Recent Edits
            </span>
            <div className="flex flex-wrap gap-1.5">
              {filteredRecentSwatches.map((hex) => {
                const selected = activeHex.toUpperCase() === hex;
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => flushAndCommit(selectedToken, hex)}
                    title={`Apply recent ${hex}`}
                    aria-label={`Apply recent color ${hex}`}
                    className={`h-6 w-6 rounded-md border border-black/15 dark:border-white/20 transition-transform hover:scale-110 cursor-pointer ${
                      selected
                        ? 'ring-2 ring-[var(--focus-ring)] ring-offset-1 ring-offset-[var(--app-background)] scale-105'
                        : ''
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Live Contrast Verification */}
      <div className="space-y-2 border-t border-[var(--border-muted)]/70 pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Readability &amp; Contrast
          </span>
          {contrastReport.needsTextFix && (
            <button
              type="button"
              onClick={onFixTextContrast}
              className="rounded-md bg-[var(--accent-primary)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer whitespace-nowrap"
            >
              Fix Text Contrast
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[10px]">
          <div className="flex items-center justify-between gap-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)] px-2 py-1.5">
            <span className="text-[var(--text-secondary)] truncate">Text / Card</span>
            <span
              className={`inline-flex items-center gap-1 font-mono font-semibold tabular-nums shrink-0 ${
                contrastReport.textOnCard >= 4.5
                  ? 'text-[var(--color-success-text)]'
                  : 'text-[var(--color-warning-text)]'
              }`}
            >
              {contrastReport.textOnCard >= 4.5 ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <AlertTriangle className="h-3 w-3" />
              )}
              {formatRatio(contrastReport.textOnCard)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)] px-2 py-1.5">
            <span className="text-[var(--text-secondary)] truncate">Text / Canvas</span>
            <span
              className={`inline-flex items-center gap-1 font-mono font-semibold tabular-nums shrink-0 ${
                contrastReport.textOnCanvas >= 4.5
                  ? 'text-[var(--color-success-text)]'
                  : 'text-[var(--color-warning-text)]'
              }`}
            >
              {contrastReport.textOnCanvas >= 4.5 ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <AlertTriangle className="h-3 w-3" />
              )}
              {formatRatio(contrastReport.textOnCanvas)}
            </span>
          </div>

          <div
            className="flex items-center justify-between gap-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)] px-2 py-1.5"
            title={`Main Text on Primary Accent: ${formatRatio(contrastReport.textOnAccent)} · Auto button ink (${contrastReport.buttonInk}) on Primary Accent: ${formatRatio(contrastReport.buttonInkOnAccent)}`}
          >
            <span className="text-[var(--text-secondary)] truncate">Text / Accent</span>
            <span
              className={`inline-flex items-center gap-1 font-mono font-semibold tabular-nums shrink-0 ${
                contrastReport.textOnAccent >= 3.0
                  ? 'text-[var(--color-success-text)]'
                  : 'text-[var(--text-primary)]'
              }`}
            >
              {formatRatio(contrastReport.textOnAccent)}
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
});
