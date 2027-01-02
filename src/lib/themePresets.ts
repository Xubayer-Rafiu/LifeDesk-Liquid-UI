import {
  CustomColorPalette,
  CustomThemePalettes,
  DEFAULT_DARK_COLOR_PALETTE,
  DEFAULT_DARK_PRESET_ID,
  DEFAULT_LIGHT_COLOR_PALETTE,
  DEFAULT_LIGHT_PRESET_ID,
  ThemeCustomizationState,
  ThemeModeCustomization,
} from '../types';
import {
  PALETTE_COLOR_DEFINITIONS,
  isPaletteEqual,
  mixHex,
  normalizeCustomPalette,
  normalizeCustomPalettes,
  normalizeHex,
} from './themes';
import { formatThemeTokensAsCss, paletteToThemeTokens } from './themeTokenConfig';

export function resolvePresetSecondaryAccent(
  primaryAccent: string,
  highlightColor: string,
  explicitSecondary?: string
): string {
  if (explicitSecondary) {
    const normalized = normalizeHex(explicitSecondary, '');
    if (/^#[0-9A-F]{6}$/.test(normalized)) {
      return normalized;
    }
  }
  return mixHex(primaryAccent, highlightColor, 0.5);
}

export type ThemePresetGroup = 'app' | 'pikka';
export type DarkPresetFilter = 'all' | 'app' | 'pikka';

export interface ThemePreset {
  id: string;
  name: string;
  description?: string;
  mode: 'light' | 'dark';
  group: ThemePresetGroup;
  isDefault?: boolean;
  colors: CustomColorPalette;
}

/**
 * Registry of built-in LifeDesk theme presets.
 * Light Mode preserves the existing default palette as Warm Coral (Default)
 * alongside Nordic Daylight, Sage & Linen, and Lavender Mist.
 */
