import React, { useCallback } from 'react';
import { CustomColorPalette } from '../../types';
import { PaletteColorDefinition } from '../../lib/themes';
import { ColorPickerField } from '../common/ColorPickerField';

export interface PaletteTokenCardProps {
  def: PaletteColorDefinition;
  value: string;
  defaultValue: string;
  onPreview: (key: keyof CustomColorPalette, hex: string) => void;
  onCommit: (key: keyof CustomColorPalette, hex: string) => void;
  onReset: (key: keyof CustomColorPalette, defaultValue: string) => void;
}

export const PaletteTokenCard: React.FC<PaletteTokenCardProps> = React.memo(({
  def,
  value,
  defaultValue,
  onPreview,
  onCommit,
  onReset,
}) => {
  const isCustomized = value.toUpperCase() !== defaultValue.toUpperCase();

  const handleChange = useCallback(
    (hex: string) => onPreview(def.key, hex),
    [def.key, onPreview]
  );

  const handleCommit = useCallback(
    (hex: string) => onCommit(def.key, hex),
    [def.key, onCommit]
  );

  const handleReset = useCallback(
    () => onReset(def.key, defaultValue),
    [def.key, defaultValue, onReset]
  );

  return (
    <div className="ld-inner-tile flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-muted)] bg-[var(--app-background)] p-3.5 transition-colors hover:border-[var(--input-border)]">
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--text-primary)] leading-snug">
            {def.label}
          </span>
          {isCustomized && (
            <span className="rounded bg-[var(--accent-primary)]/14 px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] shrink-0 whitespace-nowrap">
              Edited
            </span>
          )}
        </div>
        <p className="mt-1 text-[11px] leading-snug text-[var(--text-secondary)]">
          {def.description}
        </p>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <ColorPickerField
            value={value}
            onChange={handleChange}
            onCommit={handleCommit}
            presets={[defaultValue]}
            ariaLabel={`${def.label} color picker`}
            className="min-w-0 flex-1 space-y-0"
          />
          <button
            type="button"
            disabled={!isCustomized}
            onClick={handleReset}
            title={`Reset ${def.label} to ${defaultValue}`}
            aria-label={`Reset ${def.label} to default ${defaultValue}`}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] text-sm leading-none text-[var(--text-strong)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            <span aria-hidden="true">↺</span>
          </button>
        </div>

        <div className="font-mono text-[10px] tabular-nums text-[var(--text-secondary)]">
          Default {defaultValue}
        </div>
      </div>
    </div>
  );
});
