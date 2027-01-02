/**
 * Centralized LifeDesk design system.
 * Light Mode default: High Energy & Momentum (#FDFBF7, #FF5733 Coral, #F59E0B Amber, #0D9488 Teal).
 * Dark Mode default: Deep Electric (#0B132B base, #6366F1 indigo, #38BDF8 cyan, #F97316 highlight).
 * Both modes support independent custom user color palettes stored locally.
 */

import {
  CustomColorPalette,
  CustomThemePalettes,
  DEFAULT_DARK_COLOR_PALETTE,
  DEFAULT_LIGHT_COLOR_PALETTE,
  ThemeCustomizationState,
  ThemeMode,
  UiMaterial,
} from '../types';

export const THEME_STORAGE_KEY = 'lifedesk_theme_mode';
export const UI_MATERIAL_STORAGE_KEY = 'lifedesk_ui_material';
export const CUSTOM_PALETTES_STORAGE_KEY = 'lifedesk_custom_palettes_v1';
export const THEME_CUSTOMIZATION_STORAGE_KEY = 'lifedesk_theme_customization_v1';

export { DEFAULT_LIGHT_COLOR_PALETTE, DEFAULT_DARK_COLOR_PALETTE };

export const HIGH_ENERGY_LIGHT_PALETTE = {
  background: '#FDFBF7',
  sidebar: '#FDFBF7',
  surface: '#FFFFFF',
  text: '#0F172A',
  coral: '#FF5733',
  amber: '#F59E0B',
  teal: '#0D9488',
} as const;

export const DEEP_ELECTRIC_PALETTE = {
  base: '#0B132B',
  primaryAccent: '#6366F1',
  secondaryAccent: '#38BDF8',
  highlight: '#F97316',
  muted: '#64748B',
} as const;

export const DM_SANS_FONT =
  '"DM Sans", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

export interface PaletteColorDefinition {
  key: keyof CustomColorPalette;
  label: string;
  description: string;
}

export const PALETTE_COLOR_DEFINITIONS: PaletteColorDefinition[] = [
  {
    key: 'appBackground',
    label: 'Main Application Background',
    description: 'Canvas behind pages, workspaces, and modal backdrops.',
  },
  {
    key: 'sidebarBackground',
    label: 'Sidebar Background',
    description: 'Left navigation rail on desktop and slide-out mobile drawer.',
  },
  {
    key: 'topbarBackground',
    label: 'Topbar Background',
    description: 'Fixed top header bar housing search, quick add, and alerts.',
  },
  {
    key: 'surfaceCard',
    label: 'Card & Surface Backgrounds',
    description: 'Cards, dashboard widgets, drawers, menus, and popups.',
  },
  {
    key: 'accentPrimary',
    label: 'Primary Accent Color',
    description: 'Primary buttons, active links, tabs, toggles, and focus indicators.',
  },
  {
    key: 'accentSecondary',
    label: 'Secondary Accent Color',
    description: 'Secondary charts, data accents, links, and active dark icons.',
  },
  {
    key: 'accentHighlight',
    label: 'Highlight Color',
    description: 'Badges, streak flames, timer rings, and visual highlights.',
  },
  {
    key: 'textPrimary',
    label: 'Main Text Color',
    description: 'Headings, body copy, clock digits, and primary labels.',
  },
  {
    key: 'textSecondary',
    label: 'Muted Text Color',
    description: 'Subtitles, helper descriptions, timestamps, and inactive items.',
  },
  {
    key: 'successColor',
    label: 'Success Color',
    description: 'Completed states, income metrics, saved indicators, and positive trends.',
  },
  {
    key: 'warningColor',
    label: 'Warning Color',
    description: 'Caution alerts, budget warnings, paused timers, and pending sync.',
  },
  {
    key: 'errorColor',
    label: 'Error Color',
    description: 'Destructive actions, validation errors, expenses, and overdue states.',
  },
  {
    key: 'borderMuted',
    label: 'Border & Divider Color',
    description: 'Card outlines, table dividers, sidebar seams, and input borders.',
  },
];

export type PaletteGroupId = 'surfaces' | 'brand' | 'typography' | 'semantic';

export interface PaletteColorGroup {
  id: PaletteGroupId;
  title: string;
  subtitle: string;
  rows: (keyof CustomColorPalette)[][];
}

export const PALETTE_COLOR_GROUPS: PaletteColorGroup[] = [
  {
    id: 'surfaces',
    title: 'Surfaces & Layout',
    subtitle: 'Application canvas, navigation rails, elevated cards, and hairline dividers.',
    rows: [
      ['appBackground', 'sidebarBackground', 'topbarBackground'],
      ['surfaceCard', 'borderMuted'],
    ],
  },
  {
    id: 'brand',
    title: 'Brand & Accents',
    subtitle: 'Interactive controls, secondary data accents, and key highlights.',
    rows: [['accentPrimary', 'accentSecondary', 'accentHighlight']],
  },
  {
    id: 'typography',
    title: 'Typography',
    subtitle: 'Primary reading contrast and subdued secondary copy.',
    rows: [['textPrimary', 'textSecondary']],
  },
  {
    id: 'semantic',
    title: 'Semantic Status',
    subtitle: 'Positive completion states, caution warnings, and error alerts.',
    rows: [['successColor', 'warningColor', 'errorColor']],
  },
];

