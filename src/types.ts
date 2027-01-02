export type AppRoute =
  | 'dashboard'
  | 'calendar'
  | 'notes'
  | 'clock'
  | 'money'
  | 'calculator'
  | 'habits'
  | 'study'
  | 'settings';

export type ClockTab = 'clock' | 'alarms' | 'stopwatch' | 'timers';

export type CalendarViewMode = 'day' | 'week' | 'month';

export type ThemeMode = 'light' | 'dark' | 'system';

export type UiMaterial = 'default' | 'liquid-glass' | 'frosted-glass';

export type SidebarNavRoute = Exclude<AppRoute, 'settings'>;

export const DEFAULT_SIDEBAR_ORDER: SidebarNavRoute[] = [
  'dashboard',
  'calendar',
  'notes',
  'clock',
  'money',
  'calculator',
  'habits',
  'study',
];

export function normalizeSidebarOrder(raw: unknown): SidebarNavRoute[] {
  const valid = new Set<SidebarNavRoute>(DEFAULT_SIDEBAR_ORDER);
  const result: SidebarNavRoute[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (
        typeof item === 'string' &&
        valid.has(item as SidebarNavRoute) &&
        !result.includes(item as SidebarNavRoute)
      ) {
        result.push(item as SidebarNavRoute);
      }
    }
  }
  for (const fallbackItem of DEFAULT_SIDEBAR_ORDER) {
    if (!result.includes(fallbackItem)) {
      result.push(fallbackItem);
    }
  }
  return result;
}

export const ALL_BOTTOM_NAV_ROUTES: AppRoute[] = [
  'dashboard',
  'calendar',
  'notes',
  'clock',
  'money',
  'calculator',
  'habits',
  'study',
  'settings',
];

export const DEFAULT_BOTTOM_NAV_ITEMS: AppRoute[] = [
  'dashboard',
  'calendar',
  'notes',
  'money',
];

export function normalizeBottomNavItems(raw: unknown): AppRoute[] {
  if (!Array.isArray(raw)) {
    return [...DEFAULT_BOTTOM_NAV_ITEMS];
  }
  const valid = new Set<AppRoute>(ALL_BOTTOM_NAV_ROUTES);
  const result: AppRoute[] = [];
  for (const item of raw) {
    if (
      typeof item === 'string' &&
      valid.has(item as AppRoute) &&
      !result.includes(item as AppRoute)
    ) {
      result.push(item as AppRoute);
    }
  }
  return result.length > 0 ? result : [...DEFAULT_BOTTOM_NAV_ITEMS];
}

export interface CustomColorPalette {
  appBackground: string;
  sidebarBackground: string;
  topbarBackground: string;
  surfaceCard: string;
  accentPrimary: string;
  accentSecondary: string;
  accentHighlight: string;
  textPrimary: string;
  textSecondary: string;
  successColor: string;
  warningColor: string;
  errorColor: string;
  borderMuted: string;
}

export interface CustomThemePalettes {
  light: CustomColorPalette;
  dark: CustomColorPalette;
}

export interface ThemeModeCustomization {
  activePresetId: string | null;
  customOverrides: Partial<CustomColorPalette>;
}

export interface ThemeCustomizationState {
  light: ThemeModeCustomization;
  dark: ThemeModeCustomization;
}

export const DEFAULT_LIGHT_PRESET_ID = 'light-warm-coral-default';
export const DEFAULT_DARK_PRESET_ID = 'dark-obsidian-amber-default';

export const DEFAULT_LIGHT_COLOR_PALETTE: CustomColorPalette = {
  appBackground: '#FDFBF7',
  sidebarBackground: '#FDFBF7',
  topbarBackground: '#FDFBF7',
  surfaceCard: '#FFFFFF',
  accentPrimary: '#FF5733',
  accentSecondary: '#F59E0B',
  accentHighlight: '#F59E0B',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  successColor: '#0D9488',
  warningColor: '#F59E0B',
  errorColor: '#DC2626',
  borderMuted: '#E8E0D5',
};

export const DEFAULT_DARK_COLOR_PALETTE: CustomColorPalette = {
  appBackground: '#0B0D12',
  sidebarBackground: '#0E1117',
  topbarBackground: '#0E1117',
  surfaceCard: '#131720',
  accentPrimary: '#F59E0B',
  accentSecondary: '#F59E0B',
  accentHighlight: '#F97316',
  textPrimary: '#F3F4F6',
  textSecondary: '#9CA3AF',
  successColor: '#10B981',
  warningColor: '#F59E0B',
  errorColor: '#EF4444',
  borderMuted: '#252C3B',
};

