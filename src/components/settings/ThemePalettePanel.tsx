import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, Moon, Sparkles, Sun } from 'lucide-react';
import { SPRING_CONTROL } from '../../lib/motion';
import {
  CustomColorPalette,
  CustomThemePalettes,
  DEFAULT_DARK_COLOR_PALETTE,
  DEFAULT_LIGHT_COLOR_PALETTE,
  ThemeCustomizationState,
  ThemeMode,
} from '../../types';
import {
  PALETTE_COLOR_DEFINITIONS,
  PALETTE_COLOR_GROUPS,
  PaletteColorDefinition,
  buildThemeTokenMap,
  getContrastRatio,
  isPaletteEqual,
  normalizeCustomPalettes,
  normalizeHex,
} from '../../lib/themes';
import {
  ThemePreset,
  applyColorOverridesToTheme,
  applyPresetToTheme,
  findMatchingPreset,
  formatPaletteAsCss,
  getPresetById,
  getPresetsForMode,
  normalizeThemeCustomization,
  resetModeTheme,
  resolvePalettesWithCustomization,
} from '../../lib/themePresets';
import { ThemePreviewCard } from './ThemePreviewCard';
import { ThemePresetGrid } from './ThemePresetGrid';
import { PaletteTokenCard } from './PaletteTokenCard';

interface ThemePalettePanelProps {
  themeMode: ThemeMode;
  isDarkActive: boolean;
  customPalettes: CustomThemePalettes | undefined;
  themeCustomization: ThemeCustomizationState | undefined;
  onUpdateTheme: (
    palettes: CustomThemePalettes,
    customization: ThemeCustomizationState
  ) => void;
  onSwitchThemeMode: (mode: ThemeMode) => void;
  onStatus: (kind: 'ok' | 'error', text: string) => void;
}

const DEF_BY_KEY = PALETTE_COLOR_DEFINITIONS.reduce<
  Record<keyof CustomColorPalette, PaletteColorDefinition>
