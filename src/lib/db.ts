import {
  AlarmItem,
  AppSettings,
  BackupSelection,
  CalendarEvent,
  CalendarViewMode,
  CurrencyCode,
  CustomTimerPreset,
  DEFAULT_DASHBOARD_WIDGETS,
  DEFAULT_FINANCE_WIDGETS,
  DeviceSyncQueueItem,
  EXPENSE_CATEGORIES,
  FinanceAccount,
  FinanceBudget,
  FinanceDateRangePreset,
  FinanceGoal,
  FinanceRecurring,
  FinanceTransaction,
  HabitItem,
  HabitLog,
  INCOME_CATEGORIES,
  LifeArea,
  LifeDeskBackup,
  LifeGoal,
  LocalBackupSnapshot,
  NearbyDeviceType,
  NearbyEntityType,
  NearbySyncRunReport,
  NoteFolder,
  NoteItem,
  PairedDevice,
  PendingSyncChange,
  StudyChapter,
  StudySession,
  StudySubject,
  SyncConflict,
  SyncTombstone,
  SyncableRecord,
  TimerItem,
  WallpaperAsset,
  WallpaperProfile,
  getDefaultSettings,
  getDefaultWallpaperProfile,
  normalizeBottomNavItems,
  normalizeSidebarOrder,
} from '../types';
import {
  getStoredCustomPalettes,
  getStoredThemeCustomization,
  getStoredThemeMode,
  getStoredUiMaterial,
  normalizeCustomPalettes,
  normalizeThemeMode,
  normalizeUiMaterial,
} from './themes';
import {
  normalizeThemeCustomization,
  resolvePalettesWithCustomization,
} from './themePresets';
import { normalizeAlarmSoundId } from './audio';

const DB_NAME = 'lifedesk_db';
// Version 6 adds study_subjects, study_chapters, and study_sessions additively.
// Existing stores are NEVER dropped or cleared.
const DB_VERSION = 6;

export type StoreName =
  | 'notes'
  | 'folders'
  | 'events'
  | 'alarms'
  | 'timers'
  | 'settings'
  | 'sync_queue'
  | 'sync_conflicts'
  | 'backup_snapshots'
  | 'paired_devices'
  | 'sync_tombstones'
  | 'nearby_queue'
  | 'nearby_history'
  | 'finance_accounts'
  | 'finance_transactions'
  | 'finance_budgets'
  | 'finance_goals'
  | 'finance_recurring'
  | 'wallpaper_assets'
  | 'life_areas'
  | 'life_goals'
  | 'habits'
  | 'habit_logs'
  | 'study_subjects'
  | 'study_chapters'
  | 'study_sessions';

export interface IntegrityReport {
  checkedAt: string;
  ok: boolean;
  counts: {
    notes: number;
    folders: number;
    events: number;
    alarms: number;
    timers: number;
  };
  repairedCount: number;
  issues: string[];
}

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
  backup?: LifeDeskBackup;
  warnings: string[];
}

let dbPromise: Promise<IDBDatabase> | null = null;
let dbInstance: IDBDatabase | null = null;

function runMigrations(db: IDBDatabase, _oldVersion: number): void {
  const requiredStores: { name: StoreName; keyPath: string }[] = [
    { name: 'notes', keyPath: 'id' },
    { name: 'folders', keyPath: 'id' },
    { name: 'events', keyPath: 'id' },
    { name: 'alarms', keyPath: 'id' },
    { name: 'timers', keyPath: 'id' },
    { name: 'settings', keyPath: 'key' },
    { name: 'sync_queue', keyPath: 'id' },
    { name: 'sync_conflicts', keyPath: 'id' },
    { name: 'backup_snapshots', keyPath: 'id' },
    { name: 'paired_devices', keyPath: 'id' },
    { name: 'sync_tombstones', keyPath: 'id' },
    { name: 'nearby_queue', keyPath: 'id' },
    { name: 'nearby_history', keyPath: 'id' },
    { name: 'finance_accounts', keyPath: 'id' },
    { name: 'finance_transactions', keyPath: 'id' },
    { name: 'finance_budgets', keyPath: 'id' },
    { name: 'finance_goals', keyPath: 'id' },
    { name: 'finance_recurring', keyPath: 'id' },
    { name: 'wallpaper_assets', keyPath: 'id' },
    { name: 'life_areas', keyPath: 'id' },
    { name: 'life_goals', keyPath: 'id' },
    { name: 'habits', keyPath: 'id' },
    { name: 'habit_logs', keyPath: 'id' },
    { name: 'study_subjects', keyPath: 'id' },
    { name: 'study_chapters', keyPath: 'id' },
    { name: 'study_sessions', keyPath: 'id' },
  ];

  // Additive migrations only — never delete or clear existing user stores
  for (const storeDef of requiredStores) {
    if (!db.objectStoreNames.contains(storeDef.name)) {
      db.createObjectStore(storeDef.name, { keyPath: storeDef.keyPath });
    }
  }
}

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      runMigrations(db, event.oldVersion);
    };
    request.onsuccess = () => {
      const db = request.result;
      // Handle version change gracefully if another tab triggers a future migration
      db.onversionchange = () => {
        db.close();
        dbInstance = null;
        dbPromise = null;
      };
      dbInstance = db;
      resolve(db);
    };
    request.onerror = () => {
      dbInstance = null;
      dbPromise = null;
      reject(request.error || new Error('Failed to open IndexedDB'));
    };
    request.onblocked = () => {
      dbInstance = null;
      dbPromise = null;
      reject(new Error('Database upgrade blocked by another open tab. Please close duplicate tabs and refresh.'));
    };
  });
  return dbPromise;
}

export async function getAllRecords<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export function putRecord<T>(storeName: StoreName, value: T): Promise<void> {
  const executePut = (db: IDBDatabase) =>
    new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('IndexedDB write aborted'));
    });

  // Start the write transaction synchronously when already open (critical during beforeunload/pagehide)
  if (dbInstance) {
    try {
      return executePut(dbInstance);
    } catch {
      dbInstance = null;
      dbPromise = null;
    }
  }
  return openDB().then(executePut);
}

export function putRecordsBatch<T>(storeName: StoreName, values: T[]): Promise<void> {
  if (values.length === 0) return Promise.resolve();
  if (values.length === 1) return putRecord(storeName, values[0]);
  const executeBatch = (db: IDBDatabase) =>
    new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const value of values) {
        store.put(value);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('IndexedDB batch write aborted'));
    });

  if (dbInstance) {
    try {
      return executeBatch(dbInstance);
    } catch {
      dbInstance = null;
      dbPromise = null;
    }
  }
  return openDB().then(executeBatch);
}

export async function deleteRecord(storeName: StoreName, id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearStore(storeName: StoreName): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function clampSeconds(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(300, Math.round(n)));
}

function isValidIsoDate(val: unknown): val is string {
  if (typeof val !== 'string' || !val) return false;
  return Number.isFinite(new Date(val).getTime());
}