export type FinanceDateRangePreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'last_year'
  | 'all_time'
  | 'custom';

export type TimeFormat = '12h' | '24h';

export type DateFormatOption = 'MMM D, YYYY' | 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';

export type BuiltInAlarmSoundId =
  | 'classic-short-alarm'
  | 'classic-alarm'
  | 'morning-clock-alarm'
  | 'digital-clock-alarm-buzzer'
  | 'vintage-warning-alarm'
  | 'facility-alarm'
  | 'sound-alert-in-hall'
  | 'slot-machine-payout-alarm';

export type AlarmSoundId = BuiltInAlarmSoundId | 'custom';

export type RecurrenceRule = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';

export type BuiltInEventCategory =
  | 'Work'
  | 'Personal'
  | 'Meeting'
  | 'Focus'
  | 'Health'
  | 'Birthday'
  | 'Other';

export type EventCategory = BuiltInEventCategory | (string & {});

export interface NoteFolder {
  id: string;
  name: string;
  createdAt: string;
  syncVersion?: number;
  originDeviceId?: string;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string; // HTML from rich-text editor
  plainText: string; // stripped text for search and previews
  folderId: string | null;
  tags: string[];
  pinned: boolean;
  deletedAt?: string | null; // ISO timestamp when moved to Trash; null/undefined = active
  createdAt: string;
  updatedAt: string;
  externalSource?: 'notion';
  externalId?: string;
  externalUpdatedAt?: string;
  syncVersion?: number;
  originDeviceId?: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  description: string;
  location: string;
  start: string; // ISO string
  end: string; // ISO string
  allDay: boolean;
  color: string;
  category: EventCategory;
  reminderMinutes: number | null; // null = none, 0 = at time, 5, 15, 30, 60, 1440
  reminderDate?: string | null; // YYYY-MM-DD for custom reminder date (may precede event date)
  reminderTime?: string | null; // HH:MM for custom reminder time
  selectedDates?: string[]; // Optional list of explicit YYYY-MM-DD dates associated with this event
  recurrence: RecurrenceRule;
  recurrenceUntil: string | null; // YYYY-MM-DD or null
  timezone: string;
  createdAt: string;
  updatedAt: string;
  externalSource?: 'google' | 'notion' | 'ics';
  externalId?: string;
  externalCalendarId?: string;
  externalEtag?: string;
  externalUpdatedAt?: string;
  lastSyncedUpdatedAt?: string;
  syncVersion?: number;
  originDeviceId?: string;
}

export interface EventOccurrence {
  occurrenceKey: string; // unique key for rendering & reminders
  event: CalendarEvent;
  start: Date;
  end: Date;
  isRecurringInstance: boolean;
}

export interface AlarmItem {
  id: string;
  label: string;
  time: string; // "HH:MM" in 24h
  days: number[]; // 0 (Sun) - 6 (Sat); empty = one-time alarm
  enabled: boolean;
  sound: AlarmSoundId;
  snoozeMinutes: number;
  lastTriggeredKey: string | null;
  snoozedUntil: number | null; // epoch ms
  createdAt: string;
  syncVersion?: number;
  originDeviceId?: string;
}

export interface TimerItem {
  id: string;
  label: string;
  durationMs: number;
  remainingMs: number;
  status: 'idle' | 'running' | 'paused' | 'completed';
  startedAt: number | null; // epoch ms when last started
  sound: AlarmSoundId;
  isSavedPreset: boolean;
  createdAt: string;
  syncVersion?: number;
  originDeviceId?: string;
}

export type DashboardWidgetId =
  | 'clock'
  | 'activeTimer'
  | 'todaySchedule'
  | 'upcomingReminders'
  | 'recentNotes'
  | 'studySummary'
  | 'quickActions'
  | 'dailyAgenda';

export interface DashboardWidgetConfig {
  id: DashboardWidgetId;
  label: string;
  description: string;
  enabled: boolean;
}