>((acc, def) => {
  acc[def.key] = def;
  return acc;
}, {} as Record<keyof CustomColorPalette, PaletteColorDefinition>);

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to legacy textarea copy
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const ThemePalettePanel: React.FC<ThemePalettePanelProps> = ({
  themeMode,
  isDarkActive,
  customPalettes,
  themeCustomization,
  onUpdateTheme,
  onSwitchThemeMode,
  onStatus,
}) => {
  const prefersReduced = useReducedMotion();
  const activeMode: 'light' | 'dark' = isDarkActive ? 'dark' : 'light';
  const [editingTheme, setEditingTheme] = useState<'light' | 'dark'>(activeMode);
  const [copiedCss, setCopiedCss] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  // Local draft overrides while dragging so App state, localStorage, and IndexedDB
  // are never flooded on every pointer-move frame.
  const [draftOverrides, setDraftOverrides] = useState<Partial<CustomColorPalette>>({});
  const draftOverridesRef = useRef<Partial<CustomColorPalette>>({});
  draftOverridesRef.current = draftOverrides;

  // Keep selected palette editor aligned when the user toggles Light/Dark theme
  useEffect(() => {
    setEditingTheme(activeMode);
    setDraftOverrides({});
  }, [activeMode]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const rawSavedPalettes = useMemo(() => normalizeCustomPalettes(customPalettes), [customPalettes]);
  const savedCustomization = useMemo(
    () => normalizeThemeCustomization(themeCustomization, rawSavedPalettes),
    [themeCustomization, rawSavedPalettes]
  );
  const savedPalettes = useMemo(
    () => resolvePalettesWithCustomization(savedCustomization, rawSavedPalettes),
    [savedCustomization, rawSavedPalettes]
  );
  const defaultPalette =
    editingTheme === 'dark' ? DEFAULT_DARK_COLOR_PALETTE : DEFAULT_LIGHT_COLOR_PALETTE;

  const currentPalette = useMemo<CustomColorPalette>(
    () => ({ ...savedPalettes[editingTheme], ...draftOverrides }),
    [savedPalettes, editingTheme, draftOverrides]
  );

  const previewPalettes = useMemo<CustomThemePalettes>(
    () => ({
      light: editingTheme === 'light' ? currentPalette : savedPalettes.light,
      dark: editingTheme === 'dark' ? currentPalette : savedPalettes.dark,
    }),
    [editingTheme, currentPalette, savedPalettes]
  );

  const isDefaultPalette = useMemo(
    () => isPaletteEqual(currentPalette, defaultPalette),
    [currentPalette, defaultPalette]
  );

  const modePresets = useMemo(() => getPresetsForMode(editingTheme), [editingTheme]);
  const matchingPreset = useMemo(
    () => findMatchingPreset(currentPalette, editingTheme),
    [currentPalette, editingTheme]
  );
  const basePreset = useMemo(
    () => getPresetById(savedCustomization[editingTheme].activePresetId, editingTheme),
    [savedCustomization, editingTheme]
  );
  const isCustomPalette = matchingPreset === null;

  const previewTokens = useMemo(
    () => buildThemeTokenMap(editingTheme, previewPalettes),
    [editingTheme, previewPalettes]
  );

  const isPreviewingEditedMode = editingTheme === activeMode;

  // Keep refs for stable card callbacks (prevents re-rendering all 13 cards while dragging)
  const savedPalettesRef = useRef(savedPalettes);
  savedPalettesRef.current = savedPalettes;
  const savedCustomizationRef = useRef(savedCustomization);
  savedCustomizationRef.current = savedCustomization;
  const editingThemeRef = useRef(editingTheme);
  editingThemeRef.current = editingTheme;
  const activeModeRef = useRef(activeMode);
  activeModeRef.current = activeMode;
  const onUpdateThemeRef = useRef(onUpdateTheme);
  onUpdateThemeRef.current = onUpdateTheme;

  const handlePreviewColor = useCallback((key: keyof CustomColorPalette, rawHex: string) => {
    const mode = editingThemeRef.current;
    const base = savedPalettesRef.current[mode];
    const normalized = normalizeHex(rawHex, base[key]);

    setDraftOverrides((prev) =>
      prev[key] === normalized ? prev : { ...prev, [key]: normalized }
    );

    if (mode === activeModeRef.current && typeof document !== 'undefined') {
      const merged: CustomColorPalette = {
        ...base,
        ...draftOverridesRef.current,
        [key]: normalized,
      };
      const nextPalettes: CustomThemePalettes = {
        light: mode === 'light' ? merged : savedPalettesRef.current.light,
        dark: mode === 'dark' ? merged : savedPalettesRef.current.dark,
      };
      const tokens = buildThemeTokenMap(mode, nextPalettes);
      const rootStyle = document.documentElement.style;
      for (const [token, value] of Object.entries(tokens)) {
        rootStyle.setProperty(token, value);
      }
    }
  }, []);

  const handleCommitColor = useCallback((key: keyof CustomColorPalette, rawHex: string) => {
    const mode = editingThemeRef.current;
    const base = savedPalettesRef.current[mode];
    const normalized = normalizeHex(rawHex, base[key]);
    const updates: Partial<CustomColorPalette> = {
      ...draftOverridesRef.current,
      [key]: normalized,
    };
    const { palettes, customization } = applyColorOverridesToTheme(
      mode,
      updates,
      savedPalettesRef.current,
      savedCustomizationRef.current
    );
    setDraftOverrides({});
    onUpdateThemeRef.current(palettes, customization);
  }, []);

  const handleResetColor = useCallback(
    (key: keyof CustomColorPalette, defaultValue: string) => {
      handleCommitColor(key, defaultValue);
    },
    [handleCommitColor]
  );

  const handleApplyPreset = useCallback(
    (preset: ThemePreset) => {
      const mode = editingThemeRef.current;
      if (preset.mode !== mode) return;
      const { palettes, customization } = applyPresetToTheme(
        mode,
        preset,
        savedPalettesRef.current,
        savedCustomizationRef.current
      );
      if (mode === activeModeRef.current && typeof document !== 'undefined') {
        const tokens = buildThemeTokenMap(mode, palettes);
        const rootStyle = document.documentElement.style;
        for (const [token, value] of Object.entries(tokens)) {
          rootStyle.setProperty(token, value);
        }
      }
      setDraftOverrides({});
      onUpdateThemeRef.current(palettes, customization);
      onStatus('ok', `Applied ${preset.name} palette.`);
    },
    [onStatus]
  );

  const handleRestoreModeDefaults = useCallback(() => {
    const mode = editingThemeRef.current;
    const { palettes, customization } = resetModeTheme(
      mode,
      savedPalettesRef.current,
      savedCustomizationRef.current
    );
    if (mode === activeModeRef.current && typeof document !== 'undefined') {
      const tokens = buildThemeTokenMap(mode, palettes);
      const rootStyle = document.documentElement.style;
      for (const [token, value] of Object.entries(tokens)) {
        rootStyle.setProperty(token, value);
      }
    }
    setDraftOverrides({});
    onUpdateThemeRef.current(palettes, customization);
    onStatus(
      'ok',
      `Restored default ${mode === 'dark' ? 'Dark Mode (Obsidian & Amber)' : 'Light Mode (Warm Coral)'} colors.`
    );
  }, [onStatus]);

  const handleCopyCss = useCallback(async () => {
    const css = formatPaletteAsCss(editingThemeRef.current, currentPalette);
    const ok = await copyTextToClipboard(css);
    if (ok) {
      setCopiedCss(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedCss(false);
      }, 2500);
      onStatus('ok', `Copied ${editingThemeRef.current === 'dark' ? 'Dark' : 'Light'} Mode CSS variables.`);
    } else {
      onStatus('error', 'Could not copy CSS variables to clipboard.');
    }
  }, [currentPalette, onStatus]);

  const handleFixContrast = useCallback(() => {
    const fallbackText = editingTheme === 'dark' ? '#F8FAFC' : '#0F172A';
    const nextText =
      getContrastRatio('#FFFFFF', currentPalette.surfaceCard) >=
      getContrastRatio('#0F172A', currentPalette.surfaceCard)
        ? '#F8FAFC'
        : '#0F172A';
    const resolved =
      getContrastRatio(nextText, currentPalette.surfaceCard) >= 4.5 ? nextText : fallbackText;
    handleCommitColor('textPrimary', resolved);
    onStatus('ok', 'Adjusted Main Text Color for crisp readability.');
  }, [editingTheme, currentPalette.surfaceCard, handleCommitColor, onStatus]);

  const hasLowContrast = useMemo(() => {
    const cardContrast = getContrastRatio(currentPalette.textPrimary, currentPalette.surfaceCard);
    const bgContrast = getContrastRatio(currentPalette.textPrimary, currentPalette.appBackground);
    return cardContrast < 3.5 || bgContrast < 3.5;
  }, [currentPalette.textPrimary, currentPalette.surfaceCard, currentPalette.appBackground]);

  return (
    <div className="space-y-5">
      {/* Mode Selector Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Theme palette to customize"
          className="ld-segmented relative inline-flex rounded-xl border border-[var(--border-muted)] bg-[var(--app-background)] p-1 gap-1"
        >
          {(
            [
              { id: 'light' as const, label: 'Light Mode Palette', icon: <Sun className="h-3.5 w-3.5" /> },
              { id: 'dark' as const, label: 'Dark Mode Palette', icon: <Moon className="h-3.5 w-3.5" /> },
            ]
          ).map((tabOpt) => {
            const active = editingTheme === tabOpt.id;
            return (
              <button
                key={tabOpt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setEditingTheme(tabOpt.id);
                  setDraftOverrides({});
                }}
                className={`relative z-10 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="palette-mode-pill"
                    transition={prefersReduced ? { duration: 0 } : SPRING_CONTROL}
                    className="ld-segmented-thumb absolute inset-0 -z-10 rounded-lg bg-[var(--accent-primary)] shadow-xs"
                    aria-hidden="true"
                  />
                )}
                {tabOpt.icon}
                {tabOpt.label}
              </button>
            );
          })}
        </div>

        <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
          13 customizable tokens · Saved independently per mode
        </span>
      </div>

      {/* Independent theme info + quick live switch */}
      {!isPreviewingEditedMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-muted)] bg-[var(--app-background)] px-3.5 py-2.5 text-xs">
          <span className="text-[var(--text-secondary)]">
            You are editing <strong className="text-[var(--text-primary)]">{editingTheme === 'dark' ? 'Dark' : 'Light'} Mode</strong> colors independently while <strong className="text-[var(--text-primary)]">{activeMode === 'dark' ? 'Dark' : 'Light'} Mode</strong>{themeMode === 'system' ? ' (System)' : ''} is active.
          </span>
          <button
            type="button"
            onClick={() => onSwitchThemeMode(editingTheme)}
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Sparkles className="h-3 w-3" />
            Switch to {editingTheme === 'dark' ? 'Dark' : 'Light'} Mode
          </button>
        </div>
      )}

      {/* Contrast Protection Alert */}
      {hasLowContrast && (
        <div
          role="alert"
          style={{
            backgroundColor: '#FFFBEB',
            color: '#78350F',
            borderColor: '#F59E0B',
          }}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs"
        >
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#D97706]" />
            <span>
              <strong>Low text contrast detected:</strong> Main Text Color ({currentPalette.textPrimary}) may be hard to read against your Card or App Background.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleFixContrast}
              style={{ backgroundColor: '#0F172A', color: '#FFFFFF' }}
              className="rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
            >
              Fix Text Contrast
            </button>
            <button
              type="button"
              onClick={handleRestoreModeDefaults}
              style={{ borderColor: '#B45309', color: '#78350F', backgroundColor: '#FEF3C7' }}
              className="rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
            >
              Restore Defaults
            </button>
          </div>
        </div>
      )}

      {/* Part 1 — Sticky Live Preview */}
      <ThemePreviewCard
        mode={editingTheme}
        palette={currentPalette}
        tokens={previewTokens}
        activePresetName={matchingPreset?.name ?? basePreset?.name ?? null}
        isCustom={isCustomPalette}
        isDefault={isDefaultPalette}
        copiedCss={copiedCss}
        onCopyCss={() => void handleCopyCss()}
        onResetDefaults={handleRestoreModeDefaults}
      />

      {/* Part 2 — Preset Selection Grid */}
      <ThemePresetGrid
        presets={modePresets}
        activePresetId={matchingPreset?.id ?? null}
        isCustom={isCustomPalette}
        onSelectPreset={handleApplyPreset}
      />

      {/* Parts 3 & 4 — Grouped Color Token Sections */}
      <div className="space-y-6 pt-1">
        {PALETTE_COLOR_GROUPS.map((group) => (
          <section key={group.id} className="space-y-3 border-t border-[var(--border-muted)] pt-5">
            <div>
              <h3 className="text-xs font-semibold tracking-tight text-[var(--text-primary)]">
                {group.title}
              </h3>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {group.subtitle}
              </p>
            </div>

            <div className="space-y-3">
              {group.rows.map((rowKeys, rowIdx) => (
                <div
                  key={`${group.id}-row-${rowIdx}`}
                  className={
                    rowKeys.length === 3
                      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3'
                      : 'grid grid-cols-1 sm:grid-cols-2 gap-3'
                  }
                >
                  {rowKeys.map((key) => (
                    <PaletteTokenCard
                      key={key}
                      def={DEF_BY_KEY[key]}
                      value={currentPalette[key]}
                      defaultValue={defaultPalette[key]}
                      onPreview={handlePreviewColor}
                      onCommit={handleCommitColor}
                      onReset={handleResetColor}
                    />
                  ))}
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
};
