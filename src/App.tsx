import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, MotionConfig, motion, useReducedMotion } from 'motion/react';
import {
  AlarmClock,
  Calculator as CalculatorIcon,
  Calendar,
  ChevronLeft,
  Clock,
  FileText,
  GraduationCap,
  Laptop,
  LayoutDashboard,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Settings as SettingsIcon,
  Target,
  Timer,
  Wallet,
  X,
} from 'lucide-react';
import {
  ActiveAlert,
  AlarmItem,
  AppRoute,
  AppSettings,
  BackupSelection,
  CalendarEvent,
  ClockTab,
  DeviceSyncQueueItem,
  FinanceAccount,
  FinanceBudget,
  FinanceGoal,
  FinanceRecurring,
  FinanceSettings,
  FinanceTransaction,
  HabitItem,
  HabitLog,
  HabitLogStatus,
  LifeArea,
  LifeDeskBackup,
  LifeGoal,
  LocalDeviceIdentity,
  NearbyDeviceType,
  NearbyEntityType,
  NearbySyncRunReport,
  NoteFolder,
  NoteItem,
  PairedDevice,
  PendingSyncChange,
  SidebarNavRoute,
  StudyChapter,
  StudySession,
  StudySubject,
  SyncConflict,
  SyncableRecord,
  TimerItem,
  WallpaperAsset,
  getDefaultSettings,
  normalizeBottomNavItems,
  normalizeSidebarOrder,
} from './types';
import {
  clearAllWorkspaceData,
  deletePairedDevice,
  deleteRecord,
  entityTypeToStoreName,
  generateId,
  getNearbyHistory,
  getNearbyQueue,
  getPairedDevices,
  getPendingSyncChanges,
  getSyncConflicts,
  loadWorkspace,
  putPairedDevice,
  putPendingSyncChange,
  putRecord,
  putRecordsBatch,
  putSyncTombstone,
  removeSyncConflict,
  restoreBackupSelective,
  saveLocalSnapshot,
  saveSettings,
} from './lib/db';
import {
  disposeAudio,
  getAlarmSoundUrl,
  setMasterAudioConfig,
  startAlarmLoop,
  stopAlarmLoop,
  stopSoundPreview,
} from './lib/audio';
import { sendDesktopNotification, stopVibration, triggerVibration } from './lib/notifications';
import { acquireWakeLock, releaseWakeLock } from './lib/wakeLock';
import {
  addDays,
  combineDateAndTime,
  endOfDay,
  expandEventsForRange,
  formatDate,
  formatTime,
  startOfDay,
} from './lib/datetime';
import { isValidDateString, isValidTimeString } from './lib/inputValidation';
import {
  broadcastWorkspaceUpdate,
  buildPendingEventChange,
  resolveConflictPayload,
  subscribeCrossTabSync,
} from './lib/crossTabSync';
import {
  NearbyProgressEvent,
  announceLocalRelayPresence,
  createSyncController,
  createTombstoneRecord,
  getOrCreateLocalDeviceIdentity,
  isNearbySyncRunning,
  queueChangeForOfflineDevices,
  revokeDeviceFromRelay,
  runNearbyFullSync,
  stampLocalRecord,
  startNearbyBroadcastResponder,
  updateLocalDeviceIdentity,
} from './lib/nearbySync';
import {
  BACKDROP_TRANSITION,
  BUTTON_TAP,
  EASE_APPLE,
  MICRO_TRANSITION,
  POPOVER_VARIANTS,
  SECTION_ENTER_TRANSITION,
  SECTION_EXIT_TRANSITION,
  SPRING_CONTROL,
  SPRING_NAV,
  SPRING_POPOVER,
  SPRING_SHEET,
  SPRING_SNAPPY,
} from './lib/motion';
import {
  POPOVER_OPTIC_VARIANTS,
  SPRING_MODAL,
  SPRING_TACTILE,
  TACTILE_TAP,
} from './motion/springs';
import { usePreStartCountdown } from './hooks/usePreStartCountdown';
import { usePWAUpdate } from './hooks/usePWAUpdate';
import { DashboardModule } from './components/dashboard/DashboardModule';
import type { LapEntry } from './components/clock/ClockModule';
import { WallpaperLayer } from './components/common/WallpaperLayer';
import { RecurringOccurrence } from './lib/finance';
import { getHabitLogId } from './lib/habits';
import {
  applyDeepElectricTheme,
  getStoredCustomPalettes,
  getStoredThemeCustomization,
  getStoredThemeMode,
  getStoredUiMaterial,
  resolveEffectiveTheme,
  subscribeSystemTheme,
} from './lib/themes';
import {
  normalizeThemeCustomization,
  resolvePalettesWithCustomization,
} from './lib/themePresets';
import {
  formatFloatingCentis,
  formatFloatingHMS,
  getFloatingWindowKey,
  isFloatingWindowOpen,
  syncFloatingWindow,
  syncFloatingWindowsTheme,
} from './lib/floatingWindow';

const ROUTE_LOADERS = {
  clock: () => import('./components/clock/ClockModule'),
  notes: () => import('./components/notes/NotesModule'),
  calendar: () => import('./components/calendar/CalendarModule'),
  money: () => import('./components/money/MoneyManagementModule'),
  calculator: () => import('./components/calculator/CalculatorModule'),
  habits: () => import('./components/habits/HabitsModule'),
  study: () => import('./components/study/StudyTrackerModule'),
  settings: () => import('./components/settings/SettingsModule'),
} as const;

const prefetchedRoutes = new Set<AppRoute>();
function prefetchRoute(route: AppRoute) {
  if (route === 'dashboard' || prefetchedRoutes.has(route)) return;
  const loader = ROUTE_LOADERS[route];
  if (!loader) return;
  prefetchedRoutes.add(route);
  void loader().catch(() => {
    prefetchedRoutes.delete(route);
  });
}

const ClockModule = lazy(() =>
  ROUTE_LOADERS.clock().then((m) => ({ default: m.ClockModule }))
);
const NotesModule = lazy(() =>
  ROUTE_LOADERS.notes().then((m) => ({ default: m.NotesModule }))
);
const CalendarModule = lazy(() =>
  ROUTE_LOADERS.calendar().then((m) => ({ default: m.CalendarModule }))
);
const MoneyManagementModule = lazy(() =>
  ROUTE_LOADERS.money().then((m) => ({
    default: m.MoneyManagementModule,
  }))
);
const CalculatorModule = lazy(() =>
  ROUTE_LOADERS.calculator().then((m) => ({ default: m.CalculatorModule }))
);
const HabitsModule = lazy(() =>
  ROUTE_LOADERS.habits().then((m) => ({ default: m.HabitsModule }))
);
const StudyTrackerModule = lazy(() =>
  ROUTE_LOADERS.study().then((m) => ({
    default: m.StudyTrackerModule,
  }))
);
const SettingsModule = lazy(() =>
  ROUTE_LOADERS.settings().then((m) => ({ default: m.SettingsModule }))
);
const GlobalSearchModal = lazy(() =>
  import('./components/common/GlobalSearchModal').then((m) => ({
    default: m.GlobalSearchModal,
  }))
);
const ConflictResolverModal = lazy(() =>
  import('./components/sync/ConflictResolverModal').then((m) => ({
    default: m.ConflictResolverModal,
  }))
);
import { AlertModal } from './components/common/AlertModal';
import { UpdateBanner } from './components/common/UpdateBanner';
import { ThemeSegmentedSwitch } from './components/common/ThemeSegmentedSwitch';
import { SidebarActivePill } from './components/common/SidebarActivePill';

const ModuleGlassSkeleton: React.FC = () => (
  <div className="mx-auto w-full max-w-6xl space-y-5 px-4 py-5 sm:px-6" aria-busy="true" aria-label="Loading view">
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-2">
        <div className="h-6 w-44 rounded-xl bg-[var(--surface-elevated)]/80" />
        <div className="h-3.5 w-64 rounded-lg bg-[var(--surface-elevated)]/60" />
      </div>
      <div className="h-9 w-28 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)]/70" />
    </div>
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      <div className="ld-frosted-surface h-36 rounded-2xl border border-[var(--border-muted)] bg-[var(--surface-card)]/75" />
      <div className="ld-frosted-surface h-36 rounded-2xl border border-[var(--border-muted)] bg-[var(--surface-card)]/75" />
      <div className="ld-frosted-surface h-36 rounded-2xl border border-[var(--border-muted)] bg-[var(--surface-card)]/75" />
    </div>
    <div className="ld-frosted-surface h-64 rounded-2xl border border-[var(--border-muted)] bg-[var(--surface-card)]/70" />
  </div>
);

const SIDEBAR_NAV_ITEM_MAP: Record<
  SidebarNavRoute,
  { id: SidebarNavRoute; label: string; icon: React.ReactNode }