export interface CustomTimerPreset {
  id: string;
  name: string;
  durationMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  theme: ThemeMode;
  uiMaterial?: UiMaterial;
  timeFormat: TimeFormat;
  dateFormat: DateFormatOption;
  firstDayOfWeek: 0 | 1; // 0 = Sunday, 1 = Monday
  calendarDefaultView: CalendarViewMode;
  timezone: string;
  notificationsEnabled: boolean;
  vibrationEnabled: boolean;
  keepScreenAwake: boolean;
  defaultAlarmSound: AlarmSoundId;
  customSoundName: string | null;
  customSoundDataUrl: string | null;
  soundEnabled: boolean;
  soundVolume: number; // 0 to 1
  stopwatchPreStartEnabled: boolean;
  stopwatchPreStartSeconds: number;
  timerPreStartEnabled: boolean;
  timerPreStartSeconds: number;
  sidebarCollapsed: boolean;
  lastBackupAt: string | null;
  syncAutoEnabled: boolean;
  syncLastSuccessAt: string | null;
  syncLastAttemptAt: string | null;
  syncLastError: string | null;
  selectedGoogleCalendarId: string | null;
  autoLocalSnapshotEnabled: boolean;
  localSnapshotFrequency: 'manual' | 'hourly' | 'daily';
  lastLocalSnapshotAt: string | null;
  nearbyAutoSyncEnabled: boolean;
  nearbyDeviceName: string;
  nearbyDeviceType: NearbyDeviceType;
  nearbyLastFullSyncAt: string | null;
  finance: FinanceSettings;
  wallpaper: WallpaperSettings;
  uiZoom: number; // 0.7 to 1.6 (default 1)
  lifeVision?: string;
  notesAutoSaveSeconds: number; // default 15 seconds
  notesAutoCorrectEnabled: boolean; // browser/OS autocorrect & spellcheck
  dashboardWidgets: DashboardWidgetConfig[];
  customTimerPresets?: CustomTimerPreset[];
  customEventCategories?: string[];
  sidebarOrder?: SidebarNavRoute[];
  bottomNavItems?: AppRoute[];
  customPalettes?: CustomThemePalettes;
  themeCustomization?: ThemeCustomizationState;
}

export type SyncEntityType =
  | 'event'
  | 'note'
  | 'folder'
  | 'alarm'
  | 'timer'
  | 'finance_account'
  | 'finance_transaction'
  | 'finance_budget'
  | 'finance_goal'
  | 'finance_recurring'
  | 'wallpaper_asset'
  | 'life_area'
  | 'life_goal'
  | 'habit'
  | 'habit_log'
  | 'study_subject'
  | 'study_chapter'
  | 'study_session';
export type SyncOperation = 'create' | 'update' | 'delete';
export type NearbyEntityType = SyncEntityType;
export type NearbyDeviceType = 'laptop' | 'desktop' | 'phone' | 'tablet';
export type NearbyDeviceStatus =
  | 'online'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'failed'
  | 'needs_attention';
export type NearbyTransport = 'broadcast' | 'local_relay' | 'manual_exchange';

export type SyncableRecord =
  | NoteItem
  | NoteFolder
  | CalendarEvent
  | AlarmItem
  | TimerItem
  | FinanceAccount
  | FinanceTransaction
  | FinanceBudget
  | FinanceGoal
  | FinanceRecurring
  | WallpaperAsset
  | LifeArea
  | LifeGoal
  | HabitItem
  | HabitLog
  | StudySubject
  | StudyChapter
  | StudySession;

// --- Habit Tracker & Goal-First Types (Inspired by Vision → Areas → Goals → Habits) ---
export type HabitFrequency = 'daily' | 'weekly' | 'custom';
export type HabitStatus = 'active' | 'paused' | 'archived';
export type HabitLogStatus = 'completed' | 'skipped';

export interface HabitScheduleSnapshot {
  effectiveFrom: string; // YYYY-MM-DD
  frequency: HabitFrequency;
  weekdays: number[]; // 0 (Sun) - 6 (Sat)
  targetPerWeek: number;
}

export interface LifeArea {
  id: string;
  name: string;
  description: string;
  color: string;
  icon: string;
  createdAt: string;
  updatedAt: string;
  syncVersion?: number;
  originDeviceId?: string;
}

export interface LifeGoal {
  id: string;
  title: string;
  description: string;
  areaId: string | null;
  targetDate: string; // YYYY-MM-DD or ''
  status: 'active' | 'completed' | 'paused';
  createdAt: string;
  updatedAt: string;
  syncVersion?: number;
  originDeviceId?: string;
}