export const THEME_PRESETS: ThemePreset[] = [
  {
    id: DEFAULT_LIGHT_PRESET_ID,
    name: 'Warm Coral (Default)',
    mode: 'light',
    group: 'app',
    isDefault: true,
    colors: { ...DEFAULT_LIGHT_COLOR_PALETTE },
  },
  {
    id: 'light-nordic-daylight',
    name: 'Nordic Daylight',
    mode: 'light',
    group: 'app',
    colors: {
      appBackground: '#F8FAFC',
      sidebarBackground: '#F1F5F9',
      topbarBackground: '#F1F5F9',
      surfaceCard: '#FFFFFF',
      borderMuted: '#CBD5E1',
      accentPrimary: '#0284C7',
      accentSecondary: '#6366F1',
      accentHighlight: '#0EA5E9',
      textPrimary: '#0F172A',
      textSecondary: '#64748B',
      successColor: '#059669',
      warningColor: '#D97706',
      errorColor: '#DC2626',
    },
  },
  {
    id: 'light-sage-linen',
    name: 'Sage & Linen',
    mode: 'light',
    group: 'app',
    colors: {
      appBackground: '#F7F8F5',
      sidebarBackground: '#EEF1EC',
      topbarBackground: '#EEF1EC',
      surfaceCard: '#FFFFFF',
      borderMuted: '#D5DDD2',
      accentPrimary: '#15803D',
      accentSecondary: '#0D9488',
      accentHighlight: '#16A34A',
      textPrimary: '#14201A',
      textSecondary: '#526058',
      successColor: '#16A34A',
      warningColor: '#CA8A04',
      errorColor: '#DC2626',
    },
  },
  {
    id: 'light-lavender-mist',
    name: 'Lavender Mist',
    mode: 'light',
    group: 'app',
    colors: {
      appBackground: '#FAF9FC',
      sidebarBackground: '#F3F0FA',
      topbarBackground: '#F3F0FA',
      surfaceCard: '#FFFFFF',
      borderMuted: '#DDD6FE',
      accentPrimary: '#7C3AED',
      accentSecondary: '#DB2777',
      accentHighlight: '#8B5CF6',
      textPrimary: '#1E1B2E',
      textSecondary: '#6B6580',
      successColor: '#059669',
      warningColor: '#D97706',
      errorColor: '#E11D48',
    },
  },
  {
    id: 'light-alabaster-indigo',
    name: 'Alabaster & Indigo',
    description: 'Clean, authoritative fintech feel—cool slate canvas with a crisp indigo primary action.',
    mode: 'light',
    group: 'pikka',
    colors: {
      appBackground: '#F6F8FB',
      sidebarBackground: '#EEF2F7',
      topbarBackground: '#EEF2F7',
      surfaceCard: '#FFFFFF',
      borderMuted: '#DCE3EE',
      accentPrimary: '#4F46E5',
      accentSecondary: '#0EA5E9',
      accentHighlight: '#6366F1',
      textPrimary: '#0F172A',
      textSecondary: '#5B6B82',
      successColor: '#059669',
      warningColor: '#D97706',
      errorColor: '#DC2626',
    },
  },
  {
    id: 'light-cloud-dancer-graphite',
    name: 'Cloud Dancer & Graphite',
    description: 'Soft off-white aesthetic paired with restrained matte-black actions.',
    mode: 'light',
    group: 'pikka',
    colors: {
      appBackground: '#F5F5F5',
      sidebarBackground: '#EFEFEF',
      topbarBackground: '#EFEFEF',
      surfaceCard: '#FFFFFF',
      borderMuted: '#E5E5E5',
      accentPrimary: '#171717',
      accentSecondary: '#525252',
      accentHighlight: '#262626',
      textPrimary: '#0A0A0A',
      textSecondary: '#666666',
      successColor: '#16A34A',
      warningColor: '#CA8A04',
      errorColor: '#DC2626',
    },
  },
  {
    id: 'light-porcelain-linear-violet',
    name: 'Porcelain & Linear Violet',
    description: 'Crisp productivity look using a signature violet accent on an airy cool-grey shell.',
    mode: 'light',
    group: 'pikka',
    colors: {
      appBackground: '#F7F7FA',
      sidebarBackground: '#EFEFF5',
      topbarBackground: '#EFEFF5',
      surfaceCard: '#FFFFFF',
      borderMuted: '#E1E1EC',
      accentPrimary: '#5E6AD2',
      accentSecondary: '#8B5CF6',
      accentHighlight: '#6366F1',
      textPrimary: '#14151F',
      textSecondary: '#62667A',
      successColor: '#10B981',
      warningColor: '#D97706',
      errorColor: '#E11D48',
    },
  },
  {
    id: 'light-parchment-terracotta',
    name: 'Parchment & Terracotta',
    description: 'Warm paper-like off-white for reading and note-taking, paired with grounded terracotta.',
    mode: 'light',
    group: 'pikka',
    colors: {
      appBackground: '#FAF7F2',
      sidebarBackground: '#F3EEE6',
      topbarBackground: '#F3EEE6',
      surfaceCard: '#FFFFFF',
      borderMuted: '#E5DDD0',
      accentPrimary: '#C85A32',
      accentSecondary: '#4B5563',
      accentHighlight: '#D97757',
      textPrimary: '#1F1A17',
      textSecondary: '#6E655E',
      successColor: '#15803D',
      warningColor: '#B45309',
      errorColor: '#B91C1C',
    },
  },
  {
    id: 'light-glacier-transformative-teal',
    name: 'Glacier & Transformative Teal',
    description: 'Cool, clinical clarity ideal for focus timers, schedules, and long planning sessions.',
    mode: 'light',
    group: 'pikka',
    colors: {
      appBackground: '#F4F9F9',
      sidebarBackground: '#E9F2F2',
      topbarBackground: '#E9F2F2',
      surfaceCard: '#FFFFFF',
      borderMuted: '#D2E3E3',
      accentPrimary: '#0F766E',
      accentSecondary: '#0284C7',
      accentHighlight: '#14B8A6',
      textPrimary: '#0F2020',
      textSecondary: '#526B6B',
      successColor: '#059669',
      warningColor: '#D97706',
      errorColor: '#DC2626',
    },
  },
  {
    id: 'light-sandstone-espresso',
    name: 'Sandstone & Espresso',
    description: 'Warm stone neutral paired with deep espresso ink and muted bronze accents.',
    mode: 'light',
    group: 'pikka',
    colors: {
      appBackground: '#F7F5F0',
      sidebarBackground: '#EEEAE2',
      topbarBackground: '#EEEAE2',
      surfaceCard: '#FFFFFF',
      borderMuted: '#DFD9CD',
      accentPrimary: '#5C4033',
      accentSecondary: '#A16207',
      accentHighlight: '#854D0E',
      textPrimary: '#1C1917',
      textSecondary: '#6B635B',
      successColor: '#15803D',
      warningColor: '#CA8A04',
      errorColor: '#DC2626',
    },
  },
  {
    id: 'light-pearl-cobalt',
    name: 'Pearl & Cobalt',
    description: 'High-trust blue accent inspired by enterprise dashboards, balanced by subtle steel borders.',
    mode: 'light',
    group: 'pikka',
    colors: {
      appBackground: '#F5F8FC',
      sidebarBackground: '#EBF1F8',
      topbarBackground: '#EBF1F8',
      surfaceCard: '#FFFFFF',
      borderMuted: '#D6E0EC',
      accentPrimary: '#2563EB',
      accentSecondary: '#06B6D4',
      accentHighlight: '#3B82F6',
      textPrimary: '#0F172A',
      textSecondary: '#54657D',
      successColor: '#16A34A',
      warningColor: '#D97706',
      errorColor: '#DC2626',
    },
  },
  {
    id: 'light-linen-forest-emerald',
    name: 'Linen & Forest Emerald',
    description: 'Grounded botanical white paired with deep forest emerald for a habit and budget workspace.',
    mode: 'light',
    group: 'pikka',
    colors: {
      appBackground: '#F4F7F5',
      sidebarBackground: '#E9EFEA',
      topbarBackground: '#E9EFEA',
      surfaceCard: '#FFFFFF',
      borderMuted: '#D3DFD6',
      accentPrimary: '#047857',
      accentSecondary: '#0F766E',
      accentHighlight: '#10B981',
      textPrimary: '#0E1F18',
      textSecondary: '#51665C',
      successColor: '#16A34A',
      warningColor: '#CA8A04',
      errorColor: '#DC2626',
    },
  },
  {
    id: 'light-blush-quartz-rose',
    name: 'Blush Quartz & Rose',
    description: 'Subtle warm-rose tint with crisp crimson-rose actions.',
    mode: 'light',
    group: 'pikka',
    colors: {
      appBackground: '#FCF6F7',
      sidebarBackground: '#F6ECEE',
      topbarBackground: '#F6ECEE',
      surfaceCard: '#FFFFFF',
      borderMuted: '#EBD8DC',
      accentPrimary: '#E11D48',
      accentSecondary: '#7C3AED',
      accentHighlight: '#F43F5E',
      textPrimary: '#1F1316',
      textSecondary: '#6E585E',
      successColor: '#059669',
      warningColor: '#D97706',
      errorColor: '#BE123C',
    },
  },
  {
    id: 'light-warm-paper-amber-ochre',
    name: 'Warm Paper & Amber Ochre',
    description: 'Warm-tinted minimalism with high-contrast amber-orange highlights.',
    mode: 'light',
    group: 'pikka',
    colors: {
      appBackground: '#FAF8F4',
      sidebarBackground: '#F2EFE8',
      topbarBackground: '#F2EFE8',
      surfaceCard: '#FFFFFF',
      borderMuted: '#E4DFD3',
      accentPrimary: '#D97706',
      accentSecondary: '#0284C7',
      accentHighlight: '#F59E0B',
      textPrimary: '#1C1917',
      textSecondary: '#686259',
      successColor: '#059669',
      warningColor: '#B45309',
      errorColor: '#DC2626',
    },
  },
  {
    id: DEFAULT_DARK_PRESET_ID,
    name: 'Obsidian & Amber (Default)',
    mode: 'dark',
    group: 'app',
    isDefault: true,
    colors: { ...DEFAULT_DARK_COLOR_PALETTE },
  },
  {
    id: 'dark-slate-electric-cyan',
    name: 'Slate & Electric Cyan',
    mode: 'dark',
    group: 'app',
    colors: {
      appBackground: '#090E16',
      sidebarBackground: '#0B121D',
      topbarBackground: '#0B121D',
      surfaceCard: '#101826',
      borderMuted: '#22324A',
      accentPrimary: '#06B6D4',
      accentSecondary: '#6366F1',
      accentHighlight: '#22D3EE',
      textPrimary: '#E6F1FF',
      textSecondary: '#8BA3C7',
      successColor: '#10B981',
      warningColor: '#F59E0B',
      errorColor: '#F43F5E',
    },
  },
  {
    id: 'dark-carbon-emerald',
    name: 'Carbon & Emerald',
    mode: 'dark',
    group: 'app',
    colors: {
      appBackground: '#0C0F0E',
      sidebarBackground: '#0E1311',
      topbarBackground: '#0E1311',
      surfaceCard: '#141917',
      borderMuted: '#28332E',
      accentPrimary: '#10B981',
      accentSecondary: '#10B981',
      accentHighlight: '#34D399',
      textPrimary: '#ECFDF5',
      textSecondary: '#94A39B',
      successColor: '#22C55E',
      warningColor: '#EAB308',
      errorColor: '#EF4444',
    },
  },
  {
    id: 'dark-midnight-plum-iris',
    name: 'Midnight Plum & Iris',
    mode: 'dark',
    group: 'app',
    colors: {
      appBackground: '#0D0B14',
      sidebarBackground: '#100D18',
      topbarBackground: '#100D18',
      surfaceCard: '#151221',
      borderMuted: '#2E2747',
      accentPrimary: '#8B5CF6',
      accentSecondary: '#C084FC',
      accentHighlight: '#A78BFA',
      textPrimary: '#F5F3FF',
      textSecondary: '#A39BBD',
      successColor: '#10B981',
      warningColor: '#F59E0B',
      errorColor: '#F43F5E',
    },
  },
  {
    id: 'dark-pikka-obsidian-studio-electric-violet',
    name: 'Obsidian Studio & Electric Violet',
    mode: 'dark',
    group: 'pikka',
    colors: {
      appBackground: '#0B0F19',
      sidebarBackground: '#090D16',
      topbarBackground: '#090D16',
      surfaceCard: '#161B26',
      borderMuted: '#273044',
      accentPrimary: '#8B5CF6',
      accentSecondary: '#818CF8',
      accentHighlight: '#A78BFA',
      textPrimary: '#F8FAFC',
      textSecondary: '#94A3B8',
      successColor: '#10B981',
      warningColor: '#F59E0B',
      errorColor: '#EF4444',
    },
  },
  {
    id: 'dark-pikka-midnight-ocean-terminal-cyan',
    name: 'Midnight Ocean & Terminal Cyan',
    mode: 'dark',
    group: 'pikka',
    colors: {
      appBackground: '#0A192F',
      sidebarBackground: '#081426',
      topbarBackground: '#081426',
      surfaceCard: '#112240',
      borderMuted: '#1D3557',
      accentPrimary: '#64FFDA',
      accentSecondary: '#38BDF8',
      accentHighlight: '#22D3EE',
      textPrimary: '#CCD6F6',
      textSecondary: '#8892B0',
      successColor: '#10B981',
      warningColor: '#F59E0B',
      errorColor: '#F43F5E',
    },
  },
  {
    id: 'dark-pikka-deep-slate-amber-glow',
    name: 'Deep Slate & Amber Glow',
    mode: 'dark',
    group: 'pikka',
    colors: {
      appBackground: '#0F172A',
      sidebarBackground: '#0B1221',
      topbarBackground: '#0B1221',
      surfaceCard: '#1E293B',
      borderMuted: '#334155',
      accentPrimary: '#F59E0B',
      accentSecondary: '#FB923C',
      accentHighlight: '#FBBF24',
      textPrimary: '#F1F5F9',
      textSecondary: '#94A3B8',
      successColor: '#10B981',
      warningColor: '#F59E0B',
      errorColor: '#EF4444',
    },
  },
  {
    id: 'dark-pikka-graphite-minimalist-mint-terminal',
    name: 'Graphite Minimalist & Mint Terminal',
    mode: 'dark',
    group: 'pikka',
    colors: {
      appBackground: '#12141A',
      sidebarBackground: '#0E1015',
      topbarBackground: '#0E1015',
      surfaceCard: '#1F2430',
      borderMuted: '#2E3648',
      accentPrimary: '#10B981',
      accentSecondary: '#2DD4BF',
      accentHighlight: '#34D399',
      textPrimary: '#E2E8F0',
      textSecondary: '#94A3B8',
      successColor: '#10B981',
      warningColor: '#F59E0B',
      errorColor: '#EF4444',
    },
  },
  {
    id: 'dark-pikka-cyberpunk-void-toxic-lime',
    name: 'Cyberpunk Void & Toxic Lime',
    mode: 'dark',
    group: 'pikka',
    colors: {
      appBackground: '#09090B',
      sidebarBackground: '#070709',
      topbarBackground: '#070709',
      surfaceCard: '#18181B',
      borderMuted: '#27272A',
      accentPrimary: '#7FFF00',
      accentSecondary: '#84CC16',
      accentHighlight: '#A3E635',
      textPrimary: '#FAFAFA',
      textSecondary: '#A1A1AA',
      successColor: '#22C55E',
      warningColor: '#EAB308',
      errorColor: '#F43F5E',
    },
  },
  {
    id: 'dark-pikka-cosmic-navy-living-coral',
    name: 'Cosmic Navy & Living Coral',
    mode: 'dark',
    group: 'pikka',
    colors: {
      appBackground: '#0B132B',
      sidebarBackground: '#080F22',
      topbarBackground: '#080F22',
      surfaceCard: '#1C2541',
      borderMuted: '#2D3B63',
      accentPrimary: '#FF6B6B',
      accentSecondary: '#FB7185',
      accentHighlight: '#FF8787',
      textPrimary: '#F7FAFC',
      textSecondary: '#9FB3C8',
      successColor: '#10B981',
      warningColor: '#F59E0B',
      errorColor: '#EF4444',
    },
  },
  {
    id: 'dark-pikka-warm-charcoal-travertine-gold',
    name: 'Warm Charcoal & Travertine Gold',
    mode: 'dark',
    group: 'pikka',
    colors: {
      appBackground: '#1C1917',
      sidebarBackground: '#161412',
      topbarBackground: '#161412',
      surfaceCard: '#292524',
      borderMuted: '#3F3A36',
      accentPrimary: '#EAB308',
      accentSecondary: '#D4AF37',
      accentHighlight: '#FACC15',
      textPrimary: '#FAF7F5',
      textSecondary: '#A8A29E',
      successColor: '#10B981',
      warningColor: '#EAB308',
      errorColor: '#EF4444',
    },
  },
  {
    id: 'dark-pikka-smoky-quartz-periwinkle-glow',
    name: 'Smoky Quartz & Periwinkle Glow',
    mode: 'dark',
    group: 'pikka',
    colors: {
      appBackground: '#181824',
      sidebarBackground: '#13131D',
      topbarBackground: '#13131D',
      surfaceCard: '#22223B',
      borderMuted: '#363659',
      accentPrimary: '#8C92AC',
      accentSecondary: '#93C5FD',
      accentHighlight: '#A5B4FC',
      textPrimary: '#F2F4F8',
      textSecondary: '#9CA3AF',
      successColor: '#10B981',
      warningColor: '#F59E0B',
      errorColor: '#F43F5E',
    },
  },
  {
    id: 'dark-pikka-deep-cabernet-rose-neon',
    name: 'Deep Cabernet & Rose Neon',
    mode: 'dark',
    group: 'pikka',
    colors: {
      appBackground: '#1A0B10',
      sidebarBackground: '#14080C',
      topbarBackground: '#14080C',
      surfaceCard: '#2A1520',
      borderMuted: '#442234',
      accentPrimary: '#F43F5E',
      accentSecondary: '#FB7185',
      accentHighlight: '#FDA4AF',
      textPrimary: '#FFF1F2',
      textSecondary: '#C4A4AD',
      successColor: '#10B981',
      warningColor: '#F59E0B',
      errorColor: '#F43F5E',
    },
  },
  {
    id: 'dark-pikka-gunmetal-steel-electric-cobalt',
    name: 'Gunmetal Steel & Electric Cobalt',
    mode: 'dark',
    group: 'pikka',
    colors: {
      appBackground: '#111827',
      sidebarBackground: '#0D1320',
      topbarBackground: '#0D1320',
      surfaceCard: '#1F2937',
      borderMuted: '#374151',
      accentPrimary: '#3B82F6',
      accentSecondary: '#38BDF8',
      accentHighlight: '#60A5FA',
      textPrimary: '#F9FAFB',
      textSecondary: '#9CA3AF',
      successColor: '#10B981',
      warningColor: '#F59E0B',
      errorColor: '#EF4444',
    },
  },
];

