const { app, BrowserWindow, dialog, ipcMain, screen } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

// Keep the established LifeDesk data directory across updates.
const USER_DATA_DIR = path.join(app.getPath('appData'), 'react-example');
app.setPath('userData', USER_DATA_DIR);
if (process.platform === 'win32') {
  app.setAppUserModelId('com.lifedesk.productivityhub');
}

const QUITTING_MARKER_PATH = path.join(USER_DATA_DIR, '.lifedesk-quitting');
const PORT = Number(process.env.LIFEDESK_PORT || 3000);
const BASE_URL = `http://127.0.0.1:${PORT}`;
let serverProcess = null;
let serverLogStream = null;
let serverStartPromise = null;
let ownsServerProcess = false;
let mainWindow = null;
let isQuitting = false;
let forceExitTimer = null;

const floatingWindows = new Map();
const floatingStates = new Map();
const floatingDrags = new Map();
let latestFloatingTheme = null;
let lastFloatingBounds = null;

function markQuitting() {
  try {
    fs.mkdirSync(USER_DATA_DIR, { recursive: true });
    fs.writeFileSync(QUITTING_MARKER_PATH, String(Date.now()), 'utf8');
  } catch {
    // ignore
  }
}

function clearQuittingMarker() {
  try {
    if (fs.existsSync(QUITTING_MARKER_PATH)) {
      fs.unlinkSync(QUITTING_MARKER_PATH);
    }
  } catch {
    // ignore
  }
}

function isPreviousInstanceQuitting() {
  try {
    if (!fs.existsSync(QUITTING_MARKER_PATH)) return false;
    const raw = fs.readFileSync(QUITTING_MARKER_PATH, 'utf8').trim();
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < 10000;
  } catch {
    return false;
  }
}