export interface HabitItem {
  id: string;
  name: string;
  description: string;
  icon: string;
  category: string;
  color: string;
  frequency: HabitFrequency;
  weekdays: number[]; // 0 (Sun) - 6 (Sat)
  targetPerWeek: number;
  preferredTime: string; // HH:MM or ''
  reminderEnabled: boolean;
  notes: string;
  status: HabitStatus;
  goalIds: string[];
  areaId: string | null;
  scheduleHistory?: HabitScheduleSnapshot[];
  createdAt: string;
  updatedAt: string;
  syncVersion?: number;
  originDeviceId?: string;
}

export interface HabitLog {
  id: string; // Deterministic `${habitId}:${dateKey}` prevents duplicates
  habitId: string;
  dateKey: string; // YYYY-MM-DD
  status: HabitLogStatus;
  note: string;
  completedAt: string;
  updatedAt: string;
  syncVersion?: number;
  originDeviceId?: string;
}

export const HABIT_CATEGORIES = [
  'Health & Fitness',
  'Mindfulness',
  'Learning',
  'Productivity',
  'Finance',
  'Relationships',
  'Personal Growth',
  'Other',
];

export const HABIT_COLORS = [
  '#6366F1', // Deep Electric Indigo
  '#38BDF8', // Deep Electric Cyan
  '#F97316', // Deep Electric Orange
  '#10B981', // Emerald
  '#EC4899', // Rose/Pink
  '#8B5CF6', // Violet
  '#64748B', // Slate
];

// --- Study Tracker Types (Offline-First IndexedDB) ---
export type StudyTimerMode = 'elapsed' | 'countdown';

export type ChapterSortMode =
  | 'custom'
  | 'importance_desc'
  | 'importance_asc'
  | 'alphabetical';

export interface StudySubject {
  id: string;
  name: string;
  code: string; // Optional short code e.g. "MATH-101"
  description: string;
  color: string;
  targetDate: string; // YYYY-MM-DD or ''
  targetHours: number; // Optional goal hours (0 = unset)
  order: number;
  importance?: number; // Optional 0-5 star rating (default 0)
  chapterSort?: ChapterSortMode; // Optional per-subject chapter sort mode (default 'custom')
  groupId?: string | null; // Optional widget group ID when merged side by side
  groupOrder?: number; // Optional order within a merged widget group
  createdAt: string;
  updatedAt: string;
  syncVersion?: number;
  originDeviceId?: string;
}

