import { CustomColorPalette } from '../types';

export type ThemeTokenKey =
  | 'canvasBg'
  | 'sidebarBg'
  | 'topbarBg'
  | 'cardBg'
  | 'borderColor'
  | 'primaryAccent'
  | 'secondaryAccent'
  | 'highlightColor'
  | 'textMain'
  | 'textMuted'
  | 'statusSuccess'
  | 'statusWarning'
  | 'statusError';

export type ThemeTokenGroupId = 'surfaces' | 'brand' | 'typography' | 'semantic';

export type ThemeColorTokens = Record<ThemeTokenKey, string>;

export interface ThemeTokenMetadata {
  key: ThemeTokenKey;
  paletteKey: keyof CustomColorPalette;
  label: string;
  shortLabel: string;
  group: ThemeTokenGroupId;
  groupTitle: string;
  hint: string;
  /** Exact runtime CSS variable exported by LifeDesk and applied to :root. */
  cssVar: string;
  /** Scoped live canvas CSS custom property injected onto the customizer wrapper. */
  previewCssVar: string;
}

export interface ThemeTokenGroupInfo {
  id: ThemeTokenGroupId;
  title: string;
  subtitle: string;
  tokens: ThemeTokenKey[];
}

/**
 * Single source of truth for all 13 customizable LifeDesk color tokens.
 * Shared across the clickable live canvas, single-token inspector, and CSS exporter.
 */
export const THEME_TOKEN_CONFIG: ThemeTokenMetadata[] = [
  {
    key: 'canvasBg',
    paletteKey: 'appBackground',
    label: 'Canvas Background',
    shortLabel: 'Canvas',
    group: 'surfaces',
    groupTitle: 'Surfaces & Layout',
    hint: 'Backdrop behind pages, workspace frames, and modal overlays.',
    cssVar: '--app-background',
    previewCssVar: '--bg-canvas',
  },
  {
    key: 'sidebarBg',
    paletteKey: 'sidebarBackground',
    label: 'Sidebar Background',
    shortLabel: 'Sidebar',
    group: 'surfaces',
    groupTitle: 'Surfaces & Layout',
    hint: 'Left navigation rail on desktop and slide-out mobile drawer.',
    cssVar: '--sidebar-background',
    previewCssVar: '--bg-sidebar',
  },
  {
    key: 'topbarBg',
    paletteKey: 'topbarBackground',
    label: 'Topbar Background',
    shortLabel: 'Topbar',
    group: 'surfaces',
    groupTitle: 'Surfaces & Layout',
    hint: 'Header strip housing global search, quick add, and alerts.',
    cssVar: '--topbar-background',
    previewCssVar: '--bg-topbar',
  },
  {
    key: 'cardBg',
    paletteKey: 'surfaceCard',
    label: 'Card Surface',
    shortLabel: 'Card',
    group: 'surfaces',
    groupTitle: 'Surfaces & Layout',
    hint: 'Elevated cards, dashboard widgets, menus, and popovers.',
    cssVar: '--surface-card',
    previewCssVar: '--bg-card',
  },
  {
    key: 'borderColor',
    paletteKey: 'borderMuted',
    label: 'Border & Divider',
    shortLabel: 'Border',
    group: 'surfaces',
    groupTitle: 'Surfaces & Layout',
    hint: 'Card outlines, table dividers, sidebar seams, and input frames.',
    cssVar: '--border-muted',
    previewCssVar: '--border-color',
  },
  {
    key: 'primaryAccent',
    paletteKey: 'accentPrimary',
    label: 'Primary Accent',
    shortLabel: 'Primary',
    group: 'brand',
    groupTitle: 'Brand & Accents',
    hint: 'Primary action buttons, active nav indicators, tabs, and toggles.',
    cssVar: '--accent-primary',
    previewCssVar: '--accent-primary',
  },
  {
    key: 'secondaryAccent',
    paletteKey: 'accentSecondary',
    label: 'Secondary Accent',
    shortLabel: 'Accent 2',
    group: 'brand',
    groupTitle: 'Brand & Accents',
    hint: 'Secondary data series, charts, badges, and complementary accents.',
    cssVar: '--accent-secondary',
    previewCssVar: '--accent-secondary',
  },
  {
    key: 'highlightColor',
    paletteKey: 'accentHighlight',
    label: 'Highlight Color',
    shortLabel: 'Highlight',
    group: 'brand',
    groupTitle: 'Brand & Accents',
    hint: 'Featured tags, streak flames, timer rings, and callouts.',
    cssVar: '--accent-highlight',
    previewCssVar: '--accent-highlight',
  },
  {
    key: 'textMain',
    paletteKey: 'textPrimary',
    label: 'Main Text',
    shortLabel: 'Main Text',
    group: 'typography',
    groupTitle: 'Typography',
    hint: 'Headings, body copy, clock digits, and primary labels.',
    cssVar: '--text-primary',
    previewCssVar: '--text-main',
  },
  {
    key: 'textMuted',
    paletteKey: 'textSecondary',
    label: 'Muted Text',
    shortLabel: 'Muted Text',
    group: 'typography',
    groupTitle: 'Typography',
    hint: 'Subtitles, helper descriptions, timestamps, and quiet metadata.',
    cssVar: '--text-secondary',
    previewCssVar: '--text-muted',
  },
  {
    key: 'statusSuccess',
    paletteKey: 'successColor',
    label: 'Success Status',
    shortLabel: 'Success',
    group: 'semantic',
    groupTitle: 'Semantic Status',
    hint: 'Completed habits, positive balances, saved states, and confirmations.',
    cssVar: '--color-success',
    previewCssVar: '--status-success',
  },
  {
    key: 'statusWarning',
    paletteKey: 'warningColor',
    label: 'Warning Status',
    shortLabel: 'Warning',
    group: 'semantic',
    groupTitle: 'Semantic Status',
    hint: 'Caution alerts, approaching deadlines, paused timers, and notices.',
    cssVar: '--color-warning',
    previewCssVar: '--status-warning',
  },
  {
    key: 'statusError',
    paletteKey: 'errorColor',
    label: 'Error Status',
    shortLabel: 'Error',
    group: 'semantic',
    groupTitle: 'Semantic Status',
    hint: 'Destructive actions, validation errors, expenses, and overdue states.',
    cssVar: '--color-error',
    previewCssVar: '--status-error',
  },
];

