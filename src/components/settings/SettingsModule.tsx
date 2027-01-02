import React, { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { MICRO_TRANSITION } from '../../lib/motion';
import { SPRING_MORPH, SPRING_TACTILE } from '../../motion/springs';
import {
  Bell,
  Check,
  Clock,
  Droplets,
  FileText,
  Layers,
  Monitor,
  Moon,
  Play,
  Smartphone,
  Sparkles,
  Square,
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
  DEFAULT_ALARM_SOUND_ID,
  normalizeAlarmSoundId,
  playCountdownBeep,
  playStartBeep,
  unlockAudio,
} from '../../lib/audio';
import { useSoundPreview } from '../../hooks/useSoundPreview';
import {
  NotificationPermissionState,
  getNotificationPermission,
  isVibrationSupported,
  requestNotificationPermission,
  sendDesktopNotification,
  triggerVibration,
} from '../../lib/notifications';
import { isWakeLockSupported } from '../../lib/wakeLock';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { AnimatedSwitch } from '../common/AnimatedSwitch';
import { BackupPanel } from '../backup/BackupPanel';
import { IntegrationsPanel } from '../integrations/IntegrationsPanel';
import { NearbySyncPanel } from '../sync/NearbySyncPanel';
import { WallpaperSettingsPanel } from './WallpaperSettingsPanel';
import { SidebarOrderPanel } from './SidebarOrderPanel';
import { BottomNavOrderPanel } from './BottomNavOrderPanel';
import { ThemePalettePanel } from './ThemePalettePanel';
import { SettingsNavItem, SettingsSectionNav } from './SettingsSectionNav';

const SETTINGS_NAV_ITEMS: readonly SettingsNavItem[] = [
  { id: 'navigation', label: 'Navigation', domId: 'settings-navigation' },
  { id: 'appearance', label: 'Appearance', domId: 'settings-appearance' },
  { id: 'theme-colors', label: 'Theme Colors', domId: 'settings-theme-colors' },
  { id: 'workspace', label: 'Workspace', domId: 'settings-workspace' },
  { id: 'audio', label: 'Audio', domId: 'settings-audio' },
  { id: 'sync-backup', label: 'Sync & Backup', domId: 'settings-sync-backup' },
] as const;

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

  const prefersReduced = useReducedMotion();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const statusTimerRef = useRef<number | null>(null);
  const programmaticTimerRef = useRef<number | null>(null);
  const programmaticTargetRef = useRef<string | null>(null);
  const pendingJumpRafRef = useRef<number | null>(null);
  const vibrationSupported = isVibrationSupported();
  const wakeLockSupported = isWakeLockSupported();
  // Hydrate far-below-fold heavy panels in chained frame-yielding stages after
  // the 160ms route enter animation settles so Settings opening stays smooth.
  const [mountStage, setMountStage] = useState<0 | 1 | 2 | 3>(0);
  const [tzListExpanded, setTzListExpanded] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState<string>('navigation');
  const [isRailStuck, setIsRailStuck] = useState(false);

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
    const rootEl = rootRef.current;
    if (!rootEl) return;
    const scrollContainer = rootEl.closest('.ld-scroll-region') as HTMLElement | null;
    const target: HTMLElement | Window = scrollContainer ?? window;

    let rafId: number | null = null;

    const releaseProgrammaticLock = () => {
      programmaticTargetRef.current = null;
      if (programmaticTimerRef.current !== null) {
        window.clearTimeout(programmaticTimerRef.current);
        programmaticTimerRef.current = null;
      }
    };

    const computeActive = () => {
      rafId = null;
      const scrollTop = scrollContainer ? scrollContainer.scrollTop : window.scrollY;
      setIsRailStuck(scrollTop > 48);

      if (programmaticTargetRef.current) {
        return;
      }

      if (scrollTop <= 16) {
        setActiveSectionId((prev) => (prev === 'navigation' ? prev : 'navigation'));
        return;
      }

      const containerTop = scrollContainer ? scrollContainer.getBoundingClientRect().top : 0;
      const viewportHeight = scrollContainer
        ? scrollContainer.clientHeight
        : window.innerHeight;
      const scrollHeight = scrollContainer
        ? scrollContainer.scrollHeight
        : document.documentElement.scrollHeight;

      if (scrollTop + viewportHeight >= scrollHeight - 28) {
        // Pick the last mounted nav section (never Danger Zone).
        for (let i = SETTINGS_NAV_ITEMS.length - 1; i >= 0; i -= 1) {
          if (document.getElementById(SETTINGS_NAV_ITEMS[i].domId)) {
            const lastId = SETTINGS_NAV_ITEMS[i].id;
            setActiveSectionId((prev) => (prev === lastId ? prev : lastId));
            return;
          }
        }
      }

      const activationOffset = 128;
      let currentId = SETTINGS_NAV_ITEMS[0].id;
      for (const item of SETTINGS_NAV_ITEMS) {
        const el = document.getElementById(item.domId);
        if (!el) continue;
        const relativeTop = el.getBoundingClientRect().top - containerTop;
        if (relativeTop <= activationOffset) {
          currentId = item.id;
        } else {
          break;
        }
      }
      setActiveSectionId((prev) => (prev === currentId ? prev : currentId));
    };

    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(computeActive);
      }
    };

    const onUserInteract = () => {
      if (programmaticTargetRef.current) {
        releaseProgrammaticLock();
      }
    };

    target.addEventListener('scroll', onScroll, { passive: true });
    target.addEventListener('wheel', onUserInteract, { passive: true });
    target.addEventListener('touchstart', onUserInteract, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    onScroll();

    return () => {
      target.removeEventListener('scroll', onScroll);
      target.removeEventListener('wheel', onUserInteract);
      target.removeEventListener('touchstart', onUserInteract);
      window.removeEventListener('resize', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [mountStage]);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
      }
      if (programmaticTimerRef.current !== null) {
        window.clearTimeout(programmaticTimerRef.current);
      }
      if (pendingJumpRafRef.current !== null) {
        window.cancelAnimationFrame(pendingJumpRafRef.current);
      }
    };
  }, []);

  const handleJumpToSection = useCallback(
    (sectionId: string) => {
      const targetItem = SETTINGS_NAV_ITEMS.find((item) => item.id === sectionId);
      if (!targetItem) return;

      if (pendingJumpRafRef.current !== null) {
        window.cancelAnimationFrame(pendingJumpRafRef.current);
        pendingJumpRafRef.current = null;
      }
      if (programmaticTimerRef.current !== null) {
        window.clearTimeout(programmaticTimerRef.current);
        programmaticTimerRef.current = null;
      }

      setActiveSectionId(sectionId);
      programmaticTargetRef.current = sectionId;
      programmaticTimerRef.current = window.setTimeout(() => {
        programmaticTargetRef.current = null;
        programmaticTimerRef.current = null;
      }, prefersReduced ? 80 : 650);

      const scrollNow = () => {
        const el = document.getElementById(targetItem.domId);
        if (el) {
          el.scrollIntoView({
            behavior: prefersReduced ? 'auto' : 'smooth',
            block: 'start',
          });
        }
      };

      if (mountStage < 3) {
        setMountStage(3);
        pendingJumpRafRef.current = window.requestAnimationFrame(() => {
          pendingJumpRafRef.current = window.requestAnimationFrame(() => {
            pendingJumpRafRef.current = null;
            scrollNow();
          });
        });
      } else {
        scrollNow();
      }
    },
    [mountStage, prefersReduced]
  );

  const defaultSoundPreview = useSoundPreview({
    soundId: normalizeAlarmSoundId(
      settings.defaultAlarmSound,
      Boolean(settings.customSoundDataUrl)
    ),
    customSoundDataUrl: settings.customSoundDataUrl,
    volume: settings.soundVolume,
  });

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
    <div ref={rootRef} className="mx-auto w-full max-w-5xl space-y-6 pb-12">
      <header className="space-y-1">
        <h1 className="font-display text-[22px] sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Settings
        </h1>
        <p className="text-xs text-[var(--text-secondary)]">
          All preferences and workspace records are stored locally in IndexedDB on this device.
        </p>
      </header>

      <SettingsSectionNav
        items={SETTINGS_NAV_ITEMS}
        activeId={activeSectionId}
        isStuck={isRailStuck}
        onSelect={handleJumpToSection}
      />

      <AnimatePresence>
        {statusMessage && (
          <motion.div
            key={`${statusMessage.kind}:${statusMessage.text}`}
            role={statusMessage.kind === 'error' ? 'alert' : 'status'}
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={prefersReduced ? { duration: 0 } : MICRO_TRANSITION}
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
                className="rounded p-0.5 hover:bg-[var(--surface-hover)] cursor-pointer shrink-0"
                aria-label="Dismiss error message"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Section 1: Navigation */}
      <section
        id="settings-navigation"
        aria-labelledby="settings-heading-navigation"
        className="scroll-mt-[4.75rem] sm:scroll-mt-[5.25rem] space-y-3"
      >
        <div className="flex items-baseline justify-between gap-2 border-b border-[var(--border-muted)]/70 pb-2">
          <h2
            id="settings-heading-navigation"
            className="text-sm font-semibold tracking-tight text-[var(--text-primary)]"
          >
            Navigation
          </h2>
          <p className="hidden sm:block text-[11px] text-[var(--text-secondary)]">
            Sidebar &amp; bottom bar layout
          </p>
        </div>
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
      </section>

      {/* Section 2: Appearance */}
      <section
        id="settings-appearance"
        aria-labelledby="settings-heading-appearance"
        className="scroll-mt-[4.75rem] sm:scroll-mt-[5.25rem] space-y-3.5"
      >
        <div className="flex items-baseline justify-between gap-2 border-b border-[var(--border-muted)]/70 pb-2">
          <h2
            id="settings-heading-appearance"
            className="text-sm font-semibold tracking-tight text-[var(--text-primary)]"
          >
            Appearance
          </h2>
          <p className="hidden sm:block text-[11px] text-[var(--text-secondary)]">
            Color mode, UI material &amp; background
          </p>
        </div>

        {/* Appearance (Light / Dark / System) */}
        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Color Mode
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Displaying{' '}
                <strong className="font-medium text-[var(--text-primary)]">
                  {isDarkActive ? 'Dark' : 'Light'} mode
                </strong>
                {settings.theme === 'system' ? ' (following your device preference).' : '.'}
              </p>
            </div>
            <LayoutGroup id="settings-theme-mode">
              <div
                role="radiogroup"
                aria-label="Color mode"
                className="ld-segmented relative inline-flex rounded-lg border border-[var(--border-muted)] bg-[var(--app-background)] p-1 gap-0.5"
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
                    <motion.button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                      transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                      onClick={() => onUpdateSettings({ theme: opt.id })}
                      className={`relative z-10 inline-flex h-7.5 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer ${
                        active
                          ? 'text-[var(--accent-primary-fg)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]/70 hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="settings-theme-thumb"
                          transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                          className="ld-segmented-thumb absolute inset-0 -z-10 rounded-md bg-[var(--accent-primary)]"
                          aria-hidden="true"
                        />
                      )}
                      {opt.icon}
                      {opt.label}
                    </motion.button>
                  );
                })}
              </div>
            </LayoutGroup>
          </div>
        </section>

        {/* UI Material (Default / Liquid Glass / Frosted Glass) */}
        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              UI Material
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Preserves your color palette and background
            </p>
          </div>

          <LayoutGroup id="settings-material-cards">
            <div
              role="radiogroup"
              aria-label="UI Material"
              className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
            >
              {(
                [
                  {
                    id: 'default' as UiMaterial,
                    title: 'Default',
                    subtitle: 'Solid, crisp surfaces with classic contrast.',
                    detail: 'Opaque surfaces and crisp borders for maximum visual clarity.',
                    icon: <Layers className="h-3.5 w-3.5" />,
                  },
                  {
                    id: 'liquid-glass' as UiMaterial,
                    title: 'Liquid Glass',
                    subtitle: 'Glossy translucent glass and dimensional numerals.',
                    detail: 'Specular edge highlights and theme-tinted translucent depth.',
                    icon: <Droplets className="h-3.5 w-3.5" />,
                  },
                  {
                    id: 'frosted-glass' as UiMaterial,
                    title: 'Frosted Glass',
                    subtitle: 'Soft matte diffused blur with restrained depth.',
                    detail: 'Diffused matte translucency with subtle inner edge definition.',
                    icon: <Sparkles className="h-3.5 w-3.5" />,
                  },
                ]
              ).map((opt) => {
                const activeMaterial: UiMaterial = settings.uiMaterial ?? 'default';
                const active = activeMaterial === opt.id;
                return (
                  <motion.button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    whileHover={prefersReduced ? undefined : { y: -1 }}
                    whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                    transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                    onClick={() => onUpdateSettings({ uiMaterial: opt.id })}
                    className={`group relative flex flex-col text-left rounded-xl border p-2.5 transition-[border-color,background-color] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer ${
                      active
                        ? 'border-[var(--accent-primary)]'
                        : 'border-[var(--border-muted)] bg-[var(--app-background)]/70 hover:border-[var(--accent-primary)]/45 hover:bg-[var(--surface-hover)]/45'
                    }`}
                  >
                    {active && (
                      <>
                        <motion.span
                          layoutId="settings-material-active-bg"
                          transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 rounded-xl bg-[var(--accent-primary)]/8"
                        />
                        <motion.span
                          layoutId="settings-material-active-ring"
                          transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                          aria-hidden="true"
                          className="pointer-events-none absolute -inset-px rounded-xl ring-1.5 ring-[var(--accent-primary)]/75"
                        />
                      </>
                    )}
                    {/* Compact Material Preview Thumbnail */}
                    <div
                      aria-hidden="true"
                      className="relative mb-2.5 h-14 w-full overflow-hidden rounded-lg border border-[var(--border-muted)]"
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
                        className="absolute inset-y-1.5 left-1.5 w-7 rounded-[5px] border flex flex-col gap-1 p-1"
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
                          className="h-1 w-full rounded-sm"
                          style={{ backgroundColor: 'var(--accent-primary)', opacity: 0.85 }}
                        />
                        <span
                          className="h-1 w-4/5 rounded-sm"
                          style={{ backgroundColor: 'var(--text-secondary)', opacity: 0.3 }}
                        />
                      </div>

                      {/* Mini Topbar */}
                      <div
                        className="absolute top-1.5 right-1.5 left-10 h-3.5 rounded-[5px] border flex items-center justify-between px-1.5"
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
                          className="h-1 w-5 rounded-sm"
                          style={{ backgroundColor: 'var(--text-primary)', opacity: 0.42 }}
                        />
                        <span
                          className="h-1.5 w-3 rounded-sm"
                          style={{ backgroundColor: 'var(--accent-primary)' }}
                        />
                      </div>

                      {/* Mini Content Card */}
                      <div
                        className="absolute top-6 right-1.5 bottom-1.5 left-10 rounded-[5px] border px-1.5 flex items-center justify-between"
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
                          className="h-1.5 w-7 rounded-sm"
                          style={{ backgroundColor: 'var(--text-primary)', opacity: 0.4 }}
                        />
                        {opt.id === 'liquid-glass' ? (
                          <span
                            className="font-mono text-[9px] font-bold tracking-tight"
                            style={{
                              color: 'var(--accent-primary)',
                              textShadow: '0 1px 6px color-mix(in srgb, var(--accent-primary) 45%, transparent)',
                            }}
                          >
                            12:45
                          </span>
                        ) : (
                          <span
                            className="h-1.5 w-4 rounded-sm"
                            style={{ backgroundColor: 'var(--accent-secondary)', opacity: 0.45 }}
                          />
                        )}
                      </div>
                    </div>

                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                        <span className={active ? 'text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]' : 'text-[var(--text-secondary)]'}>
                          {opt.icon}
                        </span>
                        {opt.title}
                      </span>
                      <span
                        className={`inline-flex h-4 w-4 items-center justify-center rounded-full shrink-0 transition-colors [transition-duration:var(--duration-fast)] ${
                          active
                            ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                            : 'border border-[var(--border-muted)] opacity-45'
                        }`}
                        aria-hidden="true"
                      >
                        <AnimatePresence initial={false}>
                          {active && (
                            <motion.span
                              key="check"
                              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.5 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.5 }}
                              transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                              className="inline-flex"
                            >
                              <Check className="h-2.5 w-2.5 stroke-[3]" />
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </span>
                    </div>
                    <p className="relative z-10 mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                      {opt.subtitle}
                    </p>
                  </motion.button>
                );
              })}
            </div>
          </LayoutGroup>

          <AnimatePresence mode="wait" initial={false}>
            {(() => {
              const activeMat: UiMaterial = settings.uiMaterial ?? 'default';
              const activeDesc =
                activeMat === 'liquid-glass'
                  ? 'Liquid Glass active — specular rim highlights and theme-bound translucency are live across cards and bars.'
                  : activeMat === 'frosted-glass'
                  ? 'Frosted Glass active — diffused matte glass panels with subtle inner edge contrast are live.'
                  : 'Default material active — solid, high-contrast surfaces with classic borders.';
              return (
                <motion.p
                  key={activeMat}
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={
                    prefersReduced
                      ? { opacity: 0, transition: { duration: 0 } }
                      : { opacity: 0, y: -4, transition: { duration: 0.12, ease: 'easeOut' } }
                  }
                  transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                  className="text-[11px] text-[var(--text-secondary)] border-t border-[var(--border-muted)]/60 pt-2.5"
                >
                  {activeDesc}
                </motion.p>
              );
            })()}
          </AnimatePresence>
        </section>

        {/* Background Appearance (compact inline row) */}
        {mountStage >= 2 && (
        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3.5 sm:p-4">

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
      </section>

      {/* Section 3: Theme Colors (ThemePalettePanel studio kept strictly untouched) */}
      <section
        id="settings-theme-colors"
        aria-labelledby="settings-heading-theme-colors"
        className="scroll-mt-[4.75rem] sm:scroll-mt-[5.25rem] space-y-3.5"
      >
        <div className="flex items-baseline justify-between gap-2 border-b border-[var(--border-muted)]/70 pb-2">
          <h2
            id="settings-heading-theme-colors"
            className="text-sm font-semibold tracking-tight text-[var(--text-primary)]"
          >
            Theme Colors
          </h2>
          <p className="hidden sm:block text-[11px] text-[var(--text-secondary)]">
            Independent Light &amp; Dark palettes
          </p>
        </div>

        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 sm:p-5 space-y-4">
          <p className="text-xs text-[var(--text-secondary)]">
            Customize Light Mode and Dark Mode colors independently across backgrounds, sidebars, cards, accents, text, borders, and alerts. Changes preview live and save locally.
          </p>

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
      </section>

      {mountStage >= 3 && (
      <>
      {/* Section 4: Workspace (Phase 3) */}
      <section
        id="settings-workspace"
        aria-labelledby="settings-heading-workspace"
        className="scroll-mt-[4.75rem] sm:scroll-mt-[5.25rem] space-y-3.5"
      >
        <div className="flex items-baseline justify-between gap-2 border-b border-[var(--border-muted)]/70 pb-2">
          <h2
            id="settings-heading-workspace"
            className="text-sm font-semibold tracking-tight text-[var(--text-primary)]"
          >
            Workspace
          </h2>
          <p className="hidden sm:block text-[11px] text-[var(--text-secondary)]">
            Date &amp; time, calendar, notes &amp; timer defaults
          </p>
        </div>

        {/* Date & Time Preferences (compact responsive 2–3 column grid) */}
        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3.5 sm:p-4 space-y-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Date &amp; Time
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Regional formatting, time zone &amp; Calendar default
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 border-t border-[var(--border-muted)]/70 pt-3.5">
            <div>
              <label
                htmlFor="settings-time-format"
                className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5"
              >
                Time Format
              </label>
              <select
                id="settings-time-format"
                value={settings.timeFormat}
                onChange={(e) =>
                  onUpdateSettings({ timeFormat: e.target.value as '12h' | '24h' })
                }
                className="h-9 w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] transition-[border-color] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] focus:border-[var(--focus-ring)] focus:outline-none"
              >
                <option value="12h">12-hour (e.g., 2:30 PM)</option>
                <option value="24h">24-hour (e.g., 14:30)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="settings-date-format"
                className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5"
              >
                Date Format
              </label>
              <select
                id="settings-date-format"
                value={settings.dateFormat}
                onChange={(e) =>
                  onUpdateSettings({ dateFormat: e.target.value as DateFormatOption })
                }
                className="h-9 w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] transition-[border-color] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] focus:border-[var(--focus-ring)] focus:outline-none"
              >
                <option value="MMM D, YYYY">Dec 26, 2026 (MMM D, YYYY)</option>
                <option value="DD/MM/YYYY">26/12/2026 (DD/MM/YYYY)</option>
                <option value="MM/DD/YYYY">12/26/2026 (MM/DD/YYYY)</option>
                <option value="YYYY-MM-DD">2026-12-26 (YYYY-MM-DD)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="settings-first-day"
                className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5"
              >
                First Day of Week
              </label>
              <select
                id="settings-first-day"
                value={String(settings.firstDayOfWeek)}
                onChange={(e) =>
                  onUpdateSettings({ firstDayOfWeek: Number(e.target.value) as 0 | 1 })
                }
                className="h-9 w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] transition-[border-color] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] focus:border-[var(--focus-ring)] focus:outline-none"
              >
                <option value="0">Sunday</option>
                <option value="1">Monday</option>
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
              <label
                htmlFor="settings-timezone"
                className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5"
              >
                Active Time Zone
              </label>
              <select
                id="settings-timezone"
                value={settings.timezone}
                onFocus={() => setTzListExpanded(true)}
                onMouseDown={() => setTzListExpanded(true)}
                onKeyDown={() => setTzListExpanded(true)}
                onChange={(e) => onUpdateSettings({ timezone: e.target.value })}
                className="h-9 w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] transition-[border-color] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] focus:border-[var(--focus-ring)] focus:outline-none"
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
              <label
                htmlFor="settings-calendar-view"
                className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5"
              >
                Default Calendar View
              </label>
              <select
                id="settings-calendar-view"
                value={settings.calendarDefaultView}
                onChange={(e) =>
                  onUpdateSettings({ calendarDefaultView: e.target.value as CalendarViewMode })
                }
                className="h-9 w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] transition-[border-color] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] focus:border-[var(--focus-ring)] focus:outline-none"
              >
                <option value="day">Day view</option>
                <option value="week">Week view</option>
                <option value="month">Month view</option>
              </select>
            </div>
          </div>
        </section>

        {/* Grouped Workspace Preferences: Notes Editor & Device Preferences */}
        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] divide-y divide-[var(--border-muted)]/70">
          {/* Notes Editor */}
          <div className="p-3.5 sm:p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              <FileText className="h-3.5 w-3.5 shrink-0" />
              Notes Editor
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0 flex-1">
                <label
                  htmlFor="settings-autocorrect-switch"
                  className="block text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                >
                  Notes Editor · Autocorrect &amp; Spellcheck
                </label>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  Uses your browser or OS autocorrect and spellcheck without altering cursor position or undo/redo.
                </p>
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
          </div>

          {/* Device Preferences */}
          <div className="p-3.5 sm:p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              Device Preferences
            </div>

            {/* Keep Screen Awake During Timers (relocated in Phase 2, single instance) */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                  <Smartphone className="h-3.5 w-3.5 text-[var(--text-secondary)] shrink-0" />
                  Keep Screen Awake During Timers
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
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
        </section>
      </section>

      {/* Section 5: Audio (Phase 4) */}
      <section
        id="settings-audio"
        aria-labelledby="settings-heading-audio"
        className="scroll-mt-[4.75rem] sm:scroll-mt-[5.25rem] space-y-3.5"
      >
        <div className="flex items-baseline justify-between gap-2 border-b border-[var(--border-muted)]/70 pb-2">
          <h2
            id="settings-heading-audio"
            className="text-sm font-semibold tracking-tight text-[var(--text-primary)]"
          >
            Audio
          </h2>
          <p className="hidden sm:block text-[11px] text-[var(--text-secondary)]">
            Notifications, alarm sounds &amp; device vibration
          </p>
        </div>

        {/* Sub-block 1: Permissions & Sound */}
        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3.5 sm:p-4 divide-y divide-[var(--border-muted)]/70">
          {/* Browser Notification Permission (distinct from app sound toggle) */}
          <div className="pb-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Bell className="h-3.5 w-3.5 text-[var(--text-secondary)] shrink-0" />
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Permissions &amp; Sound
                  </h2>
                  <span
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold capitalize ${
                      notifPerm === 'granted'
                        ? 'border-[var(--color-success-border)] bg-[var(--color-success-soft)] text-[var(--color-success-text)]'
                        : notifPerm === 'denied'
                        ? 'border-[var(--color-error-border)] bg-[var(--color-error-soft)] text-[var(--color-error-text)]'
                        : 'border-[var(--border-muted)] bg-[var(--surface-elevated)]/65 text-[var(--text-secondary)]'
                    }`}
                  >
                    Permission: {notifPerm}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Browser alerts for alarms, completed timers, and calendar event reminders.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={handleRequestNotifications}
                    className="h-8 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-medium text-[var(--accent-primary-fg)] transition-[background-color,transform] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] hover:bg-[var(--accent-primary-hover)] active:scale-[0.97] cursor-pointer"
                  >
                    Enable Notifications
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleTestNotification}
                  className="h-8 rounded-lg border border-[var(--input-border)] px-3 text-xs font-medium text-[var(--text-strong)] transition-[background-color,border-color,transform] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] hover:bg-[var(--surface-hover)] active:scale-[0.97] cursor-pointer"
                >
                  Send Test
                </button>
              </div>
            </div>
          </div>

          {/* Application Sound Alerts, Master Volume & Preview Cue Sounds */}
          <div className="pt-3.5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  Enable Sound Alerts
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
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
                <span className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5">
                  Preview Cue Sounds
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudio();
                      playCountdownBeep({ force: true, volume: settings.soundVolume });
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--input-border)] px-3 text-xs font-medium text-[var(--text-strong)] transition-[background-color,border-color,transform] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] hover:bg-[var(--surface-hover)] active:scale-[0.97] cursor-pointer"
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
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--input-border)] px-3 text-xs font-medium text-[var(--text-strong)] transition-[background-color,border-color,transform] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] hover:bg-[var(--surface-hover)] active:scale-[0.97] cursor-pointer"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Start Beep
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Sub-block 2: Alarm Audio Selector & Custom Upload */}
        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Alarm Audio &amp; Custom Upload
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {defaultSoundPreview.isPlaying
                ? 'Playing preview — click Stop or anywhere else to end'
                : 'Applies to alarms and completed timers'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 border-t border-[var(--border-muted)]/70 pt-3">
            <div>
              <label
                htmlFor="settings-default-alarm-sound"
                className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5"
              >
                Default Alarm &amp; Timer Sound
              </label>
              <div ref={defaultSoundPreview.containerRef} className="flex gap-2">
                <select
                  id="settings-default-alarm-sound"
                  value={normalizeAlarmSoundId(
                    settings.defaultAlarmSound,
                    Boolean(settings.customSoundDataUrl)
                  )}
                  onChange={(e) => {
                    const nextSoundId = e.target.value as AlarmSoundId;
                    onUpdateSettings({ defaultAlarmSound: nextSoundId });
                    defaultSoundPreview.previewSelectedSound(nextSoundId);
                  }}
                  className={`h-9 w-full rounded-lg border bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] transition-[border-color] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] focus:border-[var(--focus-ring)] focus:outline-none ${
                    defaultSoundPreview.isPlaying
                      ? 'border-[var(--accent-primary)]/70'
                      : 'border-[var(--input-border)]'
                  }`}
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
                  onClick={defaultSoundPreview.togglePreview}
                  aria-pressed={defaultSoundPreview.isPlaying}
                  aria-label={defaultSoundPreview.isPlaying ? 'Stop sound preview' : 'Preview sound'}
                  title={defaultSoundPreview.isPlaying ? 'Stop preview' : 'Preview sound'}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-[background-color,border-color,color,transform] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] active:scale-[0.95] cursor-pointer shrink-0 ${
                    defaultSoundPreview.isPlaying
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]'
                      : 'border-[var(--input-border)] text-[var(--text-strong)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  {defaultSoundPreview.isPlaying ? (
                    <Square className="h-3.5 w-3.5 fill-current" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[var(--text-strong)] mb-1.5">
                Custom Audio File (max 3 MB)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-3 text-xs font-medium text-[var(--text-strong)] transition-[background-color,border-color,transform] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] hover:bg-[var(--surface-hover)] active:scale-[0.97] cursor-pointer">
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
                  <>
                    <span
                      className="max-w-[160px] truncate text-[11px] text-[var(--text-secondary)]"
                      title={settings.customSoundName || undefined}
                    >
                      {settings.customSoundName}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          customSoundName: null,
                          customSoundDataUrl: null,
                          defaultAlarmSound: DEFAULT_ALARM_SOUND_ID,
                        })
                      }
                      className="text-xs font-medium text-[var(--color-error-text)] hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Sub-block 3: Android Vibration */}
        <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                <Vibrate className="h-3.5 w-3.5 text-[var(--text-secondary)] shrink-0" />
                Vibration Alerts (Android)
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {vibrationSupported
                  ? 'Vibrate supported devices when alarms, timers, or event reminders trigger.'
                  : 'Vibration API is not exposed by this browser/device.'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {vibrationSupported && (
                <button
                  type="button"
                  onClick={() => triggerVibration([150, 80, 150])}
                  className="h-8 rounded-md border border-[var(--input-border)] px-2.5 text-xs font-medium text-[var(--text-strong)] transition-[background-color,border-color,transform] [transition-duration:var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] hover:bg-[var(--surface-hover)] active:scale-[0.97] cursor-pointer"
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
        </section>
      </section>

      {/* Section 6: Sync & Backup */}
      <section
        id="settings-sync-backup"
        aria-labelledby="settings-heading-sync-backup"
        className="scroll-mt-[4.75rem] sm:scroll-mt-[5.25rem] space-y-3.5"
      >
        <div className="flex items-baseline justify-between gap-2 border-b border-[var(--border-muted)]/70 pb-2">
          <h2
            id="settings-heading-sync-backup"
            className="text-sm font-semibold tracking-tight text-[var(--text-primary)]"
          >
            Sync &amp; Backup
          </h2>
          <p className="hidden sm:block text-[11px] text-[var(--text-secondary)]">
            Nearby sync, calendars &amp; recovery
          </p>
        </div>

        {/* Nearby Sync (left) + Local Backup & Recovery (right) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          <div id="nearby-sync-section" className="h-full min-w-0">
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

          <div className="h-full min-w-0">
            <BackupPanel
              settings={settings}
              notes={notes}
              events={events}
              onUpdateSettings={onUpdateSettings}
              onRestoreSelective={onRestoreSelective}
              onStatus={showStatus}
            />
          </div>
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
      </section>

      {/* Section 7: Danger Zone (intentionally excluded from the 6-item sticky jump rail) */}
      <section
        id="settings-danger-zone"
        aria-labelledby="settings-heading-danger-zone"
        className="space-y-3 pt-6"
      >
        <div className="flex items-baseline justify-between gap-2 border-b border-[var(--color-error-border)]/45 pb-2">
          <h2
            id="settings-heading-danger-zone"
            className="text-sm font-semibold tracking-tight text-[var(--color-error-text)]"
          >
            Danger Zone
          </h2>
          <p className="hidden sm:block text-[11px] text-[var(--text-secondary)]">
            Destructive local data controls
          </p>
        </div>

        <section className="ld-frosted-surface rounded-xl border border-[var(--color-error-border)]/75 bg-[color-mix(in_srgb,var(--color-error-soft)_38%,var(--surface-card))] p-4 sm:p-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <p className="text-sm font-semibold text-[var(--color-error-text)]">
                Clear All Local Data
              </p>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)] max-w-2xl">
                Permanently deletes all notes, events, alarms, timers, and settings from this browser.
                A safety snapshot is saved automatically first, and you will be asked to type{' '}
                <strong className="font-mono text-[var(--color-error-text)]">DELETE</strong> to confirm.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              className="inline-flex h-9 w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg border border-[var(--color-error-border)] bg-[var(--color-error-soft)]/70 px-3.5 text-xs font-medium text-[var(--color-error-text)] hover:bg-[var(--color-error-soft)] transition-colors duration-[var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Data
            </button>
          </div>
        </section>
      </section>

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