export interface StudySubchapter {
  id: string;
  title: string;
  completed: boolean;
  completedAt: string | null;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface StudyChapter {
  id: string;
  subjectId: string;
  title: string;
  notes: string;
  completed: boolean;
  completedAt: string | null;
  order: number;
  importance?: number; // Optional 0-5 star rating (default 0)
  subchaptersEnabled?: boolean; // Optional toggle; false/undefined by default
  subchapters?: StudySubchapter[]; // Optional ordered subchapters belonging strictly to this chapter
  startDate: string; // YYYY-MM-DD or '' (multi-day scheduling start)
  dueDate: string; // YYYY-MM-DD or '' (multi-day scheduling end / deadline)
  scheduledDates: string[]; // Optional specific YYYY-MM-DD study days
  estimatedMinutes: number; // Optional estimate (0 = unset)
  createdAt: string;
  updatedAt: string;
  syncVersion?: number;
  originDeviceId?: string;
}

export interface StudySession {
  id: string;
  subjectId: string;
  chapterId: string | null;
  mode: StudyTimerMode;
  durationMs: number; // Actual focused duration logged
  targetDurationMs: number; // Only meaningful for countdown mode
  dateKey: string; // YYYY-MM-DD
  startedAt: string;
  endedAt: string;
  note: string;
  createdAt: string;
  updatedAt: string;
  syncVersion?: number;
  originDeviceId?: string;
}

export const STUDY_COLORS = [
  '#FF5733', // High Energy Coral
  '#0D9488', // Deep Teal
  '#F59E0B', // Electric Amber
  '#6366F1', // Deep Electric Indigo
  '#38BDF8', // Cyan
  '#E91E63', // Rose Pink
  '#8B5CF6', // Violet
];

// --- Money Management Types (Local-First & Private) ---
export type CurrencyCode =
  | 'BDT'
  | 'USD'
  | 'EUR'
  | 'GBP'
  | 'INR'
  | 'SAR'
  | 'AED'
  | 'CAD'
  | 'AUD'
  | 'JPY';

export type FinanceAccountType = 'cash' | 'bank' | 'mobile_banking' | 'savings' | 'other';

export type FinanceTransactionType = 'income' | 'expense' | 'transfer' | 'adjustment' | 'refund';

export type FinanceRecurrenceFrequency = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';

export type FinanceWidgetId =
  | 'summary'
  | 'incomeVsExpense'
  | 'budgets'
  | 'spendingByCategory'
  | 'upcomingBills'
  | 'savingsGoals'
  | 'recentTransactions'
  | 'insights';

export interface FinanceWidgetConfig {
  id: FinanceWidgetId;
  label: string;
  enabled: boolean;
}

export interface FinanceSettings {
  defaultCurrency: CurrencyCode;
  useBangladeshiNumberFormat: boolean;
  includedBalanceAccountIds: string[] | null; // null = include all accounts
  defaultDateRange?: Exclude<FinanceDateRangePreset, 'custom'>;
  incomeCategories?: string[];
  expenseCategories?: string[];
  widgets: FinanceWidgetConfig[];
}

export interface FinanceAccount {
  id: string;
  name: string;
  type: FinanceAccountType;
  currency: CurrencyCode;
  openingBalance: number;
  description: string;
  color: string;
  icon: string;
  includeInBalance: boolean;
  createdAt: string;
  updatedAt: string;
  syncVersion?: number;
  originDeviceId?: string;
}

export interface FinanceTransaction {
  id: string;
  type: FinanceTransactionType;
  amount: number; // Always positive magnitude; adjustment can use adjustmentDirection or signed amount
  adjustmentDirection?: 'add' | 'subtract';
  currency: CurrencyCode;
  title: string; // Source of income / Merchant / Reason
  category: string;
  date: string; // YYYY-MM-DD
  accountId: string;
  toAccountId?: string | null; // Only used for transfers
  notes: string;
  attachmentName?: string | null;
  attachmentDataUrl?: string | null;
  recurringId?: string | null;
  recurringOccurrenceKey?: string | null;
  createdAt: string;
  updatedAt: string;
  syncVersion?: number;
  originDeviceId?: string;
}

export interface FinanceBudget {
  id: string;
  monthKey: string; // YYYY-MM
  category: string; // '__overall__' for monthly overall spending limit
  limitAmount: number;
  currency: CurrencyCode;
  alertThresholdPercent: number; // e.g. 80
  createdAt: string;
  updatedAt: string;
  syncVersion?: number;
  originDeviceId?: string;
}

export interface FinanceGoalContribution {
  id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  accountId?: string | null;
  note?: string;
}

export interface FinanceGoal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: string; // YYYY-MM-DD or ''
  color: string;
  currency: CurrencyCode;
  notes: string;
  contributions: FinanceGoalContribution[];
  createdAt: string;
  updatedAt: string;
  syncVersion?: number;
  originDeviceId?: string;
}

export interface FinanceRecurring {
  id: string;
  title: string;
  type: 'income' | 'expense';
  amount: number;
  currency: CurrencyCode;
  category: string;
  accountId: string;
  frequency: FinanceRecurrenceFrequency;
  interval: number; // e.g. every N days/weeks/months
  startDate: string; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD or null
  reminderDaysBefore: number;
  active: boolean;
  notes: string;
  paidOccurrenceKeys: string[]; // `${recurringId}:${YYYY-MM-DD}` prevents duplicate posting
  createdAt: string;
  updatedAt: string;
  syncVersion?: number;
  originDeviceId?: string;
}

// --- Background Wallpaper Types ---
export type WallpaperFitMode = 'cover' | 'contain';
export type WallpaperAttachment = 'fixed' | 'scroll';
export type WallpaperPosition =
  | 'center'
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'top left'
  | 'top right'
  | 'bottom left'
  | 'bottom right';

export interface WallpaperProfile {
  sourceType: 'none' | 'solid' | 'preset' | 'custom';
  solidColor: string | null; // Hex color e.g. '#F2EDE4' when sourceType === 'solid'
  presetId: string | null;
  assetId: string | null; // ID in wallpaper_assets store for custom image
  opacity: number; // 0..1
  blurPx: number; // 0..24
  brightness: number; // 0.4..1.5
  overlayOpacity: number; // 0..0.85
  panelTransparency: number; // 0..0.4 (higher = more translucent panels)
  fit: WallpaperFitMode;
  position: WallpaperPosition;
  attachment: WallpaperAttachment;
}

export interface WallpaperSettings {
  separateMobile: boolean;
  desktop: WallpaperProfile;
  mobile: WallpaperProfile;
}