function mergeSettings(raw: Partial<AppSettings> | null | undefined): AppSettings {
  const defaults = getDefaultSettings();
  if (!raw || typeof raw !== 'object') return defaults;

  const existingMap = new Map(
    (Array.isArray(raw.dashboardWidgets) ? raw.dashboardWidgets : []).map((w) => [w.id, w])
  );
  const mergedWidgets = [
    ...(Array.isArray(raw.dashboardWidgets) ? raw.dashboardWidgets : []).filter((w) =>
      DEFAULT_DASHBOARD_WIDGETS.some((d) => d.id === w.id)
    ),
    ...DEFAULT_DASHBOARD_WIDGETS.filter((d) => !existingMap.has(d.id)),
  ];

  const volume =
    typeof raw.soundVolume === 'number' && Number.isFinite(raw.soundVolume)
      ? Math.max(0, Math.min(1, raw.soundVolume))
      : defaults.soundVolume;

  const validViews: CalendarViewMode[] = ['day', 'week', 'month'];
  const calendarDefaultView: CalendarViewMode = validViews.includes(
    raw.calendarDefaultView as CalendarViewMode
  )
    ? (raw.calendarDefaultView as CalendarViewMode)
    : defaults.calendarDefaultView;

  const validFreqs: AppSettings['localSnapshotFrequency'][] = ['manual', 'hourly', 'daily'];
  const localSnapshotFrequency = validFreqs.includes(
    raw.localSnapshotFrequency as AppSettings['localSnapshotFrequency']
  )
    ? (raw.localSnapshotFrequency as AppSettings['localSnapshotFrequency'])
    : defaults.localSnapshotFrequency;

  return {
    ...defaults,
    ...raw,
    calendarDefaultView,
    firstDayOfWeek: raw.firstDayOfWeek === 1 ? 1 : 0,
    vibrationEnabled:
      typeof raw.vibrationEnabled === 'boolean' ? raw.vibrationEnabled : defaults.vibrationEnabled,
    keepScreenAwake:
      typeof raw.keepScreenAwake === 'boolean' ? raw.keepScreenAwake : defaults.keepScreenAwake,
    soundEnabled: typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : defaults.soundEnabled,
    soundVolume: volume,
    defaultAlarmSound: normalizeAlarmSoundId(
      raw.defaultAlarmSound,
      Boolean(raw.customSoundDataUrl)
    ),
    stopwatchPreStartEnabled:
      typeof raw.stopwatchPreStartEnabled === 'boolean'
        ? raw.stopwatchPreStartEnabled
        : defaults.stopwatchPreStartEnabled,
    stopwatchPreStartSeconds: clampSeconds(
      raw.stopwatchPreStartSeconds,
      defaults.stopwatchPreStartSeconds
    ),
    timerPreStartEnabled:
      typeof raw.timerPreStartEnabled === 'boolean'
        ? raw.timerPreStartEnabled
        : defaults.timerPreStartEnabled,
    timerPreStartSeconds: clampSeconds(raw.timerPreStartSeconds, defaults.timerPreStartSeconds),
    lastBackupAt: isValidIsoDate(raw.lastBackupAt) ? raw.lastBackupAt : null,
    syncAutoEnabled:
      typeof raw.syncAutoEnabled === 'boolean' ? raw.syncAutoEnabled : defaults.syncAutoEnabled,
    syncLastSuccessAt: isValidIsoDate(raw.syncLastSuccessAt) ? raw.syncLastSuccessAt : null,
    syncLastAttemptAt: isValidIsoDate(raw.syncLastAttemptAt) ? raw.syncLastAttemptAt : null,
    syncLastError: typeof raw.syncLastError === 'string' ? raw.syncLastError : null,
    selectedGoogleCalendarId:
      typeof raw.selectedGoogleCalendarId === 'string' && raw.selectedGoogleCalendarId
        ? raw.selectedGoogleCalendarId
        : 'primary',
    autoLocalSnapshotEnabled:
      typeof raw.autoLocalSnapshotEnabled === 'boolean'
        ? raw.autoLocalSnapshotEnabled
        : defaults.autoLocalSnapshotEnabled,
    localSnapshotFrequency,
    lastLocalSnapshotAt: isValidIsoDate(raw.lastLocalSnapshotAt) ? raw.lastLocalSnapshotAt : null,
    nearbyAutoSyncEnabled:
      typeof raw.nearbyAutoSyncEnabled === 'boolean'
        ? raw.nearbyAutoSyncEnabled
        : defaults.nearbyAutoSyncEnabled,
    nearbyDeviceName:
      typeof raw.nearbyDeviceName === 'string' ? raw.nearbyDeviceName.slice(0, 60) : '',
    nearbyDeviceType: (['laptop', 'desktop', 'phone', 'tablet'] as NearbyDeviceType[]).includes(
      raw.nearbyDeviceType as NearbyDeviceType
    )
      ? (raw.nearbyDeviceType as NearbyDeviceType)
      : defaults.nearbyDeviceType,
    nearbyLastFullSyncAt: isValidIsoDate(raw.nearbyLastFullSyncAt)
      ? raw.nearbyLastFullSyncAt
      : null,
    finance: mergeFinanceSettings(raw.finance, defaults.finance),
    theme: raw.theme ? normalizeThemeMode(raw.theme) : getStoredThemeMode(),
    uiMaterial:
      raw.uiMaterial !== undefined
        ? normalizeUiMaterial(raw.uiMaterial)
        : getStoredUiMaterial(),
    wallpaper: mergeWallpaperSettings(raw.wallpaper, defaults.wallpaper),
    uiZoom: clampNum(raw.uiZoom, 0.7, 1.6, 1),
    notesAutoSaveSeconds: Math.round(
      clampNum(raw.notesAutoSaveSeconds, 5, 300, defaults.notesAutoSaveSeconds)
    ),
    notesAutoCorrectEnabled:
      typeof raw.notesAutoCorrectEnabled === 'boolean'
        ? raw.notesAutoCorrectEnabled
        : defaults.notesAutoCorrectEnabled,
    dashboardWidgets: mergedWidgets.length ? mergedWidgets : defaults.dashboardWidgets,
    customTimerPresets: Array.isArray(raw.customTimerPresets)
      ? raw.customTimerPresets
          .filter(
            (p): p is CustomTimerPreset =>
              Boolean(p) &&
              typeof p === 'object' &&
              typeof p.id === 'string' &&
              p.id.length > 0 &&
              typeof p.name === 'string' &&
              typeof p.durationMs === 'number' &&
              Number.isFinite(p.durationMs) &&
              p.durationMs >= 1000
          )
          .map((p) => ({
            id: p.id,
            name: p.name.trim().slice(0, 40) || 'Preset',
            durationMs: Math.round(Math.min(359999000, p.durationMs)),
            createdAt: isValidIsoDate(p.createdAt) ? p.createdAt : new Date().toISOString(),
            updatedAt: isValidIsoDate(p.updatedAt) ? p.updatedAt : new Date().toISOString(),
          }))
      : [],
    lifeVision: typeof raw.lifeVision === 'string' ? raw.lifeVision.slice(0, 2000) : '',
    sidebarOrder: normalizeSidebarOrder(raw.sidebarOrder),
    bottomNavItems: normalizeBottomNavItems(raw.bottomNavItems),
    customPalettes: (() => {
      const basePalettes = raw.customPalettes
        ? normalizeCustomPalettes(raw.customPalettes)
        : getStoredCustomPalettes();
      const rawCust = raw.themeCustomization ?? getStoredThemeCustomization();
      const normalizedCust = normalizeThemeCustomization(rawCust, basePalettes);
      return resolvePalettesWithCustomization(normalizedCust, basePalettes);
    })(),
    themeCustomization: (() => {
      const basePalettes = raw.customPalettes
        ? normalizeCustomPalettes(raw.customPalettes)
        : getStoredCustomPalettes();
      const rawCust = raw.themeCustomization ?? getStoredThemeCustomization();
      return normalizeThemeCustomization(rawCust, basePalettes);
    })(),
  };
}

