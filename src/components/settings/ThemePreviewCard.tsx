import React, { useMemo } from 'react';
import { Check, Copy, RotateCcw } from 'lucide-react';
import { CustomColorPalette } from '../../types';
import {
  ensureReadableText,
  getReadableOnColor,
  hexToRgba,
} from '../../lib/themes';

export interface ThemePreviewCardProps {
  mode: 'light' | 'dark';
  palette: CustomColorPalette;
  tokens: Record<string, string>;
  activePresetName: string | null;
  isCustom: boolean;
  isDefault: boolean;
  copiedCss: boolean;
  onCopyCss: () => void;
  onResetDefaults: () => void;
}

export const ThemePreviewCard: React.FC<ThemePreviewCardProps> = React.memo(({
  mode,
  palette,
  tokens,
  activePresetName,
  isCustom,
  isDefault,
  copiedCss,
  onCopyCss,
  onResetDefaults,
}) => {
  const isDark = mode === 'dark';

  const contrastColors = useMemo(() => {
    const primaryFg = tokens['--accent-primary-fg'] || getReadableOnColor(palette.accentPrimary);
    const accent2Text = ensureReadableText(palette.accentSecondary, palette.surfaceCard, isDark);
    const accent2SoftBg = hexToRgba(palette.accentSecondary, isDark ? 0.16 : 0.12);
    const highlightFg = tokens['--accent-highlight-fg'] || getReadableOnColor(palette.accentHighlight);
    const successText = tokens['--color-success-text'] || ensureReadableText(palette.successColor, palette.surfaceCard, isDark);
    const warningText = tokens['--color-warning-text'] || ensureReadableText(palette.warningColor, palette.surfaceCard, isDark);
    const errorText = tokens['--color-error-text'] || ensureReadableText(palette.errorColor, palette.surfaceCard, isDark);
    const activeNavText = ensureReadableText(palette.textPrimary, palette.sidebarBackground, isDark);

    // Ensure Reset / Copy CSS controls inside the preview topbar stay legible on any topbar background
    const topbarFg = ensureReadableText(palette.textPrimary, palette.topbarBackground, isDark);
    const topbarMuted = ensureReadableText(palette.textSecondary, palette.topbarBackground, isDark);
    const topbarControlBg = hexToRgba(topbarFg, isDark ? 0.08 : 0.05);
    const topbarControlBorder = hexToRgba(topbarFg, isDark ? 0.18 : 0.16);

    return {
      primaryFg,
      accent2Text,
      accent2SoftBg,
      highlightFg,
      successText,
      warningText,
      errorText,
      activeNavText,
      topbarFg,
      topbarMuted,
      topbarControlBg,
      topbarControlBorder,
    };
  }, [isDark, palette, tokens]);

  return (
    <div className="ld-preview-sticky sticky top-0 z-20 -mx-1 px-1 pt-1 pb-2.5 bg-[var(--surface-card)]/95 backdrop-blur-md">
      <div
        className="overflow-hidden rounded-xl border shadow-sm transition-colors"
        style={{
          backgroundColor: palette.appBackground,
          borderColor: palette.borderMuted,
          color: palette.textPrimary,
        }}
      >
        <div className="flex min-h-[124px]">
          {/* Mini Sidebar */}
          <aside
            aria-label="Preview sidebar"
            className="hidden sm:flex w-36 shrink-0 flex-col justify-between border-r p-3"
            style={{
              backgroundColor: palette.sidebarBackground,
              borderColor: palette.borderMuted,
            }}
          >
            <nav className="space-y-1">
              <div
                className="rounded-md px-2.5 py-1.5 text-[11px] font-semibold truncate"
                style={{
                  backgroundColor: hexToRgba(palette.accentPrimary, isDark ? 0.2 : 0.12),
                  color: contrastColors.activeNavText,
                }}
              >
                Dashboard
              </div>
              <div
                className="px-2.5 py-1 text-[11px] truncate"
                style={{ color: palette.textSecondary }}
              >
                Calendar
              </div>
              <div
                className="px-2.5 py-1 text-[11px] truncate"
                style={{ color: palette.textSecondary }}
              >
                Notes
              </div>
            </nav>

            <span
              className="px-2.5 text-[10px] font-mono font-medium uppercase tracking-wider truncate"
              style={{ color: palette.textSecondary }}
            >
              {mode.toUpperCase()} PREVIEW
            </span>
          </aside>

          {/* Main Preview Area */}
          <div className="flex-1 min-w-0 flex flex-col">
            {/* Topbar with Actions */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2.5"
              style={{
                backgroundColor: palette.topbarBackground,
                borderColor: palette.borderMuted,
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="text-xs font-semibold truncate"
                  style={{ color: contrastColors.topbarFg }}
                >
                  {activePresetName ?? 'Live Palette Preview'}
                </span>
                {isCustom ? (
                  <span
                    className="rounded px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: palette.accentHighlight,
                      color: contrastColors.highlightFg,
                    }}
                  >
                    Custom
                  </span>
                ) : (
                  <span
                    className="hidden md:inline text-[11px] whitespace-nowrap shrink-0"
                    style={{ color: contrastColors.topbarMuted }}
                  >
                    {mode === 'dark' ? 'Dark' : 'Light'}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onCopyCss}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium transition-opacity hover:opacity-85 cursor-pointer whitespace-nowrap shrink-0"
                  style={{
                    backgroundColor: contrastColors.topbarControlBg,
                    borderColor: contrastColors.topbarControlBorder,
                    color: contrastColors.topbarFg,
                  }}
                >
                  {copiedCss ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedCss ? 'Copied' : 'Copy CSS'}
                </button>

                <button
                  type="button"
                  disabled={isDefault}
                  onClick={onResetDefaults}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium transition-opacity hover:opacity-85 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
                  style={{
                    backgroundColor: contrastColors.topbarControlBg,
                    borderColor: contrastColors.topbarControlBorder,
                    color: contrastColors.topbarFg,
                  }}
                >
                  <RotateCcw className="h-3 w-3" />
                  <span className="hidden sm:inline">Reset to Default</span>
                  <span className="sm:hidden">Reset</span>
                </button>
              </div>
            </div>

            {/* Body Preview Cards */}
            <div className="grid flex-1 grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto] gap-2.5 p-3 items-stretch">
              {/* Surface Card + Accent 2 */}
              <div
                className="flex flex-col justify-between gap-2 rounded-lg border p-3"
                style={{
                  backgroundColor: palette.surfaceCard,
                  borderColor: palette.borderMuted,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-xs font-semibold truncate"
                    style={{ color: palette.textPrimary }}
                  >
                    Surface Card
                  </span>
                  <span
                    className="rounded px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: contrastColors.accent2SoftBg,
                      color: contrastColors.accent2Text,
                    }}
                  >
                    Accent 2
                  </span>
                </div>
                <p
                  className="text-[11px] leading-snug"
                  style={{ color: palette.textSecondary }}
                >
                  Secondary muted text, surfaces, and divider preview.
                </p>
              </div>

              {/* Status Chips + Primary Action */}
              <div
                className="flex flex-col justify-between gap-2.5 rounded-lg border p-3"
                style={{
                  backgroundColor: palette.surfaceCard,
                  borderColor: palette.borderMuted,
                }}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className="rounded px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap"
                    style={{
                      backgroundColor: hexToRgba(palette.successColor, isDark ? 0.18 : 0.14),
                      color: contrastColors.successText,
                    }}
                  >
                    Success
                  </span>
                  <span
                    className="rounded px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap"
                    style={{
                      backgroundColor: hexToRgba(palette.warningColor, isDark ? 0.18 : 0.16),
                      color: contrastColors.warningText,
                    }}
                  >
                    Warning
                  </span>
                  <span
                    className="rounded px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap"
                    style={{
                      backgroundColor: hexToRgba(palette.errorColor, isDark ? 0.18 : 0.12),
                      color: contrastColors.errorText,
                    }}
                  >
                    Error
                  </span>
                  <span
                    className="rounded px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap"
                    style={{
                      backgroundColor: palette.accentHighlight,
                      color: contrastColors.highlightFg,
                    }}
                  >
                    Highlight
                  </span>
                </div>

                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-hidden="true"
                    className="rounded-md px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap pointer-events-none"
                    style={{
                      backgroundColor: palette.accentPrimary,
                      color: contrastColors.primaryFg,
                    }}
                  >
                    Primary Action
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