export interface WallpaperAsset {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
  syncVersion?: number;
  originDeviceId?: string;
}

export interface LocalDeviceIdentity {
  deviceId: string;
  deviceName: string;
  deviceType: NearbyDeviceType;
  createdAt: string;
}

export interface PairedDevice {
  id: string;
  name: string;
  type: NearbyDeviceType;
  trusted: boolean;
  pairingSecret: string;
  pairGroupId: string;
  pairedAt: string;
  transport: NearbyTransport;
  lastSeenAt: string | null;
  lastSyncedAt: string | null;
  lastStatus: NearbyDeviceStatus;
  lastError: string | null;
  lastRecordsSent: number;
  lastRecordsReceived: number;
  lastConflictCount: number;
}

export interface SyncTombstone {
  id: string; // `${entityType}:${entityId}`
  entityType: NearbyEntityType;
  entityId: string;
  version: number;
  deletedAt: string;
  originDeviceId: string;
}

export interface NearbyRecordEnvelope {
  entityType: NearbyEntityType;
  entityId: string;
  version: number;
  updatedAt: string;
  originDeviceId: string;
  deleted: boolean;
  data?: SyncableRecord;
  tombstone?: SyncTombstone;
}

export interface DeviceSyncQueueItem {
  id: string; // `${targetDeviceId}:${entityType}:${entityId}`
  targetDeviceId: string;
  entityType: NearbyEntityType;
  entityId: string;
  operation: SyncOperation;
  version: number;
  updatedAt: string;
  originDeviceId: string;
  payload?: SyncableRecord;
  tombstone?: SyncTombstone;
  createdAt: string;
}

export interface NearbyDeviceReport {
  deviceId: string;
  deviceName: string;
  deviceType: NearbyDeviceType;
  transport: NearbyTransport;
  status: NearbyDeviceStatus;
  recordsSent: number;
  recordsReceived: number;
  conflictsCount: number;
  pendingRemaining: number;
  errorMessage?: string;
  completedAt: string;
}

export interface NearbySyncRunReport {
  id: string;
  startedAt: string;
  completedAt: string;
  mode: 'all' | 'this' | 'retry';
  overallStatus: 'completed' | 'partial' | 'paused' | 'failed';
  totalDevices: number;
  syncedDevices: number;
  offlineDevices: number;
  failedDevices: number;
  recordsSent: number;
  recordsReceived: number;
  recordsTransferred: number;
  conflictsCount: number;
  verifiedCommit: boolean;
  devices: NearbyDeviceReport[];
}

export interface NearbyPairingBundle {
  app: 'LifeDesk';
  kind: 'nearby-pair';
  version: 1;
  deviceId: string;
  deviceName: string;
  deviceType: NearbyDeviceType;
  pairingSecret: string;
  pairGroupId: string;
  issuedAt: string;
  expiresAt: string;
}

export interface NearbySyncPacket {
  app: 'LifeDesk';
  kind: 'nearby-delta';
  version: 1;
  packetId: string;
  fromDeviceId: string;
  fromDeviceName: string;
  fromDeviceType: NearbyDeviceType;
  targetDeviceId?: string;
  pairGroupId: string;
  createdAt: string;
  records: NearbyRecordEnvelope[];
  signature: string;
}

export interface PendingSyncChange {
  id: string;
  entityType: 'event' | 'note';
  entityId: string;
  operation: SyncOperation;
  provider: 'google' | 'notion';
  title: string;
  externalId?: string;
  externalCalendarId?: string;
  payload?: CalendarEvent | NoteItem;
  createdAt: string;
  retryCount: number;
  lastError: string | null;
}

export interface SyncConflict {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  provider: 'google' | 'notion' | 'ics' | 'nearby';
  externalId: string;
  sourceDeviceName?: string;
  title: string;
  localData: SyncableRecord | null; // null if deleted locally
  remoteData: SyncableRecord | null; // null if deleted remotely (tombstone)
  detectedAt: string;
  resolved: boolean;
  resolution?: 'local' | 'remote' | 'both';
}