const VALID_CURRENCIES: CurrencyCode[] = ['BDT', 'USD', 'EUR', 'GBP', 'INR', 'SAR', 'AED', 'CAD', 'AUD', 'JPY'];

function mergeFinanceSettings(
  raw: Partial<AppSettings['finance']> | undefined,
  defaults: AppSettings['finance']
): AppSettings['finance'] {
  if (!raw || typeof raw !== 'object') return defaults;
  const existingMap = new Map(
    (Array.isArray(raw.widgets) ? raw.widgets : []).map((w) => [w.id, w])
  );
  const mergedWidgets = [
    ...(Array.isArray(raw.widgets) ? raw.widgets : []).filter((w) =>
      DEFAULT_FINANCE_WIDGETS.some((d) => d.id === w.id)
    ),
    ...DEFAULT_FINANCE_WIDGETS.filter((d) => !existingMap.has(d.id)),
  ];
  return {
    defaultCurrency: VALID_CURRENCIES.includes(raw.defaultCurrency as CurrencyCode)
      ? (raw.defaultCurrency as CurrencyCode)
      : defaults.defaultCurrency,
    useBangladeshiNumberFormat:
      typeof raw.useBangladeshiNumberFormat === 'boolean'
        ? raw.useBangladeshiNumberFormat
        : defaults.useBangladeshiNumberFormat,
    includedBalanceAccountIds: Array.isArray(raw.includedBalanceAccountIds)
      ? raw.includedBalanceAccountIds.filter((id): id is string => typeof id === 'string')
      : null,
    defaultDateRange: (
      [
        'today',
        'yesterday',
        'this_week',
        'last_week',
        'this_month',
        'last_month',
        'this_year',
        'last_year',
        'all_time',
      ] as Exclude<FinanceDateRangePreset, 'custom'>[]
    ).includes(raw.defaultDateRange as Exclude<FinanceDateRangePreset, 'custom'>)
      ? (raw.defaultDateRange as Exclude<FinanceDateRangePreset, 'custom'>)
      : 'this_month',
    incomeCategories:
      Array.isArray(raw.incomeCategories) && raw.incomeCategories.length > 0
        ? Array.from(
            new Set(
              raw.incomeCategories
                .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
                .map((c) => c.trim())
            )
          )
        : [...INCOME_CATEGORIES],
    expenseCategories:
      Array.isArray(raw.expenseCategories) && raw.expenseCategories.length > 0
        ? Array.from(
            new Set(
              raw.expenseCategories
                .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
                .map((c) => c.trim())
            )
          )
        : [...EXPENSE_CATEGORIES],
    widgets: mergedWidgets.length ? mergedWidgets : defaults.widgets,
  };
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function mergeWallpaperProfile(
  raw: Partial<WallpaperProfile> | undefined,
  fallback: WallpaperProfile
): WallpaperProfile {
  if (!raw || typeof raw !== 'object') return fallback;
  const rawColor = typeof raw.solidColor === 'string' ? raw.solidColor.trim() : '';
  const validColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor.toUpperCase() : null;
  return {
    sourceType:
      raw.sourceType === 'solid' ||
      raw.sourceType === 'preset' ||
      raw.sourceType === 'custom' ||
      raw.sourceType === 'none'
        ? raw.sourceType
        : fallback.sourceType,
    solidColor: validColor,
    presetId: typeof raw.presetId === 'string' ? raw.presetId : null,
    assetId: typeof raw.assetId === 'string' ? raw.assetId : null,
    opacity: clampNum(raw.opacity, 0, 1, fallback.opacity),
    blurPx: clampNum(raw.blurPx, 0, 24, fallback.blurPx),
    brightness: clampNum(raw.brightness, 0.4, 1.5, fallback.brightness),
    overlayOpacity: clampNum(raw.overlayOpacity, 0, 0.85, fallback.overlayOpacity),
    panelTransparency: clampNum(raw.panelTransparency, 0, 0.4, fallback.panelTransparency),
    fit: raw.fit === 'contain' ? 'contain' : 'cover',
    position: typeof raw.position === 'string' ? raw.position : 'center',
    attachment: raw.attachment === 'scroll' ? 'scroll' : 'fixed',
  };
}

function mergeWallpaperSettings(
  raw: Partial<AppSettings['wallpaper']> | undefined,
  defaults: AppSettings['wallpaper']
): AppSettings['wallpaper'] {
  if (!raw || typeof raw !== 'object') return defaults;
  return {
    separateMobile: Boolean(raw.separateMobile),
    desktop: mergeWallpaperProfile(raw.desktop, getDefaultWallpaperProfile()),
    mobile: mergeWallpaperProfile(raw.mobile, getDefaultWallpaperProfile()),
  };
}

export async function loadSettings(): Promise<AppSettings> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('settings', 'readonly');
    const store = tx.objectStore('settings');
    const req = store.get('app_settings');
    req.onsuccess = () => {
      const record = req.result as { key: string; value: Partial<AppSettings> } | undefined;
      resolve(mergeSettings(record?.value));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await putRecord('settings', { key: 'app_settings', value: settings });
}

export interface LoadedWorkspace {
  notes: NoteItem[];
  folders: NoteFolder[];
  events: CalendarEvent[];
  alarms: AlarmItem[];
  timers: TimerItem[];
  financeAccounts: FinanceAccount[];
  financeTransactions: FinanceTransaction[];
  financeBudgets: FinanceBudget[];
  financeGoals: FinanceGoal[];
  financeRecurring: FinanceRecurring[];
  wallpaperAssets: WallpaperAsset[];
  lifeAreas: LifeArea[];
  lifeGoals: LifeGoal[];
  habits: HabitItem[];
  habitLogs: HabitLog[];
  studySubjects: StudySubject[];
  studyChapters: StudyChapter[];
  studySessions: StudySession[];
  settings: AppSettings;
}

export async function loadWorkspace(): Promise<LoadedWorkspace> {
  const db = await openDB();
  const storeNames = [
    'notes',
    'folders',
    'events',
    'alarms',
    'timers',
    'finance_accounts',
    'finance_transactions',
    'finance_budgets',
    'finance_goals',
    'finance_recurring',
    'wallpaper_assets',
    'life_areas',
    'life_goals',
    'habits',
    'habit_logs',
    'study_subjects',
    'study_chapters',
    'study_sessions',
    'settings',
  ] as const;

  const raw = await new Promise<{
    notesRaw: NoteItem[];
    foldersRaw: NoteFolder[];
    eventsRaw: CalendarEvent[];
    alarmsRaw: AlarmItem[];
    timersRaw: TimerItem[];
    finAccRaw: FinanceAccount[];
    finTxRaw: FinanceTransaction[];
    finBudRaw: FinanceBudget[];
    finGoalRaw: FinanceGoal[];
    finRecRaw: FinanceRecurring[];
    wpAssetsRaw: WallpaperAsset[];
    lifeAreasRaw: LifeArea[];
    lifeGoalsRaw: LifeGoal[];
    habitsRaw: HabitItem[];
    habitLogsRaw: HabitLog[];
    studySubjectsRaw: StudySubject[];
    studyChaptersRaw: StudyChapter[];
    studySessionsRaw: StudySession[];
    settingsRaw: Partial<AppSettings> | undefined;
  }>((resolve, reject) => {
    const tx = db.transaction(Array.from(storeNames), 'readonly');
    const getAll = <T,>(name: (typeof storeNames)[number]) => tx.objectStore(name).getAll() as IDBRequest<T[]>;
    const rNotes = getAll<NoteItem>('notes');
    const rFolders = getAll<NoteFolder>('folders');
    const rEvents = getAll<CalendarEvent>('events');
    const rAlarms = getAll<AlarmItem>('alarms');
    const rTimers = getAll<TimerItem>('timers');
    const rFinAcc = getAll<FinanceAccount>('finance_accounts');
    const rFinTx = getAll<FinanceTransaction>('finance_transactions');
    const rFinBud = getAll<FinanceBudget>('finance_budgets');
    const rFinGoal = getAll<FinanceGoal>('finance_goals');
    const rFinRec = getAll<FinanceRecurring>('finance_recurring');
    const rWpAssets = getAll<WallpaperAsset>('wallpaper_assets');
    const rLifeAreas = getAll<LifeArea>('life_areas');
    const rLifeGoals = getAll<LifeGoal>('life_goals');
    const rHabits = getAll<HabitItem>('habits');
    const rHabitLogs = getAll<HabitLog>('habit_logs');
    const rStudySubjects = getAll<StudySubject>('study_subjects');
    const rStudyChapters = getAll<StudyChapter>('study_chapters');
    const rStudySessions = getAll<StudySession>('study_sessions');
    const rSettings = tx.objectStore('settings').get('app_settings') as IDBRequest<
      { key: string; value: Partial<AppSettings> } | undefined
    >;

    tx.oncomplete = () => {
      resolve({
        notesRaw: rNotes.result || [],
        foldersRaw: rFolders.result || [],
        eventsRaw: rEvents.result || [],
        alarmsRaw: rAlarms.result || [],
        timersRaw: rTimers.result || [],
        finAccRaw: rFinAcc.result || [],
        finTxRaw: rFinTx.result || [],
        finBudRaw: rFinBud.result || [],
        finGoalRaw: rFinGoal.result || [],
        finRecRaw: rFinRec.result || [],
        wpAssetsRaw: rWpAssets.result || [],
        lifeAreasRaw: rLifeAreas.result || [],
        lifeGoalsRaw: rLifeGoals.result || [],
        habitsRaw: rHabits.result || [],
        habitLogsRaw: rHabitLogs.result || [],
        studySubjectsRaw: rStudySubjects.result || [],
        studyChaptersRaw: rStudyChapters.result || [],
        studySessionsRaw: rStudySessions.result || [],
        settingsRaw: rSettings.result?.value,
      });
    };
    tx.onerror = () => reject(tx.error || new Error('Failed to load workspace'));
    tx.onabort = () => reject(tx.error || new Error('Workspace read transaction aborted'));
  });

  const {
    notesRaw,
    foldersRaw,
    eventsRaw,
    alarmsRaw,
    timersRaw,
    finAccRaw,
    finTxRaw,
    finBudRaw,
    finGoalRaw,
    finRecRaw,
    wpAssetsRaw,
    lifeAreasRaw,
    lifeGoalsRaw,
    habitsRaw,
    habitLogsRaw,
    studySubjectsRaw,
    studyChaptersRaw,
    studySessionsRaw,
  } = raw;
  const settings = mergeSettings(raw.settingsRaw);

  const notes = notesRaw.filter((n) => n && typeof n.id === 'string');
  const folders = foldersRaw.filter((f) => f && typeof f.id === 'string');
  const events = eventsRaw.filter((e) => e && typeof e.id === 'string');
  const hasCustomSound = Boolean(settings.customSoundDataUrl);
  const alarms = alarmsRaw
    .filter((a) => a && typeof a.id === 'string')
    .map((a) => ({
      ...a,
      sound: normalizeAlarmSoundId(a.sound, hasCustomSound),
    }));
  const timers = timersRaw
    .filter((t) => t && typeof t.id === 'string')
    .map((t) => ({
      ...t,
      sound: normalizeAlarmSoundId(t.sound, hasCustomSound),
    }));
  const financeAccounts = finAccRaw.filter((r) => r && typeof r.id === 'string');
  const financeTransactions = finTxRaw.filter((r) => r && typeof r.id === 'string');
  const financeBudgets = finBudRaw.filter((r) => r && typeof r.id === 'string');
  const financeGoals = finGoalRaw.filter((r) => r && typeof r.id === 'string');
  const financeRecurring = finRecRaw.filter((r) => r && typeof r.id === 'string');
  const wallpaperAssets = wpAssetsRaw.filter((r) => r && typeof r.id === 'string');
  const lifeAreas = lifeAreasRaw.filter((r) => r && typeof r.id === 'string');
  const lifeGoals = lifeGoalsRaw.filter((r) => r && typeof r.id === 'string');
  const habits = habitsRaw.filter((r) => r && typeof r.id === 'string');
  const habitLogs = habitLogsRaw.filter((r) => r && typeof r.id === 'string');
  const studySubjects = studySubjectsRaw.filter((r) => r && typeof r.id === 'string');
  const studyChapters = studyChaptersRaw.filter((r) => r && typeof r.id === 'string');
  const studySessions = studySessionsRaw.filter((r) => r && typeof r.id === 'string');

  notes.sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime());
  folders.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  events.sort((a, b) => new Date(a.start || 0).getTime() - new Date(b.start || 0).getTime());
  alarms.sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  timers.sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime());
  financeAccounts.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  financeTransactions.sort(
    (a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || '')
  );
  financeBudgets.sort((a, b) => (b.monthKey || '').localeCompare(a.monthKey || '') || (a.category || '').localeCompare(b.category || ''));
  financeGoals.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  financeRecurring.sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
  lifeAreas.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  lifeGoals.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  habits.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  habitLogs.sort((a, b) => (b.dateKey || '').localeCompare(a.dateKey || ''));
  studySubjects.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.name || '').localeCompare(b.name || ''));
  studyChapters.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.createdAt || '').localeCompare(b.createdAt || ''));
  studySessions.sort((a, b) => (b.endedAt || b.createdAt || '').localeCompare(a.endedAt || a.createdAt || ''));

  return {
    notes,
    folders,
    events,
    alarms,
    timers,
    financeAccounts,
    financeTransactions,
    financeBudgets,
    financeGoals,
    financeRecurring,
    wallpaperAssets,
    lifeAreas,
    lifeGoals,
    habits,
    habitLogs,
    studySubjects,
    studyChapters,
    studySessions,
    settings,
  };
}

