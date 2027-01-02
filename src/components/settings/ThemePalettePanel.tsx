import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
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
import {
  THEME_TOKEN_BY_KEY,
  THEME_TOKEN_CONFIG,
  ThemeTokenKey,
  paletteToThemeTokens,
} from '../../lib/themeTokenConfig';
import { ThemePreviewCard } from './ThemePreviewCard';
import { ThemeTokenInspector } from './ThemeTokenInspector';
import { ThemePresetGrid } from './ThemePresetGrid';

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

export const ThemePalettePanel: React.FC<ThemePalettePanelProps> = React.memo(({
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
  const [selectedToken, setSelectedToken] = useState<ThemeTokenKey | null>('primaryAccent');
  const [recentSwatches, setRecentSwatches] = useState<string[]>([]);
  const [copiedCss, setCopiedCss] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  // Local draft overrides while dragging native color picker so App state, localStorage,
  // and IndexedDB are never flooded on every pointer-move frame.
  const [draftOverrides, setDraftOverrides] = useState<Partial<CustomColorPalette>>({});
  const draftOverridesRef = useRef<Partial<CustomColorPalette>>({});
  draftOverridesRef.current = draftOverrides;

  // Session-level manual override tracking per mode so manual edits (especially Secondary Accent)
  // stay visibly marked as overridden for the session and clear cleanly on Reset Token / Reset to Default.
  const [sessionOverriddenByMode, setSessionOverriddenByMode] = useState<{
    light: Partial<Record<ThemeTokenKey, boolean>>;
    dark: Partial<Record<ThemeTokenKey, boolean>>;
  }>({ light: {}, dark: {} });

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
  const modeDefaultPalette =
    editingTheme === 'dark' ? DEFAULT_DARK_COLOR_PALETTE : DEFAULT_LIGHT_COLOR_PALETTE;

  const currentPalette = useMemo<CustomColorPalette>(
    () => ({ ...savedPalettes[editingTheme], ...draftOverrides }),
    [savedPalettes, editingTheme, draftOverrides]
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

  // Baseline colors reflect the active preset (or mode default) so per-token reset compares
  // cleanly against the preset, while "Reset to Default" restores the mode default theme.
  const baselinePalette = basePreset?.colors ?? modeDefaultPalette;

  const currentColors = useMemo(
    () => paletteToThemeTokens(currentPalette),
    [currentPalette]
  );
  const defaultColors = useMemo(
    () => paletteToThemeTokens(baselinePalette),
    [baselinePalette]
  );

  const overriddenTokens = useMemo(() => {
    const modePersisted = savedCustomization[editingTheme].customOverrides;
    const modeSession = sessionOverriddenByMode[editingTheme];
    const result: Partial<Record<ThemeTokenKey, boolean>> = {};
    for (const meta of THEME_TOKEN_CONFIG) {
      const differsFromBaseline =
        currentColors[meta.key].toUpperCase() !== defaultColors[meta.key].toUpperCase();
      const hasPersistedOverride = Boolean(modePersisted[meta.paletteKey]);
      const hasSessionOverride = Boolean(modeSession[meta.key]);
      if (differsFromBaseline || hasPersistedOverride || hasSessionOverride) {
        result[meta.key] = true;
      }
    }
    return result;
  }, [savedCustomization, editingTheme, sessionOverriddenByMode, currentColors, defaultColors]);

  const previewPalettes = useMemo<CustomThemePalettes>(
    () => ({
      light: editingTheme === 'light' ? currentPalette : savedPalettes.light,
      dark: editingTheme === 'dark' ? currentPalette : savedPalettes.dark,
    }),
    [editingTheme, currentPalette, savedPalettes]
  );

  const isModeDefaultPalette = useMemo(
    () => isPaletteEqual(currentPalette, modeDefaultPalette),
    [currentPalette, modeDefaultPalette]
  );

  const isCustomPalette = matchingPreset === null;

  const previewTokens = useMemo(
    () => buildThemeTokenMap(editingTheme, previewPalettes),
    [editingTheme, previewPalettes]
  );

  const isPreviewingEditedMode = editingTheme === activeMode;

  // Refs for stable callbacks across dragging/selection interactions
  const savedPalettesRef = useRef(savedPalettes);
  savedPalettesRef.current = savedPalettes;
  const savedCustomizationRef = useRef(savedCustomization);
  savedCustomizationRef.current = savedCustomization;
  const editingThemeRef = useRef(editingTheme);
  editingThemeRef.current = editingTheme;
  const activeModeRef = useRef(activeMode);
  activeModeRef.current = activeMode;
  const defaultColorsRef = useRef(defaultColors);
  defaultColorsRef.current = defaultColors;
  const onUpdateThemeRef = useRef(onUpdateTheme);
  onUpdateThemeRef.current = onUpdateTheme;

  const handlePreviewTokenColor = useCallback((tokenKey: ThemeTokenKey, rawHex: string) => {
    const paletteKey = THEME_TOKEN_BY_KEY[tokenKey].paletteKey;
    const mode = editingThemeRef.current;
    const base = savedPalettesRef.current[mode];
    const normalized = normalizeHex(rawHex, base[paletteKey]);
    const baselineHex = defaultColorsRef.current[tokenKey].toUpperCase();

    setDraftOverrides((prev) =>
      prev[paletteKey] === normalized ? prev : { ...prev, [paletteKey]: normalized }
    );
    if (normalized !== baselineHex) {
      setSessionOverriddenByMode((prev) =>
        prev[mode][tokenKey]
          ? prev
          : { ...prev, [mode]: { ...prev[mode], [tokenKey]: true } }
      );
    }

    if (mode === activeModeRef.current && typeof document !== 'undefined') {
      const merged: CustomColorPalette = {
        ...base,
        ...draftOverridesRef.current,
        [paletteKey]: normalized,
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

  const commitTokenColorInternal = useCallback(
    (tokenKey: ThemeTokenKey, rawHex: string, options?: { markSessionOverride?: boolean }) => {
      const paletteKey = THEME_TOKEN_BY_KEY[tokenKey].paletteKey;
      const mode = editingThemeRef.current;
      const base = savedPalettesRef.current[mode];
      const normalized = normalizeHex(rawHex, base[paletteKey]);
      const baselineHex = defaultColorsRef.current[tokenKey].toUpperCase();
      const updates: Partial<CustomColorPalette> = {
        ...draftOverridesRef.current,
        [paletteKey]: normalized,
      };
      const { palettes, customization } = applyColorOverridesToTheme(
        mode,
        updates,
        savedPalettesRef.current,
        savedCustomizationRef.current
      );
      setDraftOverrides({});

      if (options?.markSessionOverride) {
        const changedFromBaseline = normalized !== baselineHex;
        const changedFromSaved = normalized !== base[paletteKey].toUpperCase();
        setSessionOverriddenByMode((prev) => {
          const nextMode = { ...prev[mode] };
          if (changedFromBaseline || changedFromSaved) {
            nextMode[tokenKey] = true;
          } else {
            delete nextMode[tokenKey];
          }
          return { ...prev, [mode]: nextMode };
        });
        setRecentSwatches((prev) =>
          [normalized, ...prev.filter((item) => item !== normalized)].slice(0, 8)
        );
      } else {
        setSessionOverriddenByMode((prev) => {
          if (!prev[mode][tokenKey]) return prev;
          const nextMode = { ...prev[mode] };
          delete nextMode[tokenKey];
          return { ...prev, [mode]: nextMode };
        });
      }

      onUpdateThemeRef.current(palettes, customization);
    },
    []
  );

  const handleCommitTokenColor = useCallback(
    (tokenKey: ThemeTokenKey, rawHex: string) => {
      commitTokenColorInternal(tokenKey, rawHex, { markSessionOverride: true });
    },
    [commitTokenColorInternal]
  );

  const handleResetToken = useCallback(
    (tokenKey: ThemeTokenKey) => {
      const resetHex = defaultColorsRef.current[tokenKey];
      commitTokenColorInternal(tokenKey, resetHex, { markSessionOverride: false });
    },
    [commitTokenColorInternal]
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
      setSessionOverriddenByMode((prev) => ({ ...prev, [mode]: {} }));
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
    setSessionOverriddenByMode((prev) => ({ ...prev, [mode]: {} }));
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
    handleCommitTokenColor('textMain', resolved);
    onStatus('ok', 'Adjusted Main Text Color for crisp readability.');
  }, [editingTheme, currentPalette.surfaceCard, handleCommitTokenColor, onStatus]);

  const hasLowContrast = useMemo(() => {
    const cardContrast = getContrastRatio(currentPalette.textPrimary, currentPalette.surfaceCard);
    const bgContrast = getContrastRatio(currentPalette.textPrimary, currentPalette.appBackground);
    return cardContrast < 3.5 || bgContrast < 3.5;
  }, [currentPalette.textPrimary, currentPalette.surfaceCard, currentPalette.appBackground]);

  return (
    <div className="space-y-5">
      {/* Mode Selector Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <LayoutGroup id="palette-mode-tabs">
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
                      layoutId="palette-mode-thumb"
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
        </LayoutGroup>

        <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
          13 interactive tokens · Click canvas zones to inspect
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

      {/* Split-Screen Live Canvas & Single-Token Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.3fr)_minmax(310px,0.9fr)] gap-4 items-stretch">
        <ThemePreviewCard
          mode={editingTheme}
          currentColors={currentColors}
          defaultColors={defaultColors}
          overriddenTokens={overriddenTokens}
          tokens={previewTokens}
          selectedToken={selectedToken}
          onSelectToken={setSelectedToken}
          activePresetName={matchingPreset?.name ?? basePreset?.name ?? null}
          isCustom={isCustomPalette}
          isDefault={isModeDefaultPalette}
          copiedCss={copiedCss}
          onCopyCss={() => void handleCopyCss()}
          onResetDefaults={handleRestoreModeDefaults}
        />

        <ThemeTokenInspector
          mode={editingTheme}
          selectedToken={selectedToken}
          currentColors={currentColors}
          defaultColors={defaultColors}
          overriddenTokens={overriddenTokens}
          recentSwatches={recentSwatches}
          onSelectToken={setSelectedToken}
          onPreviewColor={handlePreviewTokenColor}
          onCommitColor={handleCommitTokenColor}
          onResetToken={handleResetToken}
          onFixTextContrast={handleFixContrast}
        />
      </div>

      {/* Preserved Preset Selection Grid */}
      <div className="border-t border-[var(--border-muted)] pt-5">
        <ThemePresetGrid
          presets={modePresets}
          activePresetId={matchingPreset?.id ?? null}
          isCustom={isCustomPalette}
          onSelectPreset={handleApplyPreset}
        />
      </div>
    </div>
  );
});
