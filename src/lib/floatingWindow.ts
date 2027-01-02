import { CustomThemePalettes, UiMaterial } from '../types';
import {
  FloatingWindowAction,
  FloatingWindowStatePayload,
  FloatingWindowThemePayload,
} from '../electron';
import {
  DM_SANS_FONT,
  buildThemeTokenMap,
  getStoredCustomPalettes,
  getStoredThemeMode,
  getStoredUiMaterial,
  normalizeUiMaterial,
  resolveEffectiveTheme,
} from './themes';

export interface FloatingWindowState {
  key: string; // e.g. 'stopwatch:main' or `timer:${id}`
  kind: 'timer' | 'stopwatch';
  id: string;
  label: string;
  displayText: string;
  millisSuffix?: string;
  subText: string;
  running: boolean;
  completed?: boolean;
  progress?: number; // 0..1
  durationMs?: number;
  remainingMs?: number;
  baseMs?: number;
  startedAtMs?: number | null;
  soundUrl?: string;
  soundEnabled?: boolean;
  soundVolume?: number;
  theme?: 'light' | 'dark';
}

export interface FloatingWindowCallbacks {
  onStartPause: () => void;
  onReset: () => void;
  onReturnToApp: () => void;
  onClose?: () => void;
}

export interface FloatingOpenResult {
  opened: boolean;
  mode: 'electron' | 'pip' | 'popup' | 'blocked' | 'existing';
  message?: string;
}

interface ManagedFloatingEntry {
  win: Window;
  mode: 'pip' | 'popup';
  themeSignature: string;
  closing: boolean;
  messageHandler?: (event: MessageEvent) => void;
  refs: {
    shell: HTMLElement;
    timeMainEl: HTMLElement;
    timeMillisEl: HTMLElement;
    displayEl: HTMLElement;
    toggleBtn: HTMLButtonElement;
    resetBtn: HTMLButtonElement;
    expandBtn: HTMLButtonElement;
    closeBtn: HTMLButtonElement;
  };
  callbacks: FloatingWindowCallbacks;
}

interface ElectronFloatingEntry {
  callbacks: FloatingWindowCallbacks;
  lastState: FloatingWindowState;
}

const FLOATING_WIDTH = 224;
const FLOATING_HEIGHT = 184;
const FLOATING_POS_STORAGE_KEY = 'lifedesk_floating_pos_v1';

const activeFloatingWindows = new Map<string, ManagedFloatingEntry>();
const activeElectronWindows = new Map<string, ElectronFloatingEntry>();
let electronListenersBound = false;
let latestCustomPalettes: CustomThemePalettes | null = null;
let latestEffectiveTheme: 'light' | 'dark' | null = null;
let latestUiMaterial: UiMaterial | null = null;

// Clean crisp SVG icons matching the compact reference layout
const ICON_EXPAND = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <rect x="3" y="3" width="18" height="18" rx="4"/>
  <path d="M9 15l-2 2m0 0h3.5M7 17v-3.5"/>
  <path d="M15 9l2-2m0 0h-3.5M17 7v3.5"/>
</svg>`;

const ICON_CLOSE = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M18 6 6 18"/>
  <path d="m6 6 12 12"/>
</svg>`;

const ICON_PAUSE = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
  <rect x="6.5" y="5" width="4" height="14" rx="1.2"/>
  <rect x="13.5" y="5" width="4" height="14" rx="1.2"/>
</svg>`;

const ICON_PLAY = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style="margin-left:1.5px">
  <path d="M7.5 5.6c0-.8.87-1.3 1.56-.88l10.2 6.4a1.03 1.03 0 0 1 0 1.76l-10.2 6.4A1.03 1.03 0 0 1 7.5 18.4V5.6Z"/>
</svg>`;

const ICON_RESTART = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/>
  <path d="M21 3v5h-5"/>
</svg>`;

const ICON_RESET = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M3 12a9 9 0 1 0 3-6.7L3 8"/>
  <path d="M3 3v5h5"/>
</svg>`;