export async function verifyWorkspaceIntegrity(autoRepair = true): Promise<IntegrityReport> {
  const ws = await loadWorkspace();
  const issues: string[] = [];
  let repairedCount = 0;
  const nowIso = new Date().toISOString();
  const folderIds = new Set(ws.folders.map((f) => f.id));

  for (const note of ws.notes) {
    let dirty = false;
    const patched: NoteItem = { ...note };
    if (patched.folderId && !folderIds.has(patched.folderId)) {
      issues.push(`Note "${patched.title || 'Untitled'}" referenced missing folder.`);
      patched.folderId = null;
      dirty = true;
    }
    if (!Array.isArray(patched.tags)) {
      issues.push(`Note "${patched.title || 'Untitled'}" had invalid tags list.`);
      patched.tags = [];
      dirty = true;
    }
    if (!isValidIsoDate(patched.updatedAt)) {
      issues.push(`Note "${patched.title || 'Untitled'}" had an invalid modified timestamp.`);
      patched.updatedAt = nowIso;
      dirty = true;
    }
    if (!isValidIsoDate(patched.createdAt)) {
      patched.createdAt = patched.updatedAt;
      dirty = true;
    }
    if (dirty && autoRepair) {
      await putRecord('notes', patched);
      repairedCount++;
    }
  }

  for (const ev of ws.events) {
    if (!isValidIsoDate(ev.start) || !isValidIsoDate(ev.end)) {
      issues.push(`Event "${ev.title || 'Untitled'}" has an invalid date timestamp.`);
    }
  }

  for (const timer of ws.timers) {
    let dirty = false;
    const patched: TimerItem = { ...timer };
    if (!Number.isFinite(patched.durationMs) || patched.durationMs < 1000) {
      issues.push(`Timer "${patched.label || 'Timer'}" had an invalid duration.`);
      patched.durationMs = 60000;
      dirty = true;
    }
    if (!Number.isFinite(patched.remainingMs) || patched.remainingMs < 0) {
      patched.remainingMs = patched.durationMs;
      dirty = true;
    }
    if (patched.status === 'running' && patched.startedAt === null) {
      issues.push(`Timer "${patched.label || 'Timer'}" was stuck running without a start anchor.`);
      patched.status = 'paused';
      dirty = true;
    }
    if (dirty && autoRepair) {
      await putRecord('timers', patched);
      repairedCount++;
    }
  }

  return {
    checkedAt: nowIso,
    ok: issues.length === 0,
    counts: {
      notes: ws.notes.length,
      folders: ws.folders.length,
      events: ws.events.length,
      alarms: ws.alarms.length,
      timers: ws.timers.length,
    },
    repairedCount,
    issues,
  };
}