> = {
  dashboard: { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4 shrink-0" /> },
  calendar: { id: 'calendar', label: 'Calendar', icon: <Calendar className="h-4 w-4 shrink-0" /> },
  notes: { id: 'notes', label: 'Notes', icon: <FileText className="h-4 w-4 shrink-0" /> },
  clock: { id: 'clock', label: 'Clock & Timers', icon: <Clock className="h-4 w-4 shrink-0" /> },
  money: { id: 'money', label: 'Money Management', icon: <Wallet className="h-4 w-4 shrink-0" /> },
  calculator: { id: 'calculator', label: 'Calculator', icon: <CalculatorIcon className="h-4 w-4 shrink-0" /> },
  habits: { id: 'habits', label: 'Habit Tracker', icon: <Target className="h-4 w-4 shrink-0" /> },
  study: { id: 'study', label: 'Study Tracker', icon: <GraduationCap className="h-4 w-4 shrink-0" /> },
};

const BOTTOM_NAV_ITEM_MAP: Record<
  AppRoute,
  { id: AppRoute; label: string; fullLabel: string; icon: React.ReactNode }
> = {
  dashboard: { id: 'dashboard', label: 'Home', fullLabel: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4 shrink-0" /> },
  calendar: { id: 'calendar', label: 'Calendar', fullLabel: 'Calendar', icon: <Calendar className="h-4 w-4 shrink-0" /> },
  notes: { id: 'notes', label: 'Notes', fullLabel: 'Notes', icon: <FileText className="h-4 w-4 shrink-0" /> },
  clock: { id: 'clock', label: 'Clock', fullLabel: 'Clock & Timers', icon: <Clock className="h-4 w-4 shrink-0" /> },
  money: { id: 'money', label: 'Money', fullLabel: 'Money Management', icon: <Wallet className="h-4 w-4 shrink-0" /> },
  calculator: { id: 'calculator', label: 'Calc', fullLabel: 'Calculator', icon: <CalculatorIcon className="h-4 w-4 shrink-0" /> },
  habits: { id: 'habits', label: 'Habits', fullLabel: 'Habit Tracker', icon: <Target className="h-4 w-4 shrink-0" /> },
  study: { id: 'study', label: 'Study', fullLabel: 'Study Tracker', icon: <GraduationCap className="h-4 w-4 shrink-0" /> },
  settings: { id: 'settings', label: 'Settings', fullLabel: 'Settings', icon: <SettingsIcon className="h-4 w-4 shrink-0" /> },
};

const ROUTE_LABELS: Record<AppRoute, string> = {
  dashboard: 'Dashboard',
  calendar: 'Calendar',
  notes: 'Notes',
  clock: 'Clock & Timers',
  money: 'Money Management',
  calculator: 'Calculator',
  habits: 'Habit Tracker',
  study: 'Study Tracker',
  settings: 'Settings',
};

const VALID_ROUTES: AppRoute[] = ['dashboard', 'calendar', 'notes', 'clock', 'money', 'calculator', 'habits', 'study', 'settings'];
const VALID_CLOCK_TABS: ClockTab[] = ['clock', 'alarms', 'stopwatch', 'timers'];

function getInitialRouteFromUrl(): {
  route: AppRoute;
  clockTab: ClockTab;
  hasExplicitRoute: boolean;
} {
  if (typeof window === 'undefined') {
    return { route: 'dashboard', clockTab: 'clock', hasExplicitRoute: false };
  }
  const params = new URLSearchParams(window.location.search);
  const r = params.get('route') as AppRoute | null;
  const t = params.get('tab') as ClockTab | null;
  const hasExplicitRoute = Boolean(r && VALID_ROUTES.includes(r));
  return {
    route: hasExplicitRoute && r ? r : 'dashboard',
    clockTab: t && VALID_CLOCK_TABS.includes(t) ? t : 'clock',
    hasExplicitRoute,
  };
}

export default function App() {
  const prefersReduced = useReducedMotion();
  const initialUrl = getInitialRouteFromUrl();
  const hasExplicitInitialRouteRef = useRef(initialUrl.hasExplicitRoute);
  const [hydrated, setHydrated] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  const [route, setRoute] = useState<AppRoute>(initialUrl.route);
  const [clockTab, setClockTab] = useState<ClockTab>(initialUrl.clockTab);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchMounted, setSearchMounted] = useState(false);
  useEffect(() => {
    if (searchOpen) setSearchMounted(true);
  }, [searchOpen]);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const pwaUpdate = usePWAUpdate();

  // Core persisted state
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [folders, setFolders] = useState<NoteFolder[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [alarms, setAlarms] = useState<AlarmItem[]>([]);
  const [timers, setTimers] = useState<TimerItem[]>([]);
  const [financeAccounts, setFinanceAccounts] = useState<FinanceAccount[]>([]);
  const [financeTransactions, setFinanceTransactions] = useState<FinanceTransaction[]>([]);
  const [financeBudgets, setFinanceBudgets] = useState<FinanceBudget[]>([]);
  const [financeGoals, setFinanceGoals] = useState<FinanceGoal[]>([]);
  const [financeRecurring, setFinanceRecurring] = useState<FinanceRecurring[]>([]);
  const [wallpaperAssets, setWallpaperAssets] = useState<WallpaperAsset[]>([]);
  const [lifeAreas, setLifeAreas] = useState<LifeArea[]>([]);
  const [lifeGoals, setLifeGoals] = useState<LifeGoal[]>([]);
  const [habits, setHabits] = useState<HabitItem[]>([]);
  const [habitLogs, setHabitLogs] = useState<HabitLog[]>([]);
  const [studySubjects, setStudySubjects] = useState<StudySubject[]>([]);
  const [studyChapters, setStudyChapters] = useState<StudyChapter[]>([]);
  const [studySessions, setStudySessions] = useState<StudySession[]>([]);
  const [settings, setSettings] = useState<AppSettings>(() => {
    const storedPalettes = getStoredCustomPalettes();
    const storedCustomization = normalizeThemeCustomization(
      getStoredThemeCustomization(),
      storedPalettes
    );
    return {
      ...getDefaultSettings(),
      theme: getStoredThemeMode(),
      uiMaterial: getStoredUiMaterial(),
      customPalettes: resolvePalettesWithCustomization(storedCustomization, storedPalettes),
      themeCustomization: storedCustomization,
    };
  });

  const orderedNavItems = useMemo(
    () => normalizeSidebarOrder(settings.sidebarOrder).map((id) => SIDEBAR_NAV_ITEM_MAP[id]),
    [settings.sidebarOrder]
  );

  const bottomNavItems = useMemo(
    () => normalizeBottomNavItems(settings.bottomNavItems).map((id) => BOTTOM_NAV_ITEM_MAP[id]),
    [settings.bottomNavItems]
  );
  const isRouteInBottomNav = bottomNavItems.some((item) => item.id === route);
  const bottomNavOverflow = bottomNavItems.length > 5;

  // Sync, connectivity, Google Calendar auth & conflicts
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncing, setSyncing] = useState(false);
  const [googleUserEmail, setGoogleUserEmail] = useState<string | null>(null);
  const [googleConnected, setGoogleConnected] = useState(false);
  const [pendingChanges, setPendingChanges] = useState<PendingSyncChange[]>([]);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{
    kind: 'ok' | 'error' | 'info';
    text: string;
    retryable?: boolean;
  } | null>(null);

  const eventsRef = useRef<CalendarEvent[]>([]);
  eventsRef.current = events;
  const notesRef = useRef<NoteItem[]>([]);
  notesRef.current = notes;
  const foldersRef = useRef<NoteFolder[]>([]);
  foldersRef.current = folders;
  const alarmsRef = useRef<AlarmItem[]>([]);
  alarmsRef.current = alarms;
  const financeAccountsRef = useRef<FinanceAccount[]>([]);
  financeAccountsRef.current = financeAccounts;
  const financeTransactionsRef = useRef<FinanceTransaction[]>([]);
  financeTransactionsRef.current = financeTransactions;
  const financeBudgetsRef = useRef<FinanceBudget[]>([]);
  financeBudgetsRef.current = financeBudgets;
  const financeGoalsRef = useRef<FinanceGoal[]>([]);
  financeGoalsRef.current = financeGoals;
  const financeRecurringRef = useRef<FinanceRecurring[]>([]);
  financeRecurringRef.current = financeRecurring;
  const wallpaperAssetsRef = useRef<WallpaperAsset[]>([]);
  wallpaperAssetsRef.current = wallpaperAssets;
  const sidebarPointerDownRef = useRef<{ x: number; y: number } | null>(null);
  const desktopSidebarRef = useRef<HTMLElement | null>(null);
  const desktopNavRef = useRef<HTMLElement | null>(null);
  const mobileDrawerRef = useRef<HTMLElement | null>(null);
  const mobileNavRef = useRef<HTMLElement | null>(null);
  const lifeAreasRef = useRef<LifeArea[]>([]);
  lifeAreasRef.current = lifeAreas;
  const lifeGoalsRef = useRef<LifeGoal[]>([]);
  lifeGoalsRef.current = lifeGoals;
  const habitsRef = useRef<HabitItem[]>([]);
  habitsRef.current = habits;
  const habitLogsRef = useRef<HabitLog[]>([]);
  habitLogsRef.current = habitLogs;
  const studySubjectsRef = useRef<StudySubject[]>([]);
  studySubjectsRef.current = studySubjects;
  const studyChaptersRef = useRef<StudyChapter[]>([]);
  studyChaptersRef.current = studyChapters;
  const studySessionsRef = useRef<StudySession[]>([]);
  studySessionsRef.current = studySessions;
  const settingsRef = useRef<AppSettings>(settings);
  settingsRef.current = settings;
  const syncInFlightRef = useRef(false);
  const wasOfflineRef = useRef<boolean>(typeof navigator !== 'undefined' ? !navigator.onLine : false);

  // Nearby Sync (QR trusted devices, offline-first)
  const [deviceIdentity, setDeviceIdentity] = useState<LocalDeviceIdentity>(() =>
    getOrCreateLocalDeviceIdentity()
  );
  const deviceIdentityRef = useRef<LocalDeviceIdentity>(deviceIdentity);
  deviceIdentityRef.current = deviceIdentity;
  const [pairedDevices, setPairedDevices] = useState<PairedDevice[]>([]);
  const [nearbyQueue, setNearbyQueue] = useState<DeviceSyncQueueItem[]>([]);
  const [nearbyHistory, setNearbyHistory] = useState<NearbySyncRunReport[]>([]);
  const [nearbySyncing, setNearbySyncing] = useState(false);
  const [nearbyPaused, setNearbyPaused] = useState(false);
  const [nearbyProgress, setNearbyProgress] = useState<NearbyProgressEvent | null>(null);
  const [nearbyLastReport, setNearbyLastReport] = useState<NearbySyncRunReport | null>(null);
  const nearbyControllerRef = useRef(createSyncController());
  const prevOnlineDeviceIdsRef = useRef<Set<string>>(new Set());
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const quickAddRef = useRef<HTMLDivElement | null>(null);
  const routeStageRef = useRef<HTMLDivElement>(null);
  const routeRef = useRef<AppRoute>(route);
  routeRef.current = route;
  const routeScrollPositionsRef = useRef<Partial<Record<AppRoute, number>>>({});
  const lastMountedRouteRef = useRef<AppRoute | null>(null);
  const skipScrollRestoreRef = useRef(false);

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  // Cross-module UI coordination
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [externalEditEvent, setExternalEditEvent] = useState<CalendarEvent | null>(null);
  const [pendingCreateNote, setPendingCreateNote] = useState(false);
  const [pendingOpenEvent, setPendingOpenEvent] = useState(false);
  const [pendingOpenTimer, setPendingOpenTimer] = useState(false);
  const [pendingOpenAlarm, setPendingOpenAlarm] = useState(false);

  // Active ringing alert & duplicate-trigger guards
  const [activeAlert, setActiveAlert] = useState<ActiveAlert | null>(null);
  const firedRemindersRef = useRef<Set<string>>(new Set());
  const firedTimersRef = useRef<Set<string>>(new Set());
  const firedAlarmsRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<TimerItem[]>([]);
  timersRef.current = timers;
  const [globallyPausedTimerIds, setGloballyPausedTimerIds] = useState<string[]>([]);
  const globallyPausedIdsRef = useRef<string[]>([]);
  globallyPausedIdsRef.current = globallyPausedTimerIds;

  // Accurate Stopwatch engine (performance.now() + wall-clock anchor + visibilitychange)
  // Live digits are read on-demand via getStopwatchElapsedMs so background tabs don't re-render App at 60fps
  const [swRunning, setSwRunning] = useState(false);
  const [swPausedMs, setSwPausedMs] = useState(0);
  const [swLaps, setSwLaps] = useState<LapEntry[]>([]);
  const swRunningRef = useRef(false);
  const swBaseMsRef = useRef(0);
  const swStartPerfRef = useRef<number | null>(null);
  const swStartWallRef = useRef<number | null>(null);

  // Pre-start countdown hooks (shared accurately across navigation tabs)
  const swPreStart = usePreStartCountdown();
  const timerPreStart = usePreStartCountdown();

  // Minute-aligned clock tick (prevents full-app re-renders every second)
  const [now, setNow] = useState<Date>(() => new Date());
  useEffect(() => {
    let timeoutId: number | null = null;
    const scheduleNextMinute = () => {
      const current = new Date();
      const msUntilNextMinute =
        (60 - current.getSeconds()) * 1000 - current.getMilliseconds() + 25;
      timeoutId = window.setTimeout(() => {
        setNow(new Date());
        scheduleNextMinute();
      }, Math.max(250, msUntilNextMinute));
    };
    scheduleNextMinute();
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        setNow(new Date());
        if (timeoutId !== null) window.clearTimeout(timeoutId);
        scheduleNextMinute();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Load workspace from IndexedDB and recover any timers that finished while the app was closed
  const reloadFromDb = useCallback(async (isInitial = false) => {
    const [ws, queue, openConflicts, devices, nQueue, nHistory] = await Promise.all([
      loadWorkspace(),
      getPendingSyncChanges(),
      getSyncConflicts(),
      getPairedDevices(),
      getNearbyQueue(),
      getNearbyHistory(),
    ]);
    const nowMs = Date.now();
    let recoveredTimers = 0;
    const normalizedTimers = ws.timers.map((t) => {
      if (isInitial && t.status === 'running' && t.startedAt !== null) {
        const liveRem = t.remainingMs - (nowMs - t.startedAt);
        if (liveRem <= 0) {
          recoveredTimers++;
          const completed: TimerItem = {
            ...t,
            status: 'completed',
            remainingMs: 0,
            startedAt: null,
          };
          void putRecord('timers', completed);
          return completed;
        }
      }
      return t;
    });

    setNotes(ws.notes);
    setFolders(ws.folders);
    setEvents(ws.events);
    setAlarms(ws.alarms);
    setTimers(normalizedTimers);
    setFinanceAccounts(ws.financeAccounts || []);
    setFinanceTransactions(ws.financeTransactions || []);
    setFinanceBudgets(ws.financeBudgets || []);
    setFinanceGoals(ws.financeGoals || []);
    setFinanceRecurring(ws.financeRecurring || []);
    setWallpaperAssets(ws.wallpaperAssets || []);
    setLifeAreas(ws.lifeAreas || []);
    setLifeGoals(ws.lifeGoals || []);
    setHabits(ws.habits || []);
    setHabitLogs(ws.habitLogs || []);
    setStudySubjects(ws.studySubjects || []);
    setStudyChapters(ws.studyChapters || []);
    setStudySessions(ws.studySessions || []);
    setSettings(ws.settings);
    if (isInitial && !hasExplicitInitialRouteRef.current) {
      const firstSidebarRoute = normalizeSidebarOrder(ws.settings.sidebarOrder)[0];
      if (firstSidebarRoute && VALID_ROUTES.includes(firstSidebarRoute)) {
        setRoute(firstSidebarRoute);
      }
    }
    setPendingChanges(queue);
    setConflicts(openConflicts);
    setPairedDevices(devices);
    setNearbyQueue(nQueue);
    setNearbyHistory(nHistory);
    if (nHistory.length > 0 && isInitial) {
      setNearbyLastReport(nHistory[0]);
    }
    if (isInitial && ws.settings.nearbyDeviceName) {
      const id = updateLocalDeviceIdentity(
        ws.settings.nearbyDeviceName,
        ws.settings.nearbyDeviceType
      );
      setDeviceIdentity(id);
      deviceIdentityRef.current = id;
    }
    if (isInitial && ws.notes.length > 0) {
      setSelectedNoteId(ws.notes[0].id);
    }
    if (isInitial && recoveredTimers > 0) {
      setRecoveryNotice(
        `${recoveredTimers} timer${recoveredTimers === 1 ? '' : 's'} finished while LifeDesk was closed.`
      );
    }
    if (isInitial) {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    reloadFromDb(true).catch((err) => {
      setLoadError(err instanceof Error ? err.message : 'Unable to initialize local storage.');
      setHydrated(true);
    });
  }, [reloadFromDb]);

  // Cross-tab BroadcastChannel synchronization (instant, offline-safe, coalesced to prevent reload storms)
  useEffect(() => {
    let debounceId: number | null = null;
    let pendingConflictNotice = false;
    const unsubscribe = subscribeCrossTabSync((msg) => {
      if (msg.type === 'conflict_detected') {
        pendingConflictNotice = true;
      }
      if (debounceId !== null) {
        window.clearTimeout(debounceId);
      }
      debounceId = window.setTimeout(() => {
        debounceId = null;
        const notifyConflict = pendingConflictNotice;
        pendingConflictNotice = false;
        void reloadFromDb(false).then(() => {
          if (notifyConflict) {
            setSyncNotice({
              kind: 'info',
              text: 'A sync conflict was detected in another tab. Review it before overwriting.',
            });
          }
        });
      }, 120);
    });
    return () => {
      if (debounceId !== null) window.clearTimeout(debounceId);
      unsubscribe();
    };
  }, [reloadFromDb]);

  // Google Calendar OAuth tokens are strictly in memory and never persist across reloads;
  // firebase/auth is lazily loaded on explicit sign-in or inside Settings → Integrations.

  // Track online/offline state cleanly
  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
    };
    const handleOffline = () => {
      wasOfflineRef.current = true;
      setOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Sync master Web Audio configuration whenever sound settings change
  useEffect(() => {
    setMasterAudioConfig(settings.soundEnabled, settings.soundVolume);
  }, [settings.soundEnabled, settings.soundVolume]);

  // Clean up audio resources on unmount
  useEffect(() => {
    stopSoundPreview();
  }, [route]);

  useEffect(() => {
    return () => {
      disposeAudio();
    };
  }, []);

  useEffect(() => {
    const onResize = () => setIsMobileViewport(window.innerWidth < 768);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const [effectiveTheme, setEffectiveTheme] = useState<'light' | 'dark'>(() =>
    resolveEffectiveTheme(getStoredThemeMode())
  );
  const isDarkActive = effectiveTheme === 'dark';

  // Apply Light/Dark/System mode, UI Material, custom palettes & UI zoom, and follow OS changes in System mode
  useEffect(() => {
    const resolved = applyDeepElectricTheme(
      settings.theme,
      settings.uiZoom || 1,
      settings.customPalettes,
      settings.themeCustomization,
      settings.uiMaterial ?? 'default'
    );
    setEffectiveTheme(resolved);
    syncFloatingWindowsTheme(resolved, settings.customPalettes, settings.uiMaterial ?? 'default');
    if (settings.theme !== 'system') return;
    return subscribeSystemTheme(() => {
      const next = applyDeepElectricTheme(
        'system',
        settingsRef.current.uiZoom || 1,
        settingsRef.current.customPalettes,
        settingsRef.current.themeCustomization,
        settingsRef.current.uiMaterial ?? 'default'
      );
      setEffectiveTheme(next);
      syncFloatingWindowsTheme(
        next,
        settingsRef.current.customPalettes,
        settingsRef.current.uiMaterial ?? 'default'
      );
    });
  }, [settings.theme, settings.uiZoom, settings.customPalettes, settings.themeCustomization, settings.uiMaterial]);

  const shouldIgnoreSidebarToggle = useCallback((target: EventTarget | null, e?: React.MouseEvent) => {
    const el = target as HTMLElement | null;
    if (!el) return true;
    if (
      el.closest(
        'button, a, input, select, textarea, label, [role="button"], [role="switch"], [role="tab"], [role="menuitem"], [data-no-sidebar-toggle]'
      )
    ) {
      return true;
    }
    const sel = window.getSelection?.();
    if (sel && sel.toString().trim().length > 0) return true;
    const down = sidebarPointerDownRef.current;
    sidebarPointerDownRef.current = null;
    if (e && down && (Math.abs(e.clientX - down.x) > 6 || Math.abs(e.clientY - down.y) > 6)) {
      return true;
    }
    return false;
  }, []);

  const scrollMainToTop = useCallback(() => {
    mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const pendingSettingsSaveRef = useRef<AppSettings | null>(null);
  const settingsSaveTimerRef = useRef<number | null>(null);

  const flushSettingsPersist = useCallback(() => {
    if (settingsSaveTimerRef.current !== null) {
      window.clearTimeout(settingsSaveTimerRef.current);
      settingsSaveTimerRef.current = null;
    }
    const pending = pendingSettingsSaveRef.current;
    if (!pending) return;
    pendingSettingsSaveRef.current = null;
    void saveSettings(pending).then(() => broadcastWorkspaceUpdate());
  }, []);

  const scheduleSettingsPersist = useCallback(
    (next: AppSettings) => {
      pendingSettingsSaveRef.current = next;
      if (settingsSaveTimerRef.current !== null) {
        window.clearTimeout(settingsSaveTimerRef.current);
      }
      settingsSaveTimerRef.current = window.setTimeout(() => {
        settingsSaveTimerRef.current = null;
        const toSave = pendingSettingsSaveRef.current;
        if (!toSave) return;
        pendingSettingsSaveRef.current = null;
        void saveSettings(toSave).then(() => broadcastWorkspaceUpdate());
      }, 180);
    },
    []
  );

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') {
        flushSettingsPersist();
      }
    };
    window.addEventListener('pagehide', flushSettingsPersist);
    window.addEventListener('beforeunload', flushSettingsPersist);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      flushSettingsPersist();
      window.removeEventListener('pagehide', flushSettingsPersist);
      window.removeEventListener('beforeunload', flushSettingsPersist);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [flushSettingsPersist]);

  // Global keyboard shortcuts (Ctrl+K search, Ctrl+Plus/Minus/0 zoom)
  useEffect(() => {
    const adjustZoom = (delta: number | 'reset') => {
      setSettings((prev) => {
        const current = prev.uiZoom || 1;
        const nextZoom =
          delta === 'reset'
            ? 1
            : Math.max(0.7, Math.min(1.6, Math.round((current + delta) * 10) / 10));
        if (nextZoom === prev.uiZoom) return prev;
        const next = { ...prev, uiZoom: nextZoom };
        scheduleSettingsPersist(next);
        return next;
      });
    };

    const handleKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
          e.preventDefault();
          adjustZoom(0.1);
        } else if (e.key === '-' || e.code === 'NumpadSubtract') {
          e.preventDefault();
          adjustZoom(-0.1);
        } else if (e.key === '0' || e.code === 'Numpad0') {
          e.preventDefault();
          adjustZoom('reset');
        }
      } else if (e.key === 'Escape') {
        setQuickAddOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  useEffect(() => {
    if (!quickAddOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (quickAddRef.current && !quickAddRef.current.contains(e.target as Node)) {
        setQuickAddOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [quickAddOpen]);

  // --- Stopwatch high-precision timing helpers ---
  const computeStopwatchElapsedMs = useCallback(() => {
    if (!swRunningRef.current || swStartPerfRef.current === null) {
      return swBaseMsRef.current;
    }
    const perfElapsed = performance.now() - swStartPerfRef.current;
    const wallElapsed =
      swStartWallRef.current !== null ? Date.now() - swStartWallRef.current : perfElapsed;
    // Choose the larger monotonic value in case the OS slept or throttled timers
    return swBaseMsRef.current + Math.max(0, perfElapsed, wallElapsed);
  }, []);

  const startStopwatchImmediate = useCallback(() => {
    swRunningRef.current = true;
    swStartPerfRef.current = performance.now();
    swStartWallRef.current = Date.now();
    setSwRunning(true);
  }, []);

  const handleStopwatchStartOrResume = useCallback(
    (usePreStart: boolean, preStartSeconds: number) => {
      if (swRunningRef.current || swPreStart.state.active) return;
      const isFreshStart = swBaseMsRef.current === 0;
      if (isFreshStart && usePreStart) {
        swPreStart.start(
          preStartSeconds,
          () => {
            // Confirm stopwatch starts from strictly zero when preparation finishes
            swBaseMsRef.current = 0;
            setSwPausedMs(0);
            startStopwatchImmediate();
          },
          { label: 'Stopwatch' }
        );
      } else {
        startStopwatchImmediate();
      }
    },
    [swPreStart, startStopwatchImmediate]
  );

  const handleStopwatchPause = useCallback(() => {
    if (!swRunningRef.current) return;
    const elapsed = computeStopwatchElapsedMs();
    swBaseMsRef.current = elapsed;
    swRunningRef.current = false;
    swStartPerfRef.current = null;
    swStartWallRef.current = null;
    setSwRunning(false);
    setSwPausedMs(elapsed);
  }, [computeStopwatchElapsedMs]);

  const handleStopwatchReset = useCallback(() => {
    swPreStart.cancel();
    swRunningRef.current = false;
    swBaseMsRef.current = 0;
    swStartPerfRef.current = null;
    swStartWallRef.current = null;
    setSwRunning(false);
    setSwPausedMs(0);
    setSwLaps([]);
  }, [swPreStart]);

  const handleStopwatchLap = useCallback(() => {
    const currentMs = computeStopwatchElapsedMs();
    if (!swRunningRef.current && currentMs === 0) return;
    setSwLaps((prev) => {
      const prevTotal = prev.length > 0 ? prev[0].totalMs : 0;
      const newLap: LapEntry = {
        index: prev.length + 1,
        lapMs: Math.max(0, currentMs - prevTotal),
        totalMs: currentMs,
      };
      return [newLap, ...prev];
    });
  }, [computeStopwatchElapsedMs]);

  // Prevent accidental value mutations when scrolling mouse wheel over <input type="number">
  useEffect(() => {
    const preventNumberScroll = (e: WheelEvent) => {
      const active = document.activeElement;
      if (active instanceof HTMLInputElement && active.type === 'number') {
        active.blur();
      } else if (e.target instanceof HTMLInputElement && e.target.type === 'number') {
        e.target.blur();
      }
    };
    document.addEventListener('wheel', preventNumberScroll, { passive: true, capture: true });
    return () => document.removeEventListener('wheel', preventNumberScroll, { capture: true });
  }, []);

  // --- Persist helpers ---
  const showSyncNotice = useCallback(
    (kind: 'ok' | 'error' | 'info', text: string, retryable = false) => {
      setSyncNotice({ kind, text, retryable });
    },
    []
  );

  useEffect(() => {
    if (!syncNotice || syncNotice.kind === 'error' || syncNotice.retryable) return;
    const t = window.setTimeout(() => setSyncNotice(null), 2500);
    return () => window.clearTimeout(t);
  }, [syncNotice]);

  const updateSettings = useCallback(
    (partial: Partial<AppSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...partial };
        scheduleSettingsPersist(next);
        return next;
      });
    },
    [scheduleSettingsPersist]
  );

  const refreshSyncMeta = useCallback(async () => {
    const [queue, openConflicts] = await Promise.all([
      getPendingSyncChanges(),
      getSyncConflicts(),
    ]);
    setPendingChanges(queue);
    setConflicts(openConflicts);
  }, []);

  const runSyncNow = useCallback(
    async (options: { silentIfDisconnected?: boolean } = {}) => {
      if (syncInFlightRef.current) return;
      if (!navigator.onLine) {
        if (!options.silentIfDisconnected) {
          showSyncNotice(
            'info',
            'You are offline. Changes stay saved locally and will sync when connectivity returns.'
          );
        }
        return;
      }

      if (!googleConnected) {
        await reloadFromDb(false);
        if (!options.silentIfDisconnected) {
          showSyncNotice(
            'info',
            'Local workspace synced across open tabs. Connect Google Calendar in Settings → Integrations for remote sync.'
          );
        }
        return;
      }

      syncInFlightRef.current = true;
      setSyncing(true);
      const attemptAt = new Date().toISOString();
      updateSettings({ syncLastAttemptAt: attemptAt, syncLastError: null });

      try {
        const latestQueue = await getPendingSyncChanges();
        const calId = settingsRef.current.selectedGoogleCalendarId || 'primary';
        const { runGoogleCalendarSync } = await import('./lib/syncEngine');
        const outcome = await runGoogleCalendarSync(
          eventsRef.current,
          latestQueue,
          calId,
          settingsRef.current.timezone,
          { uploadPending: true }
        );

        // Persist reconciled events to IndexedDB
        const existingMap = new Map(eventsRef.current.map((e) => [e.id, e]));
        const writes: Promise<void>[] = [];
        for (const ev of outcome.mergedEvents) {
          const prev = existingMap.get(ev.id);
          if (!prev || JSON.stringify(prev) !== JSON.stringify(ev)) {
            writes.push(putRecord('events', ev));
          }
        }
        if (writes.length > 0) {
          await Promise.all(writes);
          setEvents(outcome.mergedEvents);
          broadcastWorkspaceUpdate();
        }
        await refreshSyncMeta();

        if (outcome.errorMessage === 'AUTH_REQUIRED') {
          const { clearCachedGoogleToken } = await import('./lib/googleCalendar');
          clearCachedGoogleToken();
          setGoogleConnected(false);
          updateSettings({ syncLastError: 'Google session expired. Sign in again to sync.' });
          showSyncNotice('error', 'Google Calendar session expired. Please sign in again.', true);
          return;
        }

        if (outcome.ok) {
          updateSettings({ syncLastSuccessAt: new Date().toISOString(), syncLastError: null });
          if (outcome.conflictsCreated > 0) {
            showSyncNotice(
              'info',
              `Sync finished with ${outcome.conflictsCreated} conflict(s) awaiting review.`
            );
          } else {
            const parts: string[] = [];
            if (outcome.uploadedCount > 0) parts.push(`${outcome.uploadedCount} uploaded`);
            if (outcome.downloadedAdded > 0) parts.push(`${outcome.downloadedAdded} added`);
            if (outcome.downloadedUpdated > 0) parts.push(`${outcome.downloadedUpdated} updated`);
            showSyncNotice(
              'ok',
              parts.length > 0 ? `Synced (${parts.join(', ')}).` : 'Everything is up to date.'
            );
          }
        } else {
          const errMsg = outcome.errorMessage || 'Some changes could not be synced.';
          updateSettings({ syncLastError: errMsg });
          showSyncNotice('error', errMsg, true);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Synchronization failed.';
        updateSettings({ syncLastError: msg });
        showSyncNotice('error', msg, true);
      } finally {
        syncInFlightRef.current = false;
        setSyncing(false);
      }
    },
    [googleConnected, refreshSyncMeta, reloadFromDb, showSyncNotice, updateSettings]
  );

  // Automatic sync when connectivity returns and auto-sync is enabled
  useEffect(() => {
    if (!hydrated) return;
    if (online && wasOfflineRef.current) {
      wasOfflineRef.current = false;
      if (settings.syncAutoEnabled && googleConnected) {
        void runSyncNow({ silentIfDisconnected: true });
      }
    }
  }, [hydrated, online, googleConnected, settings.syncAutoEnabled, runSyncNow]);

  // Periodic auto local backup snapshot check (completely independent of cloud availability)
  useEffect(() => {
    if (!hydrated || !settings.autoLocalSnapshotEnabled) return;
    if (settings.localSnapshotFrequency === 'manual') return;

    const intervalMs =
      settings.localSnapshotFrequency === 'hourly' ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000;

    const checkSnapshot = async () => {
      const lastIso = settingsRef.current.lastLocalSnapshotAt;
      const lastMs = lastIso ? new Date(lastIso).getTime() : 0;
      if (Date.now() - lastMs >= intervalMs) {
        try {
          const snap = await saveLocalSnapshot('auto');
          updateSettings({ lastLocalSnapshotAt: snap.createdAt });
        } catch {
          // Non-fatal if storage quota is temporarily unavailable
        }
      }
    };

    void checkSnapshot();
    const timerId = window.setInterval(() => {
      void checkSnapshot();
    }, 5 * 60 * 1000);
    return () => window.clearInterval(timerId);
  }, [
    hydrated,
    settings.autoLocalSnapshotEnabled,
    settings.localSnapshotFrequency,
    updateSettings,
  ]);

  const handleGoogleSignIn = useCallback(async () => {
    const { signInWithGoogleCalendar } = await import('./lib/googleCalendar');
    const { user } = await signInWithGoogleCalendar();
    setGoogleConnected(true);
    setGoogleUserEmail(user.email || 'Google Account');
    showSyncNotice('ok', `Connected Google Calendar as ${user.email || 'Google Account'}.`);
    // Trigger initial sync immediately after explicit sign-in
    setTimeout(() => {
      void runSyncNow({ silentIfDisconnected: true });
    }, 150);
  }, [runSyncNow, showSyncNotice]);

  const handleGoogleSignOut = useCallback(async () => {
    const { signOutGoogleCalendar } = await import('./lib/googleCalendar');
    await signOutGoogleCalendar();
    setGoogleConnected(false);
    setGoogleUserEmail(null);
    showSyncNotice('info', 'Disconnected from Google Calendar. Local events are preserved.');
  }, [showSyncNotice]);

  // Nearby Sync handlers
  const refreshNearbyMeta = useCallback(async () => {
    const [devices, nQueue, nHistory, openConflicts] = await Promise.all([
      getPairedDevices(),
      getNearbyQueue(),
      getNearbyHistory(),
      getSyncConflicts(),
    ]);
    setPairedDevices(devices);
    setNearbyQueue(nQueue);
    setNearbyHistory(nHistory);
    setConflicts(openConflicts);
  }, []);

  const executeNearbySync = useCallback(
    async (mode: 'all' | 'this' | 'retry', onlyDeviceIds?: string[]) => {
      if (isNearbySyncRunning()) {
        showSyncNotice('info', 'A Nearby Sync run is already in progress.');
        return;
      }
      const controller = createSyncController();
      nearbyControllerRef.current = controller;
      setNearbyPaused(false);
      setNearbySyncing(true);

      try {
        const report = await runNearbyFullSync(deviceIdentityRef.current, {
          mode,
          onlyDeviceIds,
          controller,
          onProgress: (ev) => setNearbyProgress(ev),
        });
        setNearbyLastReport(report);
        await reloadFromDb(false);
        broadcastWorkspaceUpdate();

        if (mode === 'all') {
          updateSettings({ nearbyLastFullSyncAt: report.completedAt });
        }

        if (report.overallStatus === 'failed') {
          showSyncNotice(
            'error',
            `Nearby Sync failed for ${report.failedDevices} device(s).`,
            false
          );
        } else if (report.conflictsCount > 0) {
          showSyncNotice(
            'info',
            `Synchronization completed with ${report.conflictsCount} conflict(s) requiring review.`
          );
        } else if (mode === 'this') {
          showSyncNotice(
            'ok',
            report.recordsReceived > 0
              ? `This device synced (${report.recordsReceived} received).`
              : 'This device is verified and up to date.'
          );
        } else {
          showSyncNotice(
            'ok',
            `Synchronization completed · ${report.syncedDevices} synced, ${report.offlineDevices} offline, ${report.recordsTransferred} record(s) transferred.`
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Nearby Sync failed.';
        showSyncNotice('error', msg);
      } finally {
        setNearbyPaused(false);
        setNearbySyncing(false);
      }
    },
    [reloadFromDb, showSyncNotice, updateSettings]
  );

  const handleSyncAllDevices = useCallback(async () => {
    await executeNearbySync('all');
  }, [executeNearbySync]);

  const handleSyncThisDevice = useCallback(async () => {
    await executeNearbySync('this');
  }, [executeNearbySync]);

  const handleToggleNearbyPause = useCallback(() => {
    const nextPaused = !nearbyControllerRef.current.isPaused();
    nearbyControllerRef.current.setPaused(nextPaused);
    setNearbyPaused(nextPaused);
  }, []);

  const handleRetryFailedDevices = useCallback(async () => {
    const failedIds = pairedDevices
      .filter((d) => {
        const st = nearbyProgress?.deviceStates[d.id]?.status || d.lastStatus;
        return st === 'failed' || st === 'needs_attention';
      })
      .map((d) => d.id);
    if (failedIds.length === 0) return;
    await executeNearbySync('retry', failedIds);
  }, [executeNearbySync, nearbyProgress, pairedDevices]);

  const handleUpdateDeviceIdentity = useCallback(
    (name: string, type: NearbyDeviceType) => {
      const updated = updateLocalDeviceIdentity(name, type);
      setDeviceIdentity(updated);
      deviceIdentityRef.current = updated;
      updateSettings({ nearbyDeviceName: updated.deviceName, nearbyDeviceType: updated.deviceType });
    },
    [updateSettings]
  );

  const handlePairDevice = useCallback(
    async (device: PairedDevice) => {
      await putPairedDevice(device);
      await refreshNearbyMeta();
      broadcastWorkspaceUpdate();
    },
    [refreshNearbyMeta]
  );

  const handleUnpairDevice = useCallback(
    async (device: PairedDevice) => {
      await revokeDeviceFromRelay(device);
      await deletePairedDevice(device.id);
      await refreshNearbyMeta();
      broadcastWorkspaceUpdate();
    },
    [refreshNearbyMeta]
  );

  // Listen for same-device BroadcastChannel Nearby Sync pings and incoming packets
  useEffect(() => {
    if (!hydrated) return;
    return startNearbyBroadcastResponder(deviceIdentityRef, async () => {
      await reloadFromDb(false);
    });
  }, [hydrated, reloadFromDb]);

  // Announce local-relay presence when paired devices exist & auto-sync reconnected peers
  useEffect(() => {
    if (!hydrated || pairedDevices.length === 0 || !online) return;
    let cancelled = false;

    const pingPresence = async () => {
      const reachable = await announceLocalRelayPresence(deviceIdentityRef.current, pairedDevices);
      if (cancelled) return;
      const nowOnlineIds = new Set(reachable.keys());
      const reconnectedIds: string[] = [];
      for (const id of nowOnlineIds) {
        if (!prevOnlineDeviceIdsRef.current.has(id)) {
          reconnectedIds.push(id);
        }
      }
      prevOnlineDeviceIdsRef.current = nowOnlineIds;

      // Update live seen timestamps cleanly
      for (const d of pairedDevices) {
        const info = reachable.get(d.id);
        if (info && d.lastStatus === 'offline') {
          await putPairedDevice({
            ...d,
            lastStatus: 'online',
            lastSeenAt: info.lastSeenAt,
            transport: info.transport,
          });
        }
      }

      if (
        reconnectedIds.length > 0 &&
        settingsRef.current.nearbyAutoSyncEnabled &&
        !isNearbySyncRunning()
      ) {
        void executeNearbySync('retry', reconnectedIds);
      }
    };

    if (!document.hidden) void pingPresence();
    const id = window.setInterval(() => {
      if (!document.hidden) void pingPresence();
    }, 30000);
    const onVisibility = () => {
      if (!document.hidden) void pingPresence();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [hydrated, pairedDevices, online, executeNearbySync]);

  const handleResolveConflict = useCallback(
    async (conflict: SyncConflict, resolution: 'local' | 'remote' | 'both') => {
      if (conflict.provider === 'nearby') {
        const localDeviceId = deviceIdentityRef.current.deviceId;
        const storeName = entityTypeToStoreName(conflict.entityType);

        if (resolution === 'local') {
          if (conflict.localData) {
            const stamped = stampLocalRecord(conflict.localData, localDeviceId);
            await putRecord(storeName, stamped);
            await queueChangeForOfflineDevices(
              conflict.entityType,
              stamped.id,
              'update',
              stamped.syncVersion || 1,
              new Date().toISOString(),
              localDeviceId,
              stamped
            );
          } else {
            await deleteRecord(storeName, conflict.entityId);
            const tomb = createTombstoneRecord(conflict.entityType, conflict.entityId, 1, localDeviceId);
            await putSyncTombstone(tomb);
            await queueChangeForOfflineDevices(
              conflict.entityType,
              conflict.entityId,
              'delete',
              tomb.version,
              tomb.deletedAt,
              localDeviceId,
              undefined,
              tomb
            );
          }
        } else if (resolution === 'remote') {
          if (conflict.remoteData) {
            await putRecord(storeName, conflict.remoteData);
          } else {
            await deleteRecord(storeName, conflict.entityId);
            const tomb = createTombstoneRecord(conflict.entityType, conflict.entityId, 1, localDeviceId);
            await putSyncTombstone(tomb);
          }
        } else if (conflict.localData && conflict.remoteData) {
          // Keep both versions safely under distinct IDs
          const localStamped = stampLocalRecord(conflict.localData, localDeviceId);
          await putRecord(storeName, localStamped);
          const copyId = generateId();
          const copyRecord: SyncableRecord =
            conflict.entityType === 'note'
              ? { ...(conflict.remoteData as NoteItem), id: copyId, title: `${(conflict.remoteData as NoteItem).title} (Conflict Copy)`, syncVersion: 1, originDeviceId: localDeviceId }
              : conflict.entityType === 'event'
              ? { ...(conflict.remoteData as CalendarEvent), id: copyId, title: `${(conflict.remoteData as CalendarEvent).title} (Conflict Copy)`, syncVersion: 1, originDeviceId: localDeviceId }
              : conflict.entityType === 'folder'
              ? { ...(conflict.remoteData as NoteFolder), id: copyId, name: `${(conflict.remoteData as NoteFolder).name} (Conflict Copy)`, syncVersion: 1, originDeviceId: localDeviceId }
              : conflict.entityType === 'alarm'
              ? { ...(conflict.remoteData as AlarmItem), id: copyId, label: `${(conflict.remoteData as AlarmItem).label} (Conflict Copy)`, syncVersion: 1, originDeviceId: localDeviceId }
              : conflict.entityType === 'timer'
              ? { ...(conflict.remoteData as TimerItem), id: copyId, label: `${(conflict.remoteData as TimerItem).label} (Conflict Copy)`, syncVersion: 1, originDeviceId: localDeviceId }
              : conflict.entityType === 'finance_account'
              ? { ...(conflict.remoteData as FinanceAccount), id: copyId, name: `${(conflict.remoteData as FinanceAccount).name} (Conflict Copy)`, syncVersion: 1, originDeviceId: localDeviceId }
              : conflict.entityType === 'finance_transaction'
              ? { ...(conflict.remoteData as FinanceTransaction), id: copyId, title: `${(conflict.remoteData as FinanceTransaction).title} (Conflict Copy)`, syncVersion: 1, originDeviceId: localDeviceId }
              : conflict.entityType === 'finance_goal'
              ? { ...(conflict.remoteData as FinanceGoal), id: copyId, name: `${(conflict.remoteData as FinanceGoal).name} (Conflict Copy)`, syncVersion: 1, originDeviceId: localDeviceId }
              : conflict.entityType === 'finance_recurring'
              ? { ...(conflict.remoteData as FinanceRecurring), id: copyId, title: `${(conflict.remoteData as FinanceRecurring).title} (Conflict Copy)`, syncVersion: 1, originDeviceId: localDeviceId }
              : conflict.entityType === 'wallpaper_asset'
              ? { ...(conflict.remoteData as WallpaperAsset), id: copyId, name: `${(conflict.remoteData as WallpaperAsset).name} (Conflict Copy)`, syncVersion: 1, originDeviceId: localDeviceId }
              : conflict.entityType === 'life_area'
              ? { ...(conflict.remoteData as LifeArea), id: copyId, name: `${(conflict.remoteData as LifeArea).name} (Conflict Copy)`, syncVersion: 1, originDeviceId: localDeviceId }
              : conflict.entityType === 'life_goal'
              ? { ...(conflict.remoteData as LifeGoal), id: copyId, title: `${(conflict.remoteData as LifeGoal).title} (Conflict Copy)`, syncVersion: 1, originDeviceId: localDeviceId }
              : conflict.entityType === 'habit'
              ? { ...(conflict.remoteData as HabitItem), id: copyId, name: `${(conflict.remoteData as HabitItem).name} (Conflict Copy)`, syncVersion: 1, originDeviceId: localDeviceId }
              : conflict.entityType === 'habit_log'
              ? { ...(conflict.remoteData as HabitLog), id: copyId, syncVersion: 1, originDeviceId: localDeviceId }
              : conflict.entityType === 'study_subject'
              ? { ...(conflict.remoteData as StudySubject), id: copyId, name: `${(conflict.remoteData as StudySubject).name} (Conflict Copy)`, syncVersion: 1, originDeviceId: localDeviceId }
              : conflict.entityType === 'study_chapter'
              ? { ...(conflict.remoteData as StudyChapter), id: copyId, title: `${(conflict.remoteData as StudyChapter).title} (Conflict Copy)`, syncVersion: 1, originDeviceId: localDeviceId }
              : conflict.entityType === 'study_session'
              ? { ...(conflict.remoteData as StudySession), id: copyId, syncVersion: 1, originDeviceId: localDeviceId }
              : { ...(conflict.remoteData as FinanceBudget), id: copyId, syncVersion: 1, originDeviceId: localDeviceId };
          await putRecord(storeName, copyRecord);
          await queueChangeForOfflineDevices(
            conflict.entityType,
            copyRecord.id,
            'create',
            1,
            new Date().toISOString(),
            localDeviceId,
            copyRecord
          );
        }

        await removeSyncConflict(conflict.id);
        await reloadFromDb(false);
        broadcastWorkspaceUpdate();
        showSyncNotice(
          'ok',
          resolution === 'both'
            ? 'Conflict resolved — both versions kept.'
            : `Conflict resolved using ${resolution === 'local' ? 'local' : 'remote'} version.`
        );
        return;
      }

      const { primary, copy } = resolveConflictPayload(conflict, resolution);
      const nextEvents = [...eventsRef.current];
      const idx = nextEvents.findIndex((e) => e.id === primary.id);
      if (idx >= 0) nextEvents[idx] = primary;
      else nextEvents.push(primary);
      await putRecord('events', primary);
      if (copy) {
        nextEvents.push(copy);
        await putRecord('events', copy);
      }
      nextEvents.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
      setEvents(nextEvents);

      if (resolution === 'local' && primary.externalSource === 'google' && primary.externalId) {
        await putPendingSyncChange(buildPendingEventChange(primary, 'update'));
      }
      await removeSyncConflict(conflict.id);
      await refreshSyncMeta();
      broadcastWorkspaceUpdate();
      showSyncNotice(
        'ok',
        resolution === 'both'
          ? 'Conflict resolved — both versions kept.'
          : `Conflict resolved using ${resolution === 'local' ? 'local' : 'remote'} version.`
      );
    },
    [refreshSyncMeta, reloadFromDb, showSyncNotice]
  );

  const enqueueRecordWrite = useCallback(
    (entityType: NearbyEntityType, record: SyncableRecord, updatedAt: string, isNew: boolean) => {
      void queueChangeForOfflineDevices(
        entityType,
        record.id,
        isNew ? 'create' : 'update',
        record.syncVersion || 1,
        updatedAt,
        deviceIdentityRef.current.deviceId,
        record
      ).then(() => getNearbyQueue().then(setNearbyQueue));
    },
    []
  );

  const enqueueRecordDelete = useCallback(
    (entityType: NearbyEntityType, entityId: string, prevVersion: number | undefined) => {
      const tomb = createTombstoneRecord(
        entityType,
        entityId,
        prevVersion,
        deviceIdentityRef.current.deviceId
      );
      void putSyncTombstone(tomb)
        .then(() =>
          queueChangeForOfflineDevices(
            entityType,
            entityId,
            'delete',
            tomb.version,
            tomb.deletedAt,
            deviceIdentityRef.current.deviceId,
            undefined,
            tomb
          )
        )
        .then(() => getNearbyQueue().then(setNearbyQueue));
    },
    []
  );

  const handleSaveNote = useCallback((note: NoteItem) => {
    const isNew = !notesRef.current.some((n) => n.id === note.id);
    const stamped = stampLocalRecord(note, deviceIdentityRef.current.deviceId);
    setNotes((prev) => {
      const exists = prev.some((n) => n.id === stamped.id);
      const next = exists ? prev.map((n) => (n.id === stamped.id ? stamped : n)) : [stamped, ...prev];
      next.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      return next;
    });
    void putRecord('notes', stamped).then(() => {
      enqueueRecordWrite('note', stamped, stamped.updatedAt, isNew);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordWrite]);

  const handleDeleteNote = useCallback((id: string) => {
    const target = notesRef.current.find((n) => n.id === id);
    setNotes((prev) => {
      const next = prev.filter((n) => n.id !== id);
      setSelectedNoteId((curr) => (curr === id ? null : curr));
      return next;
    });
    void deleteRecord('notes', id).then(() => {
      enqueueRecordDelete('note', id, target?.syncVersion);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordDelete]);

  const handleSaveFolder = useCallback((folder: NoteFolder) => {
    const isNew = !foldersRef.current.some((f) => f.id === folder.id);
    const stamped = stampLocalRecord(folder, deviceIdentityRef.current.deviceId);
    setFolders((prev) => {
      const exists = prev.some((f) => f.id === stamped.id);
      const next = exists ? prev.map((f) => (f.id === stamped.id ? stamped : f)) : [...prev, stamped];
      next.sort((a, b) => a.name.localeCompare(b.name));
      return next;
    });
    void putRecord('folders', stamped).then(() => {
      enqueueRecordWrite('folder', stamped, stamped.createdAt, isNew);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordWrite]);

  const handleDeleteFolder = useCallback((id: string) => {
    const target = foldersRef.current.find((f) => f.id === id);
    setFolders((prev) => prev.filter((f) => f.id !== id));
    setNotes((prev) =>
      prev.map((n) => {
        if (n.folderId !== id) return n;
        const updated = stampLocalRecord({ ...n, folderId: null }, deviceIdentityRef.current.deviceId);
        void putRecord('notes', updated);
        enqueueRecordWrite('note', updated, updated.updatedAt, false);
        return updated;
      })
    );
    void deleteRecord('folders', id).then(() => {
      enqueueRecordDelete('folder', id, target?.syncVersion);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordDelete, enqueueRecordWrite]);

  const handleSaveEvent = useCallback(
    (ev: CalendarEvent) => {
      const isNew = !eventsRef.current.some((item) => item.id === ev.id);
      const stamped = stampLocalRecord(ev, deviceIdentityRef.current.deviceId);
      setEvents((prev) => {
        const exists = prev.some((item) => item.id === stamped.id);
        const next = exists ? prev.map((item) => (item.id === stamped.id ? stamped : item)) : [...prev, stamped];
        next.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
        return next;
      });
      void putRecord('events', stamped).then(async () => {
        enqueueRecordWrite('event', stamped, stamped.updatedAt, isNew);
        if (stamped.externalSource === 'google' && stamped.externalId) {
          await putPendingSyncChange(buildPendingEventChange(stamped, 'update'));
          await refreshSyncMeta();
        }
        broadcastWorkspaceUpdate();
      });
    },
    [enqueueRecordWrite, refreshSyncMeta]
  );

  const handleDeleteEvent = useCallback(
    (id: string) => {
      const target = eventsRef.current.find((e) => e.id === id);
      setEvents((prev) => prev.filter((item) => item.id !== id));
      void deleteRecord('events', id).then(async () => {
        enqueueRecordDelete('event', id, target?.syncVersion);
        if (target?.externalSource === 'google' && target.externalId) {
          await putPendingSyncChange(buildPendingEventChange(target, 'delete'));
          await refreshSyncMeta();
        }
        broadcastWorkspaceUpdate();
      });
    },
    [enqueueRecordDelete, refreshSyncMeta]
  );

  const handleImportEvents = useCallback((incoming: CalendarEvent[]) => {
    const stampedList = incoming.map((ev) => stampLocalRecord(ev, deviceIdentityRef.current.deviceId));
    stampedList.forEach((ev) => {
      void putRecord('events', ev);
      enqueueRecordWrite('event', ev, ev.updatedAt, true);
    });
    setEvents((prev) => {
      const map = new Map(prev.map((e) => [e.id, e]));
      stampedList.forEach((ev) => map.set(ev.id, ev));
      const next = Array.from(map.values());
      next.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
      return next;
    });
    broadcastWorkspaceUpdate();
  }, [enqueueRecordWrite]);

  const handleSaveAlarm = useCallback((alarm: AlarmItem) => {
    const isNew = !alarmsRef.current.some((a) => a.id === alarm.id);
    const stamped = stampLocalRecord(alarm, deviceIdentityRef.current.deviceId);
    setAlarms((prev) => {
      const exists = prev.some((a) => a.id === stamped.id);
      const next = exists ? prev.map((a) => (a.id === stamped.id ? stamped : a)) : [...prev, stamped];
      next.sort((a, b) => a.time.localeCompare(b.time));
      return next;
    });
    void putRecord('alarms', stamped).then(() => {
      enqueueRecordWrite('alarm', stamped, stamped.createdAt, isNew);
    });
  }, [enqueueRecordWrite]);

  const handleDeleteAlarm = useCallback((id: string) => {
    const target = alarmsRef.current.find((a) => a.id === id);
    setAlarms((prev) => prev.filter((a) => a.id !== id));
    void deleteRecord('alarms', id).then(() => {
      enqueueRecordDelete('alarm', id, target?.syncVersion);
    });
  }, [enqueueRecordDelete]);

  const handleSaveTimer = useCallback((timer: TimerItem) => {
    const prev = timersRef.current;
    const isNew = !prev.some((t) => t.id === timer.id);
    const stamped = stampLocalRecord(timer, deviceIdentityRef.current.deviceId);
    const exists = prev.some((t) => t.id === stamped.id);
    const next = exists ? prev.map((t) => (t.id === stamped.id ? stamped : t)) : [...prev, stamped];
    timersRef.current = next;
    setTimers(next);
    if (stamped.status !== 'paused' || stamped.remainingMs <= 0) {
      setGloballyPausedTimerIds((gp) =>
        gp.includes(stamped.id) ? gp.filter((x) => x !== stamped.id) : gp
      );
    }
    void putRecord('timers', stamped).then(() => {
      enqueueRecordWrite('timer', stamped, stamped.createdAt, isNew);
    });
  }, [enqueueRecordWrite]);

  const handleDeleteTimer = useCallback((id: string) => {
    const target = timersRef.current.find((t) => t.id === id);
    firedTimersRef.current.delete(id);
    setGloballyPausedTimerIds((gp) => (gp.includes(id) ? gp.filter((x) => x !== id) : gp));
    setTimers((prev) => {
      const next = prev.filter((t) => t.id !== id);
      timersRef.current = next;
      return next;
    });
    void deleteRecord('timers', id).then(() => {
      enqueueRecordDelete('timer', id, target?.syncVersion);
    });
  }, [enqueueRecordDelete]);

  // --- Money Management & Wallpaper Handlers (Local-first + Nearby Sync) ---
  const handleUpdateFinanceSettings = useCallback(
    (nextFinance: FinanceSettings) => {
      updateSettings({ finance: nextFinance });
    },
    [updateSettings]
  );

  const handleSaveFinanceAccount = useCallback((acc: FinanceAccount) => {
    const isNew = !financeAccountsRef.current.some((a) => a.id === acc.id);
    const stamped = stampLocalRecord(acc, deviceIdentityRef.current.deviceId);
    setFinanceAccounts((prev) =>
      prev.some((a) => a.id === stamped.id)
        ? prev.map((a) => (a.id === stamped.id ? stamped : a))
        : [...prev, stamped]
    );
    void putRecord('finance_accounts', stamped).then(() => {
      enqueueRecordWrite('finance_account', stamped, stamped.updatedAt, isNew);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordWrite]);

  const handleDeleteFinanceAccount = useCallback((id: string) => {
    const target = financeAccountsRef.current.find((a) => a.id === id);
    setFinanceAccounts((prev) => prev.filter((a) => a.id !== id));
    void deleteRecord('finance_accounts', id).then(() => {
      enqueueRecordDelete('finance_account', id, target?.syncVersion);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordDelete]);

  const handleSaveFinanceTransaction = useCallback((tx: FinanceTransaction) => {
    const isNew = !financeTransactionsRef.current.some((t) => t.id === tx.id);
    const stamped = stampLocalRecord(tx, deviceIdentityRef.current.deviceId);
    setFinanceTransactions((prev) => {
      const next = prev.some((t) => t.id === stamped.id)
        ? prev.map((t) => (t.id === stamped.id ? stamped : t))
        : [stamped, ...prev];
      next.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
      return next;
    });
    void putRecord('finance_transactions', stamped).then(() => {
      enqueueRecordWrite('finance_transaction', stamped, stamped.updatedAt, isNew);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordWrite]);

  const handleDeleteFinanceTransaction = useCallback((id: string) => {
    const target = financeTransactionsRef.current.find((t) => t.id === id);
    setFinanceTransactions((prev) => prev.filter((t) => t.id !== id));
    void deleteRecord('finance_transactions', id).then(() => {
      enqueueRecordDelete('finance_transaction', id, target?.syncVersion);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordDelete]);

  const handleBulkCategorizeTransactions = useCallback((ids: string[], category: string) => {
    const idSet = new Set(ids);
    const nowIso = new Date().toISOString();
    setFinanceTransactions((prev) =>
      prev.map((tx) => {
        if (!idSet.has(tx.id)) return tx;
        const stamped = stampLocalRecord({ ...tx, category, updatedAt: nowIso }, deviceIdentityRef.current.deviceId);
        void putRecord('finance_transactions', stamped).then(() => {
          enqueueRecordWrite('finance_transaction', stamped, stamped.updatedAt, false);
        });
        return stamped;
      })
    );
    broadcastWorkspaceUpdate();
  }, [enqueueRecordWrite]);

  const handleSaveFinanceBudget = useCallback((budget: FinanceBudget) => {
    const isNew = !financeBudgetsRef.current.some((b) => b.id === budget.id);
    const stamped = stampLocalRecord(budget, deviceIdentityRef.current.deviceId);
    setFinanceBudgets((prev) =>
      prev.some((b) => b.id === stamped.id)
        ? prev.map((b) => (b.id === stamped.id ? stamped : b))
        : [...prev, stamped]
    );
    void putRecord('finance_budgets', stamped).then(() => {
      enqueueRecordWrite('finance_budget', stamped, stamped.updatedAt, isNew);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordWrite]);

  const handleDeleteFinanceBudget = useCallback((id: string) => {
    const target = financeBudgetsRef.current.find((b) => b.id === id);
    setFinanceBudgets((prev) => prev.filter((b) => b.id !== id));
    void deleteRecord('finance_budgets', id).then(() => {
      enqueueRecordDelete('finance_budget', id, target?.syncVersion);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordDelete]);

  const handleSaveFinanceGoal = useCallback((goal: FinanceGoal) => {
    const isNew = !financeGoalsRef.current.some((g) => g.id === goal.id);
    const stamped = stampLocalRecord(goal, deviceIdentityRef.current.deviceId);
    setFinanceGoals((prev) =>
      prev.some((g) => g.id === stamped.id)
        ? prev.map((g) => (g.id === stamped.id ? stamped : g))
        : [...prev, stamped]
    );
    void putRecord('finance_goals', stamped).then(() => {
      enqueueRecordWrite('finance_goal', stamped, stamped.updatedAt, isNew);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordWrite]);

  const handleDeleteFinanceGoal = useCallback((id: string) => {
    const target = financeGoalsRef.current.find((g) => g.id === id);
    setFinanceGoals((prev) => prev.filter((g) => g.id !== id));
    void deleteRecord('finance_goals', id).then(() => {
      enqueueRecordDelete('finance_goal', id, target?.syncVersion);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordDelete]);

  const handleSaveFinanceRecurring = useCallback((rule: FinanceRecurring) => {
    const isNew = !financeRecurringRef.current.some((r) => r.id === rule.id);
    const stamped = stampLocalRecord(rule, deviceIdentityRef.current.deviceId);
    setFinanceRecurring((prev) =>
      prev.some((r) => r.id === stamped.id)
        ? prev.map((r) => (r.id === stamped.id ? stamped : r))
        : [...prev, stamped]
    );
    void putRecord('finance_recurring', stamped).then(() => {
      enqueueRecordWrite('finance_recurring', stamped, stamped.updatedAt, isNew);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordWrite]);

  const handleDeleteFinanceRecurring = useCallback((id: string) => {
    const target = financeRecurringRef.current.find((r) => r.id === id);
    setFinanceRecurring((prev) => prev.filter((r) => r.id !== id));
    void deleteRecord('finance_recurring', id).then(() => {
      enqueueRecordDelete('finance_recurring', id, target?.syncVersion);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordDelete]);

  const handleMarkRecurringPaid = useCallback(
    (occ: RecurringOccurrence) => {
      const rule = financeRecurringRef.current.find((r) => r.id === occ.recurring.id);
      if (!rule) return;
      // Guard against duplicate recording offline or across sync
      const alreadyPaid =
        (rule.paidOccurrenceKeys || []).includes(occ.occurrenceKey) ||
        financeTransactionsRef.current.some((t) => t.recurringOccurrenceKey === occ.occurrenceKey);
      if (alreadyPaid) return;

      const nowIso = new Date().toISOString();
      const updatedRule: FinanceRecurring = {
        ...rule,
        paidOccurrenceKeys: [...(rule.paidOccurrenceKeys || []), occ.occurrenceKey],
        updatedAt: nowIso,
      };
      handleSaveFinanceRecurring(updatedRule);

      const fallbackAccId = rule.accountId || financeAccountsRef.current[0]?.id || '';
      if (fallbackAccId) {
        const tx: FinanceTransaction = {
          id: generateId(),
          type: rule.type,
          amount: rule.amount,
          currency: rule.currency,
          title: rule.title,
          category: rule.category,
          date: occ.dueDate,
          accountId: fallbackAccId,
          toAccountId: null,
          notes: rule.notes ? `Recurring: ${rule.notes}` : 'Recorded from recurring rule',
          recurringId: rule.id,
          recurringOccurrenceKey: occ.occurrenceKey,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        handleSaveFinanceTransaction(tx);
        showSyncNotice('ok', `Recorded "${rule.title}" (${occ.dueDate}).`);
      } else {
        showSyncNotice('info', 'Marked as paid. Create an account to also log its transaction.');
      }
    },
    [handleSaveFinanceRecurring, handleSaveFinanceTransaction, showSyncNotice]
  );

  // --- Habit Tracker Handlers (Local-First + Deterministic Sync IDs) ---
  const handleSaveLifeArea = useCallback((area: LifeArea) => {
    const isNew = !lifeAreasRef.current.some((a) => a.id === area.id);
    const stamped = stampLocalRecord(area, deviceIdentityRef.current.deviceId);
    setLifeAreas((prev) =>
      prev.some((a) => a.id === stamped.id)
        ? prev.map((a) => (a.id === stamped.id ? stamped : a))
        : [...prev, stamped]
    );
    void putRecord('life_areas', stamped).then(() => {
      enqueueRecordWrite('life_area', stamped, stamped.updatedAt, isNew);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordWrite]);

  const handleDeleteLifeArea = useCallback((id: string) => {
    const target = lifeAreasRef.current.find((a) => a.id === id);
    setLifeAreas((prev) => prev.filter((a) => a.id !== id));
    void deleteRecord('life_areas', id).then(() => {
      enqueueRecordDelete('life_area', id, target?.syncVersion);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordDelete]);

  const handleSaveLifeGoal = useCallback((goal: LifeGoal) => {
    const isNew = !lifeGoalsRef.current.some((g) => g.id === goal.id);
    const stamped = stampLocalRecord(goal, deviceIdentityRef.current.deviceId);
    setLifeGoals((prev) =>
      prev.some((g) => g.id === stamped.id)
        ? prev.map((g) => (g.id === stamped.id ? stamped : g))
        : [...prev, stamped]
    );
    void putRecord('life_goals', stamped).then(() => {
      enqueueRecordWrite('life_goal', stamped, stamped.updatedAt, isNew);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordWrite]);

  const handleDeleteLifeGoal = useCallback((id: string) => {
    const target = lifeGoalsRef.current.find((g) => g.id === id);
    setLifeGoals((prev) => prev.filter((g) => g.id !== id));
    void deleteRecord('life_goals', id).then(() => {
      enqueueRecordDelete('life_goal', id, target?.syncVersion);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordDelete]);

  const handleSaveHabit = useCallback((habit: HabitItem) => {
    const isNew = !habitsRef.current.some((h) => h.id === habit.id);
    const stamped = stampLocalRecord(habit, deviceIdentityRef.current.deviceId);
    setHabits((prev) =>
      prev.some((h) => h.id === stamped.id)
        ? prev.map((h) => (h.id === stamped.id ? stamped : h))
        : [...prev, stamped]
    );
    void putRecord('habits', stamped).then(() => {
      enqueueRecordWrite('habit', stamped, stamped.updatedAt, isNew);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordWrite]);

  const handleDeleteHabit = useCallback((id: string) => {
    const target = habitsRef.current.find((h) => h.id === id);
    const relatedLogs = habitLogsRef.current.filter((l) => l.habitId === id);
    setHabits((prev) => prev.filter((h) => h.id !== id));
    setHabitLogs((prev) => prev.filter((l) => l.habitId !== id));
    void deleteRecord('habits', id).then(async () => {
      enqueueRecordDelete('habit', id, target?.syncVersion);
      for (const l of relatedLogs) {
        await deleteRecord('habit_logs', l.id);
        enqueueRecordDelete('habit_log', l.id, l.syncVersion);
      }
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordDelete]);

  const handleSetHabitLog = useCallback(
    (habitId: string, dateKey: string, status: HabitLogStatus | null, note = '') => {
      const logId = getHabitLogId(habitId, dateKey);
      const existing = habitLogsRef.current.find((l) => l.id === logId);
      if (!status) {
        if (!existing) return;
        setHabitLogs((prev) => prev.filter((l) => l.id !== logId));
        void deleteRecord('habit_logs', logId).then(() => {
          enqueueRecordDelete('habit_log', logId, existing.syncVersion);
          broadcastWorkspaceUpdate();
        });
        return;
      }
      const nowIso = new Date().toISOString();
      const log: HabitLog = {
        id: logId,
        habitId,
        dateKey,
        status,
        note: note ?? existing?.note ?? '',
        completedAt: nowIso,
        updatedAt: nowIso,
        syncVersion: existing?.syncVersion,
        originDeviceId: existing?.originDeviceId,
      };
      const stamped = stampLocalRecord(log, deviceIdentityRef.current.deviceId);
      setHabitLogs((prev) =>
        prev.some((l) => l.id === logId)
          ? prev.map((l) => (l.id === logId ? stamped : l))
          : [stamped, ...prev]
      );
      void putRecord('habit_logs', stamped).then(() => {
        enqueueRecordWrite('habit_log', stamped, stamped.updatedAt, !existing);
        broadcastWorkspaceUpdate();
      });
    },
    [enqueueRecordWrite, enqueueRecordDelete]
  );

  // --- Study Tracker CRUD & Sync Handlers ---
  const handleSaveStudySubject = useCallback(async (subject: StudySubject) => {
    const isNew = !studySubjectsRef.current.some((s) => s.id === subject.id);
    const stamped = stampLocalRecord(subject, deviceIdentityRef.current.deviceId);
    setStudySubjects((prev) =>
      prev.some((s) => s.id === stamped.id)
        ? prev.map((s) => (s.id === stamped.id ? stamped : s))
        : [...prev, stamped]
    );
    await putRecord('study_subjects', stamped);
    enqueueRecordWrite('study_subject', stamped, stamped.updatedAt, isNew);
    broadcastWorkspaceUpdate();
  }, [enqueueRecordWrite]);

  const handleSaveStudySubjectsBatch = useCallback(
    async (subjects: StudySubject[]) => {
      if (subjects.length === 0) return;
      const existingIds = new Set(studySubjectsRef.current.map((s) => s.id));
      const deviceId = deviceIdentityRef.current.deviceId;
      const stampedList = subjects.map((subject) => ({
        isNew: !existingIds.has(subject.id),
        stamped: stampLocalRecord(subject, deviceId),
      }));
      const byId = new Map(stampedList.map((item) => [item.stamped.id, item.stamped]));
      setStudySubjects((prev) => {
        const updated = prev.map((s) => byId.get(s.id) ?? s);
        const prevIds = new Set(prev.map((s) => s.id));
        for (const item of stampedList) {
          if (!prevIds.has(item.stamped.id)) {
            updated.push(item.stamped);
          }
        }
        return updated;
      });
      await putRecordsBatch(
        'study_subjects',
        stampedList.map((item) => item.stamped)
      );
      for (const item of stampedList) {
        enqueueRecordWrite('study_subject', item.stamped, item.stamped.updatedAt, item.isNew);
      }
      broadcastWorkspaceUpdate();
    },
    [enqueueRecordWrite]
  );

  const handleDeleteStudySubject = useCallback(async (id: string) => {
    const target = studySubjectsRef.current.find((s) => s.id === id);
    const relatedChapters = studyChaptersRef.current.filter((c) => c.subjectId === id);
    const relatedSessions = studySessionsRef.current.filter((s) => s.subjectId === id);
    setStudySubjects((prev) => prev.filter((s) => s.id !== id));
    setStudyChapters((prev) => prev.filter((c) => c.subjectId !== id));
    setStudySessions((prev) => prev.filter((s) => s.subjectId !== id));
    await deleteRecord('study_subjects', id);
    enqueueRecordDelete('study_subject', id, target?.syncVersion);
    for (const ch of relatedChapters) {
      await deleteRecord('study_chapters', ch.id);
      enqueueRecordDelete('study_chapter', ch.id, ch.syncVersion);
    }
    for (const sess of relatedSessions) {
      await deleteRecord('study_sessions', sess.id);
      enqueueRecordDelete('study_session', sess.id, sess.syncVersion);
    }
    broadcastWorkspaceUpdate();
  }, [enqueueRecordDelete]);

  const handleSaveStudyChapter = useCallback(async (chapter: StudyChapter) => {
    const isNew = !studyChaptersRef.current.some((c) => c.id === chapter.id);
    const stamped = stampLocalRecord(chapter, deviceIdentityRef.current.deviceId);
    setStudyChapters((prev) =>
      prev.some((c) => c.id === stamped.id)
        ? prev.map((c) => (c.id === stamped.id ? stamped : c))
        : [...prev, stamped]
    );
    await putRecord('study_chapters', stamped);
    enqueueRecordWrite('study_chapter', stamped, stamped.updatedAt, isNew);
    broadcastWorkspaceUpdate();
  }, [enqueueRecordWrite]);

  const handleSaveStudyChaptersBatch = useCallback(
    async (chapters: StudyChapter[]) => {
      if (chapters.length === 0) return;
      const existingIds = new Set(studyChaptersRef.current.map((c) => c.id));
      const deviceId = deviceIdentityRef.current.deviceId;
      const stampedList = chapters.map((chapter) => ({
        isNew: !existingIds.has(chapter.id),
        stamped: stampLocalRecord(chapter, deviceId),
      }));
      const byId = new Map(stampedList.map((item) => [item.stamped.id, item.stamped]));
      setStudyChapters((prev) => {
        const updated = prev.map((c) => byId.get(c.id) ?? c);
        const prevIds = new Set(prev.map((c) => c.id));
        for (const item of stampedList) {
          if (!prevIds.has(item.stamped.id)) {
            updated.push(item.stamped);
          }
        }
        return updated;
      });
      await putRecordsBatch(
        'study_chapters',
        stampedList.map((item) => item.stamped)
      );
      for (const item of stampedList) {
        enqueueRecordWrite('study_chapter', item.stamped, item.stamped.updatedAt, item.isNew);
      }
      broadcastWorkspaceUpdate();
    },
    [enqueueRecordWrite]
  );

  const handleDeleteStudyChapter = useCallback(async (id: string) => {
    const target = studyChaptersRef.current.find((c) => c.id === id);
    setStudyChapters((prev) => prev.filter((c) => c.id !== id));
    await deleteRecord('study_chapters', id);
    enqueueRecordDelete('study_chapter', id, target?.syncVersion);
    broadcastWorkspaceUpdate();
  }, [enqueueRecordDelete]);

  const handleSaveStudySession = useCallback(async (session: StudySession) => {
    const isNew = !studySessionsRef.current.some((s) => s.id === session.id);
    const stamped = stampLocalRecord(session, deviceIdentityRef.current.deviceId);
    setStudySessions((prev) =>
      prev.some((s) => s.id === stamped.id)
        ? prev.map((s) => (s.id === stamped.id ? stamped : s))
        : [stamped, ...prev]
    );
    await putRecord('study_sessions', stamped);
    enqueueRecordWrite('study_session', stamped, stamped.updatedAt, isNew);
    broadcastWorkspaceUpdate();
  }, [enqueueRecordWrite]);

  const handleDeleteStudySession = useCallback(async (id: string) => {
    const target = studySessionsRef.current.find((s) => s.id === id);
    setStudySessions((prev) => prev.filter((s) => s.id !== id));
    await deleteRecord('study_sessions', id);
    enqueueRecordDelete('study_session', id, target?.syncVersion);
    broadcastWorkspaceUpdate();
  }, [enqueueRecordDelete]);

  const handleSaveWallpaperAsset = useCallback((asset: WallpaperAsset) => {
    const isNew = !wallpaperAssetsRef.current.some((w) => w.id === asset.id);
    const stamped = stampLocalRecord(asset, deviceIdentityRef.current.deviceId);
    setWallpaperAssets((prev) =>
      prev.some((w) => w.id === stamped.id)
        ? prev.map((w) => (w.id === stamped.id ? stamped : w))
        : [...prev, stamped]
    );
    void putRecord('wallpaper_assets', stamped).then(() => {
      enqueueRecordWrite('wallpaper_asset', stamped, stamped.updatedAt, isNew);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordWrite]);

  const handleDeleteWallpaperAsset = useCallback((id: string) => {
    const target = wallpaperAssetsRef.current.find((w) => w.id === id);
    setWallpaperAssets((prev) => prev.filter((w) => w.id !== id));
    void deleteRecord('wallpaper_assets', id).then(() => {
      enqueueRecordDelete('wallpaper_asset', id, target?.syncVersion);
      broadcastWorkspaceUpdate();
    });
  }, [enqueueRecordDelete]);

  const handleStartTimerNow = useCallback((id: string) => {
    firedTimersRef.current.delete(id);
    setGloballyPausedTimerIds((gp) => (gp.includes(id) ? gp.filter((x) => x !== id) : gp));
    setTimers((prev) => {
      const next = prev.map((t) => {
        if (t.id !== id) return t;
        const baseRem =
          t.status === 'completed' || t.remainingMs <= 0 ? t.durationMs : t.remainingMs;
        const updated: TimerItem = {
          ...t,
          status: 'running',
          remainingMs: baseRem,
          startedAt: Date.now(),
        };
        void putRecord('timers', updated);
        return updated;
      });
      timersRef.current = next;
      return next;
    });
  }, []);

  const handleRequestStartTimer = useCallback(
    (id: string, usePreStart: boolean, preStartSeconds: number) => {
      const target = timersRef.current.find((t) => t.id === id);
      if (!target) return;
      if (target.status === 'running') return;

      // Only run pre-start preparation when starting fresh (idle/completed), not when resuming a paused timer
      const shouldPrepare = usePreStart && target.status !== 'paused';
      if (shouldPrepare) {
        timerPreStart.start(
          preStartSeconds,
          () => {
            handleStartTimerNow(id);
          },
          { label: target.label, targetId: id }
        );
      } else {
        handleStartTimerNow(id);
      }
    },
    [timerPreStart, handleStartTimerNow]
  );

  const handlePauseTimer = useCallback((id: string) => {
    setGloballyPausedTimerIds((gp) => (gp.includes(id) ? gp.filter((x) => x !== id) : gp));
    setTimers((prev) =>
      prev.map((t) => {
        if (t.id !== id || t.status !== 'running') return t;
        const elapsed = t.startedAt !== null ? Date.now() - t.startedAt : 0;
        const updated: TimerItem = {
          ...t,
          status: 'paused',
          remainingMs: Math.max(0, t.remainingMs - elapsed),
          startedAt: null,
        };
        void putRecord('timers', updated);
        return updated;
      })
    );
  }, []);

  const handleResetTimer = useCallback((id: string) => {
    firedTimersRef.current.delete(id);
    setGloballyPausedTimerIds((gp) => (gp.includes(id) ? gp.filter((x) => x !== id) : gp));
    setTimers((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const updated: TimerItem = {
          ...t,
          status: 'idle',
          remainingMs: t.durationMs,
          startedAt: null,
        };
        void putRecord('timers', updated);
        return updated;
      })
    );
  }, []);

  const handleAddMinuteTimer = useCallback((id: string) => {
    firedTimersRef.current.delete(id);
    const nowMs = Date.now();
    setTimers((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const liveRem =
          t.status === 'running' && t.startedAt !== null
            ? Math.max(0, t.remainingMs - (nowMs - t.startedAt))
            : t.remainingMs;
        const nextRem = liveRem + 60000;
        const updated: TimerItem = {
          ...t,
          remainingMs: nextRem,
          durationMs: Math.max(t.durationMs, nextRem),
          startedAt: t.status === 'running' ? nowMs : null,
          status: t.status === 'completed' ? 'paused' : t.status,
        };
        void putRecord('timers', updated);
        return updated;
      })
    );
  }, []);

  const handlePauseAllTimers = useCallback(() => {
    const nowMs = Date.now();
    if (timerPreStart.state.active) {
      timerPreStart.cancel();
    }
    const current = timersRef.current;
    const newlyPausedIds: string[] = [];
    let changed = false;
    const next = current.map((t) => {
      if (t.status !== 'running') return t;
      changed = true;
      newlyPausedIds.push(t.id);
      const elapsed = t.startedAt !== null ? nowMs - t.startedAt : 0;
      const updated: TimerItem = {
        ...t,
        status: 'paused',
        remainingMs: Math.max(0, t.remainingMs - elapsed),
        startedAt: null,
      };
      void putRecord('timers', updated);
      return updated;
    });
    if (changed) {
      timersRef.current = next;
      setTimers(next);
      setGloballyPausedTimerIds((prevIds) =>
        Array.from(new Set([...prevIds, ...newlyPausedIds]))
      );
    }
  }, [timerPreStart]);

  const handleResumeAllTimers = useCallback(() => {
    const globalSet = new Set(globallyPausedIdsRef.current);
    if (globalSet.size === 0) return;
    const nowMs = Date.now();
    const current = timersRef.current;
    let changed = false;
    const next = current.map((t) => {
      // Resume ONLY timers that were paused by Pause All; never restart completed, idle, or individually paused timers
      if (!globalSet.has(t.id) || t.status !== 'paused' || t.remainingMs <= 0) return t;
      changed = true;
      firedTimersRef.current.delete(t.id);
      const updated: TimerItem = {
        ...t,
        status: 'running',
        startedAt: nowMs,
      };
      void putRecord('timers', updated);
      return updated;
    });
    if (changed) {
      timersRef.current = next;
      setTimers(next);
    }
    setGloballyPausedTimerIds([]);
  }, []);

  const handleResetAllTimers = useCallback(() => {
    if (timerPreStart.state.active) {
      timerPreStart.cancel();
    }
    firedTimersRef.current.clear();
    setGloballyPausedTimerIds([]);
    const current = timersRef.current;
    let changed = false;
    const next = current.map((t) => {
      if (t.status === 'idle' && t.remainingMs === t.durationMs && t.startedAt === null) {
        return t;
      }
      changed = true;
      const updated: TimerItem = {
        ...t,
        status: 'idle',
        remainingMs: t.durationMs,
        startedAt: null,
      };
      void putRecord('timers', updated);
      return updated;
    });
    if (changed) {
      timersRef.current = next;
      setTimers(next);
    }
  }, [timerPreStart]);

  // Keep Android/tablet screen awake while a stopwatch, timer, or pre-start countdown is active
  const hasRunningTimer = timers.some((t) => t.status === 'running');
  const hasActiveTiming =
    swRunning || swPreStart.state.active || hasRunningTimer || timerPreStart.state.active;

  useEffect(() => {
    if (settings.keepScreenAwake && hasActiveTiming) {
      void acquireWakeLock();
      const onVis = () => {
        if (document.visibilityState === 'visible') {
          void acquireWakeLock();
        }
      };
      document.addEventListener('visibilitychange', onVis);
      return () => {
        document.removeEventListener('visibilitychange', onVis);
      };
    }
    void releaseWakeLock();
  }, [settings.keepScreenAwake, hasActiveTiming]);

  // Trigger alert helper
  const triggerAlert = useCallback(
    (alert: ActiveAlert) => {
      setActiveAlert(alert);
      startAlarmLoop(alert.sound, settings.customSoundDataUrl);
      if (settings.vibrationEnabled) {
        triggerVibration([250, 120, 250, 120, 250]);
      }
      if (settings.notificationsEnabled) {
        void sendDesktopNotification(alert.title, alert.subtitle, alert.id, {
          vibrate: settings.vibrationEnabled,
        });
      }
    },
    [settings.customSoundDataUrl, settings.notificationsEnabled, settings.vibrationEnabled]
  );

  // Running Timers exact completion scheduler (sleeps cleanly until earliest timer ends)
  useEffect(() => {
    if (!hydrated || !hasRunningTimer) return;
    let timeoutId: number | null = null;

    const arm = () => {
      const nowMs = Date.now();
      let soonestMs = Infinity;
      for (const t of timersRef.current) {
        if (t.status !== 'running' || t.startedAt === null) continue;
        if (firedTimersRef.current.has(t.id)) continue;
        const liveRem = t.remainingMs - (nowMs - t.startedAt);
        if (liveRem <= 0) {
          firedTimersRef.current.add(t.id);
          const updated: TimerItem = {
            ...t,
            status: 'completed',
            remainingMs: 0,
            startedAt: null,
          };
          handleSaveTimer(updated);
          triggerAlert({
            id: `timer-${t.id}-${nowMs}`,
            kind: 'timer',
            title: t.label,
            subtitle: 'Countdown finished',
            sound: t.sound,
            refId: t.id,
          });
        } else if (liveRem < soonestMs) {
          soonestMs = liveRem;
        }
      }
      if (Number.isFinite(soonestMs)) {
        timeoutId = window.setTimeout(arm, Math.max(50, Math.min(30000, soonestMs + 25)));
      }
    };

    arm();
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        if (timeoutId !== null) window.clearTimeout(timeoutId);
        arm();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [hydrated, hasRunningTimer, timers, handleSaveTimer, triggerAlert]);

  // Keep any open floating stopwatch/timer windows synced with live App state even when ClockModule is unmounted
  useEffect(() => {
    const swKey = getFloatingWindowKey('stopwatch', 'main');
    if (isFloatingWindowOpen(swKey)) {
      const currentMs = computeStopwatchElapsedMs();
      syncFloatingWindow(
        {
          key: swKey,
          kind: 'stopwatch',
          id: 'main',
          label: 'Stopwatch',
          displayText: formatFloatingHMS(currentMs),
          millisSuffix: formatFloatingCentis(currentMs),
          subText: `${swLaps.length} lap${swLaps.length === 1 ? '' : 's'} recorded`,
          running: swRunning,
          progress: swRunning ? 1 : currentMs > 0 ? 0.5 : 0,
          baseMs: currentMs,
          startedAtMs: swRunning ? Date.now() : null,
          theme: isDarkActive ? 'dark' : 'light',
        },
        {
          onStartPause: () => {
            if (swRunningRef.current) {
              handleStopwatchPause();
            } else {
              handleStopwatchStartOrResume(false, 0);
            }
          },
          onReset: () => handleStopwatchReset(),
          onReturnToApp: () => {
            setRoute('clock');
            setClockTab('stopwatch');
          },
        }
      );
    }

    for (const t of timers) {
      const key = getFloatingWindowKey('timer', t.id);
      if (!isFloatingWindowOpen(key)) continue;
      const liveRem =
        t.status === 'running' && t.startedAt !== null
          ? Math.max(0, t.remainingMs - (Date.now() - t.startedAt))
          : Math.max(0, t.remainingMs);
      syncFloatingWindow(
        {
          key,
          kind: 'timer',
          id: t.id,
          label: t.label,
          displayText: formatFloatingHMS(liveRem),
          subText: '',
          running: t.status === 'running',
          completed: t.status === 'completed',
          progress: t.durationMs > 0 ? liveRem / t.durationMs : 0,
          durationMs: t.durationMs,
          remainingMs: t.remainingMs,
          startedAtMs: t.status === 'running' ? (t.startedAt ?? Date.now()) : null,
          soundUrl: getAlarmSoundUrl(t.sound, settings.customSoundDataUrl),
          soundEnabled: settings.soundEnabled,
          soundVolume: settings.soundVolume,
          theme: isDarkActive ? 'dark' : 'light',
        },
        {
          onStartPause: () => {
            const latest = timersRef.current.find((item) => item.id === t.id);
            if (!latest) return;
            if (latest.status === 'running') {
              handlePauseTimer(t.id);
            } else {
              handleRequestStartTimer(t.id, false, 0);
            }
          },
          onReset: () => handleResetTimer(t.id),
          onReturnToApp: () => {
            setRoute('clock');
            setClockTab('timers');
          },
        }
      );
    }
  }, [
    timers,
    swRunning,
    swPausedMs,
    swLaps.length,
    isDarkActive,
    computeStopwatchElapsedMs,
    handleStopwatchPause,
    handleStopwatchStartOrResume,
    handleStopwatchReset,
    handlePauseTimer,
    handleRequestStartTimer,
    handleResetTimer,
    settings.customSoundDataUrl,
    settings.soundEnabled,
    settings.soundVolume,
  ]);

  // Snoozed Alarms exact completion scheduler (wakes cleanly when earliest snooze ends)
  useEffect(() => {
    if (!hydrated) return;
    const snoozed = alarms.filter((a) => a.enabled && a.snoozedUntil);
    if (snoozed.length === 0) return;

    let timeoutId: number | null = null;
    const armSnooze = () => {
      const nowDate = new Date();
      const nowMs = nowDate.getTime();
      let soonestDelay = Infinity;
      for (const alarm of alarmsRef.current) {
        if (!alarm.enabled || !alarm.snoozedUntil) continue;
        const delay = alarm.snoozedUntil - nowMs;
        if (delay <= 0) {
          const snoozeGuardKey = `snooze_${alarm.id}_${alarm.snoozedUntil}`;
          if (firedAlarmsRef.current.has(snoozeGuardKey)) continue;
          firedAlarmsRef.current.add(snoozeGuardKey);
          const updated: AlarmItem = { ...alarm, snoozedUntil: null };
          handleSaveAlarm(updated);
          triggerAlert({
            id: `snooze-${alarm.id}-${nowMs}`,
            kind: 'alarm',
            title: alarm.label,
            subtitle: `Snoozed alarm · ${formatTime(nowDate, settingsRef.current.timeFormat)}`,
            sound: alarm.sound,
            refId: alarm.id,
            snoozeMinutes: alarm.snoozeMinutes,
          });
        } else if (delay < soonestDelay) {
          soonestDelay = delay;
        }
      }
      if (Number.isFinite(soonestDelay)) {
        timeoutId = window.setTimeout(
          armSnooze,
          Math.max(50, Math.min(30000, soonestDelay + 25))
        );
      }
    };

    armSnooze();
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    };
  }, [hydrated, alarms, handleSaveAlarm, triggerAlert]);

  // Minute-cadence scheduler: checks Scheduled Alarms and Calendar Event Reminders
  useEffect(() => {
    if (!hydrated) return;
    const nowDate = new Date();
    const nowMs = nowDate.getTime();
    const hh = String(nowDate.getHours()).padStart(2, '0');
    const mm = String(nowDate.getMinutes()).padStart(2, '0');
    const currentHHMM = `${hh}:${mm}`;
    const todayKey = `${nowDate.getFullYear()}-${nowDate.getMonth() + 1}-${nowDate.getDate()}_${currentHHMM}`;
    const dayOfWeek = nowDate.getDay();

    // 1. Check Scheduled Alarms (guarded against duplicate trigger within the same minute)
    alarms.forEach((alarm) => {
      if (!alarm.enabled) return;
      if (alarm.time === currentHHMM && alarm.lastTriggeredKey !== todayKey) {
        const guardKey = `alarm_${alarm.id}_${todayKey}`;
        if (firedAlarmsRef.current.has(guardKey)) return;
        const matchesDay = alarm.days.length === 0 || alarm.days.includes(dayOfWeek);
        if (matchesDay) {
          firedAlarmsRef.current.add(guardKey);
          const updated: AlarmItem = {
            ...alarm,
            lastTriggeredKey: todayKey,
            enabled: alarm.days.length === 0 ? false : alarm.enabled,
          };
          handleSaveAlarm(updated);
          triggerAlert({
            id: `alarm-${alarm.id}-${todayKey}`,
            kind: 'alarm',
            title: alarm.label,
            subtitle: `Scheduled for ${formatTime(nowDate, settings.timeFormat)}`,
            sound: alarm.sound,
            refId: alarm.id,
            snoozeMinutes: alarm.snoozeMinutes,
          });
        }
      }
    });

    // 2. Check Calendar Event Reminders (only expand events when at least one reminder is configured)
    const hasPresetReminders = events.some(
      (ev) => ev.reminderMinutes !== null && ev.reminderMinutes !== undefined
    );
    if (hasPresetReminders) {
      const windowStart = startOfDay(nowDate);
      const windowEnd = endOfDay(addDays(nowDate, 1));
      const occs = expandEventsForRange(events, windowStart, windowEnd);
      occs.forEach((occ) => {
        if (occ.event.reminderMinutes === null || occ.event.reminderMinutes === undefined) return;
        const remindAtMs = occ.start.getTime() - occ.event.reminderMinutes * 60000;
        const reminderKey = `${occ.occurrenceKey}_${occ.event.reminderMinutes}`;
        if (
          !firedRemindersRef.current.has(reminderKey) &&
          nowMs >= remindAtMs &&
          nowMs - remindAtMs < 65000
        ) {
          firedRemindersRef.current.add(reminderKey);
          triggerAlert({
            id: reminderKey,
            kind: 'event',
            title: occ.event.title,
            subtitle: occ.event.allDay
              ? 'All-day event reminder'
              : `Starts at ${formatTime(occ.start, settings.timeFormat)}${
                  occ.event.location ? ` · ${occ.event.location}` : ''
                }`,
            sound: settings.defaultAlarmSound,
            refId: occ.event.id,
          });
        }
      });
    }

    // Check custom reminder dates/times independently (supports reminders earlier than event date)
    events.forEach((ev) => {
      if (!ev.reminderDate || !ev.reminderTime) return;
      if (!isValidDateString(ev.reminderDate) || !isValidTimeString(ev.reminderTime)) return;
      const customAt = combineDateAndTime(ev.reminderDate, ev.reminderTime);
      const customAtMs = customAt.getTime();
      const customKey = `${ev.id}_custom_${ev.reminderDate}_${ev.reminderTime}`;
      if (
        !firedRemindersRef.current.has(customKey) &&
        nowMs >= customAtMs &&
        nowMs - customAtMs < 65000
      ) {
        firedRemindersRef.current.add(customKey);
        const eventStart = new Date(ev.start);
        triggerAlert({
          id: customKey,
          kind: 'event',
          title: ev.title,
          subtitle: `Event on ${formatDate(eventStart, settings.dateFormat, settings.timezone)}${
            ev.allDay ? ' (All day)' : ` · ${formatTime(eventStart, settings.timeFormat)}`
          }`,
          sound: settings.defaultAlarmSound,
          refId: ev.id,
        });
      }
    });
  }, [
    hydrated,
    now,
    alarms,
    events,
    settings.timeFormat,
    settings.dateFormat,
    settings.timezone,
    settings.defaultAlarmSound,
    handleSaveAlarm,
    triggerAlert,
  ]);

  // Gently preload secondary route chunks during idle time after startup so opening heavy
  // sections (Study Tracker, Settings, Calendar, Notes, Money) never pauses on lazy fetch.
  useEffect(() => {
    if (!hydrated) return;
    const routesToWarm: AppRoute[] = [
      'study',
      'settings',
      'calendar',
      'notes',
      'money',
      'clock',
      'habits',
      'calculator',
    ];
    let idx = 0;
    let timerId: number | null = null;
    let idleId: number | null = null;
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    const scheduleNext = () => {
      if (idx >= routesToWarm.length) return;
      const run = () => {
        if (idx < routesToWarm.length) {
          prefetchRoute(routesToWarm[idx++]);
          timerId = window.setTimeout(scheduleNext, 120);
        }
      };
      if (typeof w.requestIdleCallback === 'function') {
        idleId = w.requestIdleCallback(run, { timeout: 1200 });
      } else {
        timerId = window.setTimeout(run, 180);
      }
    };

    timerId = window.setTimeout(scheduleNext, 450);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      if (idleId !== null && typeof w.cancelIdleCallback === 'function') {
        w.cancelIdleCallback(idleId);
      }
    };
  }, [hydrated]);

  const handleDismissAlert = () => {
    stopAlarmLoop();
    stopVibration();
    setActiveAlert(null);
  };

  const handleSnoozeAlert = () => {
    if (!activeAlert || activeAlert.kind !== 'alarm') return;
    stopAlarmLoop();
    stopVibration();
    const target = alarms.find((a) => a.id === activeAlert.refId);
    if (target && (activeAlert.snoozeMinutes ?? 0) > 0) {
      handleSaveAlarm({
        ...target,
        enabled: true,
        snoozedUntil: Date.now() + (activeAlert.snoozeMinutes || 5) * 60000,
      });
    }
    setActiveAlert(null);
  };

  const handleQuickCreateNote = useCallback(() => {
    setRoute('notes');
    setPendingCreateNote(true);
    setQuickAddOpen(false);
  }, []);

  const handleQuickSaveScratchpad = (title: string, body: string) => {
    const nowIso = new Date().toISOString();
    const html = body
      ? body
          .split('\n')
          .map((line) => `<p>${line.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
          .join('')
      : '';
    const note: NoteItem = {
      id: generateId(),
      title,
      content: html,
      plainText: body,
      folderId: null,
      tags: [],
      pinned: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    handleSaveNote(note);
  };

  const handleQuickCreateEvent = useCallback(() => {
    setRoute('calendar');
    setPendingOpenEvent(true);
    setQuickAddOpen(false);
  }, []);

  const handleQuickCreateTimer = useCallback(() => {
    setRoute('clock');
    setClockTab('timers');
    setPendingOpenTimer(true);
    setQuickAddOpen(false);
  }, []);

  const handleQuickCreateAlarm = useCallback(() => {
    setRoute('clock');
    setClockTab('alarms');
    setPendingOpenAlarm(true);
    setQuickAddOpen(false);
  }, []);

  const activeNotes = useMemo(() => notes.filter((n) => !n.deletedAt), [notes]);
  const handleNavigateClock = useCallback((tab: ClockTab) => {
    setClockTab(tab);
    setRoute('clock');
  }, []);
  const handleOpenNote = useCallback((id: string) => {
    setSelectedNoteId(id);
    setRoute('notes');
  }, []);
  const handleOpenEvent = useCallback((ev: CalendarEvent) => {
    setExternalEditEvent(ev);
    setRoute('calendar');
  }, []);
  const handleConsumeOpenEvent = useCallback(() => setPendingOpenEvent(false), []);
  const handleClearExternalEdit = useCallback(() => setExternalEditEvent(null), []);
  const handleConsumeCreateNote = useCallback(() => setPendingCreateNote(false), []);
  const handleConsumeOpenTimer = useCallback(() => setPendingOpenTimer(false), []);
  const handleConsumeOpenAlarm = useCallback(() => setPendingOpenAlarm(false), []);
  const handleCloseSearch = useCallback(() => setSearchOpen(false), []);
  const handleOpenConflicts = useCallback(() => setConflictModalOpen(true), []);
  const handleSyncNowCallback = useCallback(() => runSyncNow(), [runSyncNow]);

  const handleRestoreSelective = async (
    backup: LifeDeskBackup,
    selection: BackupSelection,
    mode: 'replace' | 'merge'
  ) => {
    const ws = await restoreBackupSelective(backup, selection, mode);
    setNotes(ws.notes);
    setFolders(ws.folders);
    setEvents(ws.events);
    setAlarms(ws.alarms);
    setTimers(ws.timers);
    setFinanceAccounts(ws.financeAccounts || []);
    setFinanceTransactions(ws.financeTransactions || []);
    setFinanceBudgets(ws.financeBudgets || []);
    setFinanceGoals(ws.financeGoals || []);
    setFinanceRecurring(ws.financeRecurring || []);
    setWallpaperAssets(ws.wallpaperAssets || []);
    setLifeAreas(ws.lifeAreas || []);
    setLifeGoals(ws.lifeGoals || []);
    setHabits(ws.habits || []);
    setHabitLogs(ws.habitLogs || []);
    setStudySubjects(ws.studySubjects || []);
    setStudyChapters(ws.studyChapters || []);
    setStudySessions(ws.studySessions || []);
    setSettings(ws.settings);
    setSelectedNoteId(ws.notes[0]?.id || null);
    broadcastWorkspaceUpdate();
  };

  const handleClearAllData = async () => {
    swPreStart.cancel();
    timerPreStart.cancel();
    handleStopwatchReset();
    stopAlarmLoop();
    const ws = await clearAllWorkspaceData();
    setNotes(ws.notes);
    setFolders(ws.folders);
    setEvents(ws.events);
    setAlarms(ws.alarms);
    setTimers(ws.timers);
    setFinanceAccounts([]);
    setFinanceTransactions([]);
    setFinanceBudgets([]);
    setFinanceGoals([]);
    setFinanceRecurring([]);
    setWallpaperAssets([]);
    setLifeAreas([]);
    setLifeGoals([]);
    setHabits([]);
    setHabitLogs([]);
    setStudySubjects([]);
    setStudyChapters([]);
    setStudySessions([]);
    setSettings(ws.settings);
    setSelectedNoteId(null);
    broadcastWorkspaceUpdate();
  };

  const openNearbySettings = () => {
    skipScrollRestoreRef.current = true;
    delete routeScrollPositionsRef.current.settings;
    setRoute('settings');
    setMobileMenuOpen(false);
    window.setTimeout(() => {
      const target = document.getElementById('nearby-sync-section');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.setTimeout(() => {
          document
            .getElementById('nearby-sync-section')
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
      }
    }, 100);
  };

  const routeLabel = ROUTE_LABELS[route] || 'Dashboard';
  const activeWallpaperProfile =
    settings.wallpaper?.separateMobile && isMobileViewport
      ? settings.wallpaper.mobile
      : settings.wallpaper?.desktop;
  const hasActiveWallpaper = Boolean(
    activeWallpaperProfile && activeWallpaperProfile.sourceType !== 'none'
  );
  const panelAlpha = hasActiveWallpaper
    ? Math.max(0.84, 1 - (activeWallpaperProfile?.panelTransparency ?? 0.12))
    : 1;

  if (!hydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--app-background)]">
        <div className="flex items-center gap-3 text-sm text-[var(--text-secondary)]">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--border-muted)] border-t-[var(--accent-primary)]" />
          Loading LifeDesk workspace…
        </div>
      </div>
    );
  }

  const useCssZoom =
    typeof window !== 'undefined' && !window.electronAPI?.setZoomFactor;
  const effectiveZoom = Math.max(0.7, Math.min(1.6, settings.uiZoom || 1));
  const isFullPageRoute = route === 'notes' || route === 'calendar';

  return (
    <MotionConfig reducedMotion="user">
    <div
      className={`relative flex h-screen w-full overflow-hidden bg-[var(--app-background)] text-[var(--text-primary)] ${
        hasActiveWallpaper ? 'has-wallpaper' : ''
      }`}
      style={
        {
          '--ld-panel-alpha': String(panelAlpha),
          ...(useCssZoom && effectiveZoom !== 1
            ? { zoom: effectiveZoom, height: `${100 / effectiveZoom}vh` }
            : {}),
        } as React.CSSProperties
      }
    >
      {settings.wallpaper && (
        <WallpaperLayer
          wallpaper={settings.wallpaper}
          assets={wallpaperAssets}
          isDarkActive={isDarkActive}
          isMobileViewport={isMobileViewport}
        />
      )}
      <div className="ld-material-ambient" aria-hidden="true" />

      {/* Desktop Sidebar */}
      <aside
        ref={desktopSidebarRef}
        onPointerDown={(e) => {
          sidebarPointerDownRef.current = { x: e.clientX, y: e.clientY };
        }}
        onClick={(e) => {
          if (shouldIgnoreSidebarToggle(e.target, e)) return;
          updateSettings({ sidebarCollapsed: !settings.sidebarCollapsed });
        }}
        title={settings.sidebarCollapsed ? 'Click empty space to expand sidebar' : 'Click empty space to collapse sidebar'}
        className={`ld-sidebar relative z-20 hidden md:flex h-full shrink-0 flex-col border-r border-[var(--border-muted)] bg-[var(--sidebar-background)] transition-[width,background-color,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
          settings.sidebarCollapsed ? 'w-[68px]' : 'w-60'
        }`}
      >
        <SidebarActivePill
          containerRef={desktopSidebarRef}
          scrollContainerRef={desktopNavRef}
          activeKey={route}
          insetClass="inset-x-2.5"
          layoutSignature={`${settings.sidebarOrder?.join(',') ?? ''}|${settings.sidebarCollapsed ? '1' : '0'}`}
        />

        {/* Fixed Logo Header: full readable icon when collapsed, no cramped arrow, click logo to expand */}
        <div
          className={`relative z-10 flex h-14 items-center border-b border-[var(--border-muted)] ${
            settings.sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              if (settings.sidebarCollapsed) {
                updateSettings({ sidebarCollapsed: false });
              } else {
                setRoute('dashboard');
              }
            }}
            title={settings.sidebarCollapsed ? 'Expand sidebar' : 'LifeDesk Dashboard'}
            aria-label={settings.sidebarCollapsed ? 'Expand sidebar' : 'Go to Dashboard'}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer"
          >
            <img
              src="/icons/icon-128x128.png"
              alt="LifeDesk"
              width={28}
              height={28}
              decoding="async"
              className="h-7 w-7 rounded-lg shrink-0 object-contain"
            />
            {!settings.sidebarCollapsed && (
              <span className="font-display text-base font-bold tracking-tight text-[var(--text-primary)] truncate">
                LifeDesk
              </span>
            )}
          </button>
          {!settings.sidebarCollapsed && (
            <button
              type="button"
              onClick={() => updateSettings({ sidebarCollapsed: true })}
              className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer shrink-0"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav ref={desktopNavRef} className="relative z-10 flex-1 min-h-0 overflow-y-auto p-2.5 space-y-5">
          {/* MAIN */}
          <div className="space-y-1">
            {!settings.sidebarCollapsed && (
              <div className="px-3 pb-1 text-[10px] font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                Main
              </div>
            )}
            {orderedNavItems.map((item) => {
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-sidebar-active={active ? 'true' : undefined}
                  aria-current={active ? 'page' : undefined}
                  onMouseEnter={() => prefetchRoute(item.id)}
                  onFocus={() => prefetchRoute(item.id)}
                  onPointerDown={() => prefetchRoute(item.id)}
                  onClick={() => setRoute(item.id)}
                  title={settings.sidebarCollapsed ? item.label : undefined}
                  className={`group relative flex h-9 w-full items-center gap-3 rounded-lg text-xs font-medium transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                    settings.sidebarCollapsed ? 'justify-center px-0' : 'px-3'
                  } ${
                    active
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span
                    className={`relative z-10 flex items-center gap-3 min-w-0 ${
                      prefersReduced ? '' : 'transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] group-active:scale-[0.98]'
                    }`}
                  >
                    <span className={`shrink-0 flex items-center justify-center transition-colors duration-150 ${active ? 'text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]' : ''}`}>
                      {item.icon}
                    </span>
                    {!settings.sidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </span>
                </button>
              );
            })}
          </div>

          {/* SYNCHRONIZATION */}
          <div className="space-y-1">
            {!settings.sidebarCollapsed && (
              <div className="px-3 pb-1 text-[10px] font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                Synchronization
              </div>
            )}
            <motion.button
              type="button"
              whileTap={prefersReduced ? undefined : BUTTON_TAP}
              disabled={nearbySyncing}
              onClick={() => void handleSyncAllDevices()}
              title={
                settings.sidebarCollapsed
                  ? 'Sync All My Devices'
                  : pairedDevices.length > 0
                  ? `Sync all ${pairedDevices.length} paired device(s)`
                  : 'Sync All My Devices'
              }
              className={`flex h-9 w-full items-center gap-3 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap ${
                settings.sidebarCollapsed ? 'justify-center px-0' : 'px-3'
              }`}
            >
              <RefreshCw className={`h-4 w-4 shrink-0 ${nearbySyncing ? 'animate-spin text-[var(--accent-secondary)]' : ''}`} />
              {!settings.sidebarCollapsed && (
                <>
                  <span className="truncate flex-1 text-left">
                    {nearbySyncing ? 'Syncing…' : 'Sync All My Devices'}
                  </span>
                  {nearbyQueue.length > 0 && (
                    <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-md bg-[var(--accent-highlight)]/20 px-1 font-mono text-[10px] text-[var(--accent-highlight-text)]">
                      {nearbyQueue.length}
                    </span>
                  )}
                </>
              )}
            </motion.button>
            <button
              type="button"
              onClick={openNearbySettings}
              title={settings.sidebarCollapsed ? 'Nearby Sync / Device Management' : undefined}
              className={`flex h-9 w-full items-center gap-3 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer whitespace-nowrap ${
                settings.sidebarCollapsed ? 'justify-center px-0' : 'px-3'
              }`}
            >
              <Laptop className="h-4 w-4 shrink-0" />
              {!settings.sidebarCollapsed && <span className="truncate">Nearby Sync</span>}
            </button>
          </div>
        </nav>

        {/* PREFERENCES & Footer */}
        <div className="relative z-10 border-t border-[var(--border-muted)] p-2.5 space-y-2">
          {!settings.sidebarCollapsed && (
            <div className="px-3 text-[10px] font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
              Preferences
            </div>
          )}

          <ThemeSegmentedSwitch
            value={settings.theme}
            isDarkActive={isDarkActive}
            onChange={(theme) => updateSettings({ theme })}
            collapsed={settings.sidebarCollapsed}
          />

          <button
            type="button"
            data-sidebar-active={route === 'settings' ? 'true' : undefined}
            aria-current={route === 'settings' ? 'page' : undefined}
            onMouseEnter={() => prefetchRoute('settings')}
            onFocus={() => prefetchRoute('settings')}
            onPointerDown={() => prefetchRoute('settings')}
            onClick={() => setRoute('settings')}
            title={settings.sidebarCollapsed ? 'Settings' : undefined}
            className={`group relative flex h-9 w-full items-center gap-3 rounded-lg text-xs font-medium transition-colors duration-150 whitespace-nowrap cursor-pointer ${
              settings.sidebarCollapsed ? 'justify-center px-0' : 'px-3'
            } ${
              route === 'settings'
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span
              className={`relative z-10 flex items-center gap-3 min-w-0 ${
                prefersReduced ? '' : 'transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] group-active:scale-[0.98]'
              }`}
            >
              <SettingsIcon className={`h-4 w-4 shrink-0 transition-colors duration-150 ${route === 'settings' ? 'text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]' : ''}`} />
              {!settings.sidebarCollapsed && <span>Settings</span>}
            </span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
      {mobileMenuOpen && (
        <motion.div
          key="mobile-nav-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={prefersReduced ? { duration: 0 } : BACKDROP_TRANSITION}
          className="ld-modal-backdrop fixed inset-0 z-50 flex md:hidden bg-black/50 backdrop-blur-[4px]"
          onClick={() => setMobileMenuOpen(false)}
        >
          <motion.aside
            ref={mobileDrawerRef}
            key="mobile-nav-panel"
            initial={prefersReduced ? { opacity: 0, x: 0 } : { opacity: 0.92, x: '-100%' }}
            animate={{ opacity: 1, x: 0 }}
            exit={prefersReduced ? { opacity: 0, x: 0 } : { opacity: 0.92, x: '-100%' }}
            transition={prefersReduced ? { duration: 0 } : SPRING_SHEET}
            className="ld-mobile-drawer relative flex h-full w-64 flex-col bg-[var(--sidebar-background)] border-r border-[var(--border-muted)] p-3 shadow-2xl cursor-pointer"
            onPointerDown={(e) => {
              sidebarPointerDownRef.current = { x: e.clientX, y: e.clientY };
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (shouldIgnoreSidebarToggle(e.target, e)) return;
              setMobileMenuOpen(false);
            }}
          >
            <SidebarActivePill
              containerRef={mobileDrawerRef}
              scrollContainerRef={mobileNavRef}
              activeKey={route}
              insetClass="inset-x-3"
              layoutSignature={settings.sidebarOrder?.join(',') ?? ''}
            />
            <div className="relative z-10 flex items-center justify-between px-2 py-2 border-b border-[var(--border-muted)]">
              <div className="flex items-center gap-2.5">
                <img
                  src="/icons/icon-128x128.png"
                  alt="LifeDesk"
                  width={28}
                  height={28}
                  decoding="async"
                  className="h-7 w-7 rounded-lg object-contain"
                />
                <span className="font-display text-base font-bold text-[var(--text-primary)]">
                  LifeDesk
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav ref={mobileNavRef} className="relative z-10 flex-1 overflow-y-auto py-3 space-y-5">
              <div className="space-y-1">
                <div className="px-3 pb-1 text-[10px] font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                  Main
                </div>
                {orderedNavItems.map((item) => {
                  const active = route === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-sidebar-active={active ? 'true' : undefined}
                      aria-current={active ? 'page' : undefined}
                      onPointerDown={() => prefetchRoute(item.id)}
                      onFocus={() => prefetchRoute(item.id)}
                      onClick={() => {
                        setRoute(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`group relative flex h-9 w-full items-center gap-3 rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className={`relative z-10 shrink-0 flex items-center justify-center ${active ? 'text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]' : ''}`}>
                        {item.icon}
                      </span>
                      <span className="relative z-10 truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="space-y-1">
                <div className="px-3 pb-1 text-[10px] font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                  Synchronization
                </div>
                <button
                  type="button"
                  disabled={nearbySyncing}
                  onClick={() => {
                    void handleSyncAllDevices();
                    setMobileMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] disabled:opacity-60"
                >
                  <RefreshCw className={`h-4 w-4 ${nearbySyncing ? 'animate-spin text-[var(--accent-secondary)]' : ''}`} />
                  <span>{nearbySyncing ? 'Syncing…' : 'Sync All My Devices'}</span>
                </button>
                <button
                  type="button"
                  onClick={openNearbySettings}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium text-[var(--text-strong)]"
                >
                  <Laptop className="h-4 w-4" />
                  <span>Nearby Sync / Devices</span>
                </button>
              </div>
            </nav>
            <div className="relative z-10 border-t border-[var(--border-muted)] pt-3 space-y-2">
              <div className="px-2 text-[10px] font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                Preferences
              </div>
              <ThemeSegmentedSwitch
                value={settings.theme}
                isDarkActive={isDarkActive}
                onChange={(theme) => updateSettings({ theme })}
              />
              <button
                type="button"
                data-sidebar-active={route === 'settings' ? 'true' : undefined}
                aria-current={route === 'settings' ? 'page' : undefined}
                onPointerDown={() => prefetchRoute('settings')}
                onClick={() => {
                  setRoute('settings');
                  setMobileMenuOpen(false);
                }}
                className={`relative flex h-9 w-full items-center gap-3 rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer ${
                  route === 'settings'
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-strong)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <SettingsIcon className={`relative z-10 h-4 w-4 shrink-0 ${route === 'settings' ? 'text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]' : ''}`} />
                <span className="relative z-10">Settings</span>
              </button>
            </div>
          </motion.aside>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="relative z-10 flex flex-1 min-w-0 min-h-0 flex-col overflow-x-hidden">
        {/* Fixed Single-Row Top Header — click bar/title to smoothly scroll to top */}
        <header
          onClick={(e) => {
            const target = e.target as HTMLElement;
            if (target.closest('button, a, input, select, textarea, [role="button"], [role="menu"]')) {
              return;
            }
            scrollMainToTop();
          }}
          title="Click top bar to scroll to top"
          className="ld-topbar shrink-0 sticky top-0 z-30 flex min-h-[3rem] md:min-h-[3.5rem] pt-safe items-center justify-between gap-3 border-b border-[var(--border-muted)] bg-[var(--topbar-background)] px-3 sm:px-6 cursor-pointer select-none"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden flex h-10 w-10 items-center justify-center rounded-lg text-[var(--text-strong)] hover:bg-[var(--surface-hover)]"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <img
              src="/icons/icon-128x128.png"
              alt="LifeDesk"
              width={24}
              height={24}
              decoding="async"
              onClick={scrollMainToTop}
              className="h-6 w-6 rounded-md md:hidden shrink-0 object-contain cursor-pointer"
            />
            <span
              onClick={scrollMainToTop}
              className="font-display text-sm font-semibold text-[var(--text-primary)] whitespace-nowrap truncate cursor-pointer"
            >
              {routeLabel}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <motion.button
              whileTap={prefersReduced ? undefined : TACTILE_TAP}
              transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search"
              className="ld-glass-control inline-flex min-h-[38px] min-w-[38px] sm:min-h-[34px] sm:min-w-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-muted)] bg-[var(--app-background)] px-2.5 sm:px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:border-[var(--focus-ring)]/50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Search className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden sm:inline rounded bg-[var(--surface-hover)]/80 dark:bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                Ctrl K
              </kbd>
            </motion.button>

            <div ref={quickAddRef} className="relative">
              <motion.button
                whileTap={prefersReduced ? undefined : TACTILE_TAP}
                transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                type="button"
                aria-expanded={quickAddOpen}
                aria-haspopup="menu"
                onClick={() => setQuickAddOpen((v) => !v)}
                aria-label="Quick Add"
                className="ld-glass-primary inline-flex min-h-[38px] min-w-[38px] sm:min-h-[34px] sm:min-w-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                <span className="hidden sm:inline">Quick Add</span>
              </motion.button>

              <AnimatePresence>
                {quickAddOpen && (
                  <motion.div
                    role="menu"
                    aria-label="Quick Add"
                    initial={prefersReduced ? { opacity: 0 } : POPOVER_OPTIC_VARIANTS.initial}
                    animate={POPOVER_OPTIC_VARIANTS.animate}
                    exit={prefersReduced ? { opacity: 0 } : POPOVER_OPTIC_VARIANTS.exit}
                    transition={prefersReduced ? { duration: 0 } : SPRING_MODAL}
                    onClick={(e) => e.stopPropagation()}
                    className="ld-popover ld-frosted-popover absolute right-0 top-full z-40 mt-1.5 w-48 origin-top-right rounded-2xl border border-[var(--border-muted)] bg-[var(--surface-elevated)] p-1.5 shadow-xl"
                  >
                    {[
                      {
                        label: 'New Note',
                        icon: <FileText className="h-3.5 w-3.5" />,
                        action: handleQuickCreateNote,
                      },
                      {
                        label: 'New Event',
                        icon: <Calendar className="h-3.5 w-3.5" />,
                        action: handleQuickCreateEvent,
                      },
                      {
                        label: 'New Timer',
                        icon: <Timer className="h-3.5 w-3.5" />,
                        action: handleQuickCreateTimer,
                      },
                      {
                        label: 'New Alarm',
                        icon: <AlarmClock className="h-3.5 w-3.5" />,
                        action: handleQuickCreateAlarm,
                      },
                    ].map((item) => (
                      <motion.button
                        key={item.label}
                        type="button"
                        role="menuitem"
                        whileTap={prefersReduced ? undefined : TACTILE_TAP}
                        transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                        onClick={item.action}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                      >
                        <span className="text-[var(--text-secondary)]">{item.icon}</span>
                        {item.label}
                      </motion.button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Main Scrollable Viewport */}
        <main
          ref={mainScrollRef}
          onScroll={() => {
            if (!isFullPageRoute && mainScrollRef.current) {
              routeScrollPositionsRef.current[routeRef.current] = mainScrollRef.current.scrollTop;
            }
          }}
          className={`flex-1 min-h-0 ${
            isFullPageRoute
              ? 'flex flex-col overflow-hidden p-0 pb-[calc(3.55rem+env(safe-area-inset-bottom,0px))] md:pb-0'
              : 'ld-scroll-region px-3 pt-3 pb-[calc(5rem+env(safe-area-inset-bottom,0px))] sm:p-6 md:pb-6'
          }`}
        >
          <AnimatePresence>
            {loadError && (
              <motion.div
                key="load-error-banner"
                initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                className={`${
                  isFullPageRoute ? 'mx-3 mt-3 sm:mx-6 sm:mt-4 mb-2' : 'mb-4'
                } rounded-lg border border-[var(--color-error-border)] bg-[var(--color-error-soft)] px-4 py-2.5 text-xs text-[var(--color-error-text)]`}
              >
                {loadError}
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence>
            {recoveryNotice && (
              <motion.div
                key="recovery-notice-banner"
                initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                className={`${
                  isFullPageRoute ? 'mx-3 mt-3 sm:mx-6 sm:mt-4 mb-2' : 'mb-4'
                } flex items-center justify-between gap-3 rounded-lg border border-[var(--accent-highlight)]/45 bg-[var(--accent-highlight)]/15 px-4 py-2.5 text-xs text-[var(--accent-highlight-text)]`}
              >
                <span>{recoveryNotice}</span>
                <button
                  type="button"
                  onClick={() => setRecoveryNotice(null)}
                  className="rounded p-1 hover:bg-[var(--accent-highlight)]/25 cursor-pointer shrink-0"
                  aria-label="Dismiss notice"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence>
            {syncNotice && (
              <motion.div
                key="sync-notice"
                initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={prefersReduced ? { duration: 0 } : MICRO_TRANSITION}
                className={`${
                  isFullPageRoute ? 'mx-3 mt-3 sm:mx-6 sm:mt-4 mb-2' : 'mb-4'
                } flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs ${
                  syncNotice.kind === 'ok'
                    ? 'border-[var(--color-success-border)] bg-[var(--color-success-soft)] text-[var(--color-success-text)]'
                    : syncNotice.kind === 'error'
                    ? 'border-[var(--color-error-border)] bg-[var(--color-error-soft)] text-[var(--color-error-text)]'
                    : 'border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]'
                }`}
              >
                <span>{syncNotice.text}</span>
                <div className="flex items-center gap-2 shrink-0">
                  {syncNotice.retryable && (
                    <button
                      type="button"
                      onClick={() => void runSyncNow()}
                      className="rounded-md border border-current px-2.5 py-1 text-[11px] font-medium hover:opacity-80 cursor-pointer"
                    >
                      Retry
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSyncNotice(null)}
                    className="rounded p-1 hover:bg-[var(--surface-hover)] cursor-pointer"
                    aria-label="Dismiss sync notification"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <Suspense fallback={<ModuleGlassSkeleton />}>
          <AnimatePresence mode="wait" initial={false}>
          <motion.div
            ref={(node) => {
              (routeStageRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
              if (node && lastMountedRouteRef.current !== route) {
                lastMountedRouteRef.current = route;
                if (!skipScrollRestoreRef.current && mainScrollRef.current && !isFullPageRoute) {
                  mainScrollRef.current.scrollTop = routeScrollPositionsRef.current[route] ?? 0;
                }
                skipScrollRestoreRef.current = false;
              }
            }}
            key={route}
            initial={
              prefersReduced
                ? false
                : isFullPageRoute
                ? { opacity: 0 }
                : { opacity: 0, y: 6 }
            }
            animate={
              isFullPageRoute
                ? { opacity: 1, transition: prefersReduced ? { duration: 0 } : SECTION_ENTER_TRANSITION }
                : { opacity: 1, y: 0, transition: prefersReduced ? { duration: 0 } : SECTION_ENTER_TRANSITION }
            }
            exit={
              prefersReduced
                ? { opacity: 1 }
                : { opacity: 0, transition: SECTION_EXIT_TRANSITION }
            }
            onAnimationStart={() => {
              routeStageRef.current?.classList.add('ld-route-transitioning');
            }}
            onAnimationComplete={() => {
              routeStageRef.current?.classList.remove('ld-route-transitioning');
            }}
            className={`ld-route-stage ${
              isFullPageRoute ? 'flex flex-1 min-h-0 w-full flex-col overflow-hidden' : ''
            }`}
          >
              {route === 'dashboard' && (
                <DashboardModule
                  now={now}
                  settings={settings}
                  onUpdateSettings={updateSettings}
                  notes={activeNotes}
                  events={events}
                  alarms={alarms}
                  timers={timers}
                  studySubjects={studySubjects}
                  studyChapters={studyChapters}
                  studySessions={studySessions}
                  onNavigate={setRoute}
                  onNavigateClock={handleNavigateClock}
                  onOpenNote={handleOpenNote}
                  onOpenEvent={handleOpenEvent}
                  onQuickCreateEvent={handleQuickCreateEvent}
                  onQuickCreateTimer={handleQuickCreateTimer}
                  onQuickCreateAlarm={handleQuickCreateAlarm}
                  onQuickCreateNote={handleQuickCreateNote}
                  onStartTimer={handleRequestStartTimer}
                  onPauseTimer={handlePauseTimer}
                  onResetTimer={handleResetTimer}
                  timerPreStartState={timerPreStart.state}
                  onCancelTimerPreStart={timerPreStart.cancel}
                />
              )}

              {route === 'calendar' && (
                <CalendarModule
                  now={now}
                  events={events}
                  settings={settings}
                  onUpdateSettings={updateSettings}
                  onSaveEvent={handleSaveEvent}
                  onDeleteEvent={handleDeleteEvent}
                  onImportEvents={handleImportEvents}
                  pendingOpenEvent={pendingOpenEvent}
                  onConsumeOpenEvent={handleConsumeOpenEvent}
                  externalEditEvent={externalEditEvent}
                  onClearExternalEdit={handleClearExternalEdit}
                />
              )}

              {route === 'notes' && (
                <NotesModule
                  notes={notes}
                  folders={folders}
                  selectedNoteId={selectedNoteId}
                  onSelectNote={setSelectedNoteId}
                  onSaveNote={handleSaveNote}
                  onDeleteNote={handleDeleteNote}
                  onSaveFolder={handleSaveFolder}
                  onDeleteFolder={handleDeleteFolder}
                  settings={settings}
                  pendingCreateNote={pendingCreateNote}
                  onConsumeCreateNote={handleConsumeCreateNote}
                />
              )}

              {route === 'clock' && (
                <ClockModule
                  now={now}
                  activeTab={clockTab}
                  onTabChange={setClockTab}
                  settings={settings}
                  onUpdateSettings={updateSettings}
                  alarms={alarms}
                  onSaveAlarm={handleSaveAlarm}
                  onDeleteAlarm={handleDeleteAlarm}
                  timers={timers}
                  onSaveTimer={handleSaveTimer}
                  onDeleteTimer={handleDeleteTimer}
                  onStartTimerNow={handleStartTimerNow}
                  onRequestStartTimer={handleRequestStartTimer}
                  onPauseTimer={handlePauseTimer}
                  onResetTimer={handleResetTimer}
                  onAddMinuteTimer={handleAddMinuteTimer}
                  onPauseAllTimers={handlePauseAllTimers}
                  onResumeAllTimers={handleResumeAllTimers}
                  onResetAllTimers={handleResetAllTimers}
                  globallyPausedTimerIds={globallyPausedTimerIds}
                  timerPreStartState={timerPreStart.state}
                  onCancelTimerPreStart={timerPreStart.cancel}
                  swRunning={swRunning}
                  swPausedMs={swPausedMs}
                  getStopwatchElapsedMs={computeStopwatchElapsedMs}
                  swLaps={swLaps}
                  swPreStartState={swPreStart.state}
                  onStopwatchStartOrResume={handleStopwatchStartOrResume}
                  onStopwatchPause={handleStopwatchPause}
                  onStopwatchReset={handleStopwatchReset}
                  onStopwatchLap={handleStopwatchLap}
                  onCancelStopwatchPreStart={swPreStart.cancel}
                  pendingOpenTimer={pendingOpenTimer}
                  onConsumeOpenTimer={handleConsumeOpenTimer}
                  pendingOpenAlarm={pendingOpenAlarm}
                  onConsumeOpenAlarm={handleConsumeOpenAlarm}
                  globalSearchOpen={searchOpen}
                  isDarkActive={isDarkActive}
                />
              )}

              {route === 'money' && (
                <MoneyManagementModule
                  settings={settings}
                  isDarkActive={isDarkActive}
                  accounts={financeAccounts}
                  transactions={financeTransactions}
                  budgets={financeBudgets}
                  goals={financeGoals}
                  recurring={financeRecurring}
                  onUpdateFinanceSettings={handleUpdateFinanceSettings}
                  onSaveAccount={handleSaveFinanceAccount}
                  onDeleteAccount={handleDeleteFinanceAccount}
                  onSaveTransaction={handleSaveFinanceTransaction}
                  onDeleteTransaction={handleDeleteFinanceTransaction}
                  onBulkCategorize={handleBulkCategorizeTransactions}
                  onSaveBudget={handleSaveFinanceBudget}
                  onDeleteBudget={handleDeleteFinanceBudget}
                  onSaveGoal={handleSaveFinanceGoal}
                  onDeleteGoal={handleDeleteFinanceGoal}
                  onSaveRecurring={handleSaveFinanceRecurring}
                  onDeleteRecurring={handleDeleteFinanceRecurring}
                  onMarkRecurringPaid={handleMarkRecurringPaid}
                />
              )}

              {route === 'calculator' && <CalculatorModule />}

              {route === 'habits' && (
                <HabitsModule
                  settings={settings}
                  lifeAreas={lifeAreas}
                  lifeGoals={lifeGoals}
                  habits={habits}
                  habitLogs={habitLogs}
                  onUpdateSettings={updateSettings}
                  onSaveLifeArea={handleSaveLifeArea}
                  onDeleteLifeArea={handleDeleteLifeArea}
                  onSaveLifeGoal={handleSaveLifeGoal}
                  onDeleteLifeGoal={handleDeleteLifeGoal}
                  onSaveHabit={handleSaveHabit}
                  onDeleteHabit={handleDeleteHabit}
                  onSetHabitLog={handleSetHabitLog}
                />
              )}

              {route === 'study' && (
                <StudyTrackerModule
                  subjects={studySubjects}
                  chapters={studyChapters}
                  sessions={studySessions}
                  settings={settings}
                  onSaveSubject={handleSaveStudySubject}
                  onSaveSubjectsBatch={handleSaveStudySubjectsBatch}
                  onDeleteSubject={handleDeleteStudySubject}
                  onSaveChapter={handleSaveStudyChapter}
                  onSaveChaptersBatch={handleSaveStudyChaptersBatch}
                  onDeleteChapter={handleDeleteStudyChapter}
                  onSaveSession={handleSaveStudySession}
                  onDeleteSession={handleDeleteStudySession}
                />
              )}

              {route === 'settings' && (
                <SettingsModule
                  settings={settings}
                  notes={notes}
                  events={events}
                  online={online}
                  syncing={syncing}
                  googleUserEmail={googleUserEmail}
                  googleConnected={googleConnected}
                  pendingChanges={pendingChanges}
                  conflicts={conflicts}
                  onUpdateSettings={updateSettings}
                  onRestoreSelective={handleRestoreSelective}
                  onClearAllData={handleClearAllData}
                  onImportEvents={handleImportEvents}
                  onSaveEvent={handleSaveEvent}
                  onSaveNote={handleSaveNote}
                  onGoogleSignIn={handleGoogleSignIn}
                  onGoogleSignOut={handleGoogleSignOut}
                  onSyncNow={handleSyncNowCallback}
                  onOpenConflicts={handleOpenConflicts}
                  deviceIdentity={deviceIdentity}
                  pairedDevices={pairedDevices}
                  nearbyQueue={nearbyQueue}
                  nearbyHistory={nearbyHistory}
                  nearbySyncing={nearbySyncing}
                  nearbyPaused={nearbyPaused}
                  nearbyProgress={nearbyProgress}
                  nearbyLastReport={nearbyLastReport}
                  onUpdateDeviceIdentity={handleUpdateDeviceIdentity}
                  onPairDevice={handlePairDevice}
                  onUnpairDevice={handleUnpairDevice}
                  onSyncAllDevices={handleSyncAllDevices}
                  onSyncThisDevice={handleSyncThisDevice}
                  onToggleNearbyPause={handleToggleNearbyPause}
                  onRetryFailedDevices={handleRetryFailedDevices}
                  onManualDeltaImported={reloadFromDb}
                  wallpaperAssets={wallpaperAssets}
                  isDarkActive={isDarkActive}
                  onSaveWallpaperAsset={handleSaveWallpaperAsset}
                  onDeleteWallpaperAsset={handleDeleteWallpaperAsset}
                />
              )}
          </motion.div>
          </AnimatePresence>
          </Suspense>
        </main>
      </div>

      {/* Global Search (Ctrl+K) */}
      {(searchOpen || searchMounted) && (
        <Suspense fallback={null}>
          <GlobalSearchModal
            open={searchOpen}
            onClose={handleCloseSearch}
            notes={activeNotes}
            events={events}
            alarms={alarms}
            timers={timers}
            settings={settings}
            onSelectNote={handleOpenNote}
            onSelectEvent={handleOpenEvent}
            onNavigateClock={handleNavigateClock}
            onNavigate={setRoute}
            onQuickCreateNote={handleQuickCreateNote}
            onQuickCreateEvent={handleQuickCreateEvent}
            onQuickCreateTimer={handleQuickCreateTimer}
          />
        </Suspense>
      )}

      {/* Mobile Bottom Navigation Bar (Android Smartphone Thumb Zone) */}
      <nav
        aria-label="Primary mobile navigation"
        className="ld-mobile-nav md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--border-muted)] bg-[var(--surface-card)] pb-safe"
      >
        <LayoutGroup id="mobile-bottom-nav">
        <motion.div
          layoutScroll={bottomNavOverflow || undefined}
          className={
            bottomNavOverflow
              ? 'flex items-stretch overflow-x-auto no-scrollbar'
              : 'grid'
          }
          style={
            bottomNavOverflow
              ? undefined
              : { gridTemplateColumns: `repeat(${bottomNavItems.length + 1}, minmax(0, 1fr))` }
          }
        >
          {bottomNavItems.map((item) => {
            const active = route === item.id;
            return (
              <motion.button
                key={item.id}
                type="button"
                whileTap={prefersReduced ? undefined : BUTTON_TAP}
                onPointerDown={() => prefetchRoute(item.id)}
                onFocus={() => prefetchRoute(item.id)}
                onClick={() => setRoute(item.id)}
                title={item.fullLabel}
                aria-label={item.fullLabel}
                className={`relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10px] font-medium transition-colors cursor-pointer ${
                  bottomNavOverflow ? 'min-w-[62px] shrink-0 flex-1' : 'min-w-0'
                } ${
                  active
                    ? 'text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]'
                    : 'text-[var(--text-secondary)] active:bg-[var(--surface-elevated)] dark:active:bg-[var(--surface-elevated)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-bottom-indicator"
                    transition={prefersReduced ? { duration: 0 } : SPRING_NAV}
                    aria-hidden="true"
                    className="absolute top-0 h-0.5 w-8 rounded-full bg-[var(--accent-primary)] dark:bg-[var(--accent-secondary)]"
                  />
                )}
                <span className="relative flex items-center justify-center">{item.icon}</span>
                <span className="truncate max-w-full leading-tight">{item.label}</span>
              </motion.button>
            );
          })}
          <motion.button
            type="button"
            whileTap={prefersReduced ? undefined : BUTTON_TAP}
            onClick={() => setMobileMenuOpen(true)}
            title="More sections"
            aria-label="More sections"
            className={`relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10px] font-medium transition-colors cursor-pointer ${
              bottomNavOverflow ? 'min-w-[62px] shrink-0 flex-1' : 'min-w-0'
            } ${
              !isRouteInBottomNav
                ? 'text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            {!isRouteInBottomNav && (
              <motion.span
                layoutId="mobile-bottom-indicator"
                transition={prefersReduced ? { duration: 0 } : SPRING_NAV}
                aria-hidden="true"
                className="absolute top-0 h-0.5 w-8 rounded-full bg-[var(--accent-primary)] dark:bg-[var(--accent-secondary)]"
              />
            )}
            <span className="relative flex items-center justify-center">
              <Menu className="h-4 w-4 shrink-0" />
              {hasActiveTiming && (
                <span
                  aria-hidden="true"
                  className="absolute -right-1.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-[var(--accent-highlight)]"
                />
              )}
            </span>
            <span className="truncate max-w-full leading-tight">More</span>
          </motion.button>
        </motion.div>
        </LayoutGroup>
      </nav>

      {/* Ringing Alarm / Timer / Event Reminder Modal */}
      <AlertModal
        alert={activeAlert}
        onDismiss={handleDismissAlert}
        onSnooze={activeAlert?.kind === 'alarm' ? handleSnoozeAlert : undefined}
      />

      {/* Side-by-Side Sync Conflict Resolution Modal */}
      {conflictModalOpen && (
        <Suspense fallback={null}>
          <ConflictResolverModal
            open={conflictModalOpen}
            conflicts={conflicts}
            settings={settings}
            onClose={() => setConflictModalOpen(false)}
            onResolve={(conflict, resolution) => void handleResolveConflict(conflict, resolution)}
          />
        </Suspense>
      )}

      {/* Safe PWA Update / Offline Ready Banner */}
      <UpdateBanner
        needRefresh={pwaUpdate.needRefresh}
        offlineReady={pwaUpdate.offlineReady}
        hasActiveTimerOrStopwatch={hasActiveTiming}
        onApplyUpdate={() => void pwaUpdate.applyUpdate()}
        onDismissUpdate={pwaUpdate.dismissUpdate}
        onDismissOfflineReady={pwaUpdate.dismissOfflineReady}
      />
    </div>
    </MotionConfig>
  );
}