export function formatFloatingHMS(ms: number): string {
  const safe = Math.max(0, Math.floor(ms));
  const hours = Math.floor(safe / 3600000);
  const minutes = Math.floor((safe % 3600000) / 60000);
  const seconds = Math.floor((safe % 60000) / 1000);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(
    seconds
  ).padStart(2, '0')}`;
}

export function formatFloatingCentis(ms: number): string {
  const safe = Math.max(0, Math.floor(ms));
  const centis = Math.floor((safe % 1000) / 10);
  return `.${String(centis).padStart(2, '0')}`;
}

export function getFloatingWindowKey(kind: 'timer' | 'stopwatch', id: string): string {
  return kind === 'stopwatch' ? 'stopwatch:main' : `timer:${id}`;
}

function getCurrentEffectiveTheme(explicit?: 'light' | 'dark'): 'light' | 'dark' {
  if (explicit === 'light' || explicit === 'dark') return explicit;
  if (latestEffectiveTheme === 'light' || latestEffectiveTheme === 'dark') {
    return latestEffectiveTheme;
  }
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-theme-mode');
    if (attr === 'light' || attr === 'dark') return attr;
    if (document.documentElement.classList.contains('dark')) return 'dark';
    if (document.documentElement.classList.contains('light')) return 'light';
  }
  return resolveEffectiveTheme(getStoredThemeMode());
}

function getCurrentUiMaterial(): UiMaterial {
  if (latestUiMaterial) return latestUiMaterial;
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-ui-material');
    if (attr) return normalizeUiMaterial(attr);
  }
  return getStoredUiMaterial();
}

function buildThemePayload(
  effective: 'light' | 'dark',
  customPalettes?: CustomThemePalettes | null,
  uiMaterial?: UiMaterial | null
): { payload: FloatingWindowThemePayload; signature: string } {
  const palettes = customPalettes ?? latestCustomPalettes ?? getStoredCustomPalettes();
  const material = uiMaterial ? normalizeUiMaterial(uiMaterial) : getCurrentUiMaterial();
  const tokens = buildThemeTokenMap(effective, palettes);
  const shadow =
    effective === 'dark'
      ? '0 18px 42px -12px rgba(0, 0, 0, 0.65), 0 4px 12px rgba(0, 0, 0, 0.35)'
      : '0 18px 38px -14px rgba(15, 23, 42, 0.24), 0 4px 12px rgba(15, 23, 42, 0.1)';

  const signature = `${effective}:${material}:${tokens['--surface-card']}:${tokens['--app-background']}:${tokens['--border-muted']}:${tokens['--accent-primary']}:${tokens['--accent-primary-fg']}:${tokens['--text-primary']}:${tokens['--text-secondary']}`;
  return {
    payload: { effective, uiMaterial: material, tokens, shadow },
    signature,
  };
}

function toElectronStatePayload(
  state: FloatingWindowState,
  includeTheme = false
): FloatingWindowStatePayload {
  const effective = getCurrentEffectiveTheme(state.theme);
  return {
    id: state.key,
    kind: state.kind,
    label: state.label,
    displayText: state.displayText,
    millisSuffix: state.millisSuffix,
    subText: state.subText,
    running: state.running,
    completed: state.completed,
    progress: state.progress,
    durationMs: state.durationMs,
    remainingMs: state.remainingMs,
    baseMs: state.baseMs,
    startedAtMs: state.startedAtMs ?? null,
    soundUrl: state.soundUrl,
    soundEnabled: state.soundEnabled,
    soundVolume: state.soundVolume,
    theme: includeTheme ? buildThemePayload(effective).payload : undefined,
  };
}

function handleElectronAction(id: string, action: FloatingWindowAction): void {
  const entry = activeElectronWindows.get(id);
  if (!entry) return;
  if (action === 'toggle') {
    entry.callbacks.onStartPause();
  } else if (action === 'reset') {
    entry.callbacks.onReset();
  } else if (action === 'return') {
    void focusMainAppWindow();
    entry.callbacks.onReturnToApp();
  } else if (action === 'close') {
    closeFloatingWindow(id);
  }
}

function ensureElectronListeners(): void {
  if (electronListenersBound || typeof window === 'undefined' || !window.electronAPI) return;
  electronListenersBound = true;

  window.electronAPI.onFloatingWindowAction?.(({ id, action }) => {
    handleElectronAction(id, action);
  });

  window.electronAPI.onFloatingWindowClosed?.(({ id }) => {
    const entry = activeElectronWindows.get(id);
    if (!entry) return;
    activeElectronWindows.delete(id);
    entry.callbacks.onClose?.();
  });
}

async function focusMainAppWindow(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if (window.electronAPI?.focusMainWindow) {
      await window.electronAPI.focusMainWindow();
    }
  } catch {
    // ignore
  }
  try {
    window.focus();
  } catch {
    // ignore
  }
}

function readSavedPopupPosition(): { left: number; top: number } | null {
  try {
    const raw = localStorage.getItem(FLOATING_POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { left?: number; top?: number };
    if (typeof parsed.left !== 'number' || typeof parsed.top !== 'number') return null;
    if (!Number.isFinite(parsed.left) || !Number.isFinite(parsed.top)) return null;
    return clampPopupPosition(parsed.left, parsed.top, FLOATING_WIDTH, FLOATING_HEIGHT);
  } catch {
    return null;
  }
}

function savePopupPosition(win: Window): void {
  try {
    const x = typeof win.screenX === 'number' ? win.screenX : win.screenLeft;
    const y = typeof win.screenY === 'number' ? win.screenY : win.screenTop;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    localStorage.setItem(FLOATING_POS_STORAGE_KEY, JSON.stringify({ left: x, top: y }));
  } catch {
    // ignore storage errors
  }
}

function clampPopupPosition(
  left: number,
  top: number,
  width: number,
  height: number
): { left: number; top: number } {
  const scr = typeof window !== 'undefined' ? window.screen : null;
  const availLeft = (scr as (Screen & { availLeft?: number }) | null)?.availLeft ?? 0;
  const availTop = (scr as (Screen & { availTop?: number }) | null)?.availTop ?? 0;
  const availWidth = scr?.availWidth ?? 1280;
  const availHeight = scr?.availHeight ?? 720;

  const minX = availLeft + 12;
  const minY = availTop + 12;
  const maxX = Math.max(minX, availLeft + availWidth - width - 12);
  const maxY = Math.max(minY, availTop + availHeight - height - 12);

  return {
    left: Math.round(Math.max(minX, Math.min(maxX, left))),
    top: Math.round(Math.max(minY, Math.min(maxY, top))),
  };
}

function getInitialPopupFeatures(): string {
  const saved = readSavedPopupPosition();
  const scr = typeof window !== 'undefined' ? window.screen : null;
  const availLeft = (scr as (Screen & { availLeft?: number }) | null)?.availLeft ?? 0;
  const availTop = (scr as (Screen & { availTop?: number }) | null)?.availTop ?? 0;
  const availWidth = scr?.availWidth ?? 1280;
  const availHeight = scr?.availHeight ?? 720;

  const pos =
    saved ??
    clampPopupPosition(
      availLeft + availWidth - FLOATING_WIDTH - 48,
      availTop + Math.max(64, Math.round((availHeight - FLOATING_HEIGHT) * 0.2)),
      FLOATING_WIDTH,
      FLOATING_HEIGHT
    );

  return `popup=yes,width=${FLOATING_WIDTH},height=${FLOATING_HEIGHT},left=${pos.left},top=${pos.top},resizable=yes,scrollbars=no`;
}

export function isFloatingWindowOpen(key: string): boolean {
  if (activeElectronWindows.has(key)) return true;
  const entry = activeFloatingWindows.get(key);
  if (!entry) return false;
  if (entry.win.closed) {
    activeFloatingWindows.delete(key);
    return false;
  }
  return true;
}

export function getOpenFloatingKeys(): string[] {
  for (const [k, entry] of activeFloatingWindows.entries()) {
    if (entry.win.closed) activeFloatingWindows.delete(k);
  }
  return Array.from(new Set([...activeFloatingWindows.keys(), ...activeElectronWindows.keys()]));
}

export function closeFloatingWindow(key: string): void {
  const entry = activeFloatingWindows.get(key);
  if (entry) {
    activeFloatingWindows.delete(key);
    if (entry.messageHandler) {
      window.removeEventListener('message', entry.messageHandler);
      entry.messageHandler = undefined;
    }
    try {
      if (!entry.win.closed) {
        savePopupPosition(entry.win);
        entry.win.close();
      }
    } catch {
      // ignore
    }
    entry.callbacks.onClose?.();
  }

  const electronEntry = activeElectronWindows.get(key);
  if (electronEntry) {
    activeElectronWindows.delete(key);
    electronEntry.callbacks.onClose?.();
  }

  if (typeof window !== 'undefined' && window.electronAPI?.closeFloatingWindow) {
    void window.electronAPI.closeFloatingWindow(key);
  }
}

export function closeAllFloatingWindows(): void {
  for (const key of getOpenFloatingKeys()) {
    closeFloatingWindow(key);
  }
}

function applyFloatingTheme(
  win: Window,
  effective: 'light' | 'dark',
  customPalettes?: CustomThemePalettes | null,
  uiMaterial?: UiMaterial | null
): string {
  const doc = win.document;
  const root = doc.documentElement;
  const isDark = effective === 'dark';
  const { payload, signature } = buildThemePayload(effective, customPalettes, uiMaterial);
  const material = payload.uiMaterial || 'default';

  root.classList.toggle('dark', isDark);
  root.classList.toggle('light', !isDark);
  root.setAttribute('data-theme', effective);
  root.setAttribute('data-theme-mode', effective);
  root.setAttribute('data-ui-material', material);
  root.style.colorScheme = effective;

  for (const [k, v] of Object.entries(payload.tokens)) {
    root.style.setProperty(k, v);
  }
  root.style.setProperty('--float-shadow', payload.shadow);
  root.style.setProperty(
    '--float-reset-bg',
    isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)'
  );
  root.style.setProperty(
    '--float-reset-hover',
    isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.12)'
  );
  return signature;
}

function copyFontFacesIntoFloatingHead(doc: Document): void {
  try {
    const baseHref = window.location.href;
    const faceRules: string[] = [];
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of Array.from(rules)) {
        if (rule.constructor?.name === 'CSSFontFaceRule' || rule.cssText.startsWith('@font-face')) {
          const rewritten = rule.cssText.replace(
            /url\((['"]?)([^'")]+)\1\)/g,
            (_m, q: string, rawUrl: string) => {
              if (/^(data:|https?:|blob:)/i.test(rawUrl)) return `url(${q}${rawUrl}${q})`;
              try {
                return `url(${q}${new URL(rawUrl, baseHref).href}${q})`;
              } catch {
                return `url(${q}${rawUrl}${q})`;
              }
            }
          );
          faceRules.push(rewritten);
        }
      }
    }
    if (faceRules.length > 0) {
      const fontStyle = doc.createElement('style');
      fontStyle.textContent = faceRules.join('\n');
      doc.head.appendChild(fontStyle);
    }
  } catch {
    // Fallback system font stack still applies
  }
}

export function syncFloatingWindowsTheme(
  effective: 'light' | 'dark',
  customPalettes?: CustomThemePalettes | null,
  uiMaterial?: UiMaterial | null
): void {
  latestEffectiveTheme = effective;
  if (customPalettes !== undefined) {
    latestCustomPalettes = customPalettes;
  }
  if (uiMaterial !== undefined && uiMaterial !== null) {
    latestUiMaterial = normalizeUiMaterial(uiMaterial);
  }

  for (const [key, entry] of activeFloatingWindows.entries()) {
    if (entry.win.closed) {
      activeFloatingWindows.delete(key);
      continue;
    }
    try {
      entry.themeSignature = applyFloatingTheme(entry.win, effective, customPalettes, uiMaterial);
    } catch {
      activeFloatingWindows.delete(key);
    }
  }

  if (
    activeElectronWindows.size > 0 &&
    typeof window !== 'undefined' &&
    window.electronAPI?.syncFloatingWindowTheme
  ) {
    try {
      const { payload } = buildThemePayload(effective, customPalettes, uiMaterial);
      window.electronAPI.syncFloatingWindowTheme(payload);
    } catch {
      // ignore
    }
  }
}

function buildFloatingDocument(
  win: Window,
  initial: FloatingWindowState,
  callbacksRef: () => FloatingWindowCallbacks,
  onUnmount: () => void,
  onRequestClose: () => void,
  mode: 'pip' | 'popup'
): { refs: ManagedFloatingEntry['refs']; themeSignature: string } {
  const doc = win.document;
  doc.title = `${initial.label} — LifeDesk`;
  doc.head.innerHTML = '';

  const effective = getCurrentEffectiveTheme(initial.theme);
  const themeSignature = applyFloatingTheme(win, effective);
  copyFontFacesIntoFloatingHead(doc);

  const metaViewport = doc.createElement('meta');
  metaViewport.name = 'viewport';
  metaViewport.content = 'width=device-width, initial-scale=1.0';
  doc.head.appendChild(metaViewport);

  const style = doc.createElement('style');
  style.textContent = `
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      font-family: var(--font-sans, ${DM_SANS_FONT});
      background: var(--surface-card);
      color: var(--text-primary);
      user-select: none;
      -webkit-font-smoothing: antialiased;
    }
    @keyframes ld-enter {
      from { opacity: 0; transform: scale(0.95); }
      to { opacity: 1; transform: scale(1); }
    }
    .shell {
      position: relative;
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      padding: clamp(8px, 5vmin, 12px) clamp(10px, 6vmin, 14px) clamp(14px, 9vmin, 22px);
      background: var(--surface-card);
      border: 1px solid var(--border-muted);
      border-radius: 14px;
      box-shadow: var(--float-shadow);
      -webkit-app-region: drag;
      animation: ld-enter 180ms cubic-bezier(0.22, 1, 0.36, 1) both;
      transition: background-color 180ms ease, border-color 180ms ease, color 180ms ease, opacity 130ms ease, transform 130ms ease;
    }
    .shell.closing {
      opacity: 0;
      transform: scale(0.95);
    }
    @media (prefers-reduced-motion: reduce) {
      .shell { animation: none; transition: none; }
      .circle-btn, .icon-btn { transition: none; }
    }
    .top {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-shrink: 0;
    }
    .icon-btn {
      -webkit-app-region: no-drag;
      width: clamp(26px, 14vmin, 32px);
      height: clamp(26px, 14vmin, 32px);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: var(--text-secondary);
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease, transform 100ms ease;
    }
    .icon-btn:hover {
      background: var(--surface-hover);
      color: var(--text-primary);
    }
    .icon-btn:active {
      transform: scale(0.93);
    }
    .icon-btn:focus-visible,
    .circle-btn:focus-visible {
      outline: 2px solid var(--focus-ring);
      outline-offset: 2px;
    }
    .display {
      flex: 1;
      width: 100%;
      min-height: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 2px 4px;
    }
    .time {
      display: inline-flex;
      align-items: baseline;
      justify-content: center;
      white-space: nowrap;
      font-family: var(--font-sans, ${DM_SANS_FONT});
      font-variant-numeric: tabular-nums;
      font-feature-settings: "tnum" 1;
      font-size: clamp(24px, 15.5vw, 40px);
      font-weight: 700;
      letter-spacing: -0.025em;
      line-height: 1;
      color: var(--text-primary);
      transition: color 180ms ease;
    }
    .time.has-millis {
      font-size: clamp(21px, 13.5vw, 34px);
    }
    .millis {
      font-size: 0.52em;
      font-weight: 600;
      opacity: 0.72;
      margin-left: 1px;
    }
    .controls {
      -webkit-app-region: no-drag;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: clamp(10px, 6vmin, 14px);
      flex-shrink: 0;
    }
    .circle-btn {
      -webkit-app-region: no-drag;
      width: clamp(38px, 21vmin, 46px);
      height: clamp(38px, 21vmin, 46px);
      border-radius: 9999px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      border: 1px solid transparent;
      transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease, transform 100ms ease, filter 140ms ease;
    }
    .circle-btn:active {
      transform: scale(0.93);
    }
    .circle-primary {
      background: var(--accent-primary);
      color: var(--accent-primary-fg, #FFFFFF);
      box-shadow: 0 4px 14px -4px rgba(0, 0, 0, 0.25);
    }
    .circle-primary:hover {
      background: var(--accent-primary-hover);
    }
    .circle-complete {
      background: var(--color-success);
      color: var(--color-success-fg, #FFFFFF);
    }
    .circle-complete:hover {
      filter: brightness(0.94);
    }
    .circle-secondary {
      background: var(--float-reset-bg, var(--surface-elevated));
      border-color: var(--border-muted);
      color: var(--text-primary);
    }
    .circle-secondary:hover {
      background: var(--float-reset-hover, var(--surface-hover));
      border-color: var(--input-border);
    }
    /* Liquid Glass floating window */
    html[data-ui-material="liquid-glass"],
    html[data-ui-material="liquid-glass"] body {
      background: var(--app-background);
      background-image:
        radial-gradient(circle at 14% 12%, var(--ld-liquid-ambient-primary), transparent 58%),
        radial-gradient(circle at 86% 88%, var(--ld-liquid-ambient-secondary), transparent 60%);
    }
    html[data-ui-material="liquid-glass"] .shell {
      background-color: var(--ld-liquid-floating-bg);
      background-image:
        radial-gradient(120% 70% at 14% 0%, var(--ld-liquid-caustic) 0%, transparent 56%),
        radial-gradient(90% 62% at 92% 100%, var(--ld-liquid-tint-soft) 0%, transparent 66%),
        linear-gradient(160deg, var(--ld-liquid-sheen-top) 0%, var(--ld-liquid-sheen-mid) 30%, transparent 62%, var(--ld-liquid-tint-secondary) 100%);
      border-color: var(--ld-liquid-border);
      backdrop-filter: blur(22px) saturate(185%) brightness(1.03);
      -webkit-backdrop-filter: blur(22px) saturate(185%) brightness(1.03);
      box-shadow:
        inset 0 1px 0 var(--ld-liquid-specular),
        inset 1px 0 0 var(--ld-liquid-edge-side),
        inset 0 -1px 0 var(--ld-liquid-refract-bottom),
        inset 0 0 0 1px var(--ld-liquid-inner-rim),
        var(--float-shadow);
    }
    html[data-ui-material="liquid-glass"] .icon-btn:hover {
      background: var(--ld-liquid-control-hover);
      box-shadow: inset 0 1px 0 var(--ld-liquid-inner-rim);
    }
    html[data-ui-material="liquid-glass"] .circle-primary {
      background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.28) 0%, rgba(255, 255, 255, 0.05) 48%, transparent 100%);
      border-color: rgba(255, 255, 255, 0.28);
      box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.45),
        inset 0 -1px 0 rgba(0, 0, 0, 0.14),
        0 6px 18px -4px var(--ld-liquid-accent-rim);
    }
    html[data-ui-material="liquid-glass"] .circle-complete {
      background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.24) 0%, transparent 56%);
      border-color: rgba(255, 255, 255, 0.24);
      box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.42),
        0 6px 16px -4px rgba(16, 185, 129, 0.4);
    }
    html[data-ui-material="liquid-glass"] .circle-secondary {
      background-color: var(--ld-liquid-control-bg);
      background-image: linear-gradient(180deg, var(--ld-liquid-sheen-top) 0%, transparent 72%);
      border-color: var(--ld-liquid-border);
      box-shadow:
        inset 0 1px 0 var(--ld-liquid-specular),
        inset 0 -1px 0 var(--ld-liquid-refract-bottom),
        0 3px 10px -4px rgba(15, 23, 42, 0.18);
    }
    html[data-ui-material="liquid-glass"] .circle-secondary:hover {
      background-color: var(--ld-liquid-control-hover);
      border-color: var(--ld-liquid-accent-rim);
    }
    /* Frosted Glass floating window */
    html[data-ui-material="frosted-glass"],
    html[data-ui-material="frosted-glass"] body {
      background: var(--app-background);
      background-image:
        radial-gradient(circle at 18% 12%, var(--ld-frosted-ambient-primary), transparent 62%),
        radial-gradient(circle at 84% 88%, var(--ld-frosted-ambient-secondary), transparent 64%);
    }
    html[data-ui-material="frosted-glass"] .shell {
      background-color: var(--ld-frosted-floating-bg);
      background-image: none;
      border-color: var(--ld-frosted-border);
      backdrop-filter: blur(32px) saturate(114%) brightness(1.015);
      -webkit-backdrop-filter: blur(32px) saturate(114%) brightness(1.015);
      box-shadow:
        inset 0 0 0 1px var(--ld-frosted-inner-edge),
        var(--float-shadow);
    }
    html[data-ui-material="frosted-glass"] .icon-btn:hover {
      background: var(--ld-frosted-control-hover);
    }
    html[data-ui-material="frosted-glass"] .circle-primary {
      background-image: none;
      border-color: rgba(255, 255, 255, 0.18);
      box-shadow: 0 4px 14px -4px rgba(15, 23, 42, 0.24);
    }
    html[data-ui-material="frosted-glass"] .circle-complete {
      background-image: none;
      border-color: rgba(255, 255, 255, 0.16);
      box-shadow: 0 4px 12px -4px rgba(15, 23, 42, 0.2);
    }
    html[data-ui-material="frosted-glass"] .circle-secondary {
      background-color: var(--ld-frosted-control-bg);
      background-image: none;
      border-color: var(--ld-frosted-border);
      box-shadow: inset 0 0 0 1px var(--ld-frosted-inner-edge);
    }
    html[data-ui-material="frosted-glass"] .circle-secondary:hover {
      background-color: var(--ld-frosted-control-hover);
    }
    html[data-ui-material] .time {
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
      filter: none;
    }
    html[data-ui-material="liquid-glass"] .time {
      filter:
        drop-shadow(0 1.25px 0 color-mix(in srgb, currentColor 52%, rgba(2, 6, 23, 0.34)))
        drop-shadow(0 3px 4px rgba(15, 23, 42, 0.18))
        drop-shadow(0 8px 14px color-mix(in srgb, currentColor 16%, rgba(15, 23, 42, 0.14)));
    }
    html.dark[data-ui-material="liquid-glass"] .time {
      filter:
        drop-shadow(0 1.25px 0 color-mix(in srgb, currentColor 44%, rgba(0, 0, 0, 0.84)))
        drop-shadow(0 3px 5px rgba(0, 0, 0, 0.48))
        drop-shadow(0 9px 16px color-mix(in srgb, currentColor 22%, rgba(0, 0, 0, 0.52)));
    }
    @supports ((-webkit-background-clip: text) or (background-clip: text)) {
      html[data-ui-material="liquid-glass"] .time {
        background-image:
          radial-gradient(
            118% 64% at 28% 8%,
            rgba(255, 255, 255, 0.62) 0%,
            rgba(255, 255, 255, 0.22) 32%,
            transparent 58%
          ),
          linear-gradient(
            152deg,
            rgba(255, 255, 255, 0.44) 0%,
            rgba(255, 255, 255, 0.14) 22%,
            transparent 44%,
            rgba(255, 255, 255, 0.08) 84%,
            rgba(2, 6, 23, 0.28) 100%
          ),
          linear-gradient(
            180deg,
            color-mix(in srgb, currentColor 66%, rgba(255, 255, 255, 0.34)) 0%,
            color-mix(in srgb, currentColor 84%, rgba(255, 255, 255, 0.14)) 24%,
            color-mix(in srgb, currentColor 78%, transparent) 52%,
            color-mix(in srgb, currentColor 94%, rgba(2, 6, 23, 0.18)) 78%,
            color-mix(in srgb, currentColor 100%, rgba(2, 6, 23, 0.36)) 100%
          );
        -webkit-background-clip: text;
        background-clip: text;
        -webkit-text-fill-color: transparent;
        -webkit-text-stroke: 0;
        padding-inline: 0.04em;
        margin-inline: -0.04em;
      }
      html.dark[data-ui-material="liquid-glass"] .time {
        background-image:
          radial-gradient(
            118% 66% at 28% 8%,
            rgba(255, 255, 255, 0.72) 0%,
            rgba(255, 255, 255, 0.26) 30%,
            transparent 56%
          ),
          linear-gradient(
            152deg,
            rgba(255, 255, 255, 0.5) 0%,
            rgba(255, 255, 255, 0.16) 22%,
            transparent 44%,
            rgba(255, 255, 255, 0.12) 84%,
            rgba(0, 0, 0, 0.34) 100%
          ),
          linear-gradient(
            180deg,
            color-mix(in srgb, #ffffff 54%, currentColor 46%) 0%,
            color-mix(in srgb, #ffffff 22%, currentColor 78%) 22%,
            color-mix(in srgb, currentColor 82%, transparent) 52%,
            color-mix(in srgb, currentColor 90%, rgba(0, 0, 0, 0.28)) 78%,
            color-mix(in srgb, currentColor 54%, rgba(0, 0, 0, 0.56)) 100%
          );
        -webkit-background-clip: text;
        background-clip: text;
        -webkit-text-fill-color: transparent;
        -webkit-text-stroke: 0;
      }
    }
    html[data-ui-material="frosted-glass"] .time {
      -webkit-text-fill-color: currentColor;
      -webkit-text-stroke: 0;
      text-shadow:
        0 1px 1px rgba(15, 23, 42, 0.09),
        0 2px 6px rgba(15, 23, 42, 0.06);
    }
    html.dark[data-ui-material="frosted-glass"] .time {
      text-shadow:
        0 1px 2px rgba(0, 0, 0, 0.44),
        0 3px 10px rgba(0, 0, 0, 0.28);
    }
    @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
      html[data-ui-material="liquid-glass"] .shell,
      html[data-ui-material="frosted-glass"] .shell {
        background-color: var(--surface-card);
      }
    }
  `;
  doc.head.appendChild(style);

  doc.body.innerHTML = '';
  const shell = doc.createElement('div');
  shell.className = 'shell';
  shell.setAttribute('data-kind', initial.kind);
  shell.innerHTML = `
    <div class="top">
      <button class="icon-btn" id="ld-expand" type="button" aria-label="Return to LifeDesk" title="Return to LifeDesk">${ICON_EXPAND}</button>
      <button class="icon-btn" id="ld-close" type="button" aria-label="Close floating window" title="Close floating window (timer keeps running)">${ICON_CLOSE}</button>
    </div>
    <div class="display" id="ld-display">
      <div class="time" id="ld-time" role="timer" aria-live="off">
        <span id="ld-time-main"></span><span class="millis" id="ld-time-millis"></span>
      </div>
    </div>
    <div class="controls">
      <button class="circle-btn circle-primary" id="ld-toggle" type="button"></button>
      <button class="circle-btn circle-secondary" id="ld-reset" type="button" aria-label="Reset timer" title="Reset">${ICON_RESET}</button>
    </div>
  `;
  doc.body.appendChild(shell);

  const displayEl = doc.getElementById('ld-display')!;
  const timeMainEl = doc.getElementById('ld-time-main')!;
  const timeMillisEl = doc.getElementById('ld-time-millis')!;
  const toggleBtn = doc.getElementById('ld-toggle') as HTMLButtonElement;
  const resetBtn = doc.getElementById('ld-reset') as HTMLButtonElement;
  const expandBtn = doc.getElementById('ld-expand') as HTMLButtonElement;
  const closeBtn = doc.getElementById('ld-close') as HTMLButtonElement;

  // Inject self-contained ticker & autonomous fallback controls inside the floating window's own realm
  // so it never freezes if the opener tab/window is backgrounded, switched away from Clock, or closed.
  const initialJson = JSON.stringify({
    key: initial.key,
    kind: initial.kind,
    id: initial.id,
    label: initial.label,
    displayText: initial.displayText,
    millisSuffix: initial.millisSuffix || '',
    running: initial.running,
    completed: Boolean(initial.completed),
    durationMs: initial.durationMs,
    remainingMs: initial.remainingMs,
    baseMs: initial.baseMs,
    startedAtMs: initial.startedAtMs ?? null,
    soundUrl: initial.soundUrl || '',
    soundEnabled: initial.soundEnabled !== false,
    soundVolume: typeof initial.soundVolume === 'number' ? initial.soundVolume : 0.8,
    origin: window.location.origin,
    mode,
  }).replace(/</g, '\\u003c');

  const scriptEl = doc.createElement('script');
  scriptEl.textContent = `
    (function () {
      var st = ${initialJson};
      var appOrigin = st.origin || window.location.origin;
      var shell = document.querySelector('.shell');
      var displayEl = document.getElementById('ld-display');
      var timeEl = document.getElementById('ld-time');
      var mainEl = document.getElementById('ld-time-main');
      var millisEl = document.getElementById('ld-time-millis');
      var toggleBtn = document.getElementById('ld-toggle');
      var resetBtn = document.getElementById('ld-reset');
      var expandBtn = document.getElementById('ld-expand');
      var closeBtn = document.getElementById('ld-close');

      var ICON_PAUSE = ${JSON.stringify(ICON_PAUSE)};
      var ICON_PLAY = ${JSON.stringify(ICON_PLAY)};
      var ICON_RESTART = ${JSON.stringify(ICON_RESTART)};

      var lastBtnMode = '';
      var beeped = Boolean(st.completed);

      function pad2(n) { return String(Math.max(0, Math.floor(n))).padStart(2, '0'); }
      function fmtHMS(ms) {
        var s = Math.max(0, Math.floor(ms));
        return pad2(s / 3600000) + ':' + pad2((s % 3600000) / 60000) + ':' + pad2((s % 60000) / 1000);
      }
      function fmtCentis(ms) {
        var s = Math.max(0, Math.floor(ms));
        return '.' + pad2((s % 1000) / 10);
      }
      function playAutonomousSound() {
        try {
          if (hasLiveOpener() || st.soundEnabled === false || !st.soundUrl) return;
          var vol = typeof st.soundVolume === 'number' ? Math.max(0, Math.min(1, st.soundVolume)) : 0.8;
          if (vol <= 0) return;
          var audio = new Audio(st.soundUrl);
          audio.volume = vol;
          audio.play().catch(function () {});
        } catch (e) {}
      }

      function hasLiveOpener() {
        try {
          return Boolean(window.opener && !window.opener.closed);
        } catch (e) {
          return false;
        }
      }

      function isPip() {
        return st.mode === 'pip';
      }

      function applyAutonomous(action) {
        var now = Date.now();
        if (action === 'toggle') {
          if (st.kind === 'stopwatch') {
            if (st.running) {
              var elapsed = (typeof st.baseMs === 'number' ? st.baseMs : 0) +
                (typeof st.startedAtMs === 'number' ? Math.max(0, now - st.startedAtMs) : 0);
              st.baseMs = elapsed;
              st.startedAtMs = null;
              st.running = false;
            } else {
              st.baseMs = typeof st.baseMs === 'number' ? st.baseMs : 0;
              st.startedAtMs = now;
              st.running = true;
            }
          } else {
            if (st.completed) {
              var dur = typeof st.durationMs === 'number' ? st.durationMs : 0;
              st.completed = false;
              beeped = false;
              st.remainingMs = dur;
              st.startedAtMs = dur > 0 ? now : null;
              st.running = dur > 0;
            } else if (st.running) {
              var rem = Math.max(0, (typeof st.remainingMs === 'number' ? st.remainingMs : 0) -
                (typeof st.startedAtMs === 'number' ? Math.max(0, now - st.startedAtMs) : 0));
              st.remainingMs = rem;
              st.startedAtMs = null;
              st.running = false;
              st.completed = rem === 0;
            } else {
              var remStart = typeof st.remainingMs === 'number' ? st.remainingMs : (st.durationMs || 0);
              st.remainingMs = remStart;
              st.startedAtMs = remStart > 0 ? now : null;
              st.running = remStart > 0;
            }
          }
        } else if (action === 'reset') {
          beeped = false;
          if (st.kind === 'stopwatch') {
            st.baseMs = 0;
            st.startedAtMs = null;
            st.running = false;
          } else {
            st.remainingMs = typeof st.durationMs === 'number' ? st.durationMs : 0;
            st.startedAtMs = null;
            st.running = false;
            st.completed = false;
          }
        }
        render();
      }

      function render() {
        var now = Date.now();
        var disp = st.displayText || '00:00:00';
        var mil = st.millisSuffix || '';

        if (st.kind === 'stopwatch') {
          if (typeof st.baseMs === 'number' || typeof st.startedAtMs === 'number') {
            var base = typeof st.baseMs === 'number' ? st.baseMs : 0;
            var elapsed = st.running && typeof st.startedAtMs === 'number'
              ? base + Math.max(0, now - st.startedAtMs)
              : base;
            disp = fmtHMS(elapsed);
            mil = fmtCentis(elapsed);
          }
        } else {
          if (st.running && typeof st.startedAtMs === 'number' && typeof st.remainingMs === 'number') {
            var rem = st.remainingMs - Math.max(0, now - st.startedAtMs);
            if (rem <= 0) {
              rem = 0;
              st.running = false;
              st.completed = true;
              st.remainingMs = 0;
              st.startedAtMs = null;
              if (!beeped) {
                beeped = true;
                playAutonomousSound();
              }
            }
            disp = fmtHMS(rem);
            mil = '';
          } else if (typeof st.remainingMs === 'number') {
            disp = fmtHMS(st.remainingMs);
            mil = '';
          }
        }

        if (mainEl.textContent !== disp) mainEl.textContent = disp;
        if (millisEl.textContent !== mil) millisEl.textContent = mil;
        timeEl.classList.toggle('has-millis', mil.length > 0);
        displayEl.title = st.label || '';
        shell.setAttribute('data-kind', st.kind);
        shell.setAttribute('data-running', st.running ? 'true' : 'false');

        var mode = st.completed ? 'complete' : st.running ? 'pause' : 'play';
        if (mode !== lastBtnMode) {
          lastBtnMode = mode;
          toggleBtn.className = mode === 'complete' ? 'circle-btn circle-complete' : 'circle-btn circle-primary';
          var label = mode === 'complete' ? 'Restart timer' : mode === 'pause' ? 'Pause' : 'Resume';
          toggleBtn.setAttribute('aria-label', label);
          toggleBtn.title = label;
          toggleBtn.innerHTML = mode === 'complete' ? ICON_RESTART : mode === 'pause' ? ICON_PAUSE : ICON_PLAY;
        }
        syncTicker();
      }

      var timerId = null;
      var timerMs = 0;
      function syncTicker() {
        var desired = st.running ? (st.kind === 'stopwatch' ? 100 : 500) : 0;
        if (desired === timerMs) return;
        if (timerId !== null) {
          window.clearInterval(timerId);
          timerId = null;
        }
        timerMs = desired;
        if (desired > 0) {
          timerId = window.setInterval(render, desired);
        }
      }

      window.addEventListener('message', function (ev) {
        if (ev.origin !== appOrigin) return;
        var data = ev.data;
        if (!data || data.type !== 'lifedesk:float-state' || !data.state) return;
        if (!data.state.completed) beeped = false;
        st = Object.assign({}, st, data.state);
        render();
      });

      function sendAction(action) {
        if (action === 'close') {
          if (hasLiveOpener()) {
            try { window.opener.postMessage({ type: 'lifedesk:float-action', key: st.key, action: 'close' }, appOrigin); return; } catch (e) {}
          }
          try { window.close(); } catch (e) {}
          return;
        }
        if (action === 'return') {
          if (hasLiveOpener()) {
            try {
              window.opener.focus();
              window.opener.postMessage({ type: 'lifedesk:float-action', key: st.key, action: 'return' }, appOrigin);
              return;
            } catch (e) {}
          }
          // If opener was closed in popup mode, reopen LifeDesk
          if (!isPip()) {
            try { window.open(appOrigin + '/?route=clock&tab=' + (st.kind === 'stopwatch' ? 'stopwatch' : 'timers'), '_blank'); } catch (e) {}
          }
          return;
        }
        if (hasLiveOpener()) {
          try {
            window.opener.postMessage({ type: 'lifedesk:float-action', key: st.key, action: action }, appOrigin);
            return;
          } catch (e) {}
        }
        // Fallback when opener is closed: run action autonomously inside this popup!
        applyAutonomous(action);
      }

      toggleBtn.addEventListener('click', function () {
        if (window.__ldBridge && window.__ldBridge.onStartPause) {
          try { window.__ldBridge.onStartPause(); return; } catch (e) {}
        }
        sendAction('toggle');
      });
      resetBtn.addEventListener('click', function () {
        if (window.__ldBridge && window.__ldBridge.onReset) {
          try { beeped = false; window.__ldBridge.onReset(); return; } catch (e) {}
        }
        sendAction('reset');
      });
      expandBtn.addEventListener('click', function () {
        if (window.__ldBridge && window.__ldBridge.onReturnToApp) {
          try { window.__ldBridge.onReturnToApp(); return; } catch (e) {}
        }
        sendAction('return');
      });
      closeBtn.addEventListener('click', function () {
        if (window.__ldBridge && window.__ldBridge.onClose) {
          try { window.__ldBridge.onClose(); return; } catch (e) {}
        }
        sendAction('close');
      });

      render();
      window.addEventListener('pagehide', function () { if (timerId !== null) window.clearInterval(timerId); });
      window.addEventListener('beforeunload', function () { if (timerId !== null) window.clearInterval(timerId); });
    })();
  `;
  doc.body.appendChild(scriptEl);

  // Attach bridge for Document Picture-in-Picture (where win.opener is null) & live popup fast path
  (win as Window & { __ldBridge?: Record<string, () => void> }).__ldBridge = {
    onStartPause: () => callbacksRef().onStartPause(),
    onReset: () => callbacksRef().onReset(),
    onReturnToApp: () => {
      void focusMainAppWindow();
      callbacksRef().onReturnToApp();
    },
    onClose: onRequestClose,
  };

  // Save popup position & clean up on close without stopping the timer
  win.addEventListener('pagehide', onUnmount);
  win.addEventListener('beforeunload', onUnmount);

  const refs: ManagedFloatingEntry['refs'] = {
    shell,
    timeMainEl,
    timeMillisEl,
    displayEl,
    toggleBtn,
    resetBtn,
    expandBtn,
    closeBtn,
  };
  applyFloatingRefs(refs, initial);
  return { refs, themeSignature };
}

function applyFloatingRefs(refs: ManagedFloatingEntry['refs'], state: FloatingWindowState): void {
  const timeEl = refs.timeMainEl.parentElement;
  if (refs.timeMainEl.textContent !== state.displayText) {
    refs.timeMainEl.textContent = state.displayText;
  }
  const suffix = state.millisSuffix || '';
  if (refs.timeMillisEl.textContent !== suffix) {
    refs.timeMillisEl.textContent = suffix;
  }
  if (timeEl) {
    timeEl.classList.toggle('has-millis', suffix.length > 0);
  }
  refs.displayEl.title = state.label;
  refs.shell.setAttribute('data-kind', state.kind);
  refs.shell.setAttribute('data-running', state.running ? 'true' : 'false');

  const isCompleted = Boolean(state.completed);
  const nextLabel = isCompleted ? 'Restart timer' : state.running ? 'Pause' : 'Resume';
  const nextIcon = isCompleted ? ICON_RESTART : state.running ? ICON_PAUSE : ICON_PLAY;
  const nextClass = isCompleted ? 'circle-btn circle-complete' : 'circle-btn circle-primary';

  if (refs.toggleBtn.className !== nextClass) {
    refs.toggleBtn.className = nextClass;
  }
  if (refs.toggleBtn.getAttribute('aria-label') !== nextLabel) {
    refs.toggleBtn.setAttribute('aria-label', nextLabel);
    refs.toggleBtn.title = nextLabel;
    refs.toggleBtn.innerHTML = nextIcon;
  }
  refs.resetBtn.title = state.kind === 'stopwatch' ? 'Reset stopwatch' : 'Reset timer';
  refs.resetBtn.setAttribute(
    'aria-label',
    state.kind === 'stopwatch' ? 'Reset stopwatch' : 'Reset timer'
  );
}

export async function openFloatingTimerWindow(
  initial: FloatingWindowState,
  callbacks: FloatingWindowCallbacks
): Promise<FloatingOpenResult> {
  const key = initial.key;
  ensureElectronListeners();

  // Dedupe existing browser floating window
  const existing = activeFloatingWindows.get(key);
  if (existing && !existing.win.closed) {
    existing.callbacks = callbacks;
    const effective = getCurrentEffectiveTheme(initial.theme);
    const { signature } = buildThemePayload(effective);
    if (existing.themeSignature !== signature) {
      existing.themeSignature = applyFloatingTheme(existing.win, effective);
    }
    applyFloatingRefs(existing.refs, initial);
    try {
      existing.win.focus();
    } catch {
      // ignore
    }
    return {
      opened: true,
      mode: 'existing',
      message: 'Floating window is already open and synced.',
    };
  }

  // Dedupe & handle native Electron floating window when available
  if (typeof window !== 'undefined' && window.electronAPI?.openFloatingWindow) {
    const alreadyElectron = activeElectronWindows.get(key);
    if (alreadyElectron) {
      alreadyElectron.callbacks = callbacks;
      alreadyElectron.lastState = initial;
      window.electronAPI.syncFloatingWindowState?.(toElectronStatePayload(initial, true));
      try {
        await window.electronAPI.openFloatingWindow({
          id: key,
          kind: initial.kind,
          label: initial.label,
          width: FLOATING_WIDTH,
          height: FLOATING_HEIGHT,
          alwaysOnTop: true,
          frame: false,
          transparent: true,
          resizable: false,
          initialState: toElectronStatePayload(initial, true),
        });
      } catch {
        // ignore focus errors
      }
      return {
        opened: true,
        mode: 'existing',
        message: 'Floating window is already open and synced.',
      };
    }

    try {
      const ok = await window.electronAPI.openFloatingWindow({
        id: key,
        kind: initial.kind,
        label: initial.label,
        width: FLOATING_WIDTH,
        height: FLOATING_HEIGHT,
        alwaysOnTop: true,
        frame: false,
        transparent: true,
        resizable: false,
        initialState: toElectronStatePayload(initial, true),
      });
      if (ok) {
        activeElectronWindows.set(key, { callbacks, lastState: initial });
        window.electronAPI.syncFloatingWindowState?.(toElectronStatePayload(initial, true));
        return { opened: true, mode: 'electron', message: 'Opened floating timer window.' };
      }
    } catch {
      // fall through to browser APIs
    }
  }

  // Preferred web standard: Document Picture-in-Picture (true always-on-top in Chromium/Edge)
  let win: Window | null = null;
  let mode: 'pip' | 'popup' = 'popup';
  if (typeof window !== 'undefined' && window.documentPictureInPicture?.requestWindow) {
    try {
      win = await window.documentPictureInPicture.requestWindow({
        width: FLOATING_WIDTH,
        height: FLOATING_HEIGHT,
      });
      mode = 'pip';
    } catch {
      win = null;
    }
  }

  // Popup fallback for browsers without Document PiP (remembered & clamped screen position)
  if (!win) {
    try {
      win = window.open(
        '',
        `lifedesk-float-${key.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
        getInitialPopupFeatures()
      );
      mode = 'popup';
    } catch {
      win = null;
    }
  }

  if (!win) {
    return {
      opened: false,
      mode: 'blocked',
      message:
        'Your browser blocked the floating window popup. Allow popups for LifeDesk or use Chrome/Edge for Picture-in-Picture always-on-top windows.',
    };
  }

  const entry: ManagedFloatingEntry = {
    win,
    mode,
    themeSignature: '',
    closing: false,
    refs: null as unknown as ManagedFloatingEntry['refs'],
    callbacks,
  };

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    savePopupPosition(win!);
    if (entry.messageHandler) {
      window.removeEventListener('message', entry.messageHandler);
      entry.messageHandler = undefined;
    }
    const cur = activeFloatingWindows.get(key);
    if (cur && cur.win === win) {
      activeFloatingWindows.delete(key);
      cur.callbacks.onClose?.();
    }
  };

  const requestClose = () => {
    if (entry.closing) return;
    entry.closing = true;
    savePopupPosition(win!);
    entry.refs.shell.classList.add('closing');
    win!.setTimeout(() => {
      try {
        if (!win!.closed) win!.close();
      } catch {
        // ignore
      }
      cleanup();
    }, 115);
  };

  const built = buildFloatingDocument(
    win,
    initial,
    () => entry.callbacks,
    cleanup,
    requestClose,
    mode
  );
  entry.refs = built.refs;
  entry.themeSignature = built.themeSignature;

  // Listen for postMessage actions from popup when opener bridge isn't invoked
  const messageHandler = (ev: MessageEvent) => {
    if (ev.origin !== window.location.origin) return;
    if (ev.source !== win) return;
    const data = ev.data as { type?: string; key?: string; action?: string } | null;
    if (!data || data.type !== 'lifedesk:float-action' || data.key !== key) return;
    if (data.action === 'toggle') entry.callbacks.onStartPause();
    else if (data.action === 'reset') entry.callbacks.onReset();
    else if (data.action === 'return') {
      void focusMainAppWindow();
      entry.callbacks.onReturnToApp();
    } else if (data.action === 'close') requestClose();
  };
  entry.messageHandler = messageHandler;
  window.addEventListener('message', messageHandler);

  activeFloatingWindows.set(key, entry);

  try {
    win.focus();
  } catch {
    // ignore
  }

  return {
    opened: true,
    mode,
    message:
      mode === 'pip'
        ? 'Opened always-on-top floating timer window.'
        : 'Opened popup timer window (stays interactive even if closed; install Desktop app or use Chrome/Edge for always-on-top).',
  };
}