export const THEME_TOKEN_GROUPS: ThemeTokenGroupInfo[] = [
  {
    id: 'surfaces',
    title: 'Surfaces & Layout',
    subtitle: 'Application canvas, navigation rails, elevated cards, and hairline dividers.',
    tokens: ['canvasBg', 'sidebarBg', 'topbarBg', 'cardBg', 'borderColor'],
  },
  {
    id: 'brand',
    title: 'Brand & Accents',
    subtitle: 'Interactive controls, secondary data accents, and key highlights.',
    tokens: ['primaryAccent', 'secondaryAccent', 'highlightColor'],
  },
  {
    id: 'typography',
    title: 'Typography',
    subtitle: 'Primary reading contrast and subdued secondary copy.',
    tokens: ['textMain', 'textMuted'],
  },
  {
    id: 'semantic',
    title: 'Semantic Status',
    subtitle: 'Positive completion states, caution warnings, and error alerts.',
    tokens: ['statusSuccess', 'statusWarning', 'statusError'],
  },
];

export const THEME_TOKEN_BY_KEY = THEME_TOKEN_CONFIG.reduce<
  Record<ThemeTokenKey, ThemeTokenMetadata>
>((acc, meta) => {
  acc[meta.key] = meta;
  return acc;
}, {} as Record<ThemeTokenKey, ThemeTokenMetadata>);

export const THEME_TOKEN_BY_PALETTE_KEY = THEME_TOKEN_CONFIG.reduce<
  Record<keyof CustomColorPalette, ThemeTokenMetadata>
>((acc, meta) => {
  acc[meta.paletteKey] = meta;
  return acc;
}, {} as Record<keyof CustomColorPalette, ThemeTokenMetadata>);

export function paletteToThemeTokens(palette: CustomColorPalette): ThemeColorTokens {
  return {
    canvasBg: palette.appBackground,
    sidebarBg: palette.sidebarBackground,
    topbarBg: palette.topbarBackground,
    cardBg: palette.surfaceCard,
    borderColor: palette.borderMuted,
    primaryAccent: palette.accentPrimary,
    secondaryAccent: palette.accentSecondary,
    highlightColor: palette.accentHighlight,
    textMain: palette.textPrimary,
    textMuted: palette.textSecondary,
    statusSuccess: palette.successColor,
    statusWarning: palette.warningColor,
    statusError: palette.errorColor,
  };
}

export function themeTokensToPalette(tokens: ThemeColorTokens): CustomColorPalette {
  return {
    appBackground: tokens.canvasBg,
    sidebarBackground: tokens.sidebarBg,
    topbarBackground: tokens.topbarBg,
    surfaceCard: tokens.cardBg,
    borderMuted: tokens.borderColor,
    accentPrimary: tokens.primaryAccent,
    accentSecondary: tokens.secondaryAccent,
    accentHighlight: tokens.highlightColor,
    textPrimary: tokens.textMain,
    textSecondary: tokens.textMuted,
    successColor: tokens.statusSuccess,
    warningColor: tokens.statusWarning,
    errorColor: tokens.statusError,
  };
}

/**
 * Injects the 13 active preview CSS custom properties onto a wrapper element.
 */
export function applyThemeTokens(el: HTMLElement | null, tokens: ThemeColorTokens): void {
  if (!el) return;
  for (const meta of THEME_TOKEN_CONFIG) {
    el.style.setProperty(meta.previewCssVar, tokens[meta.key]);
  }
}

/**
 * Serializes the 13 active theme colors into the exact LifeDesk CSS custom property block.
 */
export function formatThemeTokensAsCss(
  mode: 'light' | 'dark',
  tokens: ThemeColorTokens
): string {
  const selector = mode === 'dark' ? '[data-theme="dark"], .dark' : ':root, [data-theme="light"]';
  const declarations = THEME_TOKEN_CONFIG.map(
    (meta) => `  ${meta.cssVar}: ${tokens[meta.key]};`
  ).join('\n');
  return `${selector} {\n${declarations}\n}`;
}