export function getDefaultPresetId(mode: 'light' | 'dark'): string {
  return mode === 'dark' ? DEFAULT_DARK_PRESET_ID : DEFAULT_LIGHT_PRESET_ID;
}

export function getDefaultPaletteForMode(mode: 'light' | 'dark'): CustomColorPalette {
  return mode === 'dark' ? DEFAULT_DARK_COLOR_PALETTE : DEFAULT_LIGHT_COLOR_PALETTE;
}

const PRESET_BY_ID_MAP = new Map<string, ThemePreset>(
  THEME_PRESETS.map((preset) => [preset.id, preset])
);

export function getPresetById(
  id: string | null | undefined,
  mode?: 'light' | 'dark'
): ThemePreset | null {
  if (!id || typeof id !== 'string') return null;
  const preset = PRESET_BY_ID_MAP.get(id) ?? null;
  if (!preset) return null;
  if (mode && preset.mode !== mode) return null;
  return preset;
}

export function getPresetsForMode(mode: 'light' | 'dark'): ThemePreset[] {
  const inMode = THEME_PRESETS.filter((preset) => preset.mode === mode);
  const original = inMode.filter((preset) => preset.group === 'app');
  const additional = inMode.filter((preset) => preset.group !== 'app');
  return [...original, ...additional];
}