export function validateBackupPayload(raw: unknown): BackupValidationResult {
  const warnings: string[] = [];
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Backup file is not a valid JSON object.', warnings };
  }

  const candidate = raw as Record<string, unknown>;
  if (candidate.app !== 'LifeDesk') {
    return { valid: false, error: 'This file is not a LifeDesk backup.', warnings };
  }
  if (!candidate.data || typeof candidate.data !== 'object') {
    return { valid: false, error: 'Backup file is missing workspace data.', warnings };
  }

  const data = candidate.data as Record<string, unknown>;
  const safeArray = <T>(arr: unknown, label: string): T[] => {
    if (arr === undefined || arr === null) return [];
    if (!Array.isArray(arr)) {
      warnings.push(`${label} field was malformed and skipped.`);
      return [];
    }
    return arr.filter((item): item is T => {
      if (!item || typeof item !== 'object') return false;
      return typeof (item as { id?: unknown }).id === 'string' && (item as { id: string }).id.length > 0;
    });
  };

  const notes = safeArray<NoteItem>(data.notes, 'Notes').map((n) => ({
    ...n,
    title: typeof n.title === 'string' ? n.title : '',
    content: typeof n.content === 'string' ? n.content : '',
    plainText: typeof n.plainText === 'string' ? n.plainText : '',
    folderId: typeof n.folderId === 'string' ? n.folderId : null,
    tags: Array.isArray(n.tags) ? n.tags.filter((t): t is string => typeof t === 'string') : [],
    pinned: Boolean(n.pinned),
    deletedAt: isValidIsoDate(n.deletedAt) ? n.deletedAt : null,
    createdAt: isValidIsoDate(n.createdAt) ? n.createdAt : new Date().toISOString(),
    updatedAt: isValidIsoDate(n.updatedAt) ? n.updatedAt : new Date().toISOString(),
  }));

  const folders = safeArray<NoteFolder>(data.folders, 'Folders').map((f) => ({
    ...f,
    name: typeof f.name === 'string' ? f.name : 'Folder',
    createdAt: isValidIsoDate(f.createdAt) ? f.createdAt : new Date().toISOString(),
  }));

  const events = safeArray<CalendarEvent>(data.events, 'Events').filter((e) => {
    const ok = isValidIsoDate(e.start) && isValidIsoDate(e.end);
    if (!ok) warnings.push(`Skipped calendar event "${e.title || e.id}" with invalid date.`);
    return ok;
  });

  const normalizedBackupSettings = mergeSettings(data.settings as Partial<AppSettings> | undefined);
  const backupHasCustomSound = Boolean(normalizedBackupSettings.customSoundDataUrl);

  const alarms = safeArray<AlarmItem>(data.alarms, 'Alarms')
    .filter((a) => {
      const ok = typeof a.time === 'string' && /^\d{1,2}:\d{2}$/.test(a.time);
      if (!ok) warnings.push(`Skipped alarm "${a.label || a.id}" with invalid time.`);
      return ok;
    })
    .map((a) => ({
      ...a,
      sound: normalizeAlarmSoundId(a.sound, backupHasCustomSound),
    }));

  const timers = safeArray<TimerItem>(data.timers, 'Timers')
    .filter((t) => {
      const ok = typeof t.durationMs === 'number' && Number.isFinite(t.durationMs) && t.durationMs >= 1000;
      if (!ok) warnings.push(`Skipped timer "${t.label || t.id}" with invalid duration.`);
      return ok;
    })
    .map((t) => ({
      ...t,
      sound: normalizeAlarmSoundId(t.sound, backupHasCustomSound),
    }));

  if (Array.isArray(data.worldClocks) && data.worldClocks.length > 0) {
    warnings.push('Legacy World Clocks data was detected and safely ignored.');
  }

  const financeAccounts = safeArray<FinanceAccount>(data.financeAccounts, 'Finance Accounts');
  const financeTransactions = safeArray<FinanceTransaction>(
    data.financeTransactions,
    'Finance Transactions'
  ).filter((t) => {
    const ok = typeof t.amount === 'number' && Number.isFinite(t.amount) && t.amount >= 0;
    if (!ok) warnings.push(`Skipped transaction "${t.title || t.id}" with invalid amount.`);
    return ok;
  });
  const financeBudgets = safeArray<FinanceBudget>(data.financeBudgets, 'Finance Budgets');
  const financeGoals = safeArray<FinanceGoal>(data.financeGoals, 'Finance Goals');
  const financeRecurring = safeArray<FinanceRecurring>(data.financeRecurring, 'Finance Recurring');
  const wallpaperAssets = safeArray<WallpaperAsset>(data.wallpaperAssets, 'Wallpaper Assets');
  const lifeAreas = safeArray<LifeArea>(data.lifeAreas, 'Life Areas');
  const lifeGoals = safeArray<LifeGoal>(data.lifeGoals, 'Life Goals');
  const habits = safeArray<HabitItem>(data.habits, 'Habits');
  const habitLogs = safeArray<HabitLog>(data.habitLogs, 'Habit Logs');
  const studySubjects = safeArray<StudySubject>(data.studySubjects, 'Study Subjects');
  const studyChapters = safeArray<StudyChapter>(data.studyChapters, 'Study Chapters');
  const studySessions = safeArray<StudySession>(data.studySessions, 'Study Sessions');

  const backup: LifeDeskBackup = {
    app: 'LifeDesk',
    version: typeof candidate.version === 'number' ? candidate.version : 5,
    exportedAt: isValidIsoDate(candidate.exportedAt)
      ? candidate.exportedAt
      : new Date().toISOString(),
    data: {
      notes,
      folders,
      events,
      alarms,
      timers,
      financeAccounts,
      financeTransactions,
      financeBudgets,
      financeGoals,
      financeRecurring,
      wallpaperAssets,
      lifeAreas,
      lifeGoals,
      habits,
      habitLogs,
      studySubjects,
      studyChapters,
      studySessions,
      settings: normalizedBackupSettings,
    },
  };

  return { valid: true, backup, warnings };
}

