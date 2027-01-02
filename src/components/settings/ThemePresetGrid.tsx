import React from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { Check } from 'lucide-react';
import { SPRING_MORPH } from '../../motion/springs';
import { ThemePreset } from '../../lib/themePresets';
import { getReadableOnColor } from '../../lib/themes';

export interface ThemePresetGridProps {
  presets: ThemePreset[];
  activePresetId: string | null;
  isCustom: boolean;
  onSelectPreset: (preset: ThemePreset) => void;
}

const ThemePresetCard: React.FC<{
  preset: ThemePreset;
  isActive: boolean;
  prefersReduced: boolean;
  onSelect: (preset: ThemePreset) => void;
}> = React.memo(({ preset, isActive, prefersReduced, onSelect }) => {
  const c = preset.colors;
  const activeBadgeFg = getReadableOnColor(c.accentPrimary);

  return (
    <button
      type="button"
      onClick={() => onSelect(preset)}
      aria-pressed={isActive}
      className={`ld-inner-tile group relative flex flex-col gap-2.5 rounded-xl border p-2.5 text-left transition-[border-color,background-color] duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
        isActive
          ? 'border-[var(--accent-primary)] bg-[var(--app-background)]'
          : 'border-[var(--border-muted)] bg-[var(--app-background)] hover:border-[var(--input-border)] hover:bg-[var(--surface-hover)]/45'
      }`}
    >
      {isActive && (
        <motion.span
          layoutId="theme-preset-active-ring"
          transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
          aria-hidden="true"
          className="pointer-events-none absolute -inset-px rounded-xl ring-2 ring-[var(--accent-primary)]"
        />
      )}
      {/* Mini Color Preview Chrome */}
      <div
        className="w-full overflow-hidden rounded-lg border"
        style={{
          backgroundColor: c.appBackground,
          borderColor: c.borderMuted,
        }}
        aria-hidden="true"
      >
        <div className="flex h-14">
          <div
            className="w-6 shrink-0 border-r flex flex-col gap-1 p-1.5"
            style={{
              backgroundColor: c.sidebarBackground,
              borderColor: c.borderMuted,
            }}
          >
            <span
              className="h-1.5 w-full rounded-sm"
              style={{ backgroundColor: c.accentPrimary }}
            />
            <span
              className="h-1 w-3/4 rounded-sm opacity-50"
              style={{ backgroundColor: c.textSecondary }}
            />
            <span
              className="h-1 w-2/3 rounded-sm opacity-40"
              style={{ backgroundColor: c.textSecondary }}
            />
          </div>
          <div className="flex-1 min-w-0 flex flex-col">
            <div
              className="flex h-4 items-center justify-end gap-1 border-b px-1.5"
              style={{
                backgroundColor: c.topbarBackground,
                borderColor: c.borderMuted,
              }}
            >
              <span
                className="h-1.5 w-5 rounded-sm"
                style={{ backgroundColor: c.accentPrimary }}
              />
            </div>
            <div className="flex flex-1 items-center gap-1.5 p-1.5">
              <div
                className="flex-1 h-full rounded border px-1.5 py-1 flex items-end gap-1"
                style={{
                  backgroundColor: c.surfaceCard,
                  borderColor: c.borderMuted,
                }}
              >
                <span
                  className="h-1.5 flex-1 rounded-sm"
                  style={{ backgroundColor: c.accentPrimary }}
                />
                <span
                  className="h-1.5 flex-1 rounded-sm"
                  style={{ backgroundColor: c.accentSecondary }}
                />
                <span
                  className="h-1.5 flex-1 rounded-sm"
                  style={{ backgroundColor: c.accentHighlight }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Preset Title & Badges */}
      <div className="flex flex-col gap-1 min-w-0 px-0.5 flex-1">
        <div className="flex items-start justify-between gap-2 min-w-0">
          <span
            title={preset.name}
            className="text-xs font-semibold text-[var(--text-primary)] leading-snug line-clamp-2 min-w-0"
          >
            {preset.name}
          </span>
          {isActive && (
            <span
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold shrink-0 whitespace-nowrap"
              style={{
                backgroundColor: c.accentPrimary,
                color: activeBadgeFg,
              }}
            >
              <Check className="h-2.5 w-2.5" />
              Active
            </span>
          )}
        </div>

        {preset.description && (
          <p
            title={preset.description}
            className="text-[11px] leading-snug text-[var(--text-secondary)] line-clamp-2"
          >
            {preset.description}
          </p>
        )}

        {preset.isDefault && (
          <div className="flex items-center gap-1.5 pt-0.5 mt-auto">
            <span className="rounded border border-[var(--border-muted)] bg-[var(--surface-card)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-strong)]">
              Default
            </span>
          </div>
        )}
      </div>
    </button>
  );
});

export const ThemePresetGrid: React.FC<ThemePresetGridProps> = React.memo(({
  presets,
  activePresetId,
  isCustom,
  onSelectPreset,
}) => {
  const prefersReduced = !!useReducedMotion();

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-xs font-semibold tracking-tight text-[var(--text-primary)]">
          Presets
        </h3>
        {isCustom && (
          <span className="rounded bg-[var(--accent-highlight)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-highlight-fg)] whitespace-nowrap">
            Custom
          </span>
        )}
        <span className="text-[11px] text-[var(--text-secondary)]">
          Select a preset to populate all 13 tokens.
        </span>
      </div>

      <LayoutGroup id="theme-preset-grid">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {presets.map((preset) => (
            <ThemePresetCard
              key={preset.id}
              preset={preset}
              isActive={activePresetId === preset.id}
              prefersReduced={prefersReduced}
              onSelect={onSelectPreset}
            />
          ))}
        </div>
      </LayoutGroup>
    </div>
  );
});