export function getDarkPresetCounts(presets: ThemePreset[]) {
  let app = 0;
  let pikka = 0;
  for (const preset of presets) {
    if (preset.mode !== 'dark') continue;
    if (preset.group === 'app') app += 1;
    else if (preset.group === 'pikka') pikka += 1;
  }
  return { all: app + pikka, app, pikka };
}

export function findMatchingPreset(
  palette: CustomColorPalette,
  mode: 'light' | 'dark'
): ThemePreset | null {
  return (
    THEME_PRESETS.find(
      (preset) => preset.mode === mode && isPaletteEqual(preset.colors, palette)
    ) ?? null
  );
}

function sanitizeOverrides(
  raw: Partial<CustomColorPalette> | null | undefined
): Partial<CustomColorPalette> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Partial<CustomColorPalette> = {};
  for (const { key } of PALETTE_COLOR_DEFINITIONS) {
    const val = raw[key];
    if (typeof val === 'string') {
      const normalized = normalizeHex(val, '');
      if (/^#[0-9A-F]{6}$/.test(normalized)) {
        result[key] = normalized;
      }
    }
  }
  return result;
}

export function computePaletteOverrides(
  basePalette: CustomColorPalette,
  targetPalette: CustomColorPalette
): Partial<CustomColorPalette> {
  const overrides: Partial<CustomColorPalette> = {};
  for (const { key } of PALETTE_COLOR_DEFINITIONS) {
    const baseHex = normalizeHex(basePalette[key], '#000000');
    const targetHex = normalizeHex(targetPalette[key], baseHex);
    if (baseHex !== targetHex) {
      overrides[key] = targetHex;
    }
  }
  return overrides;
}