export interface LocalBackupSnapshot {
  id: string;
  createdAt: string;
  reason: 'manual' | 'auto' | 'pre-restore' | 'pre-clear';
  counts: {
    notes: number;
    folders: number;
    events: number;
    alarms: number;
    timers: number;
    financeAccounts?: number;
    financeTransactions?: number;
    financeBudgets?: number;
    financeGoals?: number;
    financeRecurring?: number;
    wallpaperAssets?: number;
    lifeAreas?: number;
    lifeGoals?: number;
    habits?: number;
    habitLogs?: number;
    studySubjects?: number;
    studyChapters?: number;
    studySessions?: number;
  };
  backup: LifeDeskBackup;
}

export interface BackupSelection {
  notes: boolean;
  folders: boolean;
  events: boolean;
  alarms: boolean;
  timers: boolean;
  finance: boolean;
  habits?: boolean;
  study?: boolean;
  wallpapers: boolean;
  settings: boolean;
}

export interface ActiveAlert {
  id: string;
  kind: 'alarm' | 'timer' | 'event';
  title: string;
  subtitle: string;
  sound: AlarmSoundId;
  refId: string;
  snoozeMinutes?: number;
}

export interface LifeDeskBackup {
  app: 'LifeDesk';
  version: number;
  exportedAt: string;
  data: {
    notes: NoteItem[];
    folders: NoteFolder[];
    events: CalendarEvent[];
    alarms: AlarmItem[];
    timers: TimerItem[];
    financeAccounts?: FinanceAccount[];
    financeTransactions?: FinanceTransaction[];
    financeBudgets?: FinanceBudget[];
    financeGoals?: FinanceGoal[];
    financeRecurring?: FinanceRecurring[];
    wallpaperAssets?: WallpaperAsset[];
    lifeAreas?: LifeArea[];
    lifeGoals?: LifeGoal[];
    habits?: HabitItem[];
    habitLogs?: HabitLog[];
    studySubjects?: StudySubject[];
    studyChapters?: StudyChapter[];
    studySessions?: StudySession[];
    worldClocks?: unknown[]; // kept optional for backward compatibility with older backups
    settings: AppSettings;
  };
}

export const EVENT_COLORS = [
  { name: 'Blue', value: '#2563EB' },
  { name: 'Emerald', value: '#059669' },
  { name: 'Amber', value: '#D97706' },
  { name: 'Rose', value: '#E11D48' },
  { name: 'Indigo', value: '#4F46E5' },
  { name: 'Teal', value: '#0D9488' },
  { name: 'Slate', value: '#475569' },
];

export const EVENT_CATEGORIES: BuiltInEventCategory[] = [
  'Work',
  'Personal',
  'Meeting',
  'Focus',
  'Health',
  'Birthday',
  'Other',
];