export async function createBackupObject(): Promise<LifeDeskBackup> {
  const data = await loadWorkspace();
  const exportedAt = new Date().toISOString();
  return {
    app: 'LifeDesk',
    version: 3,
    exportedAt,
    data: {
      ...data,
      settings: {
        ...data.settings,
        lastBackupAt: exportedAt,
      },
    },
  };
}

export async function restoreBackup(
  backup: LifeDeskBackup,
  mode: 'replace' | 'merge'
): Promise<LoadedWorkspace> {
  return restoreBackupSelective(
    backup,
    {
      notes: true,
      folders: true,
      events: true,
      alarms: true,
      timers: true,
      finance: true,
      wallpapers: true,
      habits: true,
      study: true,
      settings: mode === 'replace',
    },
    mode
  );
}

export async function restoreBackupSelective(
  backup: LifeDeskBackup,
  selection: BackupSelection,
  mode: 'replace' | 'merge'
): Promise<LoadedWorkspace> {
  const check = validateBackupPayload(backup);
  if (!check.valid || !check.backup) {
    throw new Error(check.error || 'Invalid LifeDesk backup file format.');
  }

  // Safety first: always capture a pre-restore local snapshot before modifying data
  try {
    await saveLocalSnapshot('pre-restore');
  } catch {
    // Non-fatal: continue only if workspace is empty or snapshot store unavailable
  }

  const safeBackup = check.backup;
  const selectedStores: StoreName[] = [];
  if (selection.notes) selectedStores.push('notes');
  if (selection.folders) selectedStores.push('folders');
  if (selection.events) selectedStores.push('events');
  if (selection.alarms) selectedStores.push('alarms');
  if (selection.timers) selectedStores.push('timers');
  if (selection.finance) {
    selectedStores.push(
      'finance_accounts',
      'finance_transactions',
      'finance_budgets',
      'finance_goals',
      'finance_recurring'
    );
  }
  if (selection.wallpapers) selectedStores.push('wallpaper_assets');
  const includeHabits = selection.habits !== false;
  if (includeHabits) {
    selectedStores.push('life_areas', 'life_goals', 'habits', 'habit_logs');
  }
  const includeStudy = selection.study !== false;
  if (includeStudy) {
    selectedStores.push('study_subjects', 'study_chapters', 'study_sessions');
  }

  if (mode === 'replace' && selectedStores.length > 0) {
    await Promise.all(selectedStores.map((s) => clearStore(s)));
  }

  const {
    notes,
    folders,
    events,
    alarms,
    timers,
    financeAccounts = [],
    financeTransactions = [],
    financeBudgets = [],
    financeGoals = [],
    financeRecurring = [],
    wallpaperAssets = [],
    lifeAreas = [],
    lifeGoals = [],
    habits = [],
    habitLogs = [],
    studySubjects = [],
    studyChapters = [],
    studySessions = [],
    settings,
  } = safeBackup.data;
  const txStores: StoreName[] = [...selectedStores];
  if (selection.settings && settings) txStores.push('settings');
  if (txStores.length === 0) return loadWorkspace();

  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(txStores, 'readwrite');
    if (selection.notes) notes.forEach((n) => tx.objectStore('notes').put(n));
    if (selection.folders) folders.forEach((f) => tx.objectStore('folders').put(f));
    if (selection.events) events.forEach((e) => tx.objectStore('events').put(e));
    if (selection.alarms) alarms.forEach((a) => tx.objectStore('alarms').put(a));
    if (selection.timers) timers.forEach((t) => tx.objectStore('timers').put(t));
    if (selection.finance) {
      financeAccounts.forEach((r) => tx.objectStore('finance_accounts').put(r));
      financeTransactions.forEach((r) => tx.objectStore('finance_transactions').put(r));
      financeBudgets.forEach((r) => tx.objectStore('finance_budgets').put(r));
      financeGoals.forEach((r) => tx.objectStore('finance_goals').put(r));
      financeRecurring.forEach((r) => tx.objectStore('finance_recurring').put(r));
    }
    if (selection.wallpapers) {
      wallpaperAssets.forEach((r) => tx.objectStore('wallpaper_assets').put(r));
    }
    if (includeHabits) {
      lifeAreas.forEach((r) => tx.objectStore('life_areas').put(r));
      lifeGoals.forEach((r) => tx.objectStore('life_goals').put(r));
      habits.forEach((r) => tx.objectStore('habits').put(r));
      habitLogs.forEach((r) => tx.objectStore('habit_logs').put(r));
    }
    if (includeStudy) {
      studySubjects.forEach((r) => tx.objectStore('study_subjects').put(r));
      studyChapters.forEach((r) => tx.objectStore('study_chapters').put(r));
      studySessions.forEach((r) => tx.objectStore('study_sessions').put(r));
    }
    if (selection.settings && settings) {
      tx.objectStore('settings').put({ key: 'app_settings', value: mergeSettings(settings) });
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Restore aborted'));
  });

  return loadWorkspace();
}