export function resolveModePalette(
  mode: 'light' | 'dark',
  customization: ThemeModeCustomization | null | undefined,
  fallbackPalette?: Partial<CustomColorPalette> | null
): CustomColorPalette {
  const fallback = normalizeCustomPalette(fallbackPalette, getDefaultPaletteForMode(mode));
  if (!customization || typeof customization !== 'object') {
    return fallback;
  }
  const preset = getPresetById(customization.activePresetId, mode);
  const base = preset ? preset.colors : fallback;
  const overrides = sanitizeOverrides(customization.customOverrides);
  return normalizeCustomPalette({ ...base, ...overrides }, base);
}

export function normalizeModeCustomization(
  mode: 'light' | 'dark',
  raw: Partial<ThemeModeCustomization> | null | undefined,
  existingPalette?: Partial<CustomColorPalette> | null
): ThemeModeCustomization {
  const defaultPresetId = getDefaultPresetId(mode);
  const defaultPalette = getDefaultPaletteForMode(mode);
  const normalizedExisting = existingPalette
    ? normalizeCustomPalette(existingPalette, defaultPalette)
    : null;

  if (raw && typeof raw === 'object') {
    const preset = getPresetById(raw.activePresetId, mode);
    const hasExplicitOverrides =
      raw.customOverrides !== undefined &&
      raw.customOverrides !== null &&
      typeof raw.customOverrides === 'object';
    const rawOverrides = hasExplicitOverrides ? sanitizeOverrides(raw.customOverrides) : {};

    if (preset) {
      // Remove redundant overrides that already match the preset
      const effective = normalizeCustomPalette({ ...preset.colors, ...rawOverrides }, preset.colors);
      const diff = computePaletteOverrides(preset.colors, effective);
      if (Object.keys(diff).length === 0) {
        return { activePresetId: preset.id, customOverrides: {} };
      }
      return { activePresetId: preset.id, customOverrides: diff };
    }

    // Legacy or unknown preset ID — preserve every saved color cleanly
    if (normalizedExisting) {
      const matched = findMatchingPreset(normalizedExisting, mode);
      if (matched) {
        return { activePresetId: matched.id, customOverrides: {} };
      }
      return {
        activePresetId: null,
        customOverrides: computePaletteOverrides(defaultPalette, normalizedExisting),
      };
    }

    const merged = normalizeCustomPalette({ ...defaultPalette, ...rawOverrides }, defaultPalette);
    const matched = findMatchingPreset(merged, mode);
    if (matched) {
      return { activePresetId: matched.id, customOverrides: {} };
    }
    return {
      activePresetId: null,
      customOverrides: computePaletteOverrides(defaultPalette, merged),
    };
  }

  // Upgrade path: derive activePresetId and customOverrides from saved customPalettes
  if (normalizedExisting) {
    const matched = findMatchingPreset(normalizedExisting, mode);
    if (matched) {
      return { activePresetId: matched.id, customOverrides: {} };
    }
    return {
      activePresetId: null,
      customOverrides: computePaletteOverrides(defaultPalette, normalizedExisting),
    };
  }

  return {
    activePresetId: defaultPresetId,
    customOverrides: {},
  };
}

