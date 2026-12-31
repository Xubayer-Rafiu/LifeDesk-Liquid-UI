import React, { startTransition, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Bell,
  Check,
  Droplets,
  FileText,
  Layers,
  Monitor,
  MonitorDown,
  Moon,
  RefreshCw,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Vibrate,
  Volume2,
  X,
} from 'lucide-react';
import {
  AlarmSoundId,
  AppSettings,
  BackupSelection,
  CalendarEvent,
  CalendarViewMode,
  DateFormatOption,
  DeviceSyncQueueItem,
  LifeDeskBackup,
  LocalDeviceIdentity,
  NearbyDeviceType,
  NearbySyncRunReport,
  NoteItem,
  PairedDevice,
  PendingSyncChange,
  SyncConflict,
  ThemeMode,
  UiMaterial,
  WallpaperAsset,
  WallpaperSettings,
} from '../../types';
import { NearbyProgressEvent } from '../../lib/nearbySync';
import { getSupportedTimezones } from '../../lib/datetime';

const SUPPORTED_TIMEZONES = getSupportedTimezones();
import {
  BUILTIN_SOUNDS,
  playCountdownBeep,
  playSoundOnce,
  playStartBeep,
  unlockAudio,
} from '../../lib/audio';
import {
  NotificationPermissionState,
  getNotificationPermission,
  isVibrationSupported,
  requestNotificationPermission,
  sendDesktopNotification,
  triggerVibration,
} from '../../lib/notifications';
import { isWakeLockSupported } from '../../lib/wakeLock';
import { usePWAUpdate } from '../../hooks/usePWAUpdate';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { AnimatedSwitch } from '../common/AnimatedSwitch';
import { BackupPanel } from '../backup/BackupPanel';
import { IntegrationsPanel } from '../integrations/IntegrationsPanel';
import { NearbySyncPanel } from '../sync/NearbySyncPanel';
import { WallpaperSettingsPanel } from './WallpaperSettingsPanel';
import { SidebarOrderPanel } from './SidebarOrderPanel';
import { BottomNavOrderPanel } from './BottomNavOrderPanel';
import { ThemePalettePanel } from './ThemePalettePanel';
import {
  clearStoredNationalDataset,
  loadStoredNationalDataset,
  parseVerifiedNationalDatasetFile,
  saveStoredNationalDataset,
  VERIFIED_NATIONAL_DATASETS,
} from '../../lib/nationalEvents';

interface SettingsModuleProps {
  settings: AppSettings;
  notes: NoteItem[];
  events: CalendarEvent[];
  online: boolean;
  syncing: boolean;
  googleUserEmail: string | null;
  googleConnected: boolean;
  pendingChanges: PendingSyncChange[];
  conflicts: SyncConflict[];
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onRestoreSelective: (
    backup: LifeDeskBackup,
    selection: BackupSelection,
    mode: 'replace' | 'merge'
  ) => Promise<void>;
  onClearAllData: () => Promise<void>;
  onImportEvents: (events: CalendarEvent[]) => void;
  onSaveEvent: (event: CalendarEvent) => void;
  onSaveNote: (note: NoteItem) => void;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onOpenConflicts: () => void;
  // Nearby Sync props
  deviceIdentity: LocalDeviceIdentity;
  pairedDevices: PairedDevice[];
  nearbyQueue: DeviceSyncQueueItem[];
  nearbyHistory: NearbySyncRunReport[];
  nearbySyncing: boolean;
  nearbyPaused: boolean;
  nearbyProgress: NearbyProgressEvent | null;
  nearbyLastReport: NearbySyncRunReport | null;
  onUpdateDeviceIdentity: (name: string, type: NearbyDeviceType) => void;
  onPairDevice: (device: PairedDevice) => Promise<void>;
  onUnpairDevice: (device: PairedDevice) => Promise<void>;
  onSyncAllDevices: () => Promise<void>;
  onSyncThisDevice: () => Promise<void>;
  onToggleNearbyPause: () => void;
  onRetryFailedDevices: () => Promise<void>;
  onManualDeltaImported: () => Promise<void>;
  // Wallpaper props
  wallpaperAssets: WallpaperAsset[];
  isDarkActive: boolean;
  onSaveWallpaperAsset: (asset: WallpaperAsset) => void;
  onDeleteWallpaperAsset: (id: string) => void;
}