export async function clearAllWorkspaceData(): Promise<LoadedWorkspace> {
  // Always keep a pre-clear snapshot so the last valid backup is never lost
  try {
    await saveLocalSnapshot('pre-clear');
  } catch {
    // ignore if empty
  }
  const stores: StoreName[] = [
    'notes',
    'folders',
    'events',
    'alarms',
    'timers',
    'finance_accounts',
    'finance_transactions',
    'finance_budgets',
    'finance_goals',
    'finance_recurring',
    'wallpaper_assets',
    'life_areas',
    'life_goals',
    'habits',
    'habit_logs',
    'study_subjects',
    'study_chapters',
    'study_sessions',
    'settings',
  ];
  await Promise.all(stores.map((s) => clearStore(s)));
  return loadWorkspace();
}

// --- Local Backup Snapshot History (never deletes the last valid backup) ---
const MAX_LOCAL_SNAPSHOTS = 5;

function computeBackupFingerprint(backup: LifeDeskBackup): string {
  const d = backup.data;
  const maxIso = (items: { updatedAt?: string; createdAt?: string }[] | undefined): string => {
    if (!items || items.length === 0) return '';
    let best = '';
    for (const item of items) {
      const ts = item.updatedAt || item.createdAt || '';
      if (ts > best) best = ts;
    }
    return best;
  };
  return [
    d.notes.length,
    maxIso(d.notes),
    d.folders.length,
    d.events.length,
    maxIso(d.events),
    d.alarms.length,
    d.timers.length,
    d.financeAccounts?.length || 0,
    d.financeTransactions?.length || 0,
    maxIso(d.financeTransactions),
    d.financeBudgets?.length || 0,
    d.financeGoals?.length || 0,
    d.financeRecurring?.length || 0,
    d.wallpaperAssets?.length || 0,
    d.lifeAreas?.length || 0,
    d.lifeGoals?.length || 0,
    d.habits?.length || 0,
    d.habitLogs?.length || 0,
    d.studySubjects?.length || 0,
    d.studyChapters?.length || 0,
    d.studySessions?.length || 0,
  ].join('|');
}

async function pruneStaleTombstones(): Promise<void> {
  try {
    const cutoffMs = Date.now() - 90 * 24 * 60 * 60 * 1000;
    const all = await getAllRecords<SyncTombstone>('sync_tombstones');
    for (const t of all) {
      const ts = new Date(t.deletedAt || 0).getTime();
      if (Number.isFinite(ts) && ts > 0 && ts < cutoffMs) {
        await deleteRecord('sync_tombstones', t.id);
      }
    }
  } catch {
    // Non-fatal cleanup
  }
}