export function syncFloatingWindow(
  state: FloatingWindowState,
  callbacks?: FloatingWindowCallbacks
): void {
  // Sync Electron native floating window if open
  const electronEntry = activeElectronWindows.get(state.key);
  if (electronEntry) {
    if (callbacks) {
      electronEntry.callbacks = {
        ...callbacks,
        onClose: callbacks.onClose ?? electronEntry.callbacks.onClose,
      };
    }
    electronEntry.lastState = state;
    try {
      window.electronAPI?.syncFloatingWindowState?.(toElectronStatePayload(state, false));
    } catch {
      // ignore
    }
  }

  // Sync browser PiP / popup floating window if open
  const entry = activeFloatingWindows.get(state.key);
  if (!entry) return;
  if (entry.win.closed) {
    activeFloatingWindows.delete(state.key);
    if (entry.messageHandler) {
      window.removeEventListener('message', entry.messageHandler);
      entry.messageHandler = undefined;
    }
    entry.callbacks.onClose?.();
    return;
  }
  if (callbacks) {
    entry.callbacks = {
      ...callbacks,
      onClose: callbacks.onClose ?? entry.callbacks.onClose,
    };
  }
  try {
    if (state.theme) {
      const effective = getCurrentEffectiveTheme(state.theme);
      const { signature } = buildThemePayload(effective);
      if (entry.themeSignature !== signature) {
        entry.themeSignature = applyFloatingTheme(entry.win, effective);
      }
    }
    applyFloatingRefs(entry.refs, state);
    // Keep the floating window's self-contained ticker synchronized with authoritative timestamps
    entry.win.postMessage(
      {
        type: 'lifedesk:float-state',
        state: {
          key: state.key,
          kind: state.kind,
          id: state.id,
          label: state.label,
          displayText: state.displayText,
          millisSuffix: state.millisSuffix || '',
          running: state.running,
          completed: Boolean(state.completed),
          durationMs: state.durationMs,
          remainingMs: state.remainingMs,
          baseMs: state.baseMs,
          startedAtMs: state.startedAtMs ?? null,
        },
      },
      window.location.origin
    );
  } catch {
    activeFloatingWindows.delete(state.key);
    if (entry.messageHandler) {
      window.removeEventListener('message', entry.messageHandler);
    }
    entry.callbacks.onClose?.();
  }
}