export function normalizeThemeCustomization(
  raw: Partial<ThemeCustomizationState> | null | undefined,
  existingPalettes?: Partial<CustomThemePalettes> | null
): ThemeCustomizationState {
  const normalizedPalettes = existingPalettes ? normalizeCustomPalettes(existingPalettes) : null;
  return {
    light: normalizeModeCustomization('light', raw?.light, normalizedPalettes?.light),
    dark: normalizeModeCustomization('dark', raw?.dark, normalizedPalettes?.dark),
  };
}

export function resolvePalettesWithCustomization(
  customization: ThemeCustomizationState,
  existingPalettes?: Partial<CustomThemePalettes> | null
): CustomThemePalettes {
  return {
    light: resolveModePalette('light', customization.light, existingPalettes?.light),
    dark: resolveModePalette('dark', customization.dark, existingPalettes?.dark),
  };
}

export function applyPresetToTheme(
  mode: 'light' | 'dark',
  preset: ThemePreset,
  palettes: CustomThemePalettes,
  customization: ThemeCustomizationState
): { palettes: CustomThemePalettes; customization: ThemeCustomizationState } {
  const nextPresetPalette = { ...preset.colors };
  return {
    palettes: {
      light: mode === 'light' ? nextPresetPalette : palettes.light,
      dark: mode === 'dark' ? nextPresetPalette : palettes.dark,
    },
    customization: {
      light:
        mode === 'light'
          ? { activePresetId: preset.id, customOverrides: {} }
          : customization.light,
      dark:
        mode === 'dark'
          ? { activePresetId: preset.id, customOverrides: {} }
          : customization.dark,
    },
  };
}