// --- Color parsing, normalization, contrast & mixing helpers ---

const SHORT_HEX_RE = /^#?([0-9a-fA-F]{3})$/;
const FULL_HEX_RE = /^#?([0-9a-fA-F]{6})$/;

export function normalizeHex(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback.toUpperCase();
  const trimmed = raw.trim();
  const full = FULL_HEX_RE.exec(trimmed);
  if (full) return `#${full[1].toUpperCase()}`;
  const short = SHORT_HEX_RE.exec(trimmed);
  if (short) {
    const [r, g, b] = short[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback.toUpperCase();
}

export function normalizeCustomPalette(
  raw: Partial<CustomColorPalette> | null | undefined,
  fallback: CustomColorPalette
): CustomColorPalette {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const accentPrimary = normalizeHex(raw.accentPrimary, fallback.accentPrimary);
  const accentHighlight = normalizeHex(raw.accentHighlight, fallback.accentHighlight);
  const secondaryFallback =
    raw.accentPrimary !== undefined || raw.accentHighlight !== undefined
      ? mixHex(accentPrimary, accentHighlight, 0.5)
      : fallback.accentSecondary;

  return {
    appBackground: normalizeHex(raw.appBackground, fallback.appBackground),
    sidebarBackground: normalizeHex(raw.sidebarBackground, fallback.sidebarBackground),
    topbarBackground: normalizeHex(raw.topbarBackground, fallback.topbarBackground),
    surfaceCard: normalizeHex(raw.surfaceCard, fallback.surfaceCard),
    accentPrimary,
    accentSecondary: normalizeHex(raw.accentSecondary, secondaryFallback),
    accentHighlight,
    textPrimary: normalizeHex(raw.textPrimary, fallback.textPrimary),
    textSecondary: normalizeHex(raw.textSecondary, fallback.textSecondary),
    successColor: normalizeHex(raw.successColor, fallback.successColor),
    warningColor: normalizeHex(raw.warningColor, fallback.warningColor),
    errorColor: normalizeHex(raw.errorColor, fallback.errorColor),
    borderMuted: normalizeHex(raw.borderMuted, fallback.borderMuted),
  };
}

export function normalizeCustomPalettes(
  raw: Partial<CustomThemePalettes> | null | undefined
): CustomThemePalettes {
  return {
    light: normalizeCustomPalette(raw?.light, DEFAULT_LIGHT_COLOR_PALETTE),
    dark: normalizeCustomPalette(raw?.dark, DEFAULT_DARK_COLOR_PALETTE),
  };
}

export function isPaletteEqual(a: CustomColorPalette, b: CustomColorPalette): boolean {
  return PALETTE_COLOR_DEFINITIONS.every(
    ({ key }) => normalizeHex(a[key], '#000000') === normalizeHex(b[key], '#000000')
  );
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHex(hex, '#000000').slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const hex = (n: number) => clamp(n).toString(16).padStart(2, '0').toUpperCase();
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

export function mixHex(hexA: string, hexB: string, ratioB = 0.5): string {
  const t = Math.max(0, Math.min(1, ratioB));
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

export function deriveHarmonicSecondaryAccent(
  primaryAccent: string,
  highlightColor: string,
  ratio = 0.5
): string {
  return mixHex(primaryAccent, highlightColor, ratio);
}

export function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
}

export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = getRelativeLuminance(hexA);
  const l2 = getRelativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function getReadableOnColor(bgHex: string): '#0F172A' | '#FFFFFF' {
  const onWhite = getContrastRatio('#FFFFFF', bgHex);
  const onDark = getContrastRatio('#0F172A', bgHex);
  // Prefer white unless dark text provides meaningfully better contrast (e.g. amber/cyan/chartreuse)
  return onDark > onWhite + 0.6 ? '#0F172A' : '#FFFFFF';
}

function getButtonForeground(bgHex: string, isDark: boolean): '#0F172A' | '#FFFFFF' {
  const onWhite = getContrastRatio('#FFFFFF', bgHex);
  const onDark = getContrastRatio('#0F172A', bgHex);
  if (!isDark) {
    // Preserve crisp white text on Light Mode defaults like coral (#FF5733, 3.15) and teal (#0D9488, 3.74),
    // while switching to dark ink on bright colors such as amber (2.15), cyan (2.14), and chartreuse (1.51).
    if (onWhite >= 3.0) return '#FFFFFF';
    return onDark >= onWhite ? '#0F172A' : '#FFFFFF';
  }
  return onDark > onWhite + 0.6 ? '#0F172A' : '#FFFFFF';
}

export function ensureReadableText(fgHex: string, bgHex: string, isDark: boolean): string {
  const ratio = getContrastRatio(fgHex, bgHex);
  if (ratio >= 4.2) return normalizeHex(fgHex, '#000000');
  const target = isDark ? '#FFFFFF' : '#0F172A';
  let adjusted = fgHex;
  for (let step = 0.15; step <= 0.75; step += 0.15) {
    adjusted = mixHex(fgHex, target, step);
    if (getContrastRatio(adjusted, bgHex) >= 4.2) return adjusted;
  }
  return adjusted;
}

export interface GlassOpticalTokens {
  '--glass-bg': string;
  '--glass-border': string;
  '--glass-highlight': string;
  '--glass-blur': string;
  '--glass-sat': string;
  '--glass-rim-opacity': string;
  '--glass-sheen-color': string;
  '--glass-shadow': string;
}

const clampNumber = (n: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, n));

/**
 * Derives polarity- and luminance-aware Liquid Glass optical CSS variables
 * strictly from the active theme palette so every built-in preset and custom
 * accent stays legible, distinct, and free of hardcoded white/black washes.
 */
export function computeGlassOpticalTokens(
  effective: 'light' | 'dark',
  palette: CustomColorPalette
): GlassOpticalTokens {
  const isDark = effective === 'dark';
  const surfaceLum = getRelativeLuminance(palette.surfaceCard);
  const accentLum = getRelativeLuminance(palette.accentPrimary);

  // Tune rim opacity so bright light surfaces and neon dark accents never blow out legibility.
  const rimOpacity = isDark
    ? clampNumber(0.18 + (0.14 - surfaceLum) * 0.25 + (accentLum > 0.65 ? -0.04 : 0.02), 0.14, 0.28)
    : clampNumber(0.56 + (1 - surfaceLum) * 0.22 - (accentLum > 0.72 ? 0.06 : 0), 0.44, 0.78);

  // Tint highlights gently with the active primary accent to honor preset identity.
  const highlightTint = isDark
    ? mixHex('#FFFFFF', palette.accentPrimary, 0.16)
    : mixHex('#FFFFFF', palette.accentPrimary, 0.09);

  const sheenTint = isDark
    ? mixHex(palette.accentPrimary, palette.accentSecondary || palette.accentHighlight, 0.35)
    : mixHex(palette.accentPrimary, '#FFFFFF', 0.55);

  const sheenAlpha = isDark
    ? clampNumber(0.11 + (0.55 - accentLum) * 0.05, 0.08, 0.18)
    : clampNumber(0.14 + (1 - surfaceLum) * 0.08, 0.11, 0.22);

  const glassBgBase = mixHex(palette.surfaceCard, palette.accentPrimary, isDark ? 0.045 : 0.018);
  const glassBorderBase = isDark
    ? mixHex(palette.borderMuted, highlightTint, 0.32)
    : mixHex(palette.borderMuted, highlightTint, 0.64);

  const shadowDeep = mixHex(palette.appBackground, '#000000', isDark ? 0.72 : 0.84);
  const shadowSoft = mixHex(palette.textPrimary, palette.accentPrimary, isDark ? 0.18 : 0.12);
  const glassShadow = isDark
    ? `0 16px 38px -14px ${hexToRgba(shadowDeep, 0.64)}, 0 4px 12px -4px ${hexToRgba(shadowDeep, 0.42)}, 0 0 0 0.5px ${hexToRgba(palette.accentPrimary, 0.14)}`
    : `0 14px 32px -14px ${hexToRgba(shadowSoft, 0.16)}, 0 3px 10px -3px ${hexToRgba(shadowSoft, 0.08)}, 0 0 0 0.5px ${hexToRgba(palette.borderMuted, 0.55)}`;

  return {
    '--glass-bg': hexToRgba(glassBgBase, isDark ? 0.56 : 0.62),
    '--glass-border': hexToRgba(glassBorderBase, isDark ? 0.48 : 0.8),
    '--glass-highlight': hexToRgba(highlightTint, rimOpacity),
    '--glass-blur': isDark ? '24px' : '22px',
    '--glass-sat': isDark ? '172%' : '180%',
    '--glass-rim-opacity': rimOpacity.toFixed(3),
    '--glass-sheen-color': hexToRgba(sheenTint, sheenAlpha),
    '--glass-shadow': glassShadow,
  };
}

/**
 * Computes all runtime CSS custom properties from a 13-color theme palette.
 * Defaults preserve Deep Electric (Dark) and High Energy & Momentum (Light) identically.
 */
const THEME_TOKEN_CACHE = new Map<string, Record<string, string>>();

function buildThemeTokenMapUncached(
  effective: 'light' | 'dark',
  p: CustomColorPalette
): Record<string, string> {
  const isDark = effective === 'dark';
  const glassOptics = computeGlassOpticalTokens(effective, p);
  const isDefault = isPaletteEqual(
    p,
    isDark ? DEFAULT_DARK_COLOR_PALETTE : DEFAULT_LIGHT_COLOR_PALETTE
  );

  const surfaceTinted = isDark
    ? mixHex(p.surfaceCard, p.appBackground, 0.52)
    : isDefault
    ? '#FDFBF7'
    : mixHex(p.surfaceCard, p.appBackground, 0.65);

  const surfaceElevated = isDark
    ? mixHex(p.surfaceCard, '#FFFFFF', 0.08)
    : isDefault
    ? '#F5EFE6'
    : mixHex(p.appBackground, p.borderMuted, 0.42);

  const surfaceHover = isDark
    ? mixHex(p.surfaceCard, '#FFFFFF', 0.14)
    : isDefault
    ? '#EFE7DA'
    : mixHex(p.appBackground, p.borderMuted, 0.72);

  const textStrong = isDark
    ? mixHex(p.textPrimary, p.textSecondary, 0.2)
    : isDefault
    ? '#1E293B'
    : mixHex(p.textPrimary, p.textSecondary, 0.18);

  const textSubtle = isDark
    ? mixHex(p.textSecondary, p.appBackground, 0.28)
    : isDefault
    ? '#64748B'
    : mixHex(p.textSecondary, p.appBackground, 0.22);

  const accentPrimaryHover = isDark
    ? mixHex(p.accentPrimary, '#000000', 0.14)
    : isDefault
    ? '#E64827'
    : mixHex(p.accentPrimary, '#000000', 0.12);

  const accentPrimaryFg = getButtonForeground(p.accentPrimary, isDark);
  const accentHighlightFg = getReadableOnColor(p.accentHighlight);
  const accentHighlightText = isDark
    ? ensureReadableText(p.accentHighlight, p.surfaceCard, true)
    : isDefault
    ? '#B45309'
    : ensureReadableText(p.accentHighlight, p.surfaceCard, false);

  const inputBackground = isDark
    ? mixHex(p.surfaceCard, p.appBackground, 0.52)
    : p.surfaceCard;

  const inputBorder = isDark
    ? mixHex(p.borderMuted, '#FFFFFF', 0.08)
    : isDefault
    ? '#D9CFC0'
    : mixHex(p.borderMuted, p.textSecondary, 0.16);

  const focusRing = isDark ? p.accentSecondary : p.accentPrimary;

  const scrollbarThumb = isDark
    ? mixHex(p.textSecondary, p.appBackground, 0.3)
    : isDefault
    ? '#C8BCA9'
    : mixHex(p.borderMuted, p.textSecondary, 0.3);

  const scrollbarTrack = isDark ? p.appBackground : surfaceElevated;

  const accentTeal = p.successColor;

  const successText = ensureReadableText(p.successColor, p.surfaceCard, isDark);
  const warningText = ensureReadableText(p.warningColor, p.surfaceCard, isDark);
  const errorText = ensureReadableText(p.errorColor, p.surfaceCard, isDark);

  const edSurfaceAlt = isDark
    ? mixHex(p.surfaceCard, '#FFFFFF', 0.06)
    : isDefault
    ? '#FAF6F0'
    : mixHex(p.surfaceCard, p.appBackground, 0.72);

  const edActiveBg = p.textPrimary;
  const edActiveFg = getReadableOnColor(edActiveBg);

  const dnAccentText = isDark
    ? ensureReadableText(p.accentPrimary, p.surfaceCard, true)
    : isDefault
    ? '#C2410C'
    : ensureReadableText(p.accentPrimary, p.surfaceCard, false);

  const dnData = isDark ? p.accentSecondary : p.successColor;
  const dnDataText = isDark
    ? ensureReadableText(p.accentSecondary, p.surfaceCard, true)
    : ensureReadableText(p.successColor, p.surfaceCard, false);

  const dnWarn = isDark ? p.warningColor : ensureReadableText(p.warningColor, p.surfaceCard, false);

  // Adaptive glass tokens derived from the active custom palette (no hardcoded overrides)
  const liquidSidebarBase = mixHex(p.sidebarBackground, p.accentPrimary, isDark ? 0.08 : 0.036);
  const liquidTopbarBase = mixHex(p.topbarBackground, p.accentPrimary, isDark ? 0.07 : 0.03);
  const liquidPopoverBase = mixHex(p.surfaceCard, p.accentPrimary, isDark ? 0.065 : 0.025);
  const liquidModalBase = mixHex(p.surfaceCard, p.appBackground, isDark ? 0.14 : 0.06);
  const liquidFloatingBase = mixHex(surfaceElevated, p.accentPrimary, isDark ? 0.095 : 0.045);
  const liquidControlBase = mixHex(surfaceElevated, p.surfaceCard, 0.52);

  const frostedSidebarBase = mixHex(
    mixHex(p.sidebarBackground, p.appBackground, isDark ? 0.24 : 0.24),
    p.accentPrimary,
    isDark ? 0.022 : 0.018
  );
  const frostedTopbarBase = mixHex(
    mixHex(p.topbarBackground, p.appBackground, isDark ? 0.2 : 0.2),
    p.accentPrimary,
    isDark ? 0.022 : 0.018
  );
  const frostedCardBase = mixHex(p.surfaceCard, p.appBackground, isDark ? 0.18 : 0.14);
  const frostedPopoverBase = mixHex(p.surfaceCard, p.appBackground, isDark ? 0.12 : 0.09);
  const frostedFloatingBase = mixHex(surfaceElevated, p.appBackground, isDark ? 0.22 : 0.2);
  const frostedControlBase = mixHex(surfaceElevated, p.surfaceCard, isDark ? 0.42 : 0.46);
  const frostedBorderBase = isDark
    ? mixHex(p.borderMuted, '#FFFFFF', 0.11)
    : mixHex(p.borderMuted, '#FFFFFF', 0.2);

  return {
    '--app-background': p.appBackground,
    '--sidebar-background': p.sidebarBackground,
    '--topbar-background': p.topbarBackground,
    '--surface-card': p.surfaceCard,
    '--surface-tinted': surfaceTinted,
    '--surface-elevated': surfaceElevated,
    '--surface-hover': surfaceHover,
    '--surface-muted': p.textSecondary,
    '--text-primary': p.textPrimary,
    '--text-strong': textStrong,
    '--text-secondary': p.textSecondary,
    '--text-subtle': textSubtle,
    '--accent-primary': p.accentPrimary,
    '--accent-primary-hover': accentPrimaryHover,
    '--accent-primary-fg': accentPrimaryFg,
    '--accent-secondary': p.accentSecondary || mixHex(p.accentPrimary, p.accentHighlight, 0.5),
    '--accent-amber': p.warningColor,
    '--accent-teal': accentTeal,
    '--accent-highlight': p.accentHighlight,
    '--accent-highlight-fg': accentHighlightFg,
    '--accent-highlight-text': accentHighlightText,
    '--border-muted': p.borderMuted,
    '--button-primary': p.accentPrimary,
    '--button-primary-fg': accentPrimaryFg,
    '--button-success': p.successColor,
    '--button-success-fg': getButtonForeground(p.successColor, isDark),
    '--button-danger': p.errorColor,
    '--color-success': p.successColor,
    '--color-success-fg': getButtonForeground(p.successColor, isDark),
    '--color-success-text': successText,
    '--color-success-soft': hexToRgba(p.successColor, isDark ? 0.16 : 0.12),
    '--color-success-border': hexToRgba(p.successColor, isDark ? 0.4 : 0.34),
    '--color-warning': p.warningColor,
    '--color-warning-fg': getReadableOnColor(p.warningColor),
    '--color-warning-text': warningText,
    '--color-warning-soft': hexToRgba(p.warningColor, isDark ? 0.16 : 0.14),
    '--color-warning-border': hexToRgba(p.warningColor, isDark ? 0.4 : 0.36),
    '--color-error': p.errorColor,
    '--color-error-fg': getReadableOnColor(p.errorColor),
    '--color-error-text': errorText,
    '--color-error-soft': hexToRgba(p.errorColor, isDark ? 0.16 : 0.1),
    '--color-error-border': hexToRgba(p.errorColor, isDark ? 0.42 : 0.32),
    '--input-background': inputBackground,
    '--input-border': inputBorder,
    '--focus-ring': focusRing,
    '--scrollbar-thumb': scrollbarThumb,
    '--scrollbar-track': scrollbarTrack,
    // Scoped Dashboard vars
    '--ed-frame': p.appBackground,
    '--ed-surface': p.surfaceCard,
    '--ed-surface-alt': edSurfaceAlt,
    '--ed-ink': p.textPrimary,
    '--ed-muted': p.textSecondary,
    '--ed-hairline': p.borderMuted,
    '--ed-active-bg': edActiveBg,
    '--ed-active-fg': edActiveFg,
    // Scoped Clock/Stopwatch/Timer/Alarm vars
    '--dn-bg-start': p.appBackground,
    '--dn-bg-end': isDark
      ? p.sidebarBackground
      : isDefault
      ? '#F8F3EB'
      : mixHex(p.appBackground, p.borderMuted, 0.35),
    '--dn-border': p.borderMuted,
    '--dn-surface': p.surfaceCard,
    '--dn-surface-alt': surfaceTinted,
    '--dn-surface-subtle': surfaceElevated,
    '--dn-surface-hover': surfaceHover,
    '--dn-control-border': inputBorder,
    '--dn-input-bg': inputBackground,
    '--dn-input-border': inputBorder,
    '--dn-text': p.textPrimary,
    '--dn-text-strong': textStrong,
    '--dn-muted': p.textSecondary,
    '--dn-subtle': p.textSecondary,
    '--dn-dim': textSubtle,
    '--dn-accent': p.accentPrimary,
    '--dn-accent-fg': accentPrimaryFg,
    '--dn-accent-hover': accentPrimaryHover,
    '--dn-accent-text': dnAccentText,
    '--dn-accent-soft': hexToRgba(p.accentPrimary, isDark ? 0.16 : 0.1),
    '--dn-accent-border': hexToRgba(p.accentPrimary, isDark ? 0.42 : 0.36),
    '--dn-data': dnData,
    '--dn-data-fg': getButtonForeground(dnData, isDark),
    '--dn-data-text': dnDataText,
    '--dn-data-soft': hexToRgba(dnData, isDark ? 0.14 : 0.1),
    '--dn-data-border': hexToRgba(dnData, 0.36),
    '--dn-warn': dnWarn,
    '--dn-warn-fg': getReadableOnColor(dnWarn),
    '--dn-warn-text': warningText,
    '--dn-warn-soft': hexToRgba(p.warningColor, isDark ? 0.16 : 0.14),
    '--dn-warn-border': hexToRgba(p.warningColor, isDark ? 0.4 : 0.36),
    '--dn-ring-track': surfaceElevated,
    '--dn-modal-bg': p.surfaceCard,
    '--dn-glow-accent': `0 4px 16px -2px ${hexToRgba(p.accentPrimary, isDark ? 0.34 : 0.3)}`,
    '--dn-glow-data': `0 4px 14px -2px ${hexToRgba(dnData, isDark ? 0.24 : 0.25)}`,
    // Unified Liquid Glass optical tokens (polarity & luminance derived from active theme/accent)
    ...glassOptics,
    // Adaptive UI Material tokens (used only when data-ui-material is liquid-glass or frosted-glass)
    '--ld-liquid-sidebar-bg': hexToRgba(liquidSidebarBase, isDark ? 0.54 : 0.52),
    '--ld-liquid-topbar-bg': hexToRgba(liquidTopbarBase, isDark ? 0.5 : 0.48),
    '--ld-liquid-nav-mobile-bg': hexToRgba(liquidTopbarBase, isDark ? 0.62 : 0.6),
    '--ld-liquid-card-bg': glassOptics['--glass-bg'],
    '--ld-liquid-card-alt-bg': hexToRgba(edSurfaceAlt, isDark ? 0.42 : 0.48),
    '--ld-liquid-popover-bg': hexToRgba(liquidPopoverBase, isDark ? 0.74 : 0.74),
    '--ld-liquid-modal-bg': hexToRgba(liquidModalBase, isDark ? 0.74 : 0.72),
    '--ld-liquid-floating-bg': hexToRgba(liquidFloatingBase, isDark ? 0.58 : 0.56),
    '--ld-liquid-control-bg': hexToRgba(liquidControlBase, isDark ? 0.44 : 0.5),
    '--ld-liquid-control-hover': hexToRgba(surfaceHover, isDark ? 0.62 : 0.72),
    '--ld-liquid-border': glassOptics['--glass-border'],
    '--ld-liquid-outer-hairline': hexToRgba(mixHex(p.appBackground, p.textPrimary, isDark ? 0.08 : 0.9), isDark ? 0.4 : 0.075),
    '--ld-liquid-inner-rim': hexToRgba(mixHex('#FFFFFF', p.accentPrimary, isDark ? 0.14 : 0.08), Number(glassOptics['--glass-rim-opacity']) * (isDark ? 0.42 : 0.72)),
    '--ld-liquid-inner-glow': hexToRgba(mixHex('#FFFFFF', p.accentPrimary, isDark ? 0.18 : 0.1), isDark ? 0.05 : 0.26),
    '--ld-liquid-edge-side': hexToRgba(mixHex('#FFFFFF', p.accentPrimary, isDark ? 0.16 : 0.08), Number(glassOptics['--glass-rim-opacity']) * (isDark ? 0.62 : 0.9)),
    '--ld-liquid-refract-bottom': isDark ? hexToRgba(p.accentPrimary, 0.14) : hexToRgba(mixHex('#FFFFFF', p.accentPrimary, 0.1), 0.52),
    '--ld-liquid-divider': isDark ? hexToRgba(mixHex(p.borderMuted, '#FFFFFF', 0.24), 0.26) : hexToRgba(p.borderMuted, 0.55),
    '--ld-liquid-accent-rim': hexToRgba(p.accentPrimary, isDark ? 0.44 : 0.36),
    '--ld-liquid-tint-soft': hexToRgba(p.accentPrimary, isDark ? 0.12 : 0.075),
    '--ld-liquid-tint-secondary': hexToRgba(p.accentSecondary, isDark ? 0.045 : 0.03),
    '--ld-liquid-specular': glassOptics['--glass-highlight'],
    '--ld-liquid-caustic': glassOptics['--glass-sheen-color'],
    '--ld-liquid-sheen-top': hexToRgba(mixHex('#FFFFFF', p.accentPrimary, isDark ? 0.16 : 0.08), isDark ? 0.075 : 0.3),
    '--ld-liquid-sheen-mid': hexToRgba(mixHex('#FFFFFF', p.accentPrimary, isDark ? 0.16 : 0.08), isDark ? 0.018 : 0.07),
    '--ld-liquid-ambient-primary': hexToRgba(p.accentPrimary, isDark ? 0.2 : 0.15),
    '--ld-liquid-ambient-secondary': hexToRgba(p.accentSecondary, isDark ? 0.16 : 0.125),
    '--ld-liquid-ambient-highlight': hexToRgba(p.accentHighlight, isDark ? 0.11 : 0.08),
    '--ld-frosted-sidebar-bg': hexToRgba(frostedSidebarBase, isDark ? 0.62 : 0.66),
    '--ld-frosted-topbar-bg': hexToRgba(frostedTopbarBase, isDark ? 0.6 : 0.64),
    '--ld-frosted-nav-mobile-bg': hexToRgba(frostedTopbarBase, isDark ? 0.7 : 0.74),
    '--ld-frosted-card-bg': hexToRgba(frostedCardBase, isDark ? 0.66 : 0.7),
    '--ld-frosted-card-alt-bg': hexToRgba(edSurfaceAlt, isDark ? 0.56 : 0.6),
    '--ld-frosted-popover-bg': hexToRgba(frostedPopoverBase, isDark ? 0.75 : 0.79),
    '--ld-frosted-modal-bg': hexToRgba(frostedPopoverBase, isDark ? 0.78 : 0.82),
    '--ld-frosted-floating-bg': hexToRgba(frostedFloatingBase, isDark ? 0.64 : 0.68),
    '--ld-frosted-control-bg': hexToRgba(frostedControlBase, isDark ? 0.56 : 0.62),
    '--ld-frosted-control-hover': hexToRgba(surfaceHover, isDark ? 0.72 : 0.78),
    '--ld-frosted-border': hexToRgba(frostedBorderBase, isDark ? 0.42 : 0.6),
    '--ld-frosted-divider': isDark ? 'rgba(255, 255, 255, 0.07)' : hexToRgba(p.borderMuted, 0.52),
    '--ld-frosted-inner-edge': isDark ? 'rgba(255, 255, 255, 0.035)' : 'rgba(255, 255, 255, 0.22)',
    '--ld-frosted-veil': isDark ? 'rgba(255, 255, 255, 0.012)' : 'rgba(255, 255, 255, 0.08)',
    '--ld-frosted-ambient-primary': hexToRgba(p.accentPrimary, isDark ? 0.19 : 0.16),
    '--ld-frosted-ambient-secondary': hexToRgba(p.accentSecondary, isDark ? 0.15 : 0.13),
    '--ld-frosted-ambient-highlight': hexToRgba(p.accentHighlight, isDark ? 0.11 : 0.095),
    '--ld-ambient-primary': hexToRgba(p.accentPrimary, isDark ? 0.12 : 0.085),
    '--ld-ambient-secondary': hexToRgba(p.accentSecondary, isDark ? 0.1 : 0.07),
    '--ld-ambient-highlight': hexToRgba(p.accentHighlight, isDark ? 0.07 : 0.045),
    '--font-display': DM_SANS_FONT,
    '--font-body': DM_SANS_FONT,
    '--font-sans': DM_SANS_FONT,
    '--font-mono': DM_SANS_FONT,
  };
}

export function buildThemeTokenMap(
  effective: 'light' | 'dark',
  customPalettes?: CustomThemePalettes | null
): Record<string, string> {
  const normalized = normalizeCustomPalettes(customPalettes);
  const p = effective === 'dark' ? normalized.dark : normalized.light;
  const cacheKey = `${effective}|${p.appBackground}|${p.sidebarBackground}|${p.topbarBackground}|${p.surfaceCard}|${p.borderMuted}|${p.accentPrimary}|${p.accentSecondary}|${p.accentHighlight}|${p.textPrimary}|${p.textSecondary}|${p.successColor}|${p.warningColor}|${p.errorColor}`;
  const cached = THEME_TOKEN_CACHE.get(cacheKey);
  if (cached) return cached;
  const computed = buildThemeTokenMapUncached(effective, p);
  if (THEME_TOKEN_CACHE.size >= 4) {
    const firstKey = THEME_TOKEN_CACHE.keys().next().value;
    if (firstKey !== undefined) THEME_TOKEN_CACHE.delete(firstKey);
  }
  THEME_TOKEN_CACHE.set(cacheKey, computed);
  return computed;
}

export const DEEP_ELECTRIC_DARK_TOKENS = buildThemeTokenMap('dark');
export const DEEP_ELECTRIC_LIGHT_TOKENS = buildThemeTokenMap('light');

export function normalizeThemeMode(raw: unknown): ThemeMode {
  if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  return 'light';
}

export function normalizeUiMaterial(raw: unknown): UiMaterial {
  if (raw === 'default' || raw === 'liquid-glass' || raw === 'frosted-glass') return raw;
  return 'default';
}

export function getStoredThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    return normalizeThemeMode(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'light';
  }
}

export function getStoredUiMaterial(): UiMaterial {
  if (typeof window === 'undefined') return 'default';
  try {
    return normalizeUiMaterial(window.localStorage.getItem(UI_MATERIAL_STORAGE_KEY));
  } catch {
    return 'default';
  }
}

function writeStorageIfChanged(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (window.localStorage.getItem(key) !== value) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}

export function saveStoredUiMaterial(material: UiMaterial): void {
  writeStorageIfChanged(UI_MATERIAL_STORAGE_KEY, normalizeUiMaterial(material));
}

export function getStoredCustomPalettes(): CustomThemePalettes {
  if (typeof window === 'undefined') {
    return normalizeCustomPalettes(null);
  }
  try {
    const raw = window.localStorage.getItem(CUSTOM_PALETTES_STORAGE_KEY);
    if (!raw) return normalizeCustomPalettes(null);
    return normalizeCustomPalettes(JSON.parse(raw) as Partial<CustomThemePalettes>);
  } catch {
    return normalizeCustomPalettes(null);
  }
}

export function saveStoredCustomPalettes(palettes: CustomThemePalettes): void {
  writeStorageIfChanged(
    CUSTOM_PALETTES_STORAGE_KEY,
    JSON.stringify(normalizeCustomPalettes(palettes))
  );
}

export function getStoredThemeCustomization(): Partial<ThemeCustomizationState> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(THEME_CUSTOMIZATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as Partial<ThemeCustomizationState>)
      : null;
  } catch {
    return null;
  }
}

