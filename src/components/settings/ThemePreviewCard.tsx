import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, MousePointerClick, RotateCcw } from 'lucide-react';
import {
  ensureReadableText,
  getReadableOnColor,
  hexToRgba,
} from '../../lib/themes';
import {
  THEME_TOKEN_BY_KEY,
  THEME_TOKEN_GROUPS,
  ThemeColorTokens,
  ThemeTokenKey,
  applyThemeTokens,
  themeTokensToPalette,
} from '../../lib/themeTokenConfig';

export interface ThemePreviewCardProps {
  mode: 'light' | 'dark';
  currentColors: ThemeColorTokens;
  defaultColors: ThemeColorTokens;
  overriddenTokens?: Partial<Record<ThemeTokenKey, boolean>>;
  tokens: Record<string, string>;
  selectedToken: ThemeTokenKey | null;
  onSelectToken: (token: ThemeTokenKey | null) => void;
  activePresetName: string | null;
  isCustom: boolean;
  isDefault: boolean;
  copiedCss: boolean;
  onCopyCss: () => void;
  onResetDefaults: () => void;
}

export const ThemePreviewCard: React.FC<ThemePreviewCardProps> = React.memo(({
  mode,
  currentColors,
  defaultColors,
  overriddenTokens,
  tokens,
  selectedToken,
  onSelectToken,
  activePresetName,
  isCustom,
  isDefault,
  copiedCss,
  onCopyCss,
  onResetDefaults,
}) => {
  const isDark = mode === 'dark';
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const [hoveredToken, setHoveredToken] = useState<ThemeTokenKey | null>(null);

  useEffect(() => {
    applyThemeTokens(canvasWrapperRef.current, currentColors);
  }, [currentColors]);

  const palette = useMemo(() => themeTokensToPalette(currentColors), [currentColors]);

  const contrastColors = useMemo(() => {
    const primaryFg = tokens['--accent-primary-fg'] || getReadableOnColor(palette.accentPrimary);
    const accent2Text = ensureReadableText(palette.accentSecondary, palette.surfaceCard, isDark);
    const accent2SoftBg = hexToRgba(palette.accentSecondary, isDark ? 0.16 : 0.12);
    const highlightFg = tokens['--accent-highlight-fg'] || getReadableOnColor(palette.accentHighlight);
    const successText = tokens['--color-success-text'] || ensureReadableText(palette.successColor, palette.surfaceCard, isDark);
    const warningText = tokens['--color-warning-text'] || ensureReadableText(palette.warningColor, palette.surfaceCard, isDark);
    const errorText = tokens['--color-error-text'] || ensureReadableText(palette.errorColor, palette.surfaceCard, isDark);
    const activeNavText = ensureReadableText(palette.textPrimary, palette.sidebarBackground, isDark);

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

  const handleCanvasKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onSelectToken(null);
      }
    },
    [onSelectToken]
  );

  const getZoneProps = useCallback(
    (token: ThemeTokenKey, extraClass = '') => {
      const meta = THEME_TOKEN_BY_KEY[token];
      const isSelected = selectedToken === token;
      const isHovered = hoveredToken === token && !isSelected;

      const ringClass = isSelected
        ? 'ring-2 ring-[var(--accent-primary)] ring-offset-1 ring-offset-[var(--bg-canvas)] shadow-xs'
        : isHovered
        ? 'ring-1 ring-dashed ring-[var(--accent-primary)]/80'
        : '';

      return {
        'data-token': token,
        'data-selected': isSelected ? 'true' : undefined,
        role: 'button' as const,
        tabIndex: 0,
        'aria-pressed': isSelected,
        'aria-label': `Edit ${meta.label} (${meta.groupTitle})`,
        title: `${meta.groupTitle} · ${meta.label}`,
        className: `transition-shadow duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${ringClass} ${extraClass}`.trim(),
        onMouseEnter: (e: React.MouseEvent) => {
          e.stopPropagation();
          setHoveredToken(token);
        },
        onMouseLeave: (e: React.MouseEvent) => {
          e.stopPropagation();
          setHoveredToken((prev) => (prev === token ? null : prev));
        },
        onClick: (e: React.MouseEvent) => {
          e.stopPropagation();
          onSelectToken(token);
        },
        onKeyDown: (e: React.KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            onSelectToken(token);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onSelectToken(null);
          }
        },
      };
    },
    [hoveredToken, onSelectToken, selectedToken]
  );

  const activeBannerMeta = hoveredToken
    ? THEME_TOKEN_BY_KEY[hoveredToken]
    : selectedToken
    ? THEME_TOKEN_BY_KEY[selectedToken]
    : null;

  return (
    <div
      ref={canvasWrapperRef}
      onKeyDown={handleCanvasKeyDown}
      className="ld-inner-tile flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-muted)] bg-[var(--app-background)] p-3 sm:p-3.5"
    >
      {/* Top guidance & live hover indicator */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-1.5 min-w-0 text-[11px] text-[var(--text-secondary)]">
          <MousePointerClick className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]" />
          {activeBannerMeta ? (
            <span className="truncate">
              {hoveredToken ? 'Hovering' : 'Selected'}:{' '}
              <strong className="font-semibold text-[var(--text-primary)]">
                {activeBannerMeta.groupTitle} · {activeBannerMeta.label}
              </strong>
            </span>
          ) : (
            <span className="truncate">
              Click any zone in the live workspace below to inspect and edit its color.
            </span>
          )}
        </div>
        {activeBannerMeta && (
          <span className="font-mono text-[10px] text-[var(--text-secondary)] tabular-nums shrink-0">
            {currentColors[activeBannerMeta.key]}
          </span>
        )}
      </div>

      {/* Interactive Workspace Mockup */}
      <div
        className="overflow-hidden rounded-xl border shadow-xs transition-colors"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-color)',
          color: 'var(--text-main)',
        }}
      >
        <div className="flex min-h-[208px]">
          {/* Selectable Sidebar */}
          <aside
            {...getZoneProps(
              'sidebarBg',
              'hidden sm:flex w-36 shrink-0 flex-col justify-between border-r p-3'
            )}
            style={{
              backgroundColor: 'var(--bg-sidebar)',
              borderColor: 'var(--border-color)',
            }}
          >
            <nav className="space-y-1">
              <div
                className="rounded-md px-2.5 py-1.5 text-[11px] font-semibold truncate"
                style={{
                  backgroundColor: hexToRgba(currentColors.primaryAccent, isDark ? 0.2 : 0.12),
                  color: contrastColors.activeNavText,
                }}
              >
                Dashboard
              </div>
              <div
                className="px-2.5 py-1 text-[11px] truncate"
                style={{ color: 'var(--text-muted)' }}
              >
                Calendar
              </div>
              <div
                className="px-2.5 py-1 text-[11px] truncate"
                style={{ color: 'var(--text-muted)' }}
              >
                Notes
              </div>
            </nav>

            <span
              className="px-2.5 text-[10px] font-mono font-medium uppercase tracking-wider truncate"
              style={{ color: 'var(--text-muted)' }}
            >
              {mode.toUpperCase()} CANVAS
            </span>
          </aside>

          {/* Main Preview Area */}
          <div className="flex-1 min-w-0 flex flex-col">
            {/* Selectable Topbar with Preserved Preset Title + Copy CSS / Reset Actions */}
            <div
              {...getZoneProps(
                'topbarBg',
                'flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2.5'
              )}
              style={{
                backgroundColor: 'var(--bg-topbar)',
                borderColor: 'var(--border-color)',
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
                      backgroundColor: 'var(--accent-highlight)',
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

              <div
                className="flex items-center gap-1.5 shrink-0"
                onClick={(e) => e.stopPropagation()}
                onMouseEnter={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCopyCss();
                  }}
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
                  onClick={(e) => {
                    e.stopPropagation();
                    onResetDefaults();
                  }}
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

            {/* Selectable Workspace Canvas Backdrop */}
            <div
              {...getZoneProps(
                'canvasBg',
                'flex flex-1 flex-col justify-between gap-2.5 p-3'
              )}
              style={{ backgroundColor: 'var(--bg-canvas)' }}
            >
              {/* Cards Row */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 items-stretch flex-1">
                {/* Surface Card + Typography + Accent 2 */}
                <div
                  {...getZoneProps(
                    'cardBg',
                    'flex flex-col justify-between gap-2.5 rounded-lg border p-3'
                  )}
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-color)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      {...getZoneProps(
                        'textMain',
                        'rounded px-1 -mx-1 py-0.5 text-xs font-semibold truncate'
                      )}
                      style={{ color: 'var(--text-main)' }}
                    >
                      Surface Card
                    </span>
                    <button
                      type="button"
                      {...getZoneProps(
                        'secondaryAccent',
                        'rounded px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap shrink-0 border border-transparent'
                      )}
                      style={{
                        backgroundColor: contrastColors.accent2SoftBg,
                        color: contrastColors.accent2Text,
                      }}
                    >
                      Accent 2
                    </button>
                  </div>

                  <p
                    {...getZoneProps(
                      'textMuted',
                      'rounded px-1 -mx-1 py-0.5 text-[11px] leading-snug text-left'
                    )}
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Secondary muted text, surfaces, and divider preview.
                  </p>
                </div>

                {/* Status Chips + Highlight + Primary Action */}
                <div
                  {...getZoneProps(
                    'cardBg',
                    'flex flex-col justify-between gap-2.5 rounded-lg border p-3'
                  )}
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-color)',
                  }}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      {...getZoneProps(
                        'statusSuccess',
                        'rounded px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap'
                      )}
                      style={{
                        backgroundColor: hexToRgba(currentColors.statusSuccess, isDark ? 0.18 : 0.14),
                        color: contrastColors.successText,
                      }}
                    >
                      Success
                    </button>
                    <button
                      type="button"
                      {...getZoneProps(
                        'statusWarning',
                        'rounded px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap'
                      )}
                      style={{
                        backgroundColor: hexToRgba(currentColors.statusWarning, isDark ? 0.18 : 0.16),
                        color: contrastColors.warningText,
                      }}
                    >
                      Warning
                    </button>
                    <button
                      type="button"
                      {...getZoneProps(
                        'statusError',
                        'rounded px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap'
                      )}
                      style={{
                        backgroundColor: hexToRgba(currentColors.statusError, isDark ? 0.18 : 0.12),
                        color: contrastColors.errorText,
                      }}
                    >
                      Error
                    </button>
                    <button
                      type="button"
                      {...getZoneProps(
                        'highlightColor',
                        'rounded px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap'
                      )}
                      style={{
                        backgroundColor: 'var(--accent-highlight)',
                        color: contrastColors.highlightFg,
                      }}
                    >
                      Highlight
                    </button>
                  </div>

                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      {...getZoneProps(
                        'primaryAccent',
                        'rounded-md px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap'
                      )}
                      style={{
                        backgroundColor: 'var(--accent-primary)',
                        color: contrastColors.primaryFg,
                      }}
                    >
                      Primary Action
                    </button>
                  </div>
                </div>
              </div>

              {/* Dedicated Clickable Border & Divider Target */}
              <div
                {...getZoneProps(
                  'borderColor',
                  'group/border flex items-center gap-2 rounded-md px-2 py-1'
                )}
              >
                <span
                  className="h-[2px] flex-1 rounded-full transition-opacity"
                  style={{ backgroundColor: 'var(--border-color)' }}
                  aria-hidden="true"
                />
                <span
                  className="text-[10px] font-medium whitespace-nowrap"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Border &amp; Divider
                </span>
                <span
                  className="h-[2px] flex-1 rounded-full transition-opacity"
                  style={{ backgroundColor: 'var(--border-color)' }}
                  aria-hidden="true"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Grouped 13-Token Quick Selector Strip (touch & keyboard friendly) */}
      <div className="space-y-2 pt-0.5">
        {THEME_TOKEN_GROUPS.map((group) => (
          <div key={group.id} className="flex flex-wrap items-center gap-1.5">
            <span className="w-28 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              {group.title}
            </span>
            <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
              {group.tokens.map((tokenKey) => {
                const meta = THEME_TOKEN_BY_KEY[tokenKey];
                const hex = currentColors[tokenKey];
                const edited =
                  hex.toUpperCase() !== defaultColors[tokenKey].toUpperCase() ||
                  Boolean(overriddenTokens?.[tokenKey]);
                const isSelected = selectedToken === tokenKey;
                return (
                  <button
                    key={tokenKey}
                    type="button"
                    onClick={() => onSelectToken(tokenKey)}
                    aria-pressed={isSelected}
                    title={`${group.title} · ${meta.label} (${hex})`}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12 text-[var(--text-primary)] ring-1 ring-[var(--accent-primary)]/40'
                        : 'border-[var(--border-muted)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:border-[var(--input-border)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span
                      className="h-3 w-3 rounded-[3px] border border-black/15 dark:border-white/20 shrink-0"
                      style={{ backgroundColor: hex }}
                      aria-hidden="true"
                    />
                    <span>{meta.shortLabel}</span>
                    {edited && (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)] dark:bg-[var(--accent-secondary)] shrink-0"
                        aria-label="Edited"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
});