function isServerAlreadyRunningSync() {
  return Boolean(ownsServerProcess && serverProcess && serverProcess.exitCode === null);
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function isServerAlreadyRunning() {
  try {
    const r = await fetch(`${BASE_URL}/api/health`, {
      signal: AbortSignal.timeout(1200),
    });
    if (!r.ok) return false;
    const data = await r.json().catch(() => null);
    return Boolean(data && data.app === 'lifedesk');
  } catch {
    return false;
  }
}

function getAppIconPath() {
  const candidates = [
    path.join(app.getAppPath(), 'dist', 'favicon.ico'),
    path.join(__dirname, '..', 'dist', 'favicon.ico'),
    path.join(__dirname, '..', 'public', 'favicon.ico'),
    path.join(app.getAppPath(), 'dist', 'icons', 'icon-256x256.png'),
    path.join(__dirname, '..', 'public', 'icons', 'icon-256x256.png'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

async function waitForServer(timeoutMs = 30000) {
  const started = Date.now();
  let delayMs = 80;
  while (Date.now() - started < timeoutMs) {
    try {
      const r = await fetch(`${BASE_URL}/api/health`, {
        signal: AbortSignal.timeout(1200),
      });
      if (r.ok) return;
    } catch {
      // retry until ready
    }
    if (serverProcess && serverProcess.exitCode !== null) {
      throw new Error('The LifeDesk local service stopped unexpectedly.');
    }
    await wait(delayMs);
    delayMs = Math.min(250, Math.round(delayMs * 1.4));
  }
  throw new Error('LifeDesk local service did not become ready in time.');
}

function closeServerLog() {
  if (serverLogStream) {
    try {
      serverLogStream.end();
    } catch {
      // ignore
    }
    serverLogStream = null;
  }
}

function stopLocalServer() {
  const proc = serverProcess;
  const owned = ownsServerProcess;
  serverProcess = null;
  ownsServerProcess = false;

  if (proc) {
    try {
      proc.stdout?.unpipe();
      proc.stderr?.unpipe();
      proc.stdout?.destroy();
      proc.stderr?.destroy();
    } catch {
      // ignore
    }
    if (owned && proc.exitCode === null && !proc.killed) {
      try {
        proc.kill();
      } catch {
        // ignore
      }
      if (process.platform === 'win32' && proc.pid) {
        try {
          const killer = spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {
            windowsHide: true,
            stdio: 'ignore',
            detached: true,
          });
          killer.unref();
        } catch {
          // ignore
        }
      }
    }
    try {
      proc.unref();
    } catch {
      // ignore
    }
  }

  closeServerLog();
}

function startLocalServer() {
  if (isServerAlreadyRunningSync()) return;
  stopLocalServer();

  const bundle = app.isPackaged
    ? path.join(process.resourcesPath, 'server', 'server.cjs')
    : path.join(__dirname, '..', 'build', 'server.cjs');
  if (!fs.existsSync(bundle)) {
    throw new Error(`LifeDesk server bundle was not found: ${bundle}`);
  }
  const logPath = path.join(USER_DATA_DIR, 'server.log');
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  const log = fs.createWriteStream(logPath, { flags: 'a' });
  serverLogStream = log;

  const proc = spawn(process.execPath, [bundle], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(PORT),
      LIFEDESK_DIST_DIR: path.join(app.getAppPath(), 'dist'),
      ELECTRON_RUN_AS_NODE: '1',
    },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverProcess = proc;
  ownsServerProcess = true;
  proc.stdout.pipe(log);
  proc.stderr.pipe(log);
  proc.on('error', (e) => {
    try {
      log.write(`\nServer process error: ${e.stack || e}\n`);
    } catch {
      // ignore
    }
  });
  proc.on('exit', (code, signal) => {
    if (serverProcess === proc) {
      serverProcess = null;
      ownsServerProcess = false;
    }
    try {
      if (!log.writableEnded) {
        log.write(`\nLifeDesk server exited: code=${code}, signal=${signal}\n`);
      }
    } catch {
      // ignore
    }
    if (!isQuitting && mainWindow && !mainWindow.isDestroyed()) {
      dialog.showErrorBox(
        'LifeDesk service stopped',
        'The local LifeDesk service stopped. Close and reopen LifeDesk.'
      );
    }
  });
}

async function ensureLocalServerReady() {
  if (serverStartPromise) return serverStartPromise;
  serverStartPromise = (async () => {
    if (!(await isServerAlreadyRunning())) {
      startLocalServer();
    }
    await waitForServer();
  })();
  try {
    await serverStartPromise;
  } finally {
    serverStartPromise = null;
  }
}

function safeId(id) {
  return typeof id === 'string' && id.length > 0 && id.length <= 180 ? id : null;
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

function formatHMS(ms) {
  const safe = Math.max(0, Math.floor(ms));
  const hours = Math.floor(safe / 3600000);
  const minutes = Math.floor((safe % 3600000) / 60000);
  const seconds = Math.floor((safe % 60000) / 1000);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function formatCentis(ms) {
  const safe = Math.max(0, Math.floor(ms));
  const centis = Math.floor((safe % 1000) / 10);
  return `.${String(centis).padStart(2, '0')}`;
}

function normalizeFloatingState(raw, fallbackId, fallbackKind, fallbackLabel) {
  const now = Date.now();
  const kind = raw?.kind === 'stopwatch' ? 'stopwatch' : fallbackKind === 'stopwatch' ? 'stopwatch' : 'timer';
  const running = Boolean(raw?.running);
  const completed = Boolean(raw?.completed);
  const durationMs =
    typeof raw?.durationMs === 'number' && Number.isFinite(raw.durationMs)
      ? Math.max(0, raw.durationMs)
      : undefined;
  let remainingMs =
    typeof raw?.remainingMs === 'number' && Number.isFinite(raw.remainingMs)
      ? Math.max(0, raw.remainingMs)
      : undefined;
  let baseMs =
    typeof raw?.baseMs === 'number' && Number.isFinite(raw.baseMs)
      ? Math.max(0, raw.baseMs)
      : undefined;
  let startedAtMs =
    typeof raw?.startedAtMs === 'number' && Number.isFinite(raw.startedAtMs)
      ? raw.startedAtMs
      : null;

  if (kind === 'stopwatch') {
    if (baseMs === undefined) {
      baseMs = 0;
    }
    if (running && startedAtMs === null) {
      startedAtMs = now;
    }
  } else {
    if (remainingMs === undefined) {
      remainingMs = durationMs ?? 0;
    }
    if (running && startedAtMs === null) {
      startedAtMs = now;
    }
  }

  return {
    id: safeId(raw?.id) || fallbackId,
    kind,
    label: typeof raw?.label === 'string' && raw.label ? raw.label : fallbackLabel || (kind === 'stopwatch' ? 'Stopwatch' : 'Timer'),
    displayText: typeof raw?.displayText === 'string' ? raw.displayText : '00:00:00',
    millisSuffix: typeof raw?.millisSuffix === 'string' ? raw.millisSuffix : '',
    subText: typeof raw?.subText === 'string' ? raw.subText : '',
    running,
    completed,
    progress: typeof raw?.progress === 'number' ? raw.progress : undefined,
    durationMs,
    remainingMs,
    baseMs,
    startedAtMs,
    soundUrl: typeof raw?.soundUrl === 'string' && raw.soundUrl ? raw.soundUrl : undefined,
    soundEnabled: typeof raw?.soundEnabled === 'boolean' ? raw.soundEnabled : undefined,
    soundVolume:
      typeof raw?.soundVolume === 'number' && Number.isFinite(raw.soundVolume)
        ? Math.max(0, Math.min(1, raw.soundVolume))
        : undefined,
    autonomous: !(mainWindow && !mainWindow.isDestroyed()),
    theme: raw?.theme || latestFloatingTheme || undefined,
  };
}

function pinFloatingOnTop(win) {
  if (!win || win.isDestroyed()) return;
  try {
    win.setAlwaysOnTop(true, 'screen-saver', 1);
  } catch {
    try {
      win.setAlwaysOnTop(true, 'floating');
    } catch {
      win.setAlwaysOnTop(true);
    }
  }
  try {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } catch {
    // Not supported on all OS window managers
  }
}

function clampFloatingBounds(x, y, width, height) {
  const display = screen.getDisplayNearestPoint({ x: Math.round(x + width / 2), y: Math.round(y + height / 2) });
  const area = display?.workArea || { x: 0, y: 0, width: 1280, height: 720 };
  const margin = 4;
  const maxX = Math.max(area.x + margin, area.x + area.width - width - margin);
  const maxY = Math.max(area.y + margin, area.y + area.height - height - margin);
  return {
    x: Math.round(Math.max(area.x + margin, Math.min(maxX, x))),
    y: Math.round(Math.max(area.y + margin, Math.min(maxY, y))),
  };
}

function floatingHtml(payload, initialState) {
  const state = initialState || payload.initialState || {};
  const theme = state.theme || latestFloatingTheme || {
    effective: 'dark',
    tokens: {},
    shadow: '0 18px 42px -12px rgba(0,0,0,.55)',
  };
  const tokens = theme.tokens || {};
  const uiMaterial =
    theme.uiMaterial === 'liquid-glass' || theme.uiMaterial === 'frosted-glass'
      ? theme.uiMaterial
      : 'default';
  const themeMode = theme.effective === 'light' ? 'light' : 'dark';
  const vars = Object.entries(tokens)
    .filter(([k, v]) => /^--[a-z0-9-]+$/i.test(k) && typeof v === 'string')
    .map(([k, v]) => `${k}:${v}`)
    .join(';');
  const safeStateJson = JSON.stringify({
    ...state,
    theme: undefined,
  }).replace(/</g, '\\u003c');

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(payload.label || 'LifeDesk')}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: transparent;
    font-family: "Segoe UI", system-ui, -apple-system, Arial, sans-serif;
    color: var(--text-primary, #f8fafc);
    user-select: none;
    -webkit-user-select: none;
    -webkit-font-smoothing: antialiased;
  }
  body {
    padding: 4px;
  }
  .shell {
    position: relative;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    padding: 10px 14px 16px;
    border-radius: 16px;
    border: 1px solid var(--border-muted, rgba(255,255,255,0.14));
    background: var(--surface-card, #131720);
    color: var(--text-primary, #f8fafc);
    box-shadow: 0 8px 20px rgba(0,0,0,0.32);
    cursor: grab;
    touch-action: none;
    transition: border-color 180ms ease, background-color 180ms ease, color 180ms ease;
  }
  .shell.dragging {
    cursor: grabbing;
  }
  .shell[data-completed="true"] {
    border-color: var(--color-success, #10b981);
  }
  .top {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
  }
  .drag-hint {
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-secondary, #94a3b8);
    max-width: 120px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    pointer-events: none;
  }
  .top-actions {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .icon-btn {
    width: 28px;
    height: 28px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--text-secondary, #94a3b8);
    cursor: pointer;
    transition: background-color 140ms ease, color 140ms ease, transform 100ms ease;
  }
  .icon-btn:hover {
    background: var(--surface-hover, rgba(255,255,255,0.12));
    color: var(--text-primary, #ffffff);
  }
  .icon-btn:active {
    transform: scale(0.92);
  }
  .display {
    flex: 1;
    width: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    pointer-events: none;
  }
  .time {
    display: inline-flex;
    align-items: baseline;
    justify-content: center;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    font-feature-settings: "tnum" 1;
    font-size: 32px;
    font-weight: 700;
    letter-spacing: -0.025em;
    line-height: 1;
    color: var(--text-primary, #f8fafc);
  }
  .time.has-millis {
    font-size: 27px;
  }
  .millis {
    font-size: 0.54em;
    font-weight: 600;
    opacity: 0.72;
    margin-left: 1px;
  }
  .controls {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    flex-shrink: 0;
  }
  .circle {
    width: 42px;
    height: 42px;
    border-radius: 9999px;
    border: 1px solid transparent;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease, transform 100ms ease, filter 140ms ease;
  }
  .circle:active {
    transform: scale(0.93);
  }
  .circle-primary {
    background: var(--accent-primary, #F59E0B);
    color: var(--accent-primary-fg, #0F172A);
  }
  .circle-primary:hover {
    background: var(--accent-primary-hover, #D38809);
  }
  .circle-complete {
    background: var(--color-success, #10B981);
    color: var(--color-success-fg, #0F172A);
  }
  .circle-complete:hover {
    filter: brightness(0.94);
  }
  .circle-secondary {
    background: var(--surface-elevated, rgba(148,163,184,0.16));
    border-color: var(--border-muted, rgba(255,255,255,0.14));
    color: var(--text-primary, #f8fafc);
  }
  .circle-secondary:hover {
    background: var(--surface-hover, rgba(148,163,184,0.28));
  }
  .shell[data-ui-material="liquid-glass"] {
    background-color: var(--ld-liquid-floating-bg, var(--surface-card));
    background-image:
      radial-gradient(120% 70% at 14% 0%, var(--ld-liquid-caustic, rgba(255,255,255,0.12)) 0%, transparent 56%),
      radial-gradient(90% 62% at 92% 100%, var(--ld-liquid-tint-soft, transparent) 0%, transparent 66%),
      linear-gradient(160deg, var(--ld-liquid-sheen-top, transparent) 0%, var(--ld-liquid-sheen-mid, transparent) 30%, transparent 62%, var(--ld-liquid-tint-secondary, transparent) 100%);
    border-color: var(--ld-liquid-border, var(--border-muted));
    backdrop-filter: blur(22px) saturate(185%) brightness(1.03);
    -webkit-backdrop-filter: blur(22px) saturate(185%) brightness(1.03);
    box-shadow:
      inset 0 1px 0 var(--ld-liquid-specular, rgba(255,255,255,0.26)),
      inset 1px 0 0 var(--ld-liquid-edge-side, rgba(255,255,255,0.14)),
      inset 0 -1px 0 var(--ld-liquid-refract-bottom, rgba(255,255,255,0.12)),
      inset 0 0 0 1px var(--ld-liquid-inner-rim, rgba(255,255,255,0.08)),
      0 10px 26px rgba(0, 0, 0, 0.34);
  }
  .shell[data-ui-material="liquid-glass"] .circle-primary {
    background-image: linear-gradient(180deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.05) 48%, transparent 100%);
    border-color: rgba(255,255,255,0.28);
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -1px 0 rgba(0,0,0,0.14), 0 6px 16px -4px var(--ld-liquid-accent-rim, rgba(0,0,0,0.35));
  }
  .shell[data-ui-material="liquid-glass"] .circle-secondary {
    background-color: var(--ld-liquid-control-bg, var(--surface-elevated));
    background-image: linear-gradient(180deg, var(--ld-liquid-sheen-top, transparent) 0%, transparent 72%);
    border-color: var(--ld-liquid-border, var(--border-muted));
    box-shadow: inset 0 1px 0 var(--ld-liquid-specular, rgba(255,255,255,0.2));
  }
  .shell[data-ui-material="frosted-glass"] {
    background-color: var(--ld-frosted-floating-bg, var(--surface-card));
    background-image: none;
    border-color: var(--ld-frosted-border, var(--border-muted));
    backdrop-filter: blur(32px) saturate(114%) brightness(1.015);
    -webkit-backdrop-filter: blur(32px) saturate(114%) brightness(1.015);
    box-shadow: inset 0 0 0 1px var(--ld-frosted-inner-edge, rgba(255,255,255,0.06)), 0 8px 22px rgba(0, 0, 0, 0.24);
  }
  .shell[data-ui-material="frosted-glass"] .circle-primary {
    background-image: none;
    border-color: rgba(255,255,255,0.18);
    box-shadow: 0 4px 12px -4px rgba(0, 0, 0, 0.24);
  }
  .shell[data-ui-material="frosted-glass"] .circle-secondary {
    background-color: var(--ld-frosted-control-bg, var(--surface-elevated));
    background-image: none;
    border-color: var(--ld-frosted-border, var(--border-muted));
  }
  .shell[data-ui-material="liquid-glass"] .time {
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    filter:
      drop-shadow(0 1.25px 0 color-mix(in srgb, currentColor 52%, rgba(2, 6, 23, 0.34)))
      drop-shadow(0 3px 4px rgba(15, 23, 42, 0.18))
      drop-shadow(0 8px 14px color-mix(in srgb, currentColor 16%, rgba(15, 23, 42, 0.14)));
  }
  .shell[data-theme="dark"][data-ui-material="liquid-glass"] .time {
    filter:
      drop-shadow(0 1.25px 0 color-mix(in srgb, currentColor 44%, rgba(0, 0, 0, 0.84)))
      drop-shadow(0 3px 5px rgba(0, 0, 0, 0.48))
      drop-shadow(0 9px 16px color-mix(in srgb, currentColor 22%, rgba(0, 0, 0, 0.52)));
  }
  @supports ((-webkit-background-clip: text) or (background-clip: text)) {
    .shell[data-ui-material="liquid-glass"] .time {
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
    .shell[data-theme="dark"][data-ui-material="liquid-glass"] .time {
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
  .shell[data-ui-material="frosted-glass"] .time {
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    filter: none;
    -webkit-text-fill-color: currentColor;
    -webkit-text-stroke: 0;
    text-shadow:
      0 1px 1px rgba(15, 23, 42, 0.09),
      0 2px 6px rgba(15, 23, 42, 0.06);
  }
  .shell[data-theme="dark"][data-ui-material="frosted-glass"] .time {
    text-shadow:
      0 1px 2px rgba(0, 0, 0, 0.44),
      0 3px 10px rgba(0, 0, 0, 0.28);
  }
</style>
</head>
<body>
  <main class="shell" id="shell" style="${vars}" data-theme="${themeMode}" data-ui-material="${uiMaterial}" data-kind="${esc(state.kind || 'timer')}" data-completed="${state.completed ? 'true' : 'false'}">
    <header class="top">
      <button class="icon-btn" id="return" type="button" title="Return to LifeDesk" aria-label="Return to LifeDesk">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M9 15l-2 2m0 0h3.5M7 17v-3.5"/><path d="M15 9l2-2m0 0h-3.5M17 7v3.5"/></svg>
      </button>
      <span class="drag-hint" id="label">${esc(state.label || payload.label || '')}</span>
      <button class="icon-btn" id="close" type="button" title="Close floating window" aria-label="Close floating window">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
      </button>
    </header>
    <section class="display" id="displayWrap" title="${esc(state.label || payload.label || '')}">
      <div class="time${state.millisSuffix ? ' has-millis' : ''}" id="timeEl">
        <span id="display">${esc(state.displayText || '00:00:00')}</span><span class="millis" id="millis">${esc(state.millisSuffix || '')}</span>
      </div>
    </section>
    <footer class="controls">
      <button class="circle circle-primary" id="toggle" type="button" title="Pause or resume" aria-label="Pause or resume"></button>
      <button class="circle circle-secondary" id="reset" type="button" title="Reset" aria-label="Reset">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>
      </button>
    </footer>
  </main>
  <script>
    (function () {
      var id = ${JSON.stringify(payload.id)};
      var state = ${safeStateJson};
      var shell = document.getElementById('shell');
      var displayEl = document.getElementById('display');
      var millisEl = document.getElementById('millis');
      var labelEl = document.getElementById('label');
      var timeEl = document.getElementById('timeEl');
      var displayWrap = document.getElementById('displayWrap');
      var toggleBtn = document.getElementById('toggle');
      var resetBtn = document.getElementById('reset');
      var returnBtn = document.getElementById('return');
      var closeBtn = document.getElementById('close');

      var ICON_PAUSE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/></svg>';
      var ICON_PLAY = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" style="margin-left:1.5px"><path d="M7.5 5.6c0-.8.87-1.3 1.56-.88l10.2 6.4a1.03 1.03 0 0 1 0 1.76l-10.2 6.4A1.03 1.03 0 0 1 7.5 18.4V5.6Z"/></svg>';
      var ICON_RESTART = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/></svg>';

      function pad2(n) { return String(Math.max(0, Math.floor(n))).padStart(2, '0'); }
      function fmtHMS(ms) {
        var s = Math.max(0, Math.floor(ms));
        return pad2(s / 3600000) + ':' + pad2((s % 3600000) / 60000) + ':' + pad2((s % 60000) / 1000);
      }
      function fmtCentis(ms) {
        var s = Math.max(0, Math.floor(ms));
        return '.' + pad2((s % 1000) / 10);
      }

      var lastBtnMode = '';
      var completedBeepPlayed = Boolean(state.completed);

      function playAutonomousSound() {
        try {
          if (!state.autonomous || state.soundEnabled === false || !state.soundUrl) return;
          var vol = typeof state.soundVolume === 'number' ? Math.max(0, Math.min(1, state.soundVolume)) : 0.8;
          if (vol <= 0) return;
          var audio = new Audio(state.soundUrl);
          audio.volume = vol;
          audio.play().catch(function () {});
        } catch (e) {}
      }

      function renderFromState() {
        var now = Date.now();
        var disp = state.displayText || '00:00:00';
        var mil = state.millisSuffix || '';

        if (state.kind === 'stopwatch') {
          var base = typeof state.baseMs === 'number' ? state.baseMs : 0;
          var elapsed = state.running && typeof state.startedAtMs === 'number'
            ? base + Math.max(0, now - state.startedAtMs)
            : base;
          if (typeof state.baseMs === 'number' || typeof state.startedAtMs === 'number') {
            disp = fmtHMS(elapsed);
            mil = fmtCentis(elapsed);
          }
        } else {
          if (state.running && typeof state.startedAtMs === 'number' && typeof state.remainingMs === 'number') {
            var rem = state.remainingMs - Math.max(0, now - state.startedAtMs);
            if (rem <= 0) {
              rem = 0;
              state.running = false;
              state.completed = true;
              state.remainingMs = 0;
              state.startedAtMs = null;
              if (!completedBeepPlayed) {
                completedBeepPlayed = true;
                playAutonomousSound();
              }
            }
            disp = fmtHMS(rem);
            mil = '';
          } else if (typeof state.remainingMs === 'number') {
            disp = fmtHMS(state.remainingMs);
            mil = '';
          }
        }

        if (displayEl.textContent !== disp) displayEl.textContent = disp;
        if (millisEl.textContent !== mil) millisEl.textContent = mil;
        timeEl.classList.toggle('has-millis', mil.length > 0);
        if (state.label && labelEl.textContent !== state.label) {
          labelEl.textContent = state.label;
          displayWrap.title = state.label;
        }
        shell.setAttribute('data-kind', state.kind || 'timer');
        shell.setAttribute('data-completed', state.completed ? 'true' : 'false');

        var mode = state.completed ? 'complete' : state.running ? 'pause' : 'play';
        if (mode !== lastBtnMode) {
          lastBtnMode = mode;
          if (mode === 'complete') {
            toggleBtn.className = 'circle circle-complete';
            toggleBtn.innerHTML = ICON_RESTART;
            toggleBtn.title = 'Restart timer';
            toggleBtn.setAttribute('aria-label', 'Restart timer');
          } else if (mode === 'pause') {
            toggleBtn.className = 'circle circle-primary';
            toggleBtn.innerHTML = ICON_PAUSE;
            toggleBtn.title = 'Pause';
            toggleBtn.setAttribute('aria-label', 'Pause');
          } else {
            toggleBtn.className = 'circle circle-primary';
            toggleBtn.innerHTML = ICON_PLAY;
            toggleBtn.title = 'Start or resume';
            toggleBtn.setAttribute('aria-label', 'Start or resume');
          }
        }
      }

      var tickId = null;
      var tickMs = 0;
      function syncTicker() {
        var desired = state.running ? (state.kind === 'stopwatch' ? 100 : 500) : 0;
        if (desired === tickMs) return;
        if (tickId !== null) {
          window.clearInterval(tickId);
          tickId = null;
        }
        tickMs = desired;
        if (desired > 0) {
          tickId = window.setInterval(renderFromState, desired);
        }
      }

      renderFromState();
      syncTicker();
      window.addEventListener('beforeunload', function () {
        if (tickId !== null) window.clearInterval(tickId);
      });

      // Reliable IPC-based dragging anywhere on the card (works on Windows transparent windows)
      var dragging = false;
      function endDrag() {
        if (!dragging) return;
        dragging = false;
        shell.classList.remove('dragging');
        if (window.lifedeskFloating && window.lifedeskFloating.dragEnd) {
          window.lifedeskFloating.dragEnd(id);
        }
      }
      shell.addEventListener('pointerdown', function (e) {
        if (e.button !== 0) return;
        if (e.target && e.target.closest('button')) return;
        dragging = true;
        shell.classList.add('dragging');
        try { shell.setPointerCapture(e.pointerId); } catch (err) {}
        if (window.lifedeskFloating && window.lifedeskFloating.dragStart) {
          window.lifedeskFloating.dragStart(id);
        }
      });
      shell.addEventListener('pointermove', function () {
        if (!dragging) return;
        if (window.lifedeskFloating && window.lifedeskFloating.dragMove) {
          window.lifedeskFloating.dragMove(id);
        }
      });
      shell.addEventListener('pointerup', endDrag);
      shell.addEventListener('pointercancel', endDrag);
      window.addEventListener('blur', endDrag);

      // Button controls
      toggleBtn.addEventListener('click', function () {
        window.lifedeskFloating.action({ id: id, action: 'toggle' });
      });
      resetBtn.addEventListener('click', function () {
        completedBeepPlayed = false;
        window.lifedeskFloating.action({ id: id, action: 'reset' });
      });
      returnBtn.addEventListener('click', function () {
        window.lifedeskFloating.action({ id: id, action: 'return' });
      });
      closeBtn.addEventListener('click', function () {
        window.lifedeskFloating.action({ id: id, action: 'close' });
      });

      if (window.lifedeskFloating) {
        window.lifedeskFloating.onState(function (incoming) {
          if (!incoming) return;
          if (!incoming.completed) completedBeepPlayed = false;
          state = Object.assign({}, state, incoming);
          renderFromState();
          syncTicker();
        });
        window.lifedeskFloating.onTheme(function (t) {
          if (!t || !t.tokens) return;
          if (t.effective === 'light' || t.effective === 'dark') {
            shell.setAttribute('data-theme', t.effective);
          }
          if (t.uiMaterial === 'liquid-glass' || t.uiMaterial === 'frosted-glass' || t.uiMaterial === 'default') {
            shell.setAttribute('data-ui-material', t.uiMaterial);
          }
          Object.entries(t.tokens).forEach(function (pair) {
            shell.style.setProperty(pair[0], pair[1]);
          });
        });
      }
    })();
  </script>
</body>
</html>`;
}

function createMainWindow() {
  if (isQuitting) return;
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    return;
  }
  const appIcon = getAppIconPath();
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 980,
    minHeight: 680,
    show: false,
    title: 'LifeDesk',
    ...(appIcon ? { icon: appIcon } : {}),
    backgroundColor: '#FDFBF7',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow = win;

  let windowShown = false;
  let loadRetryCount = 0;
  let showFallbackTimer = null;
  let retryTimer = null;

  const showWindowSafely = () => {
    if (windowShown || isQuitting || win.isDestroyed()) return;
    windowShown = true;
    if (showFallbackTimer) {
      clearTimeout(showFallbackTimer);
      showFallbackTimer = null;
    }
    win.show();
    win.focus();
    // Keep any open floating timers pinned above the main window
    for (const fw of floatingWindows.values()) {
      pinFloatingOnTop(fw);
    }
  };

  showFallbackTimer = setTimeout(showWindowSafely, 3000);
  win.once('ready-to-show', showWindowSafely);
  win.webContents.once('did-finish-load', () => {
    setTimeout(showWindowSafely, 120);
  });

  win.webContents.on('did-fail-load', (_event, errorCode, _errorDescription, _validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3 || isQuitting || win.isDestroyed()) return;
    if (loadRetryCount < 3) {
      loadRetryCount += 1;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = setTimeout(async () => {
        if (isQuitting || win.isDestroyed()) return;
        try {
          await ensureLocalServerReady();
          if (!isQuitting && !win.isDestroyed()) {
            void win.loadURL(BASE_URL);
          }
        } catch {
          showWindowSafely();
        }
      }, 300 * loadRetryCount);
    } else {
      showWindowSafely();
    }
  });

  win.webContents.on('render-process-gone', (_event, details) => {
    if (isQuitting || win.isDestroyed() || details.reason === 'clean-exit') return;
    setTimeout(() => {
      if (!isQuitting && !win.isDestroyed()) {
        void win.loadURL(BASE_URL);
      }
    }, 250);
  });

  win.on('closed', () => {
    if (showFallbackTimer) {
      clearTimeout(showFallbackTimer);
      showFallbackTimer = null;
    }
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  void win.loadURL(BASE_URL).catch(() => {
    // did-fail-load handles retry/show recovery
  });
}

function closeFloating(id) {
  floatingDrags.delete(id);
  const win = floatingWindows.get(id);
  if (win && !win.isDestroyed()) {
    try {
      lastFloatingBounds = win.getBounds();
    } catch {
      // ignore
    }
    win.close();
  }
  floatingWindows.delete(id);
  floatingStates.delete(id);
}

function emitToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
    return true;
  }
  return false;
}

function applyAutonomousFloatingAction(id, action) {
  const prev = floatingStates.get(id);
  if (!prev) return;
  const now = Date.now();
  const next = { ...prev };

  if (action === 'toggle') {
    if (next.kind === 'stopwatch') {
      if (next.running) {
        const elapsed =
          (typeof next.baseMs === 'number' ? next.baseMs : 0) +
          (typeof next.startedAtMs === 'number' ? Math.max(0, now - next.startedAtMs) : 0);
        next.baseMs = elapsed;
        next.startedAtMs = null;
        next.running = false;
        next.displayText = formatHMS(elapsed);
        next.millisSuffix = formatCentis(elapsed);
      } else {
        next.baseMs = typeof next.baseMs === 'number' ? next.baseMs : 0;
        next.startedAtMs = now;
        next.running = true;
      }
    } else {
      if (next.completed) {
        const dur = typeof next.durationMs === 'number' ? next.durationMs : 0;
        next.completed = false;
        next.remainingMs = dur;
        next.startedAtMs = dur > 0 ? now : null;
        next.running = dur > 0;
        next.displayText = formatHMS(dur);
      } else if (next.running) {
        const rem = Math.max(
          0,
          (typeof next.remainingMs === 'number' ? next.remainingMs : 0) -
            (typeof next.startedAtMs === 'number' ? Math.max(0, now - next.startedAtMs) : 0)
        );
        next.remainingMs = rem;
        next.startedAtMs = null;
        next.running = false;
        next.completed = rem === 0;
        next.displayText = formatHMS(rem);
      } else {
        const rem = typeof next.remainingMs === 'number' ? next.remainingMs : next.durationMs ?? 0;
        next.remainingMs = rem;
        next.startedAtMs = rem > 0 ? now : null;
        next.running = rem > 0;
      }
    }
  } else if (action === 'reset') {
    if (next.kind === 'stopwatch') {
      next.baseMs = 0;
      next.startedAtMs = null;
      next.running = false;
      next.displayText = '00:00:00';
      next.millisSuffix = '.00';
    } else {
      const dur = typeof next.durationMs === 'number' ? next.durationMs : 0;
      next.remainingMs = dur;
      next.startedAtMs = null;
      next.running = false;
      next.completed = false;
      next.displayText = formatHMS(dur);
    }
  }

  floatingStates.set(id, next);
  const win = floatingWindows.get(id);
  if (win && !win.isDestroyed()) {
    win.webContents.send('lifedesk:floating-state', next);
  }
}

ipcMain.handle('lifedesk:open-floating', (_event, payload) => {
  const id = safeId(payload?.id);
  if (!id) return false;

  const initialState = normalizeFloatingState(
    payload?.initialState,
    id,
    payload?.kind,
    payload?.label
  );
  if (initialState.theme) {
    latestFloatingTheme = initialState.theme;
  }
  floatingStates.set(id, initialState);

  const existing = floatingWindows.get(id);
  if (existing && !existing.isDestroyed()) {
    existing.show();
    pinFloatingOnTop(existing);
    existing.webContents.send('lifedesk:floating-state', initialState);
    if (latestFloatingTheme) {
      existing.webContents.send('lifedesk:floating-theme', latestFloatingTheme);
    }
    return true;
  }

  const width = Math.max(200, Math.min(500, Number(payload.width) || 224));
  const height = Math.max(150, Math.min(400, Number(payload.height) || 184));

  const primaryArea = screen.getPrimaryDisplay().workArea;
  const defaultX = primaryArea.x + primaryArea.width - width - 36;
  const defaultY = primaryArea.y + Math.max(48, Math.round((primaryArea.height - height) * 0.16));
  const startPos = clampFloatingBounds(
    lastFloatingBounds ? lastFloatingBounds.x + 18 : defaultX,
    lastFloatingBounds ? lastFloatingBounds.y + 18 : defaultY,
    width,
    height
  );

  const appIcon = getAppIconPath();
  const win = new BrowserWindow({
    x: startPos.x,
    y: startPos.y,
    width,
    height,
    minWidth: width,
    minHeight: height,
    maxWidth: width,
    maxHeight: height,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    movable: true,
    alwaysOnTop: true,
    show: false,
    skipTaskbar: false,
    ...(appIcon ? { icon: appIcon } : {}),
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'floating-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  floatingWindows.set(id, win);
  pinFloatingOnTop(win);

  win.once('ready-to-show', () => {
    if (win.isDestroyed()) return;
    win.show();
    pinFloatingOnTop(win);
  });

  win.on('show', () => pinFloatingOnTop(win));
  win.on('blur', () => {
    floatingDrags.delete(id);
    pinFloatingOnTop(win);
  });

  win.webContents.once('did-finish-load', () => {
    if (win.isDestroyed()) return;
    const latest = floatingStates.get(id) || initialState;
    win.webContents.send('lifedesk:floating-state', latest);
    if (latestFloatingTheme) {
      win.webContents.send('lifedesk:floating-theme', latestFloatingTheme);
    }
    pinFloatingOnTop(win);
  });

  win.on('closed', () => {
    floatingDrags.delete(id);
    try {
      lastFloatingBounds = win.getBounds();
    } catch {
      // ignore
    }
    floatingWindows.delete(id);
    floatingStates.delete(id);
    emitToRenderer('lifedesk:floating-closed', { id });
  });

  win
    .loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(floatingHtml(payload, initialState)))
    .catch(() => {
      closeFloating(id);
    });

  return true;
});

ipcMain.on('lifedesk:floating-drag-start', (_event, rawId) => {
  const id = safeId(rawId);
  const win = id && floatingWindows.get(id);
  if (!win || win.isDestroyed()) return;
  const cursor = screen.getCursorScreenPoint();
  const bounds = win.getBounds();
  floatingDrags.set(id, {
    offsetX: cursor.x - bounds.x,
    offsetY: cursor.y - bounds.y,
    width: bounds.width,
    height: bounds.height,
  });
});

ipcMain.on('lifedesk:floating-drag-move', (_event, rawId) => {
  const id = safeId(rawId);
  const drag = id && floatingDrags.get(id);
  const win = id && floatingWindows.get(id);
  if (!drag || !win || win.isDestroyed()) return;
  const cursor = screen.getCursorScreenPoint();
  const nextX = Math.round(cursor.x - drag.offsetX);
  const nextY = Math.round(cursor.y - drag.offsetY);
  win.setBounds(
    {
      x: nextX,
      y: nextY,
      width: drag.width,
      height: drag.height,
    },
    false
  );
});

ipcMain.on('lifedesk:floating-drag-end', (_event, rawId) => {
  const id = safeId(rawId);
  if (!id) return;
  floatingDrags.delete(id);
  const win = floatingWindows.get(id);
  if (win && !win.isDestroyed()) {
    try {
      lastFloatingBounds = win.getBounds();
    } catch {
      // ignore
    }
    pinFloatingOnTop(win);
  }
});

ipcMain.on('lifedesk:floating-action', (_event, payload) => {
  const id = safeId(payload?.id);
  if (!id) return;
  const action = payload.action;
  if (action === 'close') {
    closeFloating(id);
    return;
  }
  if (action === 'return') {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      emitToRenderer('lifedesk:floating-action', { id, action });
    } else {
      createMainWindow();
    }
    return;
  }
  const forwarded = emitToRenderer('lifedesk:floating-action', { id, action });
  if (!forwarded) {
    // Main app window is closed: handle pause/resume/restart/reset autonomously!
    applyAutonomousFloatingAction(id, action);
  }
});

ipcMain.on('lifedesk:sync-floating-state', (_e, state) => {
  const id = safeId(state?.id);
  if (!id) return;
  const normalized = normalizeFloatingState(state, id, state?.kind, state?.label);
  floatingStates.set(id, normalized);
  if (normalized.theme) {
    latestFloatingTheme = normalized.theme;
  }
  const win = floatingWindows.get(id);
  if (win && !win.isDestroyed()) {
    win.webContents.send('lifedesk:floating-state', normalized);
  }
});

ipcMain.on('lifedesk:sync-floating-theme', (_e, theme) => {
  latestFloatingTheme = theme || latestFloatingTheme;
  for (const win of floatingWindows.values()) {
    if (!win.isDestroyed()) {
      win.webContents.send('lifedesk:floating-theme', theme);
    }
  }
});

ipcMain.handle('lifedesk:close-floating', (_e, id) => {
  if (safeId(id)) closeFloating(id);
});

ipcMain.handle('lifedesk:is-floating-open', (_e, id) => {
  const win = safeId(id) && floatingWindows.get(id);
  return Boolean(win && !win.isDestroyed());
});

ipcMain.handle('lifedesk:focus-main', () => {
  createMainWindow();
});

ipcMain.on('lifedesk:set-zoom', (_e, factor) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.setZoomFactor(Math.max(0.5, Math.min(2, Number(factor) || 1)));
  }
});

ipcMain.on('lifedesk:get-zoom', (event) => {
  event.returnValue =
    mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents.getZoomFactor() : 1;
});

ipcMain.handle('lifedesk:set-fullscreen', (_e, enabled) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setFullScreen(Boolean(enabled));
  }
});

async function ensureServerAndOpenMainWindow() {
  if (isQuitting) return;
  await ensureLocalServerReady();
  if (!isQuitting) {
    createMainWindow();
  }
}

function beginShutdown() {
  if (!isQuitting) {
    isQuitting = true;
    markQuitting();
  }
  for (const win of floatingWindows.values()) {
    if (!win.isDestroyed()) win.destroy();
  }
  floatingWindows.clear();
  floatingStates.clear();
  floatingDrags.clear();
  stopLocalServer();
  if (!forceExitTimer) {
    forceExitTimer = setTimeout(() => {
      app.exit(0);
    }, 1500);
    if (typeof forceExitTimer.unref === 'function') {
      forceExitTimer.unref();
    }
  }
}

function attachSecondInstanceHandler() {
  app.on('second-instance', () => {
    if (isQuitting) return;
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    } else if (app.isReady()) {
      void ensureServerAndOpenMainWindow();
    }
  });
}

let hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock && !isPreviousInstanceQuitting()) {
  app.exit(0);
} else {
  if (hasSingleInstanceLock) {
    clearQuittingMarker();
    attachSecondInstanceHandler();
  }

  app.whenReady().then(async () => {
    if (!hasSingleInstanceLock) {
      const deadline = Date.now() + 5000;
      while (!hasSingleInstanceLock && Date.now() < deadline) {
        await wait(150);
        hasSingleInstanceLock = app.requestSingleInstanceLock();
      }
      if (!hasSingleInstanceLock) {
        app.exit(0);
        return;
      }
      clearQuittingMarker();
      attachSecondInstanceHandler();
    }

    try {
      await ensureServerAndOpenMainWindow();
    } catch (error) {
      dialog.showErrorBox('Could not start LifeDesk', String(error?.message || error));
      app.quit();
    }
  });
}

app.on('before-quit', () => {
  beginShutdown();
});

app.on('will-quit', () => {
  beginShutdown();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    beginShutdown();
    app.quit();
  }
});

app.on('activate', () => {
  if (!isQuitting && hasSingleInstanceLock && BrowserWindow.getAllWindows().length === 0) {
    void ensureServerAndOpenMainWindow();
  }
});