export function saveStoredThemeCustomization(state: ThemeCustomizationState): void {
  writeStorageIfChanged(THEME_CUSTOMIZATION_STORAGE_KEY, JSON.stringify(state));
}

export function resolveEffectiveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function subscribeSystemTheme(onChange: (effective: 'light' | 'dark') => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const listener = (e: MediaQueryListEvent) => onChange(e.matches ? 'dark' : 'light');
  mq.addEventListener('change', listener);
  return () => mq.removeEventListener('change', listener);
}

let lastAppliedCssTokens: Record<string, string> | null = null;
let lastAppliedZoomStr: string | null = null;

/**
 * Applies CSS variables for Light, Dark, or System mode using the saved custom palettes,
 * updates localStorage for zero-flash startup, and syncs zoom factor.
 */
export function applyDeepElectricTheme(
  mode: ThemeMode = 'dark',
  uiZoom = 1,
  customPalettes?: CustomThemePalettes | null,
  themeCustomization?: ThemeCustomizationState | null,
  uiMaterial?: UiMaterial | null
): 'light' | 'dark' {
  const safeMode = normalizeThemeMode(mode);
  const safeMaterial =
    uiMaterial !== undefined && uiMaterial !== null
      ? normalizeUiMaterial(uiMaterial)
      : getStoredUiMaterial();
  const effective = resolveEffectiveTheme(safeMode);
  const palettes = customPalettes
    ? normalizeCustomPalettes(customPalettes)
    : getStoredCustomPalettes();

  if (typeof document === 'undefined') return effective;

  writeStorageIfChanged(THEME_STORAGE_KEY, safeMode);
  saveStoredUiMaterial(safeMaterial);
  if (customPalettes) {
    saveStoredCustomPalettes(palettes);
  }
  if (themeCustomization) {
    saveStoredThemeCustomization(themeCustomization);
  }

  const root = document.documentElement;
  root.classList.toggle('dark', effective === 'dark');
  root.classList.toggle('light', effective === 'light');
  if (root.getAttribute('data-theme') !== effective) {
    root.setAttribute('data-theme', effective);
  }
  if (root.getAttribute('data-theme-mode') !== effective) {
    root.setAttribute('data-theme-mode', effective);
  }
  if (root.getAttribute('data-theme-preference') !== safeMode) {
    root.setAttribute('data-theme-preference', safeMode);
  }
  if (root.getAttribute('data-ui-material') !== safeMaterial) {
    root.setAttribute('data-ui-material', safeMaterial);
  }

  const tokens = buildThemeTokenMap(effective, palettes);
  if (lastAppliedCssTokens !== tokens) {
    for (const [k, v] of Object.entries(tokens)) {
      if (!lastAppliedCssTokens || lastAppliedCssTokens[k] !== v) {
        root.style.setProperty(k, v);
      }
    }
    lastAppliedCssTokens = tokens;
  }

  const clampedZoom = Math.max(0.7, Math.min(1.6, Number.isFinite(uiZoom) ? uiZoom : 1));
  const zoomStr = String(clampedZoom);
  if (lastAppliedZoomStr !== zoomStr) {
    root.style.setProperty('--ld-ui-zoom', zoomStr);
    lastAppliedZoomStr = zoomStr;
    if (typeof window !== 'undefined' && window.electronAPI?.setZoomFactor) {
      window.electronAPI.setZoomFactor(clampedZoom);
    }
  }

  let metaTheme = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
  if (!metaTheme) {
    metaTheme = document.createElement('meta');
    metaTheme.name = 'theme-color';
    document.head.appendChild(metaTheme);
  }
  if (metaTheme.content !== tokens['--app-background']) {
    metaTheme.content = tokens['--app-background'];
  }

  let metaScheme = document.querySelector('meta[name="color-scheme"]') as HTMLMetaElement | null;
  if (!metaScheme) {
    metaScheme = document.createElement('meta');
    metaScheme.name = 'color-scheme';
    document.head.appendChild(metaScheme);
  }
  metaScheme.content = effective;

  return effective;
}