export function normalizeEventCategories(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const builtInLower = new Set(EVENT_CATEGORIES.map((c) => c.toLowerCase()));
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (builtInLower.has(key) || seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

export const REMINDER_OPTIONS: { label: string; value: number | null }[] = [
  { label: 'No reminder', value: null },
  { label: 'At time of event', value: 0 },
  { label: '5 minutes before', value: 5 },
  { label: '15 minutes before', value: 15 },
  { label: '30 minutes before', value: 30 },
  { label: '1 hour before', value: 60 },
  { label: '1 day before', value: 1440 },
];

export const DEFAULT_DASHBOARD_WIDGETS: DashboardWidgetConfig[] = [
  {
    id: 'clock',
    label: 'Live Clock & Date',
    description: 'Primary digital clock, day, and active timezone',
    enabled: true,
  },
  {
    id: 'quickActions',
    label: 'Quick Access',
    description: 'One-click shortcuts to create notes, events, timers, and alarms',
    enabled: true,
  },
  {
    id: 'todaySchedule',
    label: "Today's Schedule",
    description: 'Calendar events scheduled for today',
    enabled: true,
  },
  {
    id: 'activeTimer',
    label: 'Active Countdown Timer',
    description: 'Live timer controls and quick preset launcher',
    enabled: true,
  },
  {
    id: 'upcomingReminders',
    label: 'Upcoming Reminders & Alarms',
    description: 'Next alarms and upcoming calendar reminders',
    enabled: true,
  },
  {
    id: 'recentNotes',
    label: 'Recently Edited Notes',
    description: 'Compact list to jump back into your latest notes',
    enabled: true,
  },
  {
    id: 'studySummary',
    label: 'Study Progress Summary',
    description: 'Chapter progress, due today, overdue, and focus time',
    enabled: true,
  },
  {
    id: 'dailyAgenda',
    label: '7-Day Agenda Preview',
    description: 'Compact preview of upcoming events across the next week',
    enabled: true,
  },
];

export function getDefaultTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export const DEFAULT_FINANCE_WIDGETS: FinanceWidgetConfig[] = [
  { id: 'summary', label: 'Summary Cards (Received, Spent, Balance)', enabled: true },
  { id: 'incomeVsExpense', label: 'Income vs Expenses Chart', enabled: true },
  { id: 'budgets', label: 'Monthly Budget Overview', enabled: true },
  { id: 'spendingByCategory', label: 'Spending by Category', enabled: true },
  { id: 'upcomingBills', label: 'Upcoming Bills & Recurring', enabled: true },
  { id: 'savingsGoals', label: 'Savings Goals', enabled: true },
  { id: 'recentTransactions', label: 'Recent Transactions', enabled: true },
  { id: 'insights', label: 'Financial Insights & Reports', enabled: true },
];

export const INCOME_CATEGORIES = [
  'Salary',
  'Freelancing',
  'Business Income',
  'Allowance',
  'Gifts',
  'Investments',
  'Other Income',
];

export const EXPENSE_CATEGORIES = [
  'Food & Dining',
  'Transportation',
  'Shopping',
  'Education',
  'Health',
  'Entertainment',
  'Bills & Utilities',
  'Housing',
  'Travel',
  'Personal Care',
  'Subscriptions',
  'Other',
];

export function getDefaultWallpaperProfile(): WallpaperProfile {
  return {
    sourceType: 'none',
    solidColor: null,
    presetId: null,
    assetId: null,
    opacity: 0.9,
    blurPx: 0,
    brightness: 1,
    overlayOpacity: 0.25,
    panelTransparency: 0.12,
    fit: 'cover',
    position: 'center',
    attachment: 'fixed',
  };
}

export function getDefaultSettings(): AppSettings {
  return {
    theme: 'light',
    uiMaterial: 'default',
    timeFormat: '12h',
    dateFormat: 'MMM D, YYYY',
    firstDayOfWeek: 0,
    calendarDefaultView: 'month',
    timezone: getDefaultTimezone(),
    notificationsEnabled: true,
    vibrationEnabled: true,
    keepScreenAwake: true,
    defaultAlarmSound: 'classic-alarm',
    customSoundName: null,
    customSoundDataUrl: null,
    soundEnabled: true,
    soundVolume: 0.8,
    stopwatchPreStartEnabled: false,
    stopwatchPreStartSeconds: 10,
    timerPreStartEnabled: false,
    timerPreStartSeconds: 10,
    sidebarCollapsed: false,
    lastBackupAt: null,
    syncAutoEnabled: true,
    syncLastSuccessAt: null,
    syncLastAttemptAt: null,
    syncLastError: null,
    selectedGoogleCalendarId: 'primary',
    autoLocalSnapshotEnabled: true,
    localSnapshotFrequency: 'daily',
    lastLocalSnapshotAt: null,
    nearbyAutoSyncEnabled: true,
    nearbyDeviceName: '',
    nearbyDeviceType: 'laptop',
    nearbyLastFullSyncAt: null,
    finance: {
      defaultCurrency: 'BDT',
      useBangladeshiNumberFormat: true,
      includedBalanceAccountIds: null,
      defaultDateRange: 'this_month',
      incomeCategories: [...INCOME_CATEGORIES],
      expenseCategories: [...EXPENSE_CATEGORIES],
      widgets: DEFAULT_FINANCE_WIDGETS.map((w) => ({ ...w })),
    },
    wallpaper: {
      separateMobile: false,
      desktop: getDefaultWallpaperProfile(),
      mobile: getDefaultWallpaperProfile(),
    },
    uiZoom: 1,
    lifeVision: '',
    notesAutoSaveSeconds: 15,
    notesAutoCorrectEnabled: true,
    dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w })),
    customTimerPresets: [],
    customEventCategories: [],
    sidebarOrder: [...DEFAULT_SIDEBAR_ORDER],
    bottomNavItems: [...DEFAULT_BOTTOM_NAV_ITEMS],
    customPalettes: {
      light: { ...DEFAULT_LIGHT_COLOR_PALETTE },
      dark: { ...DEFAULT_DARK_COLOR_PALETTE },
    },
    themeCustomization: {
      light: {
        activePresetId: DEFAULT_LIGHT_PRESET_ID,
        customOverrides: {},
      },
      dark: {
        activePresetId: DEFAULT_DARK_PRESET_ID,
        customOverrides: {},
      },
    },
  };
}