export const SettingsModule: React.FC<SettingsModuleProps> = React.memo(({
  settings,
  notes,
  events,
  online,
  syncing,
  googleUserEmail,
  googleConnected,
  pendingChanges,
  conflicts,
  onUpdateSettings,
  onRestoreSelective,
  onClearAllData,
  onImportEvents,
  onSaveEvent,
  onSaveNote,
  onGoogleSignIn,
  onGoogleSignOut,
  onSyncNow,
  onOpenConflicts,
  deviceIdentity,
  pairedDevices,
  nearbyQueue,
  nearbyHistory,
  nearbySyncing,
  nearbyPaused,
  nearbyProgress,
  nearbyLastReport,
  onUpdateDeviceIdentity,
  onPairDevice,
  onUnpairDevice,
  onSyncAllDevices,
  onSyncThisDevice,
  onToggleNearbyPause,
  onRetryFailedDevices,
  onManualDeltaImported,
  wallpaperAssets,
  isDarkActive,
  onSaveWallpaperAsset,
  onDeleteWallpaperAsset,
}) => {
  const [notifPerm, setNotifPerm] = useState<NotificationPermissionState>(() =>
    getNotificationPermission()
  );
  const [statusMessage, setStatusMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(
    null
  );
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [nationalDataset, setNationalDataset] = useState(() => loadStoredNationalDataset());
  const [swSecondsDraft, setSwSecondsDraft] = useState(() =>
    String(settings.stopwatchPreStartSeconds)
  );
  const [tmSecondsDraft, setTmSecondsDraft] = useState(() =>
    String(settings.timerPreStartSeconds)
  );

  React.useEffect(() => {
    setSwSecondsDraft(String(settings.stopwatchPreStartSeconds));
  }, [settings.stopwatchPreStartSeconds]);

  React.useEffect(() => {
    setTmSecondsDraft(String(settings.timerPreStartSeconds));
  }, [settings.timerPreStartSeconds]);

  const prefersReduced = useReducedMotion();
  const statusTimerRef = useRef<number | null>(null);
  const pwaUpdate = usePWAUpdate();
  const vibrationSupported = isVibrationSupported();
  const wakeLockSupported = isWakeLockSupported();
  // Hydrate far-below-fold heavy panels in chained frame-yielding stages after
  // the 160ms route enter animation settles so Settings opening stays smooth.
  const [mountStage, setMountStage] = useState<0 | 1 | 2 | 3>(0);
  const [tzListExpanded, setTzListExpanded] = useState(false);

  useEffect(() => {
    if (mountStage >= 3) return;
    let rafId: number | null = null;
    let timerId: number | null = null;
    const advance = () => {
      startTransition(() =>
        setMountStage((prev) => (prev < 3 ? ((prev + 1) as 0 | 1 | 2 | 3) : prev))
      );
    };
    if (mountStage === 0) {
      timerId = window.setTimeout(() => {
        rafId = window.requestAnimationFrame(advance);
      }, 180);
    } else {
      rafId = window.requestAnimationFrame(advance);
    }
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [mountStage]);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  const showStatus = (kind: 'ok' | 'error', text: string) => {
    setStatusMessage({ kind, text });
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
      statusTimerRef.current = null;
    }
    if (kind === 'ok') {
      statusTimerRef.current = window.setTimeout(() => {
        statusTimerRef.current = null;
        setStatusMessage(null);
      }, 2500);
    }
  };

  const handleRequestNotifications = async () => {
    const res = await requestNotificationPermission();
    setNotifPerm(res);
    if (res === 'granted') {
      onUpdateSettings({ notificationsEnabled: true });
      await sendDesktopNotification(
        'LifeDesk Notifications Enabled',
        'You will receive alerts for alarms, timers, and calendar reminders.',
        'lifedesk-enabled',
        { vibrate: settings.vibrationEnabled }
      );
      showStatus('ok', 'Notifications enabled.');
    } else if (res === 'denied') {
      showStatus('error', 'Notifications are blocked by your browser site settings.');
    }
  };

  const handleTestNotification = async () => {
    if (settings.vibrationEnabled) {
      triggerVibration([150, 80, 150]);
    }
    const sent = await sendDesktopNotification(
      'LifeDesk Test Alert',
      'Notifications are working while LifeDesk is open.',
      'lifedesk-test',
      { vibrate: settings.vibrationEnabled }
    );
    if (!sent) {
      showStatus('error', 'Grant notification permission first to send a system alert.');
    } else {
      showStatus('ok', 'Test notification sent.');
    }
  };



  const handleCheckUpdates = async () => {
    const result = await pwaUpdate.checkForUpdates();
    if (result === 'updated') {
      showStatus('ok', 'A new update is ready. Use the update prompt to reload safely.');
    } else if (result === 'up-to-date') {
      showStatus('ok', 'You are already running the latest cached version of LifeDesk.');
    } else if (result === 'offline') {
      showStatus('error', 'You are currently offline. Connect to the internet to check for updates.');
    } else {
      showStatus('error', 'Service worker updates are not supported in this browser mode.');
    }
  };

  const handleUploadCustomSound = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      showStatus('error', 'Custom audio file must be under 3 MB for local IndexedDB storage.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateSettings({
          customSoundName: file.name,
          customSoundDataUrl: reader.result,
          defaultAlarmSound: 'custom',
        });
        showStatus('ok', `Custom sound "${file.name}" saved locally.`);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };



  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 pb-12">
      <header className="border-b border-[var(--border-muted)] pb-4">
        <h1 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          Settings
        </h1>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          All preferences and workspace records are stored locally in IndexedDB on this device.
        </p>
      </header>

      <AnimatePresence>
        {statusMessage && (
          <motion.div
            key={`${statusMessage.kind}:${statusMessage.text}`}
            role={statusMessage.kind === 'error' ? 'alert' : 'status'}
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs font-medium ${
              statusMessage.kind === 'ok'
                ? 'border-[var(--color-success-border)] bg-[var(--color-success-soft)] text-[var(--color-success-text)]'
                : 'border-[var(--color-error-border)] bg-[var(--color-error-soft)] text-[var(--color-error-text)]'
            }`}
          >
            <span>{statusMessage.text}</span>
            {statusMessage.kind === 'error' && (
              <button
                type="button"
                onClick={() => setStatusMessage(null)}
                className="rounded p-0.5 hover:bg-black/5 dark:hover:bg-[var(--surface-hover)] cursor-pointer shrink-0"
                aria-label="Dismiss error message"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Group 1: Navigation (Side-by-Side on Desktop/Tablet, Stacked on Narrow Screens) */}
      <div className="space-y-3">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Navigation
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
          <section className="ld-frosted-surface flex flex-col rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 sm:p-5 space-y-3">
            <div className="space-y-0.5">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Sidebar Section Order
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Arrange main navigation sections shown in the sidebar. Changes apply immediately and save locally.
              </p>
            </div>

            <SidebarOrderPanel
              order={settings.sidebarOrder}
              onChange={(sidebarOrder) => onUpdateSettings({ sidebarOrder })}
            />
          </section>

          <section className="ld-frosted-surface flex flex-col rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 sm:p-5 space-y-3">
            <div className="space-y-0.5">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Bottom Navigation Bar
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Pin and order shortcuts for narrow screens. Independent from Sidebar Section Order.
              </p>
            </div>

            <BottomNavOrderPanel
              items={settings.bottomNavItems}
              onChange={(bottomNavItems) => onUpdateSettings({ bottomNavItems })}
            />
          </section>
        </div>
      </div>

      {/* Group 2: Appearance & Theme */}
      <div className="space-y-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Appearance &amp; Theme
        </p>

        {/* Appearance (Light / Dark / System) */}
        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 space-y-0.5">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Color Mode
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Currently displaying{' '}
                <strong className="font-medium text-[var(--text-primary)]">
                  {isDarkActive ? 'Dark' : 'Light'} mode
                </strong>
                {settings.theme === 'system' ? ' (following your device preference).' : '.'}
              </p>
            </div>
            <div
              role="radiogroup"
              aria-label="Color mode"
              className="ld-segmented relative inline-flex flex-wrap rounded-lg border border-[var(--border-muted)] bg-[var(--app-background)] p-1 gap-1"
            >
              {(
                [
                  { id: 'light' as ThemeMode, label: 'Light', icon: <Sun className="h-3.5 w-3.5" /> },
                  { id: 'dark' as ThemeMode, label: 'Dark', icon: <Moon className="h-3.5 w-3.5" /> },
                  { id: 'system' as ThemeMode, label: 'System', icon: <Monitor className="h-3.5 w-3.5" /> },
                ]
              ).map((opt) => {
                const active = settings.theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onUpdateSettings({ theme: opt.id })}
                    className={`relative z-10 inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'text-[var(--accent-primary-fg)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {active && (
                      <span
                        className="ld-segmented-thumb absolute inset-0 -z-10 rounded-md bg-[var(--accent-primary)] transition-opacity duration-150"
                        aria-hidden="true"
                      />
                    )}
                    {opt.icon}
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* UI Material (Default / Liquid Glass / Frosted Glass) */}
        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                UI Material
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Choose the surface finish across navigation, chrome, dialogs, and controls. Preserves your color palette and wallpaper.
              </p>
            </div>
          </div>

          <div
            role="radiogroup"
            aria-label="UI Material"
            className="grid grid-cols-1 md:grid-cols-3 gap-3"
          >
            {(
              [
                {
                  id: 'default' as UiMaterial,
                  title: 'Default',
                  subtitle: 'Solid, crisp surfaces with standard borders and classic contrast.',
                  icon: <Layers className="h-3.5 w-3.5" />,
                },
                {
                  id: 'liquid-glass' as UiMaterial,
                  title: 'Liquid Glass',
                  subtitle: 'Translucent glass chrome with specular edges, subtle refraction sheen, and readable content cards.',
                  icon: <Droplets className="h-3.5 w-3.5" />,
                },
                {
                  id: 'frosted-glass' as UiMaterial,
                  title: 'Frosted Glass',
                  subtitle: 'Soft matte diffused blur across navigation, dialogs, floating panels, and dashboard cards.',
                  icon: <Sparkles className="h-3.5 w-3.5" />,
                },
              ]
            ).map((opt) => {
              const activeMaterial: UiMaterial = settings.uiMaterial ?? 'default';
              const active = activeMaterial === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onUpdateSettings({ uiMaterial: opt.id })}
                  className={`group relative flex flex-col text-left rounded-xl border p-3 transition-all cursor-pointer ${
                    active
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/8 ring-1 ring-[var(--accent-primary)]/35'
                      : 'border-[var(--border-muted)] bg-[var(--app-background)]/75 hover:border-[var(--accent-primary)]/45 hover:bg-[var(--surface-hover)]/45'
                  }`}
                >
                  {/* Mini Visual Material Thumbnail */}
                  <div
                    aria-hidden="true"
                    className="relative mb-3 h-20 w-full overflow-hidden rounded-lg border border-[var(--border-muted)]"
                    style={{
                      backgroundColor: 'var(--app-background)',
                      backgroundImage:
                        opt.id === 'default'
                          ? undefined
                          : opt.id === 'frosted-glass'
                          ? 'radial-gradient(85% 75% at 18% 22%, var(--ld-frosted-ambient-primary) 0%, transparent 72%), radial-gradient(80% 72% at 84% 78%, var(--ld-frosted-ambient-secondary) 0%, transparent 72%)'
                          : 'radial-gradient(circle at 20% 25%, var(--ld-ambient-primary) 0%, transparent 65%), radial-gradient(circle at 82% 78%, var(--ld-ambient-secondary) 0%, transparent 65%)',
                    }}
                  >
                    {/* Mini Sidebar */}
                    <div
                      className="absolute inset-y-1.5 left-1.5 w-9 rounded-md border flex flex-col gap-1 p-1.5"
                      style={
                        opt.id === 'liquid-glass'
                          ? {
                              backgroundColor: 'var(--ld-liquid-sidebar-bg)',
                              backgroundImage:
                                'radial-gradient(120% 60% at 20% 0%, var(--ld-liquid-caustic) 0%, transparent 62%), linear-gradient(155deg, var(--ld-liquid-sheen-top) 0%, transparent 65%, var(--ld-liquid-tint-soft) 100%)',
                              borderColor: 'var(--ld-liquid-border)',
                              boxShadow:
                                'inset 0 1px 0 var(--ld-liquid-specular), inset 0 0 0 1px var(--ld-liquid-inner-rim)',
                            }
                          : opt.id === 'frosted-glass'
                          ? {
                              backgroundColor: 'var(--ld-frosted-sidebar-bg)',
                              borderColor: 'var(--ld-frosted-border)',
                              boxShadow: 'inset 0 0 0 1px var(--ld-frosted-inner-edge)',
                            }
                          : {
                              backgroundColor: 'var(--sidebar-background)',
                              borderColor: 'var(--border-muted)',
                            }
                      }
                    >
                      <span
                        className="h-1.5 w-full rounded-sm"
                        style={{ backgroundColor: 'var(--accent-primary)', opacity: 0.85 }}
                      />
                      <span
                        className="h-1.5 w-4/5 rounded-sm"
                        style={{ backgroundColor: 'var(--text-secondary)', opacity: 0.3 }}
                      />
                      <span
                        className="h-1.5 w-3/5 rounded-sm"
                        style={{ backgroundColor: 'var(--text-secondary)', opacity: 0.22 }}
                      />
                    </div>

                    {/* Mini Topbar */}
                    <div
                      className="absolute top-1.5 right-1.5 left-12 h-4 rounded-md border flex items-center justify-between px-1.5"
                      style={
                        opt.id === 'liquid-glass'
                          ? {
                              backgroundColor: 'var(--ld-liquid-topbar-bg)',
                              backgroundImage:
                                'radial-gradient(80% 130% at 15% 0%, var(--ld-liquid-caustic) 0%, transparent 65%), linear-gradient(180deg, var(--ld-liquid-sheen-top) 0%, transparent 80%)',
                              borderColor: 'var(--ld-liquid-border)',
                              boxShadow:
                                'inset 0 1px 0 var(--ld-liquid-specular), inset 0 -1px 0 var(--ld-liquid-refract-bottom)',
                            }
                          : opt.id === 'frosted-glass'
                          ? {
                              backgroundColor: 'var(--ld-frosted-topbar-bg)',
                              borderColor: 'var(--ld-frosted-border)',
                              boxShadow: 'inset 0 0 0 1px var(--ld-frosted-inner-edge)',
                            }
                          : {
                              backgroundColor: 'var(--topbar-background)',
                              borderColor: 'var(--border-muted)',
                            }
                      }
                    >
                      <span
                        className="h-1.5 w-6 rounded-sm"
                        style={{ backgroundColor: 'var(--text-primary)', opacity: 0.4 }}
                      />
                      <span
                        className="h-2 w-4 rounded-sm"
                        style={{ backgroundColor: 'var(--accent-primary)' }}
                      />
                    </div>

                    {/* Mini Content Card */}
                    <div
                      className="absolute top-7 right-1.5 bottom-1.5 left-12 rounded-md border p-1.5 flex flex-col justify-between"
                      style={
                        opt.id === 'frosted-glass'
                          ? {
                              backgroundColor: 'var(--ld-frosted-card-bg)',
                              borderColor: 'var(--ld-frosted-border)',
                              boxShadow: 'inset 0 0 0 1px var(--ld-frosted-inner-edge)',
                            }
                          : {
                              backgroundColor: 'var(--surface-card)',
                              borderColor: 'var(--border-muted)',
                            }
                      }
                    >
                      <span
                        className="h-1.5 w-10 rounded-sm"
                        style={{ backgroundColor: 'var(--text-primary)', opacity: 0.45 }}
                      />
                      <div className="flex gap-1">
                        <span
                          className="h-2 w-6 rounded-sm"
                          style={{ backgroundColor: 'var(--accent-secondary)', opacity: 0.45 }}
                        />
                        <span
                          className="h-2 w-4 rounded-sm"
                          style={{ backgroundColor: 'var(--text-secondary)', opacity: 0.2 }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                      <span className={active ? 'text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]' : 'text-[var(--text-secondary)]'}>
                        {opt.icon}
                      </span>
                      {opt.title}
                    </span>
                    {active && (
                      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] shrink-0">
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {opt.subtitle}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Custom Color Palette (Independent Light & Dark Themes) */}
        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 sm:p-5 space-y-4">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Theme Colors
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Customize Light Mode and Dark Mode colors independently across backgrounds, sidebars, cards, accents, text, borders, and alerts. Changes preview live and save locally.
            </p>
          </div>

          {mountStage >= 1 ? (
            <ThemePalettePanel
              themeMode={settings.theme}
              isDarkActive={isDarkActive}
              customPalettes={settings.customPalettes}
              themeCustomization={settings.themeCustomization}
              onUpdateTheme={(customPalettes, themeCustomization) =>
                onUpdateSettings({ customPalettes, themeCustomization })
              }
              onSwitchThemeMode={(theme) => onUpdateSettings({ theme })}
              onStatus={showStatus}
            />
          ) : (
            <div className="h-[180px] rounded-xl border border-[var(--border-muted)]/60 bg-[var(--app-background)]/40" aria-hidden="true" />
          )}
        </section>

        {/* Background Appearance */}
        {mountStage >= 2 && (
        <section className="ld-frosted-surface ld-perf-section rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 sm:p-5 space-y-4">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Background Appearance
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Choose No Background (default), a Solid Background color, or a Photo Background from your device.
            </p>
          </div>

          <WallpaperSettingsPanel
            wallpaper={settings.wallpaper}
            assets={wallpaperAssets}
            isDarkActive={isDarkActive}
            onUpdateWallpaper={(next: WallpaperSettings) => onUpdateSettings({ wallpaper: next })}
            onSaveAsset={onSaveWallpaperAsset}
            onDeleteAsset={onDeleteWallpaperAsset}
            onStatus={showStatus}
          />
        </section>
        )}
      </div>

      {mountStage >= 3 && (
      <>
      {/* Group 3: Workspace & Preferences */}
      <div className="ld-perf-section space-y-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Workspace &amp; Editor
        </p>

        {/* Date & Time */}
        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 sm:p-5 space-y-4">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Date &amp; Time
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Regional formatting, time zone, and default Calendar behavior.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-3.5 border-t border-[var(--border-muted)]/70 pt-4">
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5">
                Time Format
              </label>
              <select
                value={settings.timeFormat}
                onChange={(e) =>
                  onUpdateSettings({ timeFormat: e.target.value as '12h' | '24h' })
                }
                className="h-9 w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
              >
                <option value="12h">12-hour (e.g., 2:30 PM)</option>
                <option value="24h">24-hour (e.g., 14:30)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5">
                Date Format
              </label>
              <select
                value={settings.dateFormat}
                onChange={(e) =>
                  onUpdateSettings({ dateFormat: e.target.value as DateFormatOption })
                }
                className="h-9 w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
              >
                <option value="MMM D, YYYY">Dec 26, 2026 (MMM D, YYYY)</option>
                <option value="DD/MM/YYYY">26/12/2026 (DD/MM/YYYY)</option>
                <option value="MM/DD/YYYY">12/26/2026 (MM/DD/YYYY)</option>
                <option value="YYYY-MM-DD">2026-12-26 (YYYY-MM-DD)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5">
                First Day of Week
              </label>
              <select
                value={String(settings.firstDayOfWeek)}
                onChange={(e) =>
                  onUpdateSettings({ firstDayOfWeek: Number(e.target.value) as 0 | 1 })
                }
                className="h-9 w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
              >
                <option value="0">Sunday</option>
                <option value="1">Monday</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5">
                Active Time Zone
              </label>
              <select
                value={settings.timezone}
                onFocus={() => setTzListExpanded(true)}
                onMouseDown={() => setTzListExpanded(true)}
                onKeyDown={() => setTzListExpanded(true)}
                onChange={(e) => onUpdateSettings({ timezone: e.target.value })}
                className="h-9 w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
              >
                {tzListExpanded ? (
                  SUPPORTED_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))
                ) : (
                  <option value={settings.timezone}>{settings.timezone}</option>
                )}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5">
                Default Calendar View
              </label>
              <select
                value={settings.calendarDefaultView}
                onChange={(e) =>
                  onUpdateSettings({ calendarDefaultView: e.target.value as CalendarViewMode })
                }
                className="h-9 w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
              >
                <option value="day">Day view</option>
                <option value="week">Week view</option>
                <option value="month">Month view</option>
              </select>
            </div>
          </div>

          {/* Calendar National Events Setting (Default OFF) */}
          <div className="border-t border-[var(--border-muted)]/70 pt-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  Show National Events in Calendar
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Off by default. Displays verified national events separately from your personal events.
                </p>
              </div>
              <AnimatedSwitch
                checked={Boolean(settings.showNationalEvents)}
                onChange={(checked) => onUpdateSettings({ showNationalEvents: checked })}
                ariaLabel="Show National Events in Calendar"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
              <span className="min-w-0">
                {nationalDataset && nationalDataset.events.length > 0
                  ? `Loaded verified dataset: ${nationalDataset.countryName} (${nationalDataset.events.length} events)`
                  : VERIFIED_NATIONAL_DATASETS.length > 0
                  ? `Verified dataset ready (${VERIFIED_NATIONAL_DATASETS.length} active)`
                  : 'No verified national holiday dataset is bundled. Import an official .ics or .json holiday file to display verified dates.'}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <label className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--input-border)] bg-[var(--surface-elevated)] px-2.5 text-[11px] font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer">
                  <Upload className="h-3 w-3" />
                  Load Verified File
                  <input
                    type="file"
                    accept=".ics,.json,text/calendar,application/json"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result !== 'string') return;
                        const parsed = parseVerifiedNationalDatasetFile(
                          file.name,
                          reader.result,
                          settings.timezone
                        );
                        if (!parsed) {
                          showStatus(
                            'error',
                            'Could not load valid verified events from that file.'
                          );
                          return;
                        }
                        saveStoredNationalDataset(parsed);
                        setNationalDataset(parsed);
                        showStatus(
                          'ok',
                          `Loaded ${parsed.events.length} verified national events from ${file.name}.`
                        );
                      };
                      reader.readAsText(file);
                      e.target.value = '';
                    }}
                  />
                </label>
                {nationalDataset && (
                  <button
                    type="button"
                    onClick={() => {
                      clearStoredNationalDataset();
                      setNationalDataset(null);
                      showStatus('ok', 'Cleared stored national event dataset.');
                    }}
                    className="h-8 rounded-md px-2 text-[11px] font-medium text-[var(--color-error-text)] hover:bg-[var(--color-error-soft)] cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Notes Editor */}
        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-start gap-2.5 min-w-0">
              <FileText className="mt-0.5 h-4 w-4 text-[var(--text-secondary)] shrink-0" />
              <div className="min-w-0">
                <label
                  htmlFor="settings-autocorrect-switch"
                  className="block text-sm font-semibold text-[var(--text-primary)] cursor-pointer"
                >
                  Notes Editor · Autocorrect &amp; Spellcheck
                </label>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Uses your browser or OS autocorrect without altering cursor position or undo/redo.
                </p>
              </div>
            </div>
            <AnimatedSwitch
              id="settings-autocorrect-switch"
              checked={settings.notesAutoCorrectEnabled !== false}
              onChange={(checked) =>
                onUpdateSettings({ notesAutoCorrectEnabled: checked })
              }
              ariaLabel="Enable Autocorrect and Spellcheck"
            />
          </div>
        </section>
      </div>

      {/* Group 4: Notifications & Sound */}
      <div className="ld-perf-section space-y-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Notifications &amp; Audio
        </p>

        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 sm:p-5 divide-y divide-[var(--border-muted)]/70">
          {/* Header & Permission Row */}
          <div className="pb-4 space-y-3">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-[var(--text-secondary)] shrink-0" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Notifications &amp; Alarm Sound
              </h2>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  Browser notification permission:{' '}
                  <span className="capitalize font-semibold">{notifPerm}</span>
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Used for alarms, completed timers, and calendar event reminders.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={handleRequestNotifications}
                    className="h-9 rounded-lg bg-[var(--accent-primary)] px-3.5 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
                  >
                    Enable Notifications
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleTestNotification}
                  className="h-9 rounded-lg border border-[var(--input-border)] px-3.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  Send Test
                </button>
              </div>
            </div>
          </div>

          {/* Sound Alerts & Volume */}
          <div className="py-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  Enable Sound Alerts
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Offline Web Audio beeps for pre-start countdowns, start signals, alarms, and timers.
                </p>
              </div>
              <AnimatedSwitch
                checked={settings.soundEnabled}
                onChange={(checked) => {
                  unlockAudio();
                  onUpdateSettings({ soundEnabled: checked });
                }}
                ariaLabel="Enable Sound Alerts"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="settings-volume-slider"
                    className="text-[11px] font-medium text-[var(--text-strong)]"
                  >
                    Master Volume
                  </label>
                  <span className="font-mono tabular-nums text-[11px] text-[var(--text-secondary)]">
                    {Math.round(settings.soundVolume * 100)}%
                  </span>
                </div>
                <input
                  id="settings-volume-slider"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(settings.soundVolume * 100)}
                  onChange={(e) =>
                    onUpdateSettings({ soundVolume: Number(e.target.value) / 100 })
                  }
                  className="w-full accent-[var(--accent-primary)] cursor-pointer"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5">
                  Preview Cue Sounds
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudio();
                      playCountdownBeep({ force: true, volume: settings.soundVolume });
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--input-border)] px-3 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Countdown Beep
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudio();
                      playStartBeep({ force: true, volume: settings.soundVolume });
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--input-border)] px-3 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Start Beep
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Default Sound & Custom Upload */}
          <div className="py-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5">
                Default Alarm &amp; Timer Sound
              </label>
              <div className="flex gap-2">
                <select
                  value={settings.defaultAlarmSound}
                  onChange={(e) =>
                    onUpdateSettings({ defaultAlarmSound: e.target.value as AlarmSoundId })
                  }
                  className="h-9 w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
                >
                  {BUILTIN_SOUNDS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} — {s.description}
                    </option>
                  ))}
                  {settings.customSoundDataUrl && (
                    <option value="custom">Custom ({settings.customSoundName})</option>
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    playSoundOnce(settings.defaultAlarmSound, settings.customSoundDataUrl, {
                      force: true,
                      volume: settings.soundVolume,
                    });
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--input-border)] text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer shrink-0"
                  title="Preview sound"
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5">
                Custom Audio File (max 3 MB)
              </label>
              <div className="flex items-center gap-2">
                <label className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-3 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  {settings.customSoundName ? 'Replace Audio' : 'Upload MP3/WAV'}
                  <input
                    type="file"
                    accept="audio/*"
                    onChange={handleUploadCustomSound}
                    className="sr-only"
                  />
                </label>
                {settings.customSoundDataUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        customSoundName: null,
                        customSoundDataUrl: null,
                        defaultAlarmSound: 'chime',
                      })
                    }
                    className="text-xs text-[var(--color-error-text)] hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Pre-Start Countdown Defaults */}
          <div className="py-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5">
                Stopwatch Pre-Start Default
              </label>
              <div className="flex items-center gap-2.5">
                <AnimatedSwitch
                  id="settings-sw-prestart-switch"
                  size="sm"
                  checked={settings.stopwatchPreStartEnabled}
                  onChange={(checked) =>
                    onUpdateSettings({ stopwatchPreStartEnabled: checked })
                  }
                  ariaLabel="Enable Stopwatch pre-start countdown by default"
                />
                <input
                  type="number"
                  inputMode="numeric"
                  step={1}
                  min={1}
                  max={300}
                  value={swSecondsDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSwSecondsDraft(val);
                    const n = Math.round(Number(val));
                    if (val !== '' && Number.isFinite(n) && n >= 1 && n <= 300) {
                      onUpdateSettings({ stopwatchPreStartSeconds: n });
                    }
                  }}
                  onBlur={() => {
                    const n = Math.round(Number(swSecondsDraft));
                    const clamped = Number.isFinite(n) ? Math.max(1, Math.min(300, n)) : 10;
                    setSwSecondsDraft(String(clamped));
                    onUpdateSettings({ stopwatchPreStartSeconds: clamped });
                  }}
                  className="h-9 w-24 rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 font-mono tabular-nums text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
                />
                <span className="text-xs text-[var(--text-secondary)]">seconds</span>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5">
                Timer Pre-Start Default
              </label>
              <div className="flex items-center gap-2.5">
                <AnimatedSwitch
                  id="settings-tm-prestart-switch"
                  size="sm"
                  checked={settings.timerPreStartEnabled}
                  onChange={(checked) =>
                    onUpdateSettings({ timerPreStartEnabled: checked })
                  }
                  ariaLabel="Enable Timer pre-start countdown by default"
                />
                <input
                  type="number"
                  inputMode="numeric"
                  step={1}
                  min={1}
                  max={300}
                  value={tmSecondsDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTmSecondsDraft(val);
                    const n = Math.round(Number(val));
                    if (val !== '' && Number.isFinite(n) && n >= 1 && n <= 300) {
                      onUpdateSettings({ timerPreStartSeconds: n });
                    }
                  }}
                  onBlur={() => {
                    const n = Math.round(Number(tmSecondsDraft));
                    const clamped = Number.isFinite(n) ? Math.max(1, Math.min(300, n)) : 10;
                    setTmSecondsDraft(String(clamped));
                    onUpdateSettings({ timerPreStartSeconds: clamped });
                  }}
                  className="h-9 w-24 rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 font-mono tabular-nums text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
                />
                <span className="text-xs text-[var(--text-secondary)]">seconds</span>
              </div>
            </div>
          </div>

          {/* Device Alert Controls */}
          <div className="py-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                  <Vibrate className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  Vibration Alerts (Android)
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {vibrationSupported
                    ? 'Vibrate supported devices when alarms, timers, or event reminders trigger.'
                    : 'Vibration API is not exposed by this browser/device.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {vibrationSupported && (
                  <button
                    type="button"
                    onClick={() => triggerVibration([150, 80, 150])}
                    className="h-8 rounded-md border border-[var(--input-border)] px-2.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
                  >
                    Test
                  </button>
                )}
                <AnimatedSwitch
                  checked={settings.vibrationEnabled}
                  onChange={(checked) => onUpdateSettings({ vibrationEnabled: checked })}
                  ariaLabel="Vibration Alerts (Android)"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  Keep Screen Awake During Timers
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {wakeLockSupported
                    ? 'Prevents your phone or tablet screen from sleeping while a stopwatch or timer is active.'
                    : 'Screen Wake Lock is not supported in this browser.'}
                </p>
              </div>
              <AnimatedSwitch
                checked={settings.keepScreenAwake}
                onChange={(checked) => onUpdateSettings({ keepScreenAwake: checked })}
                ariaLabel="Keep Screen Awake During Timers"
              />
            </div>
          </div>

          {/* Quiet Background Limitation Note */}
          <div className="pt-3.5 text-[11px] leading-relaxed text-[var(--text-secondary)] space-y-1">
            <p>
              <strong className="font-medium text-[var(--text-primary)]">Background limitation:</strong> Web apps and installed PWAs fire exact alarms, timers, and reminders while LifeDesk is open (including background tabs when permitted), but browsers do not guarantee wake-from-closed alarms if fully force-stopped.
            </p>
            <p>
              <strong className="font-medium text-[var(--text-primary)]">Native Android option:</strong> For wake-from-closed alarms using AlarmManager/WorkManager, wrap this build in Capacitor with a native local-notifications plugin.
            </p>
          </div>
        </section>
      </div>

      {/* Group 5: Sync & Backup */}
      <div className="ld-perf-section space-y-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Sync &amp; Backup
        </p>

        {/* Synchronization -> Nearby Sync */}
        <div id="nearby-sync-section">
          <NearbySyncPanel
            identity={deviceIdentity}
            settings={settings}
            pairedDevices={pairedDevices}
            nearbyQueue={nearbyQueue}
            nearbyHistory={nearbyHistory}
            conflicts={conflicts}
            nearbySyncing={nearbySyncing}
            nearbyPaused={nearbyPaused}
            progress={nearbyProgress}
            lastReport={nearbyLastReport}
            onUpdateSettings={onUpdateSettings}
            onUpdateDeviceIdentity={onUpdateDeviceIdentity}
            onPairDevice={onPairDevice}
            onUnpairDevice={onUnpairDevice}
            onSyncAllDevices={onSyncAllDevices}
            onSyncThisDevice={onSyncThisDevice}
            onTogglePause={onToggleNearbyPause}
            onRetryFailedDevices={onRetryFailedDevices}
            onOpenConflicts={onOpenConflicts}
            onManualDeltaImported={onManualDeltaImported}
            onStatus={showStatus}
          />
        </div>

        {/* External Sync & Integrations (Google Calendar, ICS) */}
        <IntegrationsPanel
          settings={settings}
          events={events}
          online={online}
          syncing={syncing}
          googleUserEmail={googleUserEmail}
          googleConnected={googleConnected}
          pendingChanges={pendingChanges}
          conflicts={conflicts}
          onUpdateSettings={onUpdateSettings}
          onGoogleSignIn={onGoogleSignIn}
          onGoogleSignOut={onGoogleSignOut}
          onSyncNow={onSyncNow}
          onOpenConflicts={onOpenConflicts}
          onSaveEvent={onSaveEvent}
          onImportEvents={onImportEvents}
          onStatus={showStatus}
        />

        {/* Local Backup, ZIP Archives & Recovery */}
        <BackupPanel
          settings={settings}
          notes={notes}
          events={events}
          onUpdateSettings={onUpdateSettings}
          onRestoreSelective={onRestoreSelective}
          onStatus={showStatus}
        />
      </div>

      {/* Group 6: App & Data */}
      <div className="ld-perf-section space-y-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          App &amp; Data
        </p>

        {/* Install on Windows, Android & Offline Updates */}
        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <MonitorDown className="h-4 w-4 text-[var(--text-secondary)] shrink-0" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Install App, Offline Access &amp; Updates
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={pwaUpdate.checking}
                onClick={() => void handleCheckUpdates()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--input-border)] px-3 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${pwaUpdate.checking ? 'animate-spin' : ''}`} />
                {pwaUpdate.checking ? 'Checking…' : 'Check for Updates'}
              </button>
              <PWAInstallButton />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 border-t border-[var(--border-muted)]/70 pt-4 text-xs text-[var(--text-secondary)]">
            <div className="space-y-1.5">
              <h3 className="font-medium text-[var(--text-primary)]">
                Windows (Edge / Chrome)
              </h3>
              <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed">
                <li>Open LifeDesk in Edge or Chrome.</li>
                <li>Click <strong>Install App</strong> or the address bar install icon.</li>
                <li>Pin LifeDesk to your Taskbar or Start Menu.</li>
              </ol>
            </div>
            <div className="space-y-1.5">
              <h3 className="font-medium text-[var(--text-primary)]">
                Android Phone &amp; Tablet
              </h3>
              <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed">
                <li>Open LifeDesk in Chrome or Edge on Android.</li>
                <li>Tap menu (⋮) → <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                <li>Launch standalone in portrait or landscape.</li>
              </ol>
            </div>
            <div className="space-y-1.5">
              <h3 className="font-medium text-[var(--text-primary)]">
                Offline &amp; Safe Updates
              </h3>
              <p className="text-[11px] leading-relaxed">
                Updates prompt safely so running timers or stopwatches are never interrupted, and local IndexedDB data is preserved.
              </p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Service worker:{' '}
                <strong className="font-medium text-[var(--text-primary)]">
                  {pwaUpdate.swError
                    ? 'Error'
                    : pwaUpdate.swRegistered
                    ? 'Active'
                    : 'Initializing'}
                </strong>
                {pwaUpdate.lastCheckedAt &&
                  ` · Checked ${new Date(pwaUpdate.lastCheckedAt).toLocaleTimeString()}`}
              </p>
              <p className="text-[11px]">
                Optional external APIs (Google Calendar OAuth) are never required offline.
              </p>
            </div>
          </div>
        </section>

        {/* Danger Zone */}
        <section className="ld-frosted-surface rounded-xl border border-[var(--color-error-border)]/80 bg-[var(--surface-card)] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-[var(--color-error-text)]">
                Clear All Local Data
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Permanently deletes all notes, events, alarms, timers, and settings from this browser.
                A safety snapshot is saved automatically first.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--color-error-border)] px-3.5 text-xs font-medium text-[var(--color-error-text)] hover:bg-[var(--color-error-soft)] cursor-pointer shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Data
            </button>
          </div>
        </section>
      </div>

      <footer
        aria-label="Application version"
        className="pt-2 text-center text-[11px] font-medium tracking-wide text-[var(--text-secondary)]/75 select-none"
      >
        v1.1
      </footer>
      </>
      )}

      <ConfirmDialog
        open={confirmClearAll}
        title="Clear all LifeDesk data?"
        description="This permanently removes all notes, folders, calendar events, alarms, timers, and settings from IndexedDB. Export a JSON backup first if you want to keep a copy."
        confirmLabel="Clear Everything"
        danger
        requireText="DELETE"
        onCancel={() => setConfirmClearAll(false)}
        onConfirm={() => {
          setConfirmClearAll(false);
          void onClearAllData().then(() => showStatus('ok', 'All local data cleared.'));
        }}
      />
    </div>
  );
});