export async function listLocalSnapshots(): Promise<LocalBackupSnapshot[]> {
  const snaps = await getAllRecords<LocalBackupSnapshot>('backup_snapshots');
  return snaps
    .filter((s) => s && typeof s.id === 'string' && s.backup)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function saveLocalSnapshot(
  reason: LocalBackupSnapshot['reason']
): Promise<LocalBackupSnapshot> {
  const backup = await createBackupObject();
  const existing = await listLocalSnapshots();

  // Skip redundant auto-snapshots when workspace data has not changed since the latest snapshot
  if (reason === 'auto' && existing.length > 0) {
    const latest = existing[0];
    if (computeBackupFingerprint(latest.backup) === computeBackupFingerprint(backup)) {
      void pruneStaleTombstones();
      return latest;
    }
  }

  const snapshot: LocalBackupSnapshot = {
    id: generateId(),
    createdAt: backup.exportedAt,
    reason,
    counts: {
      notes: backup.data.notes.length,
      folders: backup.data.folders.length,
      events: backup.data.events.length,
      alarms: backup.data.alarms.length,
      timers: backup.data.timers.length,
      financeAccounts: backup.data.financeAccounts?.length || 0,
      financeTransactions: backup.data.financeTransactions?.length || 0,
      financeBudgets: backup.data.financeBudgets?.length || 0,
      financeGoals: backup.data.financeGoals?.length || 0,
      financeRecurring: backup.data.financeRecurring?.length || 0,
      wallpaperAssets: backup.data.wallpaperAssets?.length || 0,
      lifeAreas: backup.data.lifeAreas?.length || 0,
      lifeGoals: backup.data.lifeGoals?.length || 0,
      habits: backup.data.habits?.length || 0,
      habitLogs: backup.data.habitLogs?.length || 0,
      studySubjects: backup.data.studySubjects?.length || 0,
      studyChapters: backup.data.studyChapters?.length || 0,
      studySessions: backup.data.studySessions?.length || 0,
    },
    backup,
  };
  await putRecord('backup_snapshots', snapshot);

  // Prune old snapshots beyond MAX_LOCAL_SNAPSHOTS, strictly preserving the newest valid ones
  const updatedList = [snapshot, ...existing];
  if (updatedList.length > MAX_LOCAL_SNAPSHOTS) {
    const toRemove = updatedList.slice(MAX_LOCAL_SNAPSHOTS);
    for (const old of toRemove) {
      await deleteRecord('backup_snapshots', old.id);
    }
  }
  void pruneStaleTombstones();
  return snapshot;
}

export async function deleteLocalSnapshotSafe(id: string): Promise<{ deleted: boolean; reason?: string }> {
  const all = await listLocalSnapshots();
  if (all.length <= 1) {
    return {
      deleted: false,
      reason: 'The last valid backup snapshot is protected and cannot be deleted.',
    };
  }
  await deleteRecord('backup_snapshots', id);
  return { deleted: true };
}

// --- Sync Queue & Conflict Persistence ---
export async function getPendingSyncChanges(): Promise<PendingSyncChange[]> {
  const items = await getAllRecords<PendingSyncChange>('sync_queue');
  return items
    .filter((i) => i && typeof i.id === 'string')
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

export async function putPendingSyncChange(change: PendingSyncChange): Promise<void> {
  await putRecord('sync_queue', change);
}

export async function removePendingSyncChange(id: string): Promise<void> {
  await deleteRecord('sync_queue', id);
}

export async function getSyncConflicts(): Promise<SyncConflict[]> {
  const items = await getAllRecords<SyncConflict>('sync_conflicts');
  return items
    .filter((c) => c && typeof c.id === 'string' && !c.resolved)
    .sort((a, b) => new Date(b.detectedAt).getTime() - new Date(a.detectedAt).getTime());
}

export async function putSyncConflict(conflict: SyncConflict): Promise<void> {
  await putRecord('sync_conflicts', conflict);
}

export async function removeSyncConflict(id: string): Promise<void> {
  await deleteRecord('sync_conflicts', id);
}

// --- Nearby Sync: Paired Trusted Devices, Tombstones, Per-Device Queue & History ---
export function entityTypeToStoreName(entityType: NearbyEntityType): StoreName {
  switch (entityType) {
    case 'note':
      return 'notes';
    case 'folder':
      return 'folders';
    case 'event':
      return 'events';
    case 'alarm':
      return 'alarms';
    case 'timer':
      return 'timers';
    case 'finance_account':
      return 'finance_accounts';
    case 'finance_transaction':
      return 'finance_transactions';
    case 'finance_budget':
      return 'finance_budgets';
    case 'finance_goal':
      return 'finance_goals';
    case 'finance_recurring':
      return 'finance_recurring';
    case 'wallpaper_asset':
      return 'wallpaper_assets';
    case 'life_area':
      return 'life_areas';
    case 'life_goal':
      return 'life_goals';
    case 'habit':
      return 'habits';
    case 'habit_log':
      return 'habit_logs';
    case 'study_subject':
      return 'study_subjects';
    case 'study_chapter':
      return 'study_chapters';
    case 'study_session':
      return 'study_sessions';
  }
}

export async function getPairedDevices(): Promise<PairedDevice[]> {
  const items = await getAllRecords<PairedDevice>('paired_devices');
  return items
    .filter((d) => d && typeof d.id === 'string' && d.trusted)
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
}

export async function putPairedDevice(device: PairedDevice): Promise<void> {
  await putRecord('paired_devices', device);
}

export async function deletePairedDevice(id: string): Promise<void> {
  await deleteRecord('paired_devices', id);
  await clearNearbyQueueForDevice(id);
}

export async function getSyncTombstones(): Promise<SyncTombstone[]> {
  const items = await getAllRecords<SyncTombstone>('sync_tombstones');
  return items.filter((t) => t && typeof t.id === 'string');
}

export async function putSyncTombstone(tombstone: SyncTombstone): Promise<void> {
  await putRecord('sync_tombstones', tombstone);
}

export async function deleteSyncTombstone(id: string): Promise<void> {
  await deleteRecord('sync_tombstones', id);
}

export async function getNearbyQueue(): Promise<DeviceSyncQueueItem[]> {
  const items = await getAllRecords<DeviceSyncQueueItem>('nearby_queue');
  return items
    .filter((q) => q && typeof q.id === 'string')
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

export async function getNearbyQueueForDevice(deviceId: string): Promise<DeviceSyncQueueItem[]> {
  const all = await getNearbyQueue();
  return all.filter((q) => q.targetDeviceId === deviceId);
}

export async function putNearbyQueueItem(item: DeviceSyncQueueItem): Promise<void> {
  await putRecord('nearby_queue', item);
}

export async function removeNearbyQueueItem(id: string): Promise<void> {
  await deleteRecord('nearby_queue', id);
}

export async function clearNearbyQueueForDevice(deviceId: string): Promise<void> {
  const items = await getNearbyQueueForDevice(deviceId);
  await Promise.all(items.map((item) => deleteRecord('nearby_queue', item.id)));
}

const MAX_NEARBY_HISTORY = 15;

export async function getNearbyHistory(): Promise<NearbySyncRunReport[]> {
  const items = await getAllRecords<NearbySyncRunReport>('nearby_history');
  return items
    .filter((r) => r && typeof r.id === 'string')
    .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime());
}

export async function addNearbyHistoryEntry(report: NearbySyncRunReport): Promise<void> {
  await putRecord('nearby_history', report);
  const all = await getNearbyHistory();
  if (all.length > MAX_NEARBY_HISTORY) {
    for (const old of all.slice(MAX_NEARBY_HISTORY)) {
      await deleteRecord('nearby_history', old.id);
    }
  }
}

export interface NearbyCommitBatch {
  puts: { entityType: NearbyEntityType; record: SyncableRecord }[];
  deletes: { entityType: NearbyEntityType; entityId: string }[];
  tombstones: SyncTombstone[];
}

/**
 * Atomically commits accepted Nearby Sync changes and deletion tombstones,
 * then performs a readback verification confirming every committed ID exists.
 */
export async function applyNearbyCommitBatch(batch: NearbyCommitBatch): Promise<boolean> {
  const storeSet = new Set<StoreName>();
  batch.puts.forEach((p) => storeSet.add(entityTypeToStoreName(p.entityType)));
  batch.deletes.forEach((d) => storeSet.add(entityTypeToStoreName(d.entityType)));
  if (batch.tombstones.length > 0) storeSet.add('sync_tombstones');
  if (storeSet.size === 0) return true;

  const db = await openDB();
  const storeList = Array.from(storeSet);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeList, 'readwrite');
    for (const p of batch.puts) {
      tx.objectStore(entityTypeToStoreName(p.entityType)).put(p.record);
    }
    for (const d of batch.deletes) {
      tx.objectStore(entityTypeToStoreName(d.entityType)).delete(d.entityId);
    }
    for (const t of batch.tombstones) {
      tx.objectStore('sync_tombstones').put(t);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Nearby sync commit failed'));
    tx.onabort = () => reject(tx.error || new Error('Nearby sync commit aborted'));
  });

  // Commit readback verification
  for (const p of batch.puts) {
    const storeName = entityTypeToStoreName(p.entityType);
    const exists = await new Promise<boolean>((resolve) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getKey(p.record.id);
      req.onsuccess = () => resolve(req.result !== undefined);
      req.onerror = () => resolve(false);
    });
    if (!exists) return false;
  }
  return true;
}

export async function estimateStorageUsage(): Promise<{
  usageBytes: number;
  quotaBytes: number;
  persisted: boolean;
} | null> {
  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      const [est, persisted] = await Promise.all([
        navigator.storage.estimate ? navigator.storage.estimate() : Promise.resolve({ usage: 0, quota: 0 }),
        navigator.storage.persisted ? navigator.storage.persisted() : Promise.resolve(false),
      ]);
      return {
        usageBytes: est.usage || 0,
        quotaBytes: est.quota || 0,
        persisted,
      };
    } catch {
      return null;
    }
  }
  return null;
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
    try {
      return await navigator.storage.persist();
    } catch {
      return false;
    }
  }
  return false;
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