export function applyColorOverridesToTheme(
  mode: 'light' | 'dark',
  updates: Partial<CustomColorPalette>,
  palettes: CustomThemePalettes,
  customization: ThemeCustomizationState
): { palettes: CustomThemePalettes; customization: ThemeCustomizationState } {
  const currentPalette = palettes[mode];
  const currentModeCust = customization[mode];
  const defaultPalette = getDefaultPaletteForMode(mode);
  const nextPalette = normalizeCustomPalette({ ...currentPalette, ...updates }, currentPalette);

  // If the resulting palette matches a built-in preset, check whether we should keep the base preset or clear overrides
  const basePreset = getPresetById(currentModeCust.activePresetId, mode);
  const basePalette = basePreset ? basePreset.colors : defaultPalette;
  const nextOverrides = computePaletteOverrides(basePalette, nextPalette);

  let nextModeCust: ThemeModeCustomization;
  if (Object.keys(nextOverrides).length === 0) {
    nextModeCust = {
      activePresetId: basePreset ? basePreset.id : getDefaultPresetId(mode),
      customOverrides: {},
    };
  } else {
    nextModeCust = {
      activePresetId: basePreset ? basePreset.id : null,
      customOverrides: nextOverrides,
    };
  }

  return {
    palettes: {
      light: mode === 'light' ? nextPalette : palettes.light,
      dark: mode === 'dark' ? nextPalette : palettes.dark,
    },
    customization: {
      light: mode === 'light' ? nextModeCust : customization.light,
      dark: mode === 'dark' ? nextModeCust : customization.dark,
    },
  };
}

export function resetModeTheme(
  mode: 'light' | 'dark',
  palettes: CustomThemePalettes,
  customization: ThemeCustomizationState
): { palettes: CustomThemePalettes; customization: ThemeCustomizationState } {
  const defaultPreset = getPresetById(getDefaultPresetId(mode), mode);
  const nextPalette = defaultPreset
    ? { ...defaultPreset.colors }
    : { ...getDefaultPaletteForMode(mode) };
  const nextModeCust: ThemeModeCustomization = {
    activePresetId: getDefaultPresetId(mode),
    customOverrides: {},
  };
  return {
    palettes: {
      light: mode === 'light' ? nextPalette : palettes.light,
      dark: mode === 'dark' ? nextPalette : palettes.dark,
    },
    customization: {
      light: mode === 'light' ? nextModeCust : customization.light,
      dark: mode === 'dark' ? nextModeCust : customization.dark,
    },
  };
}

export function formatPaletteAsCss(
  mode: 'light' | 'dark',
  palette: CustomColorPalette
): string {
  const p = normalizeCustomPalette(palette, getDefaultPaletteForMode(mode));
  return formatThemeTokensAsCss(mode, paletteToThemeTokens(p));
}
