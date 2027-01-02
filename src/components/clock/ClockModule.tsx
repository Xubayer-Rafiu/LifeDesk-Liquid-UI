import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  ArrowLeft,
  Check,
  Clock,
  Download,
  Flag,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Pause,
  Pencil,
  PictureInPicture2,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  Square,
  SquareDot,
  Timer,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AlarmItem,
  AlarmSoundId,
  AppSettings,
  ClockTab,
  CustomTimerPreset,
  TimerItem,
} from '../../types';
import {
  formatDuration,
  formatTime,
  formatWeekdayAndDate,
  getTimeParts,
  getTimezoneOffsetLabel,
} from '../../lib/datetime';
import {
  BUILTIN_SOUNDS,
  getAlarmSoundLabel,
  getAlarmSoundUrl,
  normalizeAlarmSoundId,
  unlockAudio,
} from '../../lib/audio';
import { useSoundPreview } from '../../hooks/useSoundPreview';
import { generateId } from '../../lib/db';
import { downloadTextFile } from '../../lib/export';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { AnimatedSwitch } from '../common/AnimatedSwitch';
import { PreStartControls } from './PreStartControls';
import { TimeDrumPicker } from './TimeDrumPicker';
import { ClockModalShell } from './ClockModalShell';
import { GlassSoundSelect } from './GlassSoundSelect';
import {
  CircularTimerCard,
  SavedTimerRow,
  SelectedTimerFocusCard,
  getLiveTimerRemaining,
} from './TimerWidgets';
import { PreStartState } from '../../hooks/usePreStartCountdown';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  BUTTON_TAP,
  EASE_APPLE,
  SPRING_CONTROL,
  SPRING_SNAPPY,
  VIEW_EXIT_TRANSITION,
  VIEW_TRANSITION,
} from '../../lib/motion';
import {
  SPRING_MODAL,
  SPRING_MORPH,
  SPRING_TACTILE,
  TACTILE_TAP,
} from '../../motion/springs';
import {
  formatFloatingCentis,
  formatFloatingHMS,
  getFloatingWindowKey,
  isFloatingWindowOpen,
  openFloatingTimerWindow,
  syncFloatingWindow,
} from '../../lib/floatingWindow';

export interface LapEntry {
  index: number;
  lapMs: number;
  totalMs: number;
}

interface ClockModuleProps {
  now: Date;
  activeTab: ClockTab;
  onTabChange: (tab: ClockTab) => void;
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  alarms: AlarmItem[];
  onSaveAlarm: (alarm: AlarmItem) => void;
  onDeleteAlarm: (id: string) => void;
  timers: TimerItem[];
  onSaveTimer: (timer: TimerItem) => void;
  onDeleteTimer: (id: string) => void;
  onStartTimerNow: (id: string) => void;
  onRequestStartTimer: (id: string, usePreStart: boolean, preStartSeconds: number) => void;
  onPauseTimer: (id: string) => void;
  onResetTimer: (id: string) => void;
  onAddMinuteTimer: (id: string) => void;
  onPauseAllTimers: () => void;
  onResumeAllTimers: () => void;
  onResetAllTimers: () => void;
  globallyPausedTimerIds: string[];
  timerPreStartState: PreStartState;
  onCancelTimerPreStart: () => void;
  // Stopwatch state managed accurately in App shell so switching tabs preserves active workouts
  swRunning: boolean;
  swPausedMs: number;
  getStopwatchElapsedMs: () => number;
  swLaps: LapEntry[];
  swPreStartState: PreStartState;
  onStopwatchStartOrResume: (usePreStart: boolean, preStartSeconds: number) => void;
  onStopwatchPause: () => void;
  onStopwatchReset: () => void;
  onStopwatchLap: () => void;
  onCancelStopwatchPreStart: () => void;
  pendingOpenTimer: boolean;
  onConsumeOpenTimer: () => void;
  pendingOpenAlarm: boolean;
  onConsumeOpenAlarm: () => void;
  globalSearchOpen: boolean;
  isDarkActive: boolean;
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TIMER_QUICK_PRESETS = [
  { label: '5m', h: 0, m: 5, s: 0 },
  { label: '10m', h: 0, m: 10, s: 0 },
  { label: '15m', h: 0, m: 15, s: 0 },
  { label: '25m', h: 0, m: 25, s: 0 },
  { label: '45m', h: 0, m: 45, s: 0 },
];

function splitDurationMs(durationMs: number): { h: number; m: number; s: number } {
  const totalSec = Math.max(0, Math.round(durationMs / 1000));
  return {
    h: Math.floor(totalSec / 3600),
    m: Math.floor((totalSec % 3600) / 60),
    s: totalSec % 60,
  };
}

function formatPresetShortDuration(durationMs: number): string {
  const { h, m, s } = splitDurationMs(durationMs);
  const parts: string[] = [];
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  if (s > 0 || parts.length === 0) parts.push(`${s}s`);
  return parts.join(' ');
}

function computeNextAlarmMs(alarm: AlarmItem, refNow: Date): number | null {
  if (!alarm.enabled) return null;
  if (alarm.snoozedUntil && alarm.snoozedUntil > refNow.getTime()) {
    return alarm.snoozedUntil;
  }
  const [hStr, mStr] = alarm.time.split(':');
  const hh = Number(hStr);
  const mm = Number(mStr);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;

  for (let offset = 0; offset <= 7; offset++) {
    const candidate = new Date(refNow);
    candidate.setDate(candidate.getDate() + offset);
    candidate.setHours(hh, mm, 0, 0);
    if (candidate.getTime() <= refNow.getTime()) continue;
    if (alarm.days.length === 0 || alarm.days.includes(candidate.getDay())) {
      return candidate.getTime();
    }
  }
  return null;
}

function formatTimeUntil(targetMs: number, refNowMs: number): string {
  const diffMin = Math.max(1, Math.round((targetMs - refNowMs) / 60000));
  if (diffMin < 60) return `in ${diffMin}m`;
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hrs >= 24) {
    const days = Math.floor(hrs / 24);
    const remHrs = hrs % 24;
    return remHrs > 0 ? `in ${days}d ${remHrs}h` : `in ${days}d`;
  }
  return mins > 0 ? `in ${hrs}h ${mins}m` : `in ${hrs}h`;
}

function adjustAlarmTimeParts(
  timeStr: string,
  deltaHours: number,
  deltaMinutes: number
): string {
  const [hRaw, mRaw] = timeStr.split(':').map((v) => Number(v) || 0);
  const totalMinutes = (((hRaw * 60 + mRaw + deltaHours * 60 + deltaMinutes) % 1440) + 1440) % 1440;
  const hh = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

interface LiveClockDigitsProps {
  timeFormat: AppSettings['timeFormat'];
  timezone: string;
  dateFormat: AppSettings['dateFormat'];
  zen?: boolean;
}

const LiveClockDigits: React.FC<LiveClockDigitsProps> = ({
  timeFormat,
  timezone,
  dateFormat,
  zen = false,
}) => {
  const [tickNow, setTickNow] = useState<Date>(() => new Date());

  useEffect(() => {
    let id: number | null = null;
    const start = () => {
      if (id !== null || document.visibilityState === 'hidden') return;
      id = window.setInterval(() => setTickNow(new Date()), 1000);
    };
    const stop = () => {
      if (id !== null) {
        window.clearInterval(id);
        id = null;
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        setTickNow(new Date());
        start();
      } else {
        stop();
      }
    };
    start();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  const timeParts = getTimeParts(tickNow, timeFormat, timezone);
  const fullDate = formatWeekdayAndDate(tickNow, dateFormat, timezone);
  const tzOffset = getTimezoneOffsetLabel(tickNow, timezone);

  if (zen) {
    return (
      <>
        <div className="ld-clock-digits ld-glass-num-lg flex flex-wrap items-baseline justify-center gap-2 sm:gap-3.5 tabular-nums text-[var(--dn-text)] dark:text-[var(--accent-secondary)]">
          <span
            className="text-[clamp(4rem,15vw,11rem)] font-bold leading-none tracking-[-0.04em]"
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {timeParts.main}
          </span>
          <span
            className="inline-block w-[2.5ch] text-left text-[clamp(1.6rem,4.5vw,3.5rem)] font-medium leading-none tracking-[-0.02em] text-[var(--dn-subtle)] dark:text-[var(--accent-secondary)] dark:opacity-80"
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            :{timeParts.seconds}
          </span>
          {timeParts.period && (
            <span className="ld-clock-badge inline-flex min-w-[3.1em] items-center justify-center rounded-md border border-[var(--dn-border)] bg-[var(--dn-surface-alt)] px-3 py-1 text-sm sm:text-lg font-semibold tracking-wider text-[var(--dn-text)] dark:text-[var(--accent-secondary)]">
              {timeParts.period}
            </span>
          )}
        </div>
        <p className="mt-6 text-lg text-[var(--dn-text-strong)] dark:text-[var(--accent-secondary)] dark:opacity-90">{fullDate}</p>
        <p className="mt-1 text-xs text-[var(--dn-subtle)] dark:text-[var(--accent-secondary)] dark:opacity-75">
          {timezone} · {tzOffset}
        </p>
      </>
    );
  }

  return (
    <>
      <p className="text-xs font-medium text-[var(--dn-subtle)] dark:text-[var(--accent-secondary)] dark:opacity-80 tracking-wider uppercase">
        {timezone} · {tzOffset}
      </p>
      <div className="ld-clock-digits ld-glass-num-lg mt-4 flex flex-wrap items-baseline justify-center gap-2 sm:gap-3 tabular-nums text-[var(--dn-text)] dark:text-[var(--accent-secondary)]">
        <span
          className="text-[clamp(3.25rem,11vw,7.5rem)] font-bold leading-none tracking-[-0.04em]"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {timeParts.main}
        </span>
        <span
          className="inline-block w-[2.5ch] text-left text-[clamp(1.35rem,4vw,2.75rem)] font-medium leading-none tracking-[-0.02em] text-[var(--dn-subtle)] dark:text-[var(--accent-secondary)] dark:opacity-80"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          :{timeParts.seconds}
        </span>
        {timeParts.period && (
          <span className="ld-clock-badge inline-flex min-w-[3.1em] items-center justify-center rounded-md border border-[var(--dn-border)] bg-[var(--dn-surface-alt)] px-2.5 py-1 text-xs sm:text-sm font-semibold tracking-wider text-[var(--dn-text)] dark:text-[var(--accent-secondary)]">
            {timeParts.period}
          </span>
        )}
      </div>
      <p className="mt-5 text-base sm:text-lg text-[var(--dn-text-strong)] dark:text-[var(--accent-secondary)] dark:opacity-90 font-medium">
        {fullDate}
      </p>
    </>
  );
};

interface LiveStopwatchDigitsProps {
  swRunning: boolean;
  swPausedMs: number;
  getStopwatchElapsedMs: () => number;
  variant: 'tab' | 'zen';
}

const LiveStopwatchDigits: React.FC<LiveStopwatchDigitsProps> = ({
  swRunning,
  swPausedMs,
  getStopwatchElapsedMs,
  variant,
}) => {
  const [displayMs, setDisplayMs] = useState<number>(() =>
    swRunning ? getStopwatchElapsedMs() : swPausedMs
  );

  useEffect(() => {
    if (!swRunning) {
      setDisplayMs(swPausedMs);
      return;
    }
    let id: number | null = null;
    const start = () => {
      if (id !== null || document.visibilityState === 'hidden') return;
      setDisplayMs(getStopwatchElapsedMs());
      id = window.setInterval(() => setDisplayMs(getStopwatchElapsedMs()), 50);
    };
    const stop = () => {
      if (id !== null) {
        window.clearInterval(id);
        id = null;
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') start();
      else stop();
    };
    start();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [swRunning, swPausedMs, getStopwatchElapsedMs]);

  const formatted = formatDuration(displayMs, true);

  if (variant === 'zen') {
    return (
      <div className="ld-clock-digits ld-glass-num-lg tabular-nums text-[clamp(3.75rem,14vw,9.5rem)] font-bold leading-none tracking-tight text-[var(--dn-text)] dark:text-[var(--accent-secondary)]">
        {formatted}
      </div>
    );
  }

  const dotIdx = formatted.lastIndexOf('.');
  const mainPart = dotIdx >= 0 ? formatted.slice(0, dotIdx) : formatted;
  const msPart = dotIdx >= 0 ? formatted.slice(dotIdx) : '';

  return (
    <div className="ld-clock-digits ld-glass-num-lg mt-5 flex items-baseline justify-center tabular-nums leading-none tracking-tight text-[var(--dn-text)] dark:text-[var(--accent-secondary)]">
      <span className="text-[clamp(3.2rem,10vw,6.2rem)] font-bold">
        {mainPart}
      </span>
      {msPart && (
        <span className="text-[clamp(1.6rem,4vw,2.6rem)] font-semibold text-[var(--dn-data-text)] dark:text-[var(--accent-secondary)] dark:opacity-85">
          {msPart}
        </span>
      )}
    </div>
  );
};

export const ClockModule: React.FC<ClockModuleProps> = React.memo(({
  now,
  activeTab,
  onTabChange,
  settings,
  onUpdateSettings,
  alarms,
  onSaveAlarm,
  onDeleteAlarm,
  timers,
  onSaveTimer,
  onDeleteTimer,
  onRequestStartTimer,
  onPauseTimer,
  onResetTimer,
  onAddMinuteTimer,
  onPauseAllTimers,
  onResumeAllTimers,
  onResetAllTimers,
  globallyPausedTimerIds,
  timerPreStartState,
  onCancelTimerPreStart,
  swRunning,
  swPausedMs,
  getStopwatchElapsedMs,
  swLaps,
  swPreStartState,
  onStopwatchStartOrResume,
  onStopwatchPause,
  onStopwatchReset,
  onStopwatchLap,
  onCancelStopwatchPreStart,
  pendingOpenTimer,
  onConsumeOpenTimer,
  pendingOpenAlarm,
  onConsumeOpenAlarm,
  globalSearchOpen,
  isDarkActive,
}) => {
  const prefersReduced = useReducedMotion();
  const globallyPausedSet = useMemo(
    () => new Set(globallyPausedTimerIds),
    [globallyPausedTimerIds]
  );
  const [zenTarget, setZenTarget] = useState<'clock' | 'stopwatch' | 'timer' | null>(null);
  const nativeFsEnteredRef = useRef(false);
  const [floatingNotice, setFloatingNotice] = useState<string | null>(null);
  const floatingToastTimerRef = useRef<number | null>(null);
  const showFloatingToast = useCallback((msg: string) => {
    setFloatingNotice(msg);
    if (floatingToastTimerRef.current !== null) {
      window.clearTimeout(floatingToastTimerRef.current);
    }
    floatingToastTimerRef.current = window.setTimeout(() => {
      setFloatingNotice((prev) => (prev === msg ? null : prev));
      floatingToastTimerRef.current = null;
    }, 5500);
  }, []);

  useEffect(() => {
    return () => {
      if (floatingToastTimerRef.current !== null) {
        window.clearTimeout(floatingToastTimerRef.current);
      }
    };
  }, []);

  const enterZenFullscreen = useCallback(async (target: 'clock' | 'stopwatch' | 'timer') => {
    setZenTarget(target);
    try {
      if (window.electronAPI?.setFullScreen) {
        await window.electronAPI.setFullScreen(true);
        nativeFsEnteredRef.current = true;
      } else if (
        typeof document !== 'undefined' &&
        !document.fullscreenElement &&
        document.documentElement.requestFullscreen
      ) {
        await document.documentElement.requestFullscreen();
        nativeFsEnteredRef.current = true;
      }
    } catch {
      // Sandboxed iframes or browsers may reject Fullscreen API; keep the React fullscreen overlay active.
      nativeFsEnteredRef.current = false;
    }
  }, []);

  const exitZenFullscreen = useCallback(async () => {
    setZenTarget(null);
    const shouldExitNative = nativeFsEnteredRef.current;
    nativeFsEnteredRef.current = false;
    try {
      if (window.electronAPI?.setFullScreen && shouldExitNative) {
        await window.electronAPI.setFullScreen(false);
      } else if (typeof document !== 'undefined' && document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore exit errors
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement && nativeFsEnteredRef.current) {
        nativeFsEnteredRef.current = false;
        setZenTarget(null);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Per-session Pre-Start choices initialized from saved defaults
  const [swPreStartEnabled, setSwPreStartEnabled] = useState(settings.stopwatchPreStartEnabled);
  const [swPreStartSeconds, setSwPreStartSeconds] = useState(settings.stopwatchPreStartSeconds);
  const [tmPreStartEnabled, setTmPreStartEnabled] = useState(settings.timerPreStartEnabled);
  const [tmPreStartSeconds, setTmPreStartSeconds] = useState(settings.timerPreStartSeconds);

  // Quick inline timer builder inputs
  const [quickTimerH, setQuickTimerH] = useState(0);
  const [quickTimerM, setQuickTimerM] = useState(25);
  const [quickTimerS, setQuickTimerS] = useState(0);
  const [quickTimerLabel, setQuickTimerLabel] = useState('');

  // Keep session state synced if user updates defaults in Settings
  const prevSwDefaultRef = useRef({
    en: settings.stopwatchPreStartEnabled,
    sec: settings.stopwatchPreStartSeconds,
  });
  useEffect(() => {
    if (prevSwDefaultRef.current.en !== settings.stopwatchPreStartEnabled) {
      setSwPreStartEnabled(settings.stopwatchPreStartEnabled);
      prevSwDefaultRef.current.en = settings.stopwatchPreStartEnabled;
    }
    if (prevSwDefaultRef.current.sec !== settings.stopwatchPreStartSeconds) {
      setSwPreStartSeconds(settings.stopwatchPreStartSeconds);
      prevSwDefaultRef.current.sec = settings.stopwatchPreStartSeconds;
    }
  }, [settings.stopwatchPreStartEnabled, settings.stopwatchPreStartSeconds]);

  const prevTmDefaultRef = useRef({
    en: settings.timerPreStartEnabled,
    sec: settings.timerPreStartSeconds,
  });
  useEffect(() => {
    if (prevTmDefaultRef.current.en !== settings.timerPreStartEnabled) {
      setTmPreStartEnabled(settings.timerPreStartEnabled);
      prevTmDefaultRef.current.en = settings.timerPreStartEnabled;
    }
    if (prevTmDefaultRef.current.sec !== settings.timerPreStartSeconds) {
      setTmPreStartSeconds(settings.timerPreStartSeconds);
      prevTmDefaultRef.current.sec = settings.timerPreStartSeconds;
    }
  }, [settings.timerPreStartEnabled, settings.timerPreStartSeconds]);

  // Alarm modal
  const [editingAlarm, setEditingAlarm] = useState<AlarmItem | null>(null);
  const [showAlarmModal, setShowAlarmModal] = useState(false);
  const [alarmForm, setAlarmForm] = useState({
    label: '',
    time: '07:00',
    days: [] as number[],
    sound: settings.defaultAlarmSound as AlarmSoundId,
    snoozeMinutes: 5,
  });

  // Timer modal
  const [editingTimer, setEditingTimer] = useState<TimerItem | null>(null);
  const [showTimerModal, setShowTimerModal] = useState(false);
  const [timerForm, setTimerForm] = useState({
    label: '',
    hours: 0,
    minutes: 25,
    seconds: 0,
    sound: settings.defaultAlarmSound as AlarmSoundId,
  });

  const alarmSoundPreview = useSoundPreview({
    soundId: normalizeAlarmSoundId(
      alarmForm.sound,
      Boolean(settings.customSoundDataUrl)
    ),
    customSoundDataUrl: settings.customSoundDataUrl,
    volume: settings.soundVolume,
    active: showAlarmModal,
  });

  const timerSoundPreview = useSoundPreview({
    soundId: normalizeAlarmSoundId(
      timerForm.sound,
      Boolean(settings.customSoundDataUrl)
    ),
    customSoundDataUrl: settings.customSoundDataUrl,
    volume: settings.soundVolume,
    active: showTimerModal,
  });

  const [selectedTimerId, setSelectedTimerId] = useState<string | null>(null);
  const [timerViewMode, setTimerViewMode] = useState<'selected' | 'all'>(() => {
    try {
      return localStorage.getItem('lifedesk_timer_view_mode') === 'all' ? 'all' : 'selected';
    } catch {
      return 'selected';
    }
  });
  const [soundUploadError, setSoundUploadError] = useState<string | null>(null);
  const [floatingCheckNonce, setFloatingCheckNonce] = useState(0);

  // Custom Quick Preset modal
  const [editingPreset, setEditingPreset] = useState<CustomTimerPreset | null>(null);
  const [showPresetModal, setShowPresetModal] = useState(false);
  const [presetForm, setPresetForm] = useState({
    name: '',
    hours: 0,
    minutes: 30,
    seconds: 0,
  });

  // Delete confirmation
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'alarm' | 'timer' | 'preset';
    id: string;
    label: string;
  } | null>(null);

  const hasRunningTimer = timers.some((t) => t.status === 'running');

  // Lightweight tick ONLY when fullscreen Zen Timer overlay is active so main Timers list never re-renders at 250ms
  const [, setZenTimerTick] = useState(0);
  useEffect(() => {
    if (zenTarget !== 'timer' || !hasRunningTimer) return;
    let id: number | null = null;
    const start = () => {
      if (id !== null || document.visibilityState === 'hidden') return;
      setZenTimerTick((v) => v + 1);
      id = window.setInterval(() => setZenTimerTick((v) => v + 1), 500);
    };
    const stop = () => {
      if (id !== null) {
        window.clearInterval(id);
        id = null;
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') start();
      else stop();
    };
    start();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [zenTarget, hasRunningTimer]);

  const customPresets = useMemo(
    () => settings.customTimerPresets ?? [],
    [settings.customTimerPresets]
  );

  const handleTimerViewChange = useCallback((mode: 'selected' | 'all') => {
    setTimerViewMode(mode);
    try {
      localStorage.setItem('lifedesk_timer_view_mode', mode);
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const openNewPresetModal = useCallback(() => {
    setEditingPreset(null);
    const hasCustomQuickDuration = quickTimerH > 0 || quickTimerM > 0 || quickTimerS > 0;
    setPresetForm({
      name: quickTimerLabel.trim(),
      hours: hasCustomQuickDuration ? quickTimerH : 0,
      minutes: hasCustomQuickDuration ? quickTimerM : 30,
      seconds: hasCustomQuickDuration ? quickTimerS : 0,
    });
    setShowPresetModal(true);
  }, [quickTimerH, quickTimerM, quickTimerS, quickTimerLabel]);

  const openEditPresetModal = useCallback((preset: CustomTimerPreset) => {
    const { h, m, s } = splitDurationMs(preset.durationMs);
    setEditingPreset(preset);
    setPresetForm({
      name: preset.name,
      hours: h,
      minutes: m,
      seconds: s,
    });
    setShowPresetModal(true);
  }, []);

  const handleSavePresetForm = (e: React.FormEvent) => {
    e.preventDefault();
    const durationMs =
      (Math.max(0, presetForm.hours) * 3600 +
        Math.max(0, presetForm.minutes) * 60 +
        Math.max(0, presetForm.seconds)) *
      1000;
    const cleanName = presetForm.name.trim().slice(0, 40);
    if (!cleanName || durationMs < 1000) return;

    const nowIso = new Date().toISOString();
    const nextList = editingPreset
      ? customPresets.map((p) =>
          p.id === editingPreset.id
            ? { ...p, name: cleanName, durationMs, updatedAt: nowIso }
            : p
        )
      : [
          ...customPresets,
          {
            id: generateId(),
            name: cleanName,
            durationMs,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        ];

    onUpdateSettings({ customTimerPresets: nextList });
    setShowPresetModal(false);
  };

  const openNewAlarmModal = useCallback(() => {
    const nextHour = new Date(Date.now() + 3600000);
    setEditingAlarm(null);
    setAlarmForm({
      label: '',
      time: `${String(nextHour.getHours()).padStart(2, '0')}:00`,
      days: [],
      sound: settings.defaultAlarmSound,
      snoozeMinutes: 5,
    });
    setSoundUploadError(null);
    setShowAlarmModal(true);
  }, [settings.defaultAlarmSound]);

  const openEditAlarmModal = (alarm: AlarmItem) => {
    setEditingAlarm(alarm);
    setAlarmForm({
      label: alarm.label,
      time: alarm.time,
      days: [...alarm.days],
      sound: alarm.sound,
      snoozeMinutes: alarm.snoozeMinutes,
    });
    setSoundUploadError(null);
    setShowAlarmModal(true);
  };

  const openNewTimerModal = useCallback(() => {
    setEditingTimer(null);
    setTimerForm({
      label: '',
      hours: 0,
      minutes: 15,
      seconds: 0,
      sound: settings.defaultAlarmSound,
    });
    setShowTimerModal(true);
  }, [settings.defaultAlarmSound]);

  const openEditTimerModal = (timer: TimerItem) => {
    const totalSec = Math.round(timer.durationMs / 1000);
    setEditingTimer(timer);
    setTimerForm({
      label: timer.label,
      hours: Math.floor(totalSec / 3600),
      minutes: Math.floor((totalSec % 3600) / 60),
      seconds: totalSec % 60,
      sound: timer.sound,
    });
    setShowTimerModal(true);
  };

  // Open modals triggered from Quick Add
  useEffect(() => {
    if (pendingOpenTimer) {
      onConsumeOpenTimer();
      openNewTimerModal();
    }
  }, [pendingOpenTimer, onConsumeOpenTimer, openNewTimerModal]);

  useEffect(() => {
    if (pendingOpenAlarm) {
      onConsumeOpenAlarm();
      openNewAlarmModal();
    }
  }, [pendingOpenAlarm, onConsumeOpenAlarm, openNewAlarmModal]);

  // Global keyboard shortcuts for Clock/Stopwatch/Timers fullscreen & Space pause/resume
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        showAlarmModal ||
        showTimerModal ||
        showPresetModal ||
        confirmDelete ||
        globalSearchOpen
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isEditable =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable;

      if (e.key === 'Escape') {
        if (zenTarget) {
          e.preventDefault();
          void exitZenFullscreen();
          return;
        }
        if (activeTab === 'stopwatch' && swPreStartState.active) {
          e.preventDefault();
          onCancelStopwatchPreStart();
          return;
        }
      }

      if (e.code === 'Space' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (isEditable) return;
        const spaceForStopwatch = zenTarget === 'stopwatch' || (!zenTarget && activeTab === 'stopwatch');
        const spaceForTimer = zenTarget === 'timer' || (!zenTarget && activeTab === 'timers');

        if (spaceForStopwatch) {
          e.preventDefault();
          unlockAudio();
          if (swPreStartState.active) {
            onCancelStopwatchPreStart();
          } else if (swRunning) {
            onStopwatchPause();
          } else {
            const shouldDelay = swPausedMs === 0 && swPreStartEnabled;
            onStopwatchStartOrResume(shouldDelay, swPreStartSeconds);
          }
        } else if (spaceForTimer) {
          const curTimer = timers.find((t) => t.id === selectedTimerId) || timers[0];
          if (!curTimer) return;
          e.preventDefault();
          unlockAudio();
          if (timerPreStartState.active && timerPreStartState.targetId === curTimer.id) {
            onCancelTimerPreStart();
          } else if (curTimer.status === 'running') {
            onPauseTimer(curTimer.id);
          } else {
            const shouldDelay = curTimer.status !== 'paused' && tmPreStartEnabled;
            onRequestStartTimer(curTimer.id, shouldDelay, tmPreStartSeconds);
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeTab,
    showAlarmModal,
    showTimerModal,
    showPresetModal,
    confirmDelete,
    globalSearchOpen,
    zenTarget,
    exitZenFullscreen,
    swPreStartState.active,
    swRunning,
    swPausedMs,
    swPreStartEnabled,
    swPreStartSeconds,
    timers,
    selectedTimerId,
    timerPreStartState.active,
    timerPreStartState.targetId,
    tmPreStartEnabled,
    tmPreStartSeconds,
    onCancelStopwatchPreStart,
    onStopwatchPause,
    onStopwatchStartOrResume,
    onCancelTimerPreStart,
    onPauseTimer,
    onRequestStartTimer,
  ]);

  // Ensure a timer is selected when list changes
  useEffect(() => {
    if (!selectedTimerId && timers.length > 0) {
      const preparing = timerPreStartState.active
        ? timers.find((t) => t.id === timerPreStartState.targetId)
        : undefined;
      const running = timers.find((t) => t.status === 'running');
      setSelectedTimerId((preparing || running || timers[0]).id);
    } else if (selectedTimerId && !timers.some((t) => t.id === selectedTimerId)) {
      setSelectedTimerId(timers[0]?.id || null);
    }
  }, [timers, selectedTimerId, timerPreStartState.active, timerPreStartState.targetId]);


  const handleSaveAlarmForm = (e: React.FormEvent) => {
    e.preventDefault();
    const record: AlarmItem = editingAlarm
      ? {
          ...editingAlarm,
          label: alarmForm.label.trim() || 'Alarm',
          time: alarmForm.time,
          days: [...alarmForm.days].sort(),
          sound: alarmForm.sound,
          snoozeMinutes: alarmForm.snoozeMinutes,
          lastTriggeredKey: null,
        }
      : {
          id: generateId(),
          label: alarmForm.label.trim() || 'Alarm',
          time: alarmForm.time,
          days: [...alarmForm.days].sort(),
          enabled: true,
          sound: alarmForm.sound,
          snoozeMinutes: alarmForm.snoozeMinutes,
          lastTriggeredKey: null,
          snoozedUntil: null,
          createdAt: new Date().toISOString(),
        };
    onSaveAlarm(record);
    setShowAlarmModal(false);
  };

  const toggleAlarmDay = (day: number) => {
    setAlarmForm((prev) => ({
      ...prev,
      days: prev.days.includes(day) ? prev.days.filter((d) => d !== day) : [...prev.days, day],
    }));
  };

  const handleSaveTimerForm = (e: React.FormEvent) => {
    e.preventDefault();
    const durationMs =
      (Math.max(0, timerForm.hours) * 3600 +
        Math.max(0, timerForm.minutes) * 60 +
        Math.max(0, timerForm.seconds)) *
      1000;
    if (durationMs < 1000) return;
    if (editingTimer && timerPreStartState.active && timerPreStartState.targetId === editingTimer.id) {
      onCancelTimerPreStart();
    }
    const record: TimerItem = editingTimer
      ? {
          ...editingTimer,
          label: timerForm.label.trim() || 'Timer',
          durationMs,
          remainingMs: durationMs,
          status: 'idle',
          startedAt: null,
          sound: timerForm.sound,
        }
      : {
          id: generateId(),
          label: timerForm.label.trim() || 'Timer',
          durationMs,
          remainingMs: durationMs,
          status: 'idle',
          startedAt: null,
          sound: timerForm.sound,
          isSavedPreset: true,
          createdAt: new Date().toISOString(),
        };
    onSaveTimer(record);
    setSelectedTimerId(record.id);
    setShowTimerModal(false);
  };

  const handleQuickCreateTimer = (startImmediately: boolean) => {
    const durationMs =
      (Math.max(0, quickTimerH) * 3600 +
        Math.max(0, quickTimerM) * 60 +
        Math.max(0, quickTimerS)) *
      1000;
    if (durationMs < 1000) return;
    unlockAudio();
    const label =
      quickTimerLabel.trim() ||
      (quickTimerH > 0
        ? `${quickTimerH}h ${quickTimerM}m Timer`
        : quickTimerM > 0
        ? `${quickTimerM}m Timer`
        : `${quickTimerS}s Timer`);

    const record: TimerItem = {
      id: generateId(),
      label,
      durationMs,
      remainingMs: durationMs,
      status: 'idle',
      startedAt: null,
      sound: settings.defaultAlarmSound,
      isSavedPreset: true,
      createdAt: new Date().toISOString(),
    };
    onSaveTimer(record);
    setSelectedTimerId(record.id);
    setQuickTimerLabel('');
    if (startImmediately) {
      onRequestStartTimer(record.id, tmPreStartEnabled, tmPreStartSeconds);
    }
  };

  const handleUploadCustomSound = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setSoundUploadError('Custom audio file must be under 3 MB.');
      e.target.value = '';
      return;
    }
    setSoundUploadError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateSettings({
          customSoundName: file.name,
          customSoundDataUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleExportLaps = () => {
    const rows = ['Lap,Split Time,Total Time'];
    [...swLaps]
      .reverse()
      .forEach((l) =>
        rows.push(`${l.index},${formatDuration(l.lapMs, true)},${formatDuration(l.totalMs, true)}`)
      );
    downloadTextFile(
      `lifedesk-stopwatch-laps-${new Date().toISOString().slice(0, 10)}.csv`,
      rows.join('\n'),
      'text/csv'
    );
  };

  const lapStats = useMemo(() => {
    if (swLaps.length < 2) return { fastest: null as number | null, slowest: null as number | null };
    let min = swLaps[0];
    let max = swLaps[0];
    for (const l of swLaps) {
      if (l.lapMs < min.lapMs) min = l;
      if (l.lapMs > max.lapMs) max = l;
    }
    return { fastest: min.index, slowest: max.index };
  }, [swLaps]);

  const selectedTimer = timers.find((t) => t.id === selectedTimerId) || null;
  const getLiveRemaining = useCallback((t: TimerItem) => getLiveTimerRemaining(t), []);

  const floatingLiveRef = useRef({
    timers,
    swRunning,
    swPreStartSeconds,
    tmPreStartSeconds,
    onStopwatchPause,
    onStopwatchStartOrResume,
    onStopwatchReset,
    onPauseTimer,
    onRequestStartTimer,
    onResetTimer,
    onTabChange,
  });
  floatingLiveRef.current = {
    timers,
    swRunning,
    swPreStartSeconds,
    tmPreStartSeconds,
    onStopwatchPause,
    onStopwatchStartOrResume,
    onStopwatchReset,
    onPauseTimer,
    onRequestStartTimer,
    onResetTimer,
    onTabChange,
  };

  const makeStopwatchCallbacks = useCallback(
    () => ({
      onStartPause: () => {
        unlockAudio();
        const cur = floatingLiveRef.current;
        if (cur.swRunning) {
          cur.onStopwatchPause();
        } else {
          cur.onStopwatchStartOrResume(false, cur.swPreStartSeconds);
        }
      },
      onReset: () => floatingLiveRef.current.onStopwatchReset(),
      onReturnToApp: () => floatingLiveRef.current.onTabChange('stopwatch'),
      onClose: () => setFloatingCheckNonce((n) => n + 1),
    }),
    []
  );

  const makeTimerCallbacks = useCallback(
    (timerId: string) => ({
      onStartPause: () => {
        unlockAudio();
        const cur = floatingLiveRef.current;
        const latest = cur.timers.find((item) => item.id === timerId);
        if (!latest) return;
        if (latest.status === 'running') {
          cur.onPauseTimer(timerId);
        } else {
          cur.onRequestStartTimer(timerId, false, cur.tmPreStartSeconds);
        }
      },
      onReset: () => floatingLiveRef.current.onResetTimer(timerId),
      onReturnToApp: () => {
        floatingLiveRef.current.onTabChange('timers');
        setSelectedTimerId(timerId);
      },
      onClose: () => setFloatingCheckNonce((n) => n + 1),
    }),
    []
  );

  const openStopwatchFloating = useCallback(async () => {
    const key = getFloatingWindowKey('stopwatch', 'main');
    const currentMs = getStopwatchElapsedMs();
    const res = await openFloatingTimerWindow(
      {
        key,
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
      makeStopwatchCallbacks()
    );
    if (res.opened) setFloatingCheckNonce((n) => n + 1);
    if (res.message) showFloatingToast(res.message);
  }, [getStopwatchElapsedMs, swLaps.length, swRunning, isDarkActive, makeStopwatchCallbacks, showFloatingToast]);

  const openTimerFloating = useCallback(
    async (t: TimerItem) => {
      const key = getFloatingWindowKey('timer', t.id);
      const liveRem = getLiveRemaining(t);
      const res = await openFloatingTimerWindow(
        {
          key,
          kind: 'timer',
          id: t.id,
          label: t.label,
          displayText: formatFloatingHMS(liveRem),
          subText: `Total ${formatDuration(t.durationMs)}`,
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
        makeTimerCallbacks(t.id)
      );
      if (res.opened) setFloatingCheckNonce((n) => n + 1);
      if (res.message) showFloatingToast(res.message);
    },
    [
      getLiveRemaining,
      isDarkActive,
      makeTimerCallbacks,
      settings.customSoundDataUrl,
      settings.soundEnabled,
      settings.soundVolume,
      showFloatingToast,
    ]
  );

  // Sync open stopwatch floating window ONLY while floating window is open
  useEffect(() => {
    const key = getFloatingWindowKey('stopwatch', 'main');
    if (!isFloatingWindowOpen(key)) return;
    const syncOnce = () => {
      if (!isFloatingWindowOpen(key)) return false;
      const currentMs = getStopwatchElapsedMs();
      syncFloatingWindow(
        {
          key,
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
        makeStopwatchCallbacks()
      );
      return true;
    };
    syncOnce();
    if (!swRunning) return;
    const id = window.setInterval(() => {
      if (!syncOnce()) window.clearInterval(id);
    }, 1000);
    return () => window.clearInterval(id);
  }, [floatingCheckNonce, swPausedMs, getStopwatchElapsedMs, swLaps.length, swRunning, isDarkActive, makeStopwatchCallbacks]);

  // Sync open timer floating windows ONLY while at least one floating timer window is open
  useEffect(() => {
    const openTimers = timers.filter((t) =>
      isFloatingWindowOpen(getFloatingWindowKey('timer', t.id))
    );
    if (openTimers.length === 0) return;

    const syncTimers = () => {
      let stillOpen = false;
      for (const t of floatingLiveRef.current.timers) {
        const key = getFloatingWindowKey('timer', t.id);
        if (!isFloatingWindowOpen(key)) continue;
        stillOpen = true;
        const liveRem = getLiveRemaining(t);
        syncFloatingWindow(
          {
            key,
            kind: 'timer',
            id: t.id,
            label: t.label,
            displayText: formatFloatingHMS(liveRem),
            subText: `Total ${formatDuration(t.durationMs)}`,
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
          makeTimerCallbacks(t.id)
        );
      }
      if (!stillOpen) {
        setFloatingCheckNonce((n) => n + 1);
      }
    };
    syncTimers();
    const anyRunning = openTimers.some((t) => t.status === 'running');
    if (!anyRunning) return;
    const id = window.setInterval(syncTimers, 1000);
    return () => window.clearInterval(id);
  }, [
    timers,
    floatingCheckNonce,
    isDarkActive,
    getLiveRemaining,
    makeTimerCallbacks,
    settings.customSoundDataUrl,
    settings.soundEnabled,
    settings.soundVolume,
  ]);

  const tabs: { id: ClockTab; label: string; icon: React.ReactNode }[] = [
    { id: 'clock', label: 'Clock', icon: <Clock className="h-4 w-4" /> },
    { id: 'stopwatch', label: 'Stopwatch', icon: <Flag className="h-4 w-4" /> },
    { id: 'timers', label: 'Timers', icon: <Timer className="h-4 w-4" /> },
    { id: 'alarms', label: 'Alarms', icon: <AlarmClock className="h-4 w-4" /> },
  ];

  const isSelectedTimerPreparing =
    !!selectedTimer && timerPreStartState.active && timerPreStartState.targetId === selectedTimer.id;

  const zenTimer = selectedTimer || timers[0] || null;
  const zenLiveRem = zenTimer ? getLiveRemaining(zenTimer) : 0;
  const zenRadius = 132;
  const zenCircumference = 2 * Math.PI * zenRadius;
  const zenProgress =
    zenTimer && zenTimer.durationMs > 0 ? zenLiveRem / zenTimer.durationMs : 0;

  return (
    <>
    <AnimatePresence>
      {zenTarget && (
      <motion.div
        key="clock-zen-overlay"
        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.985 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.99 }}
        transition={prefersReduced ? { duration: 0 } : SPRING_MODAL}
        className="dark-night-clock fixed inset-0 z-50 flex flex-col items-center justify-center rounded-none border-0 p-6 sm:p-10 text-[var(--dn-text)]"
      >
        <button
          type="button"
          onClick={() => void exitZenFullscreen()}
          className="absolute top-6 right-6 inline-flex items-center gap-2 rounded-xl border border-[var(--dn-control-border)] bg-[var(--dn-surface-subtle)] px-3.5 py-2 text-xs font-semibold text-[var(--dn-text)] hover:bg-[var(--dn-surface-hover)] transition-colors cursor-pointer"
        >
          <Minimize2 className="h-4 w-4" />
          Exit Fullscreen (Esc)
        </button>

        {zenTarget === 'clock' && (
          <LiveClockDigits
            timeFormat={settings.timeFormat}
            timezone={settings.timezone}
            dateFormat={settings.dateFormat}
            zen
          />
        )}

        {zenTarget === 'stopwatch' && (
          <div className="flex flex-col items-center gap-6 text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-[var(--dn-data-text)]">
              Stopwatch · {swRunning ? 'Running' : swPausedMs > 0 ? 'Paused' : 'Ready'}
            </p>
            <LiveStopwatchDigits
              swRunning={swRunning}
              swPausedMs={swPausedMs}
              getStopwatchElapsedMs={getStopwatchElapsedMs}
              variant="zen"
            />
            <div className="flex flex-wrap items-center justify-center gap-3">
              {swRunning ? (
                <button
                  type="button"
                  onClick={onStopwatchPause}
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--dn-accent)] px-8 py-3 text-sm font-semibold text-[var(--dn-accent-fg)] hover:bg-[var(--dn-accent-hover)] dn-glow-pink transition-colors cursor-pointer"
                >
                  <Pause className="h-4 w-4" />
                  Pause (Space)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    onStopwatchStartOrResume(false, swPreStartSeconds);
                  }}
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--dn-accent)] px-8 py-3 text-sm font-semibold text-[var(--dn-accent-fg)] hover:bg-[var(--dn-accent-hover)] dn-glow-pink transition-colors cursor-pointer"
                >
                  <Play className="h-4 w-4" />
                  {swPausedMs > 0 ? 'Resume (Space)' : 'Start (Space)'}
                </button>
              )}
              <button
                type="button"
                onClick={onStopwatchLap}
                disabled={!swRunning && swPausedMs === 0}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--dn-data-border)] bg-[var(--dn-data-soft)] px-5 py-3 text-sm font-semibold text-[var(--dn-data-text)] hover:opacity-90 disabled:opacity-40 cursor-pointer"
              >
                <Flag className="h-4 w-4" />
                Lap
              </button>
              <button
                type="button"
                onClick={onStopwatchReset}
                disabled={!swRunning && swPausedMs === 0 && swLaps.length === 0}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--dn-control-border)] bg-[var(--dn-surface-subtle)] px-5 py-3 text-sm font-semibold text-[var(--dn-text)] hover:bg-[var(--dn-surface-hover)] disabled:opacity-40 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                Reset
              </button>
            </div>
          </div>
        )}

        {zenTarget === 'timer' && zenTimer && (
          <div className="flex flex-col items-center gap-6 text-center">
            <p className="text-sm font-semibold text-[var(--dn-muted)]">
              {zenTimer.label} ·{' '}
              <span className="capitalize text-[var(--dn-data-text)]">{zenTimer.status}</span>
            </p>
            <div className="relative flex h-72 w-72 sm:h-80 sm:w-80 items-center justify-center">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 300 300">
                <circle
                  cx="150"
                  cy="150"
                  r={zenRadius}
                  fill="none"
                  stroke="var(--dn-ring-track)"
                  strokeWidth="12"
                />
                <circle
                  cx="150"
                  cy="150"
                  r={zenRadius}
                  fill="none"
                  stroke={
                    zenTimer.status === 'completed'
                      ? 'var(--dn-data)'
                      : zenTimer.status === 'paused'
                      ? 'var(--dn-warn)'
                      : 'var(--dn-accent)'
                  }
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={zenCircumference}
                  strokeDashoffset={zenCircumference * (1 - zenProgress)}
                />
              </svg>
              <span className="ld-clock-digits ld-glass-num-lg absolute tabular-nums text-5xl sm:text-6xl font-bold text-[var(--dn-text)] dark:text-[var(--accent-secondary)]">
                {formatDuration(zenLiveRem)}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {zenTimer.status === 'running' ? (
                <button
                  type="button"
                  onClick={() => onPauseTimer(zenTimer.id)}
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--dn-accent)] px-8 py-3 text-sm font-semibold text-[var(--dn-accent-fg)] hover:bg-[var(--dn-accent-hover)] dn-glow-pink transition-colors cursor-pointer"
                >
                  <Pause className="h-4 w-4" />
                  Pause (Space)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    onRequestStartTimer(zenTimer.id, false, tmPreStartSeconds);
                  }}
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--dn-accent)] px-8 py-3 text-sm font-semibold text-[var(--dn-accent-fg)] hover:bg-[var(--dn-accent-hover)] dn-glow-pink transition-colors cursor-pointer"
                >
                  <Play className="h-4 w-4" />
                  {zenTimer.status === 'paused' ? 'Resume (Space)' : 'Start (Space)'}
                </button>
              )}
              <button
                type="button"
                onClick={() => onAddMinuteTimer(zenTimer.id)}
                className="rounded-xl border border-[var(--dn-data-border)] bg-[var(--dn-data-soft)] px-5 py-3 text-sm font-semibold text-[var(--dn-data-text)] hover:opacity-90 cursor-pointer"
              >
                +1 min
              </button>
              <button
                type="button"
                onClick={() => onResetTimer(zenTimer.id)}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--dn-control-border)] bg-[var(--dn-surface-subtle)] px-5 py-3 text-sm font-semibold text-[var(--dn-text)] hover:bg-[var(--dn-surface-hover)] cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                Reset
              </button>
            </div>
          </div>
        )}
      </motion.div>
      )}
    </AnimatePresence>

    <div className="dark-night-clock mx-auto w-full max-w-6xl p-4 sm:p-7 space-y-6">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--dn-border)] pb-4">
        <LayoutGroup id="clock-main-tabs">
          <motion.div layoutScroll className="ld-liquid-segmented ld-frosted-segmented flex max-w-full items-center gap-1 rounded-xl border border-[var(--dn-border)] bg-[var(--dn-surface-alt)] p-1 overflow-x-auto">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  className={`relative inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'text-[var(--dn-accent-fg)]'
                      : 'text-[var(--dn-muted)] hover:text-[var(--dn-text)] hover:bg-[var(--dn-surface-hover)]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="clock-main-tab-thumb"
                      transition={prefersReduced ? { duration: 0 } : SPRING_CONTROL}
                      className="ld-liquid-thumb ld-frosted-thumb absolute inset-0 rounded-lg bg-[var(--dn-accent)] dn-glow-pink"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-2">
                    {tab.icon}
                    {tab.label}
                    {tab.id === 'stopwatch' && (swRunning || swPreStartState.active) && (
                      <span
                        className={`ml-0.5 text-[10px] font-mono ${
                          isActive ? 'text-[var(--dn-accent-fg)]' : 'text-[var(--dn-data-text)]'
                        }`}
                      >
                        •
                      </span>
                    )}
                    {tab.id === 'timers' && (hasRunningTimer || timerPreStartState.active) && (
                      <span
                        className={`ml-0.5 text-[10px] font-mono ${
                          isActive ? 'text-[var(--dn-accent-fg)]' : 'text-[var(--dn-data-text)]'
                        }`}
                      >
                        •
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </motion.div>
        </LayoutGroup>

        <div className="flex items-center gap-2">
          {activeTab === 'clock' && (
            <LayoutGroup id="clock-time-fmt">
              <div
                role="radiogroup"
                aria-label="Clock time format"
                className="ld-liquid-segmented ld-frosted-segmented inline-flex rounded-lg border border-[var(--dn-border)] bg-[var(--dn-surface-alt)] p-0.5"
              >
                {(['12h', '24h'] as const).map((fmt) => {
                  const isSelected = settings.timeFormat === fmt;
                  return (
                    <button
                      key={fmt}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => onUpdateSettings({ timeFormat: fmt })}
                      className={`relative rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isSelected
                          ? 'text-[var(--dn-data-fg)]'
                          : 'text-[var(--dn-muted)] hover:text-[var(--dn-text)]'
                      }`}
                    >
                      {isSelected && (
                        <motion.span
                          layoutId="clock-time-fmt-thumb"
                          transition={prefersReduced ? { duration: 0 } : SPRING_CONTROL}
                          className="ld-liquid-thumb ld-frosted-thumb absolute inset-0 rounded-md bg-[var(--dn-data)]"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{fmt}</span>
                    </button>
                  );
                })}
              </div>
            </LayoutGroup>
          )}
          {(activeTab === 'clock' || activeTab === 'stopwatch' || (activeTab === 'timers' && selectedTimer)) && (
            <button
              type="button"
              onClick={() =>
                void enterZenFullscreen(
                  activeTab === 'clock'
                    ? 'clock'
                    : activeTab === 'stopwatch'
                    ? 'stopwatch'
                    : 'timer'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--dn-control-border)] bg-[var(--dn-surface)] px-3 py-1.5 text-xs font-medium text-[var(--dn-text-strong)] hover:bg-[var(--dn-surface-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              Fullscreen
            </button>
          )}
        </div>
      </div>

      {floatingNotice && (
        <div className="rounded-xl border border-[var(--dn-data-border)] bg-[var(--dn-data-soft)] px-4 py-2 text-xs text-[var(--dn-data-text)] flex items-center justify-between gap-2">
          <span>{floatingNotice}</span>
          <button
            type="button"
            onClick={() => setFloatingNotice(null)}
            className="text-[var(--dn-data-text)] hover:opacity-75 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeTab}
          initial={prefersReduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0, transition: prefersReduced ? { duration: 0 } : VIEW_TRANSITION }}
          exit={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4, transition: VIEW_EXIT_TRANSITION }}
        >
      {/* LIVE DIGITAL CLOCK TAB */}
      {activeTab === 'clock' && (
        <div className="dn-glass-card ld-clock-well rounded-2xl px-6 py-20 sm:py-28 text-center">
          <LiveClockDigits
            timeFormat={settings.timeFormat}
            timezone={settings.timezone}
            dateFormat={settings.dateFormat}
          />
        </div>
      )}

      {/* ALARMS TAB */}
      {activeTab === 'alarms' && (() => {
        const upcomingEntries = alarms
          .map((a) => ({ alarm: a, nextMs: computeNextAlarmMs(a, now) }))
          .filter((x): x is { alarm: AlarmItem; nextMs: number } => x.nextMs !== null)
          .sort((a, b) => a.nextMs - b.nextMs);
        const nextUpcoming = upcomingEntries[0] || null;
        const activeCount = alarms.filter((a) => a.enabled).length;

        return (
          <div className="space-y-5">
            <div className="dn-glass-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
              <div className="space-y-1">
                <div className="flex items-center gap-2.5">
                  <h2 className="font-display text-lg font-semibold text-[var(--dn-text)]">
                    Alarms
                  </h2>
                  <span className="rounded-md bg-[var(--dn-data-soft)] border border-[var(--dn-data-border)] px-2 py-0.5 text-[11px] font-semibold text-[var(--dn-data-text)]">
                    {activeCount} active
                  </span>
                </div>
                <p className="text-xs text-[var(--dn-subtle)]">
                  Alarms ring while LifeDesk is open. Browsers may throttle or mute alarms when tabs are closed or suspended.
                </p>
              </div>
              <button
                type="button"
                onClick={openNewAlarmModal}
                className="inline-flex h-9 items-center gap-2 rounded-xl bg-[var(--dn-accent)] px-4 text-xs font-semibold text-[var(--dn-accent-fg)] hover:bg-[var(--dn-accent-hover)] dn-glow-pink transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                New Alarm
              </button>
            </div>

            {nextUpcoming && (
              <div className="dn-glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border-[var(--dn-data-border)] bg-[var(--dn-data-soft)] px-5 py-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--dn-data-soft)] border border-[var(--dn-data-border)] text-[var(--dn-data-text)]">
                    <AlarmClock className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--dn-data-text)]">
                        Next Alarm
                      </span>
                      <span className="rounded-md bg-[var(--dn-surface)] border border-[var(--dn-data-border)] px-1.5 py-0.5 tabular-nums text-[10px] font-semibold text-[var(--dn-data-text)]">
                        {formatTimeUntil(nextUpcoming.nextMs, now.getTime())}
                      </span>
                    </div>
                    <p className="truncate text-xs text-[var(--dn-text-strong)] mt-0.5">
                      {nextUpcoming.alarm.label} ·{' '}
                      <span className="tabular-nums font-semibold text-[var(--dn-data-text)]">
                        {formatTime(new Date(nextUpcoming.nextMs), settings.timeFormat)}
                      </span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openEditAlarmModal(nextUpcoming.alarm)}
                  className="rounded-xl border border-[var(--dn-data-border)] bg-[var(--dn-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--dn-data-text)] hover:bg-[var(--dn-surface-hover)] transition-colors cursor-pointer shrink-0"
                >
                  Edit
                </button>
              </div>
            )}

            {alarms.length === 0 ? (
              <div className="dn-glass-card rounded-2xl p-12 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--dn-surface-subtle)] border border-[var(--dn-border)] text-[var(--dn-data-text)]">
                  <AlarmClock className="h-6 w-6" />
                </div>
                <h3 className="mt-4 font-display text-sm font-semibold text-[var(--dn-text)]">
                  No alarms scheduled
                </h3>
                <p className="mt-1 text-xs text-[var(--dn-subtle)] max-w-sm mx-auto">
                  Set one-time or repeating alarms with drum time picker, sound previews, and snooze intervals.
                </p>
                <button
                  type="button"
                  onClick={openNewAlarmModal}
                  className="mt-5 inline-flex h-9 items-center gap-2 rounded-xl bg-[var(--dn-accent)] px-4 text-xs font-semibold text-[var(--dn-accent-fg)] hover:bg-[var(--dn-accent-hover)] dn-glow-pink transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create your first alarm
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {alarms.map((alarm) => {
                  const [h, m] = alarm.time.split(':').map(Number);
                  const previewDate = new Date();
                  previewDate.setHours(h || 0, m || 0, 0, 0);
                  const isSnoozed = Boolean(alarm.snoozedUntil && alarm.snoozedUntil > now.getTime());
                  const isNext = nextUpcoming?.alarm.id === alarm.id;
                  const nextMs = computeNextAlarmMs(alarm, now);
                  const dayLabel =
                    alarm.days.length === 0
                      ? 'Once'
                      : alarm.days.length === 7
                      ? 'Daily'
                      : alarm.days.length === 5 &&
                        [1, 2, 3, 4, 5].every((d) => alarm.days.includes(d))
                      ? 'Weekdays'
                      : alarm.days.map((d) => WEEKDAY_LABELS[d]).join(', ');

                  const statusBadge = isSnoozed
                    ? {
                        label: 'Snoozed',
                        cls: 'bg-[var(--dn-warn-soft)] text-[var(--dn-warn-text)] border-[var(--dn-warn-border)]',
                      }
                    : isNext
                    ? {
                        label: 'Next',
                        cls: 'bg-[var(--dn-data-soft)] text-[var(--dn-data-text)] border-[var(--dn-data-border)]',
                      }
                    : alarm.enabled
                    ? {
                        label: 'Active',
                        cls: 'bg-[var(--dn-data-soft)] text-[var(--dn-data-text)] border-[var(--dn-data-border)]',
                      }
                    : {
                        label: 'Inactive',
                        cls: 'bg-[var(--dn-surface-subtle)] text-[var(--dn-subtle)] border-[var(--dn-border)]',
                      };

                  return (
                    <div
                      key={alarm.id}
                      className={`dn-glass-card rounded-2xl p-4 transition-colors ${
                        isSnoozed
                          ? 'border-[var(--dn-accent-border)]'
                          : isNext
                          ? 'border-[var(--dn-data-border)]'
                          : alarm.enabled
                          ? 'hover:border-[var(--dn-data-border)]'
                          : 'opacity-75'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`ld-clock-digits ld-glass-num-md tabular-nums text-2xl font-bold tracking-tight ${
                                alarm.enabled
                                  ? 'text-[var(--dn-text)] dark:text-[var(--accent-secondary)]'
                                  : 'text-[var(--dn-subtle)] dark:text-[var(--accent-secondary)] dark:opacity-50'
                              }`}
                            >
                              {formatTime(previewDate, settings.timeFormat)}
                            </span>
                            <span
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${statusBadge.cls}`}
                            >
                              {statusBadge.label}
                            </span>
                          </div>
                          <p className="mt-1 truncate text-sm font-medium text-[var(--dn-text-strong)]">
                            {alarm.label}
                          </p>
                        </div>

                        <AnimatedSwitch
                          checked={alarm.enabled}
                          onChange={(checked) =>
                            onSaveAlarm({
                              ...alarm,
                              enabled: checked,
                              snoozedUntil: null,
                            })
                          }
                          variant="clock"
                          ariaLabel={alarm.enabled ? 'Disable alarm' : 'Enable alarm'}
                          className="mt-1"
                        />
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--dn-border)] pt-3">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--dn-subtle)]">
                          <span
                            className={
                              alarm.days.length > 0 ? 'font-medium text-[var(--dn-data-text)]' : ''
                            }
                          >
                            {dayLabel}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{getAlarmSoundLabel(alarm.sound, settings.customSoundName)}</span>
                          {alarm.snoozeMinutes > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Snooze {alarm.snoozeMinutes}m</span>
                            </>
                          )}
                          {isSnoozed && alarm.snoozedUntil ? (
                            <span className="font-medium text-[var(--dn-warn-text)]">
                              · until <span className="tabular-nums dark:text-[var(--accent-secondary)]">{formatTime(new Date(alarm.snoozedUntil), settings.timeFormat)}</span>
                            </span>
                          ) : (
                            nextMs && (
                              <span className="tabular-nums font-medium text-[var(--dn-data-text)] dark:text-[var(--accent-secondary)]">
                                · {formatTimeUntil(nextMs, now.getTime())}
                              </span>
                            )
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditAlarmModal(alarm)}
                            className="rounded-lg p-1.5 text-[var(--dn-subtle)] hover:bg-[var(--dn-surface-hover)] hover:text-[var(--dn-text)] transition-colors cursor-pointer"
                            aria-label="Edit alarm"
                            title="Edit alarm"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({ kind: 'alarm', id: alarm.id, label: alarm.label })
                            }
                            className="rounded-lg p-1.5 text-[var(--dn-subtle)] hover:bg-[var(--dn-accent-soft)] hover:text-[var(--dn-accent-text)] transition-colors cursor-pointer"
                            aria-label="Delete alarm"
                            title="Delete alarm"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* STOPWATCH TAB */}
      {activeTab === 'stopwatch' && (
        <div className="space-y-5">
          {/* Pre-Start Countdown configuration */}
          <PreStartControls
            idPrefix="sw"
            enabled={swPreStartEnabled}
            seconds={swPreStartSeconds}
            savedDefaultSeconds={settings.stopwatchPreStartSeconds}
            soundEnabled={settings.soundEnabled}
            disabled={swPreStartState.active || swRunning}
            onToggleEnabled={(en) => {
              setSwPreStartEnabled(en);
              onUpdateSettings({ stopwatchPreStartEnabled: en });
            }}
            onChangeSeconds={setSwPreStartSeconds}
            onSaveAsDefault={(sec) =>
              onUpdateSettings({ stopwatchPreStartSeconds: sec, stopwatchPreStartEnabled: true })
            }
            onToggleSound={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
          />

          {/* Main Stopwatch Display */}
          <div
            className={`dn-glass-card ld-clock-well rounded-2xl px-6 py-12 sm:py-16 text-center transition-colors ${
              swPreStartState.active ? 'border-[var(--dn-accent-border)] bg-[var(--dn-accent-soft)]' : ''
            }`}
          >
            {swPreStartState.active ? (
              <div className="space-y-6">
                <p className="text-xs font-semibold tracking-wide text-[var(--dn-accent-text)]">
                  Get ready — stopwatch starts in
                </p>

                <div className="relative mx-auto flex h-48 w-48 items-center justify-center">
                  <svg className="h-full w-full -rotate-90" viewBox="0 0 200 200">
                    <circle
                      cx="100"
                      cy="100"
                      r="86"
                      fill="none"
                      stroke="var(--dn-ring-track)"
                      strokeWidth="10"
                    />
                    <circle
                      cx="100"
                      cy="100"
                      r="86"
                      fill="none"
                      stroke="var(--dn-accent)"
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 86}
                      strokeDashoffset={
                        2 *
                        Math.PI *
                        86 *
                        (1 -
                          Math.max(
                            0,
                            swPreStartState.remainingMs / (swPreStartState.totalSeconds * 1000)
                          ))
                      }
                    />
                  </svg>
                  <span className="ld-clock-digits ld-glass-num-lg absolute tabular-nums text-7xl font-bold text-[var(--dn-text)] dark:text-[var(--accent-secondary)]">
                    {swPreStartState.remainingSeconds}
                  </span>
                </div>

                <p className="text-xs text-[var(--dn-muted)]">
                  Stopwatch remains at{' '}
                  <span className="tabular-nums font-semibold text-[var(--dn-data-text)] dark:text-[var(--accent-secondary)]">
                    00:00.00
                  </span>{' '}
                  until countdown finishes.
                </p>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={onCancelStopwatchPreStart}
                    className="inline-flex min-h-[54px] sm:min-h-[44px] items-center justify-center gap-2 rounded-full bg-[var(--dn-surface-subtle)] border border-[var(--dn-control-border)] px-8 py-3 text-base sm:text-sm font-semibold text-[var(--dn-text)] hover:bg-[var(--dn-surface-hover)] transition-colors cursor-pointer"
                  >
                    <X className="h-5 w-5 sm:h-4 sm:w-4" />
                    Cancel Countdown
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div
                  className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wider"
                  style={{
                    borderColor: swRunning
                      ? 'var(--dn-data-border)'
                      : swPausedMs > 0
                      ? 'var(--dn-accent-border)'
                      : 'var(--dn-border)',
                    backgroundColor: swRunning
                      ? 'var(--dn-data-soft)'
                      : swPausedMs > 0
                      ? 'var(--dn-accent-soft)'
                      : 'var(--dn-surface-subtle)',
                    color: swRunning
                      ? 'var(--dn-data-text)'
                      : swPausedMs > 0
                      ? 'var(--dn-accent-text)'
                      : 'var(--dn-muted)',
                  }}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{
                      backgroundColor: swRunning
                        ? 'var(--dn-data)'
                        : swPausedMs > 0
                        ? 'var(--dn-accent)'
                        : 'var(--dn-dim)',
                    }}
                  />
                  {swRunning
                    ? 'Running'
                    : swPausedMs > 0
                    ? 'Paused'
                    : swPreStartEnabled
                    ? `Ready (${swPreStartSeconds}s pre-start)`
                    : 'Ready'}
                </div>

                <LiveStopwatchDigits
                  swRunning={swRunning}
                  swPausedMs={swPausedMs}
                  getStopwatchElapsedMs={getStopwatchElapsedMs}
                  variant="tab"
                />

                <div className="mt-8 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-center gap-3">
                  {swRunning ? (
                    <button
                      type="button"
                      onClick={onStopwatchPause}
                      className="inline-flex min-h-[52px] sm:min-h-[46px] sm:min-w-[140px] items-center justify-center gap-2 rounded-full bg-[var(--dn-accent)] px-8 py-3 text-base sm:text-sm font-semibold text-[var(--dn-accent-fg)] hover:bg-[var(--dn-accent-hover)] dn-glow-pink transition-colors cursor-pointer"
                    >
                      <Pause className="h-5 w-5 sm:h-4 sm:w-4" />
                      Stop
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        unlockAudio();
                        const shouldDelay = swPausedMs === 0 && swPreStartEnabled;
                        onStopwatchStartOrResume(shouldDelay, swPreStartSeconds);
                      }}
                      className="inline-flex min-h-[52px] sm:min-h-[46px] sm:min-w-[140px] items-center justify-center gap-2 rounded-full bg-[var(--dn-accent)] px-8 py-3 text-base sm:text-sm font-semibold text-[var(--dn-accent-fg)] hover:bg-[var(--dn-accent-hover)] dn-glow-pink transition-colors cursor-pointer"
                    >
                      <Play className="h-5 w-5 sm:h-4 sm:w-4" />
                      {swPausedMs > 0 ? 'Resume' : 'Start'}
                    </button>
                  )}

                  <div className="grid grid-cols-2 sm:flex gap-3">
                    <button
                      type="button"
                      onClick={onStopwatchLap}
                      disabled={!swRunning && swPausedMs === 0}
                      className="inline-flex min-h-[48px] sm:min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--dn-data-border)] bg-[var(--dn-data-soft)] px-6 py-3 text-sm font-semibold text-[var(--dn-data-text)] hover:opacity-90 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Flag className="h-4 w-4" />
                      Lap
                    </button>

                    <button
                      type="button"
                      onClick={onStopwatchReset}
                      disabled={!swRunning && swPausedMs === 0 && swLaps.length === 0}
                      className="inline-flex min-h-[48px] sm:min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--dn-control-border)] bg-[var(--dn-surface-subtle)] px-6 py-3 text-sm font-semibold text-[var(--dn-text)] hover:bg-[var(--dn-surface-hover)] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <RotateCcw className="h-4 w-4" />
                      Reset
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => void enterZenFullscreen('stopwatch')}
                    className="inline-flex min-h-[48px] sm:min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--dn-control-border)] bg-[var(--dn-surface-subtle)] px-5 py-3 text-sm font-semibold text-[var(--dn-text-strong)] hover:bg-[var(--dn-surface-hover)] transition-colors cursor-pointer"
                  >
                    <Maximize2 className="h-4 w-4" />
                    Fullscreen
                  </button>

                  <button
                    type="button"
                    onClick={openStopwatchFloating}
                    className="inline-flex min-h-[48px] sm:min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--dn-control-border)] bg-[var(--dn-surface-subtle)] px-5 py-3 text-sm font-semibold text-[var(--dn-data-text)] hover:bg-[var(--dn-data-soft)] transition-colors cursor-pointer"
                  >
                    <PictureInPicture2 className="h-4 w-4" />
                    Open Floating Window
                  </button>
                </div>

                <p className="hidden sm:block mt-5 text-[11px] text-[var(--dn-subtle)]">
                  Keyboard shortcut: press{' '}
                  <kbd className="rounded border border-[var(--dn-control-border)] bg-[var(--dn-surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--dn-text)]">
                    Space
                  </kbd>{' '}
                  to Start / Pause{swPreStartEnabled ? ' · Esc to cancel countdown' : ''}
                </p>
              </>
            )}
          </div>

          {swLaps.length > 0 && (() => {
            const orderedLaps = [...swLaps].sort((a, b) => b.index - a.index);
            const latestLapIndex = orderedLaps[0].index;
            return (
              <div className="dn-glass-card rounded-2xl overflow-hidden">
                <div className="flex items-center justify-between border-b border-[var(--dn-border)] px-5 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <h3 className="font-display text-sm font-semibold text-[var(--dn-text)]">
                      Lap History ({swLaps.length})
                    </h3>
                    <span className="rounded-md bg-[var(--dn-data-soft)] border border-[var(--dn-data-border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--dn-data-text)]">
                      Latest #{String(latestLapIndex).padStart(2, '0')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportLaps}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--dn-data-text)] hover:underline cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export CSV
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto p-3 space-y-2">
                  {orderedLaps.map((lap) => {
                    const isFastest = lapStats.fastest === lap.index;
                    const isSlowest = lapStats.slowest === lap.index;
                    return (
                      <div
                        key={lap.index}
                        className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-sm transition-colors ${
                          isFastest
                            ? 'border-[var(--dn-data-border)] bg-[var(--dn-data-soft)] text-[var(--dn-data-text)]'
                            : 'border-[var(--dn-border)] bg-[var(--dn-surface-alt)] text-[var(--dn-text)]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="tabular-nums text-xs font-bold opacity-85">
                            Lap #{String(lap.index).padStart(2, '0')}
                          </span>
                          {isFastest && (
                            <span className="rounded border border-[var(--dn-data-border)] bg-[var(--dn-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--dn-data-text)]">
                              Fastest
                            </span>
                          )}
                          {isSlowest && (
                            <span className="rounded border border-[var(--dn-accent-border)] bg-[var(--dn-accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--dn-accent-text)]">
                              Slowest
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-4 tabular-nums dark:text-[var(--accent-secondary)]">
                          <span className="font-semibold">
                            {formatDuration(lap.lapMs, true)}
                          </span>
                          <span className="text-xs text-[var(--dn-subtle)] dark:text-[var(--accent-secondary)] dark:opacity-80">
                            {formatDuration(lap.totalMs, true)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* TIMERS TAB */}
      {activeTab === 'timers' && (
        <div className="space-y-5">
          {/* Pre-Start Countdown configuration */}
          <PreStartControls
            idPrefix="tm"
            enabled={tmPreStartEnabled}
            seconds={tmPreStartSeconds}
            savedDefaultSeconds={settings.timerPreStartSeconds}
            soundEnabled={settings.soundEnabled}
            disabled={timerPreStartState.active}
            onToggleEnabled={(en) => {
              setTmPreStartEnabled(en);
              onUpdateSettings({ timerPreStartEnabled: en });
            }}
            onChangeSeconds={setTmPreStartSeconds}
            onSaveAsDefault={(sec) =>
              onUpdateSettings({ timerPreStartSeconds: sec, timerPreStartEnabled: true })
            }
            onToggleSound={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
          />

          {/* Horizontal Quick Timer Creator with Scrolling/Direct-Typing Drum Pickers & Presets */}
          <div className="dn-glass-card rounded-2xl p-5">
            <div className="border-b border-[var(--dn-border)] pb-3.5 mb-4">
              <h2 className="font-display text-sm font-semibold text-[var(--dn-text)]">
                Quick Timer Setup
              </h2>
              <p className="text-[11px] text-[var(--dn-subtle)]">
                Scroll, drag, click digits to type, or pick a preset below.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[auto_1fr] gap-5 items-center">
              {/* Left: wheel-safe & click-to-type drum picker */}
              <div className="ld-inner-tile flex flex-col items-center justify-center rounded-2xl border border-[var(--dn-border)] bg-[var(--dn-surface-alt)] px-3 py-2">
                <div className="flex items-center justify-center gap-1">
                  <TimeDrumPicker
                    value={quickTimerH}
                    min={0}
                    max={99}
                    label="Hours"
                    caption="HR"
                    size="md"
                    onChange={setQuickTimerH}
                  />
                  <span className="text-2xl font-bold text-[var(--dn-dim)] dark:text-[var(--accent-secondary)] dark:opacity-70 pb-4">:</span>
                  <TimeDrumPicker
                    value={quickTimerM}
                    min={0}
                    max={59}
                    label="Minutes"
                    caption="MIN"
                    size="md"
                    onChange={setQuickTimerM}
                  />
                  <span className="text-2xl font-bold text-[var(--dn-dim)] dark:text-[var(--accent-secondary)] dark:opacity-70 pb-4">:</span>
                  <TimeDrumPicker
                    value={quickTimerS}
                    min={0}
                    max={59}
                    label="Seconds"
                    caption="SEC"
                    size="md"
                    onChange={setQuickTimerS}
                  />
                </div>
              </div>

              {/* Right: built-in + custom quick presets, label & actions */}
              <div className="flex flex-col gap-3.5 min-w-0">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-[11px] font-semibold text-[var(--dn-muted)]">
                      Quick Presets
                    </span>
                    <button
                      type="button"
                      onClick={openNewPresetModal}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--dn-data-text)] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="h-3 w-3" />
                      New Preset
                    </button>
                  </div>
                  <LayoutGroup id="clock-timers-quick-presets">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {TIMER_QUICK_PRESETS.map((p) => {
                      const matchesCustom = customPresets.some((cp) => {
                        const split = splitDurationMs(cp.durationMs);
                        return (
                          split.h === p.h &&
                          split.m === p.m &&
                          split.s === p.s &&
                          quickTimerLabel.trim() === cp.name
                        );
                      });
                      const selected =
                        !matchesCustom &&
                        quickTimerH === p.h &&
                        quickTimerM === p.m &&
                        quickTimerS === p.s;
                      return (
                        <motion.button
                          key={p.label}
                          type="button"
                          whileTap={prefersReduced ? undefined : TACTILE_TAP}
                          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                          onClick={() => {
                            setQuickTimerH(p.h);
                            setQuickTimerM(p.m);
                            setQuickTimerS(p.s);
                          }}
                          className={`relative rounded-lg px-3.5 py-1.5 text-xs tabular-nums font-semibold transition-colors cursor-pointer ${
                            selected
                              ? 'text-[var(--dn-data-fg)]'
                              : 'ld-clock-selector text-[var(--dn-text-strong)]'
                          }`}
                        >
                          {selected && (
                            <motion.span
                              layoutId="clock-timers-quick-preset-pill"
                              transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                              className="ld-clock-selector-pill absolute inset-0 rounded-lg dn-glow-cyan"
                              aria-hidden="true"
                            />
                          )}
                          <span className="relative z-10">{p.label}</span>
                        </motion.button>
                      );
                    })}

                    {customPresets.map((cp) => {
                      const { h, m, s } = splitDurationMs(cp.durationMs);
                      const selected =
                        quickTimerH === h &&
                        quickTimerM === m &&
                        quickTimerS === s &&
                        quickTimerLabel.trim() === cp.name;
                      return (
                        <motion.div
                          key={cp.id}
                          whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                          className={`relative inline-flex items-center rounded-lg transition-colors ${
                            selected
                              ? 'text-[var(--dn-data-fg)]'
                              : 'ld-clock-selector text-[var(--dn-text-strong)]'
                          }`}
                        >
                          {selected && (
                            <motion.span
                              layoutId="clock-timers-quick-preset-pill"
                              transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                              className="ld-clock-selector-pill absolute inset-0 rounded-lg dn-glow-cyan"
                              aria-hidden="true"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setQuickTimerH(h);
                              setQuickTimerM(m);
                              setQuickTimerS(s);
                              setQuickTimerLabel(cp.name);
                            }}
                            className="relative z-10 inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 text-xs font-semibold cursor-pointer"
                            title={`Apply "${cp.name}" (${formatPresetShortDuration(cp.durationMs)})`}
                          >
                            <span className="max-w-[140px] truncate">{cp.name}</span>
                            <span
                              className={`tabular-nums text-[11px] ${
                                selected ? 'opacity-85' : 'text-[var(--dn-subtle)]'
                              }`}
                            >
                              · {formatPresetShortDuration(cp.durationMs)}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditPresetModal(cp)}
                            className={`relative z-10 p-1.5 transition-colors cursor-pointer ${
                              selected
                                ? 'opacity-80 hover:opacity-100'
                                : 'text-[var(--dn-subtle)] hover:text-[var(--dn-text)]'
                            }`}
                            aria-label={`Edit preset ${cp.name}`}
                            title="Edit preset"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({ kind: 'preset', id: cp.id, label: cp.name })
                            }
                            className={`relative z-10 pr-2 pl-1 py-1.5 transition-colors cursor-pointer ${
                              selected
                                ? 'opacity-80 hover:opacity-100'
                                : 'text-[var(--dn-subtle)] hover:text-[var(--dn-accent-text)]'
                            }`}
                            aria-label={`Delete preset ${cp.name}`}
                            title="Delete preset"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </motion.div>
                      );
                    })}
                  </div>
                  </LayoutGroup>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--dn-muted)] mb-1">
                    Label (optional)
                  </label>
                  <input
                    type="text"
                    value={quickTimerLabel}
                    onChange={(e) => setQuickTimerLabel(e.target.value)}
                    placeholder="Deep focus, workout, break..."
                    className="h-9 w-full rounded-xl border border-[var(--dn-input-border)] bg-[var(--dn-input-bg)] px-3 text-xs text-[var(--dn-text)] placeholder:text-[var(--dn-dim)] focus:border-[var(--dn-data)] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={quickTimerH === 0 && quickTimerM === 0 && quickTimerS === 0}
                    onClick={() => handleQuickCreateTimer(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--dn-accent)] px-4 text-xs font-semibold text-[var(--dn-accent-fg)] hover:bg-[var(--dn-accent-hover)] dn-glow-pink transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Create &amp; Start
                  </button>

                  <button
                    type="button"
                    disabled={quickTimerH === 0 && quickTimerM === 0 && quickTimerS === 0}
                    onClick={() => handleQuickCreateTimer(false)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--dn-control-border)] bg-[var(--dn-surface-subtle)] px-3.5 text-xs font-semibold text-[var(--dn-text)] hover:bg-[var(--dn-surface-hover)] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Save
                  </button>

                  <button
                    type="button"
                    onClick={openNewTimerModal}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--dn-data-border)] bg-[var(--dn-data-soft)] px-3.5 text-xs font-semibold text-[var(--dn-data-text)] hover:opacity-90 transition-colors cursor-pointer whitespace-nowrap ml-auto"
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    Custom Timer
                  </button>
                </div>
              </div>
            </div>
          </div>

          {timers.length === 0 ? (
            <div className="dn-glass-card rounded-2xl p-12 text-center">
              <Timer className="mx-auto h-8 w-8 text-[var(--dn-data-text)]" />
              <h3 className="mt-3 text-sm font-semibold text-[var(--dn-text)]">
                No saved timers
              </h3>
              <p className="mt-1 text-xs text-[var(--dn-subtle)] max-w-sm mx-auto">
                Use the Quick Timer Setup above or create a custom timer with your preferred completion sound.
              </p>
              <button
                type="button"
                onClick={openNewTimerModal}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[var(--dn-accent)] px-4 py-2 text-xs font-semibold text-[var(--dn-accent-fg)] hover:bg-[var(--dn-accent-hover)] dn-glow-pink transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Custom Timer
              </button>
            </div>
          ) : (() => {
            const runningCount = timers.filter((t) => t.status === 'running').length;
            const pausedCount = timers.filter(
              (t) => t.status === 'paused' && t.remainingMs > 0
            ).length;
            const globallyResumableCount = timers.filter(
              (t) => globallyPausedSet.has(t.id) && t.status === 'paused' && t.remainingMs > 0
            ).length;
            const isResumeAllMode =
              runningCount === 0 && !timerPreStartState.active && globallyResumableCount > 0;
            const canTogglePauseResume =
              isResumeAllMode || runningCount > 0 || timerPreStartState.active;
            const canResetAll =
              timers.some((t) => t.status !== 'idle' || t.remainingMs !== t.durationMs) ||
              timerPreStartState.active;

            return (
              <div className="space-y-4">
                {/* View mode toggle & Global Pause/Resume All, Reset All, New Timer bar */}
                <div className="dn-glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <LayoutGroup id="clock-timer-view">
                      <div
                        role="radiogroup"
                        aria-label="Timer widget view"
                        className="ld-liquid-segmented ld-frosted-segmented inline-flex rounded-xl border border-[var(--dn-border)] bg-[var(--dn-surface-alt)] p-0.5"
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={timerViewMode === 'selected'}
                          onClick={() => handleTimerViewChange('selected')}
                          className={`relative inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            timerViewMode === 'selected'
                              ? 'text-[var(--dn-data-fg)]'
                              : 'text-[var(--dn-muted)] hover:text-[var(--dn-text)]'
                          }`}
                        >
                          {timerViewMode === 'selected' && (
                            <motion.span
                              layoutId="clock-timer-view-thumb"
                              transition={prefersReduced ? { duration: 0 } : SPRING_CONTROL}
                              className="ld-liquid-thumb ld-frosted-thumb absolute inset-0 rounded-lg bg-[var(--dn-data)]"
                              aria-hidden="true"
                            />
                          )}
                          <SquareDot className="relative z-10 h-3.5 w-3.5" />
                          <span className="relative z-10">Selected Timer</span>
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={timerViewMode === 'all'}
                          onClick={() => handleTimerViewChange('all')}
                          className={`relative inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            timerViewMode === 'all'
                              ? 'text-[var(--dn-data-fg)]'
                              : 'text-[var(--dn-muted)] hover:text-[var(--dn-text)]'
                          }`}
                        >
                          {timerViewMode === 'all' && (
                            <motion.span
                              layoutId="clock-timer-view-thumb"
                              transition={prefersReduced ? { duration: 0 } : SPRING_CONTROL}
                              className="ld-liquid-thumb ld-frosted-thumb absolute inset-0 rounded-lg bg-[var(--dn-data)]"
                              aria-hidden="true"
                            />
                          )}
                          <LayoutGrid className="relative z-10 h-3.5 w-3.5" />
                          <span className="relative z-10">All Timers</span>
                        </button>
                      </div>
                    </LayoutGroup>

                    <span className="text-xs text-[var(--dn-subtle)] tabular-nums">
                      {runningCount} running · {pausedCount} paused · {timers.length} total
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!canTogglePauseResume}
                      onClick={() => {
                        if (isResumeAllMode) {
                          unlockAudio();
                          onResumeAllTimers();
                        } else {
                          onPauseAllTimers();
                        }
                      }}
                      className={`relative inline-flex h-8 w-[116px] shrink-0 items-center justify-center overflow-hidden rounded-xl border px-2.5 text-[11px] font-semibold transition-colors duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap ${
                        isResumeAllMode
                          ? 'border-[var(--dn-data-border)] bg-[var(--dn-data-soft)] text-[var(--dn-data-text)] hover:opacity-90'
                          : 'border-[var(--dn-warn-border)] bg-[var(--dn-warn-soft)] text-[var(--dn-warn-text)] hover:opacity-90'
                      }`}
                    >
                      <span className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
                        {isResumeAllMode ? (
                          <>
                            <Play className="h-3.5 w-3.5 shrink-0" />
                            <span>Resume All</span>
                          </>
                        ) : (
                          <>
                            <Pause className="h-3.5 w-3.5 shrink-0" />
                            <span>Pause All</span>
                          </>
                        )}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={!canResetAll}
                      onClick={onResetAllTimers}
                      className="inline-flex h-8 w-[116px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--dn-control-border)] bg-[var(--dn-surface-subtle)] px-2.5 text-[11px] font-semibold text-[var(--dn-text-strong)] hover:bg-[var(--dn-surface-hover)] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                      <span>Reset All</span>
                    </button>

                    <button
                      type="button"
                      onClick={openNewTimerModal}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--dn-accent)] px-3.5 text-xs font-semibold text-[var(--dn-accent-fg)] hover:bg-[var(--dn-accent-hover)] dn-glow-pink transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      New Timer
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <AnimatePresence mode="wait" initial={false}>
                    {timerViewMode === 'selected' ? (
                      <motion.div
                        key="clock-timers-selected"
                        initial={prefersReduced ? { opacity: 0 } : { opacity: 0.92, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, transition: VIEW_EXIT_TRANSITION }}
                        transition={prefersReduced ? { duration: 0 } : VIEW_TRANSITION}
                        className="w-full grid grid-cols-1 gap-6 lg:grid-cols-12"
                      >
                        {selectedTimer && (
                          <SelectedTimerFocusCard
                            timer={selectedTimer}
                            preparing={isSelectedTimerPreparing}
                            preStartState={timerPreStartState}
                            tmPreStartEnabled={tmPreStartEnabled}
                            tmPreStartSeconds={tmPreStartSeconds}
                            onUnlockAudio={unlockAudio}
                            onRequestStart={onRequestStartTimer}
                            onPause={onPauseTimer}
                            onReset={onResetTimer}
                            onAddMinute={onAddMinuteTimer}
                            onCancelPreStart={onCancelTimerPreStart}
                            onOpenFloating={openTimerFloating}
                          />
                        )}

                        {/* Saved timers list */}
                        <div className="lg:col-span-6 space-y-3">
                          <div className="flex items-center justify-between px-1">
                            <span className="text-xs font-semibold text-[var(--dn-muted)]">
                              Saved Timers ({timers.length})
                            </span>
                          </div>

                          {timers.map((t) => (
                            <SavedTimerRow
                              key={t.id}
                              timer={t}
                              active={t.id === selectedTimerId}
                              preparing={
                                timerPreStartState.active && timerPreStartState.targetId === t.id
                              }
                              preStartRemainingSeconds={timerPreStartState.remainingSeconds}
                              tmPreStartEnabled={tmPreStartEnabled}
                              tmPreStartSeconds={tmPreStartSeconds}
                              onSelect={setSelectedTimerId}
                              onUnlockAudio={unlockAudio}
                              onRequestStart={onRequestStartTimer}
                              onPause={onPauseTimer}
                              onCancelPreStart={onCancelTimerPreStart}
                              onEdit={openEditTimerModal}
                              onRequestDelete={(timer) =>
                                setConfirmDelete({ kind: 'timer', id: timer.id, label: timer.label })
                              }
                            />
                          ))}
                        </div>
                      </motion.div>
                    ) : (
                      <motion.div
                        key="clock-timers-all"
                        initial={prefersReduced ? { opacity: 0 } : { opacity: 0.92, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, transition: VIEW_EXIT_TRANSITION }}
                        transition={prefersReduced ? { duration: 0 } : VIEW_TRANSITION}
                        className="w-full grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
                      >
                        {timers.map((t) => (
                          <CircularTimerCard
                            key={t.id}
                            timer={t}
                            selected={t.id === selectedTimerId}
                            preparing={
                              timerPreStartState.active && timerPreStartState.targetId === t.id
                            }
                            preStartState={timerPreStartState}
                            tmPreStartEnabled={tmPreStartEnabled}
                            tmPreStartSeconds={tmPreStartSeconds}
                            onSelect={setSelectedTimerId}
                            onUnlockAudio={unlockAudio}
                            onRequestStart={onRequestStartTimer}
                            onPause={onPauseTimer}
                            onReset={onResetTimer}
                            onAddMinute={onAddMinuteTimer}
                            onCancelPreStart={onCancelTimerPreStart}
                            onEdit={openEditTimerModal}
                            onRequestDelete={(timer) =>
                              setConfirmDelete({ kind: 'timer', id: timer.id, label: timer.label })
                            }
                            onOpenFloating={openTimerFloating}
                          />
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            );
          })()}
        </div>
      )}
        </motion.div>
      </AnimatePresence>

      {/* ALARM MODAL — Horizontal Desktop Layout with Scrolling Drum Picker */}
      {(() => {
        const [rawH, rawM] = alarmForm.time.split(':').map((v) => Number(v) || 0);
        const isPm = rawH >= 12;
        const pickerHour = settings.timeFormat === '12h' ? rawH % 12 || 12 : rawH;
        const previewDate = new Date();
        previewDate.setHours(rawH, rawM, 0, 0);

        const setPickerHour = (nextVal: number) => {
          let new24H = nextVal;
          if (settings.timeFormat === '12h') {
            new24H = isPm ? (nextVal === 12 ? 12 : nextVal + 12) : nextVal === 12 ? 0 : nextVal;
          }
          setAlarmForm((p) => ({
            ...p,
            time: `${String(new24H).padStart(2, '0')}:${String(rawM).padStart(2, '0')}`,
          }));
        };

        const setPickerMinute = (nextMin: number) => {
          setAlarmForm((p) => ({
            ...p,
            time: `${String(rawH).padStart(2, '0')}:${String(nextMin).padStart(2, '0')}`,
          }));
        };

        const repeatDaysOrdered = [
          { label: 'Mon', idx: 1 },
          { label: 'Tue', idx: 2 },
          { label: 'Wed', idx: 3 },
          { label: 'Thu', idx: 4 },
          { label: 'Fri', idx: 5 },
          { label: 'Sat', idx: 6 },
          { label: 'Sun', idx: 0 },
        ];

        return (
          <ClockModalShell
            open={showAlarmModal}
            title={editingAlarm ? 'Edit Alarm' : 'New Alarm'}
            subtitle="Set alarm time on the left and customize repeat, sound, and snooze on the right."
            onClose={() => setShowAlarmModal(false)}
            onSubmit={handleSaveAlarmForm}
            leftPane={
              <>
                <div className="tabular-nums text-xs font-semibold uppercase tracking-wider text-[var(--dn-data-text)] dark:text-[var(--accent-secondary)] bg-[var(--dn-data-soft)] border border-[var(--dn-data-border)] rounded-full px-3 py-1">
                  {formatTime(previewDate, settings.timeFormat)}
                </div>

                <div className="flex items-center justify-center gap-2 py-1">
                  <TimeDrumPicker
                    value={pickerHour}
                    min={settings.timeFormat === '12h' ? 1 : 0}
                    max={settings.timeFormat === '12h' ? 12 : 23}
                    label="Hour"
                    caption="HR"
                    onChange={setPickerHour}
                  />
                  <span className="text-4xl font-bold text-[var(--dn-dim)] dark:text-[var(--accent-secondary)] dark:opacity-70 pb-5">:</span>
                  <TimeDrumPicker
                    value={rawM}
                    min={0}
                    max={59}
                    label="Minute"
                    caption="MIN"
                    onChange={setPickerMinute}
                  />

                  {settings.timeFormat === '12h' && (
                    <LayoutGroup id="clock-alarm-ampm">
                      <div className="ml-1 flex flex-col gap-2 pb-4">
                        {(['AM', 'PM'] as const).map((period) => {
                          const activePeriod = period === 'PM' ? isPm : !isPm;
                          return (
                            <motion.button
                              key={period}
                              type="button"
                              whileTap={prefersReduced ? undefined : { scale: 0.94 }}
                              transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                              onClick={() => {
                                if ((period === 'PM') !== isPm) {
                                  setAlarmForm((p) => ({
                                    ...p,
                                    time: adjustAlarmTimeParts(
                                      p.time,
                                      period === 'PM' ? 12 : -12,
                                      0
                                    ),
                                  }));
                                }
                              }}
                              aria-pressed={activePeriod}
                              className={`relative overflow-hidden h-10 w-13 rounded-xl text-xs font-bold tracking-wider transition-colors cursor-pointer ${
                                activePeriod
                                  ? 'text-[var(--dn-accent-fg)]'
                                  : 'ld-clock-selector text-[var(--dn-muted)] hover:text-[var(--dn-text)]'
                              }`}
                            >
                              {activePeriod && (
                                <motion.span
                                  layoutId="alarm-ampm-pill"
                                  transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                                  aria-hidden="true"
                                  className="ld-clock-accent-pill absolute inset-0 rounded-xl"
                                />
                              )}
                              <span className="relative z-10">{period}</span>
                            </motion.button>
                          );
                        })}
                      </div>
                    </LayoutGroup>
                  )}
                </div>

                <p className="text-[11px] text-[var(--dn-subtle)] text-center">
                  Scroll, click digits to type, or use arrow keys
                </p>
              </>
            }
            rightPane={
              <>
                {/* Label */}
                <div>
                  <label className="block text-xs font-semibold text-[var(--dn-text-strong)] mb-1.5">
                    Label
                  </label>
                  <input
                    type="text"
                    value={alarmForm.label}
                    onChange={(e) => setAlarmForm((p) => ({ ...p, label: e.target.value }))}
                    placeholder="Wake up, stand-up, medication..."
                    className="ld-clock-glass-input w-full rounded-xl border px-3 py-2 text-sm text-[var(--dn-text)] placeholder:text-[var(--dn-dim)] transition-[border-color,box-shadow,background-color] duration-150 focus:outline-none"
                  />
                </div>

                {/* Repeat Days */}
                <div className="ld-inner-tile rounded-2xl border border-[var(--glass-border,var(--dn-border))] bg-[var(--dn-surface-alt)] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--dn-text-strong)]">
                      Repeat
                    </span>
                    <motion.button
                      type="button"
                      whileTap={prefersReduced ? undefined : { scale: 0.95 }}
                      transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                      onClick={() =>
                        setAlarmForm((p) => ({
                          ...p,
                          days: p.days.length === 7 ? [] : [0, 1, 2, 3, 4, 5, 6],
                        }))
                      }
                      className="text-[11px] font-semibold text-[var(--dn-data-text)] hover:underline cursor-pointer"
                    >
                      {alarmForm.days.length === 7 ? 'Clear all' : 'Every day'}
                    </motion.button>
                  </div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {repeatDaysOrdered.map((d) => {
                      const selected = alarmForm.days.includes(d.idx);
                      return (
                        <motion.button
                          key={d.label}
                          layout
                          type="button"
                          whileTap={prefersReduced ? undefined : TACTILE_TAP}
                          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                          onClick={() => toggleAlarmDay(d.idx)}
                          aria-pressed={selected}
                          className={`relative overflow-hidden rounded-xl py-2 text-[11px] font-bold transition-colors cursor-pointer ${
                            selected
                              ? 'text-[var(--dn-data-fg)]'
                              : 'ld-clock-selector text-[var(--dn-muted)] hover:text-[var(--dn-text)]'
                          }`}
                        >
                          <AnimatePresence initial={false}>
                            {selected && (
                              <motion.span
                                key={`alarm-day-pill-${d.idx}`}
                                initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.72 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={
                                  prefersReduced
                                    ? { opacity: 0, transition: { duration: 0 } }
                                    : { opacity: 0, scale: 0.78, transition: { duration: 0.12 } }
                                }
                                transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                                className="ld-clock-selector-pill absolute inset-0 rounded-xl dn-glow-cyan"
                                aria-hidden="true"
                              />
                            )}
                          </AnimatePresence>
                          <span className="relative z-10">{d.label}</span>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                {/* Sound & Preview */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[var(--dn-text-strong)]">
                    Alarm Sound
                  </label>
                  <div ref={alarmSoundPreview.containerRef} className="flex gap-2">
                    <GlassSoundSelect
                      ariaLabel="Alarm Sound"
                      layoutNamespace="alarm"
                      value={normalizeAlarmSoundId(
                        alarmForm.sound,
                        Boolean(settings.customSoundDataUrl)
                      )}
                      options={[
                        ...BUILTIN_SOUNDS.map((s) => ({ id: s.id, label: s.label })),
                        ...(settings.customSoundDataUrl
                          ? [
                              {
                                id: 'custom' as AlarmSoundId,
                                label: `Custom (${settings.customSoundName || 'audio'})`,
                              },
                            ]
                          : []),
                      ]}
                      onChange={(nextSoundId) => {
                        setAlarmForm((p) => ({ ...p, sound: nextSoundId }));
                        alarmSoundPreview.previewSelectedSound(nextSoundId);
                      }}
                    />
                    <motion.button
                      type="button"
                      whileTap={prefersReduced ? undefined : { scale: 0.94 }}
                      transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                      onClick={alarmSoundPreview.togglePreview}
                      aria-pressed={alarmSoundPreview.isPlaying}
                      aria-label={alarmSoundPreview.isPlaying ? 'Stop alarm sound preview' : 'Preview alarm sound'}
                      title={alarmSoundPreview.isPlaying ? 'Stop preview' : 'Preview sound'}
                      className={`flex w-10 items-center justify-center rounded-xl border transition-colors cursor-pointer shrink-0 ${
                        alarmSoundPreview.isPlaying
                          ? 'ld-clock-selector-pill text-[var(--dn-data-fg)]'
                          : 'ld-clock-selector text-[var(--dn-data-text)] hover:opacity-95'
                      }`}
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        {alarmSoundPreview.isPlaying ? (
                          <motion.span
                            key="stop"
                            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.1 } }}
                            transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                            className="inline-flex"
                          >
                            <Square className="h-3.5 w-3.5 fill-current" />
                          </motion.span>
                        ) : (
                          <motion.span
                            key="play"
                            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.1 } }}
                            transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                            className="inline-flex"
                          >
                            <Play className="h-4 w-4" />
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </motion.button>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--dn-data-text)] hover:underline cursor-pointer pt-0.5">
                    <Upload className="h-3.5 w-3.5" />
                    <span>
                      {settings.customSoundName ? 'Replace custom audio' : 'Upload custom sound'}
                    </span>
                    <input
                      type="file"
                      accept="audio/*"
                      onChange={handleUploadCustomSound}
                      className="sr-only"
                    />
                  </label>
                  {soundUploadError && (
                    <p className="text-xs text-[var(--dn-accent-text)]">{soundUploadError}</p>
                  )}
                </div>

                {/* Snooze */}
                <div>
                  <label className="block text-xs font-semibold text-[var(--dn-text-strong)] mb-1.5">
                    Snooze Duration
                  </label>
                  <LayoutGroup id="clock-alarm-snooze">
                    <div className="grid grid-cols-4 gap-2">
                      {[5, 10, 15, 20].map((mins) => {
                        const active = alarmForm.snoozeMinutes === mins;
                        return (
                          <motion.button
                            key={mins}
                            layout
                            type="button"
                            whileTap={prefersReduced ? undefined : TACTILE_TAP}
                            transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                            onClick={() => setAlarmForm((p) => ({ ...p, snoozeMinutes: mins }))}
                            aria-pressed={active}
                            className={`relative rounded-xl py-2 text-xs font-bold transition-colors cursor-pointer ${
                              active
                                ? 'text-[var(--dn-data-fg)]'
                                : 'ld-clock-selector text-[var(--dn-muted)] hover:text-[var(--dn-text)]'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="clock-alarm-snooze-pill"
                                transition={prefersReduced ? { duration: 0 } : SPRING_MORPH}
                                className="ld-clock-selector-pill absolute inset-0 rounded-xl dn-glow-cyan"
                                aria-hidden="true"
                              />
                            )}
                            <span className="relative z-10">{mins} min</span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </LayoutGroup>
                </div>
              </>
            }
            footer={
              <>
                <motion.button
                  type="button"
                  whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                  transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                  onClick={() => setShowAlarmModal(false)}
                  className="ld-clock-selector rounded-xl px-4 py-2 text-xs font-semibold text-[var(--dn-text-strong)] transition-colors cursor-pointer"
                >
                  Cancel
                </motion.button>
                <motion.button
                  type="submit"
                  whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                  transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                  className="ld-clock-accent-pill inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-semibold text-[var(--dn-accent-fg)] transition-opacity hover:opacity-95 cursor-pointer"
                >
                  <Check className="h-4 w-4" />
                  {editingAlarm ? 'Save Changes' : 'Save Alarm'}
                </motion.button>
              </>
            }
          />
        );
      })()}

      {/* CUSTOM TIMER MODAL — Horizontal Desktop Layout with Scrolling Drum Picker */}
      <ClockModalShell
        open={showTimerModal}
        title={editingTimer ? 'Edit Timer' : 'Custom Timer'}
        subtitle="Adjust hours, minutes, and seconds with scroll, drag, or keyboard."
        onClose={() => setShowTimerModal(false)}
        onSubmit={handleSaveTimerForm}
        leftPane={
          <>
            <div className="tabular-nums text-xs font-semibold tracking-wider text-[var(--dn-data-text)] dark:text-[var(--accent-secondary)] bg-[var(--dn-data-soft)] border border-[var(--dn-data-border)] rounded-full px-3 py-1">
              {String(timerForm.hours).padStart(2, '0')}:{String(timerForm.minutes).padStart(2, '0')}:
              {String(timerForm.seconds).padStart(2, '0')}
            </div>

            <div className="flex items-center justify-center gap-1 py-1">
              <TimeDrumPicker
                value={timerForm.hours}
                min={0}
                max={99}
                label="Hours"
                caption="HR"
                size="md"
                onChange={(val) => setTimerForm((p) => ({ ...p, hours: val }))}
              />
              <span className="text-3xl font-bold text-[var(--dn-dim)] dark:text-[var(--accent-secondary)] dark:opacity-70 pb-5">:</span>
              <TimeDrumPicker
                value={timerForm.minutes}
                min={0}
                max={59}
                label="Minutes"
                caption="MIN"
                size="md"
                onChange={(val) => setTimerForm((p) => ({ ...p, minutes: val }))}
              />
              <span className="text-3xl font-bold text-[var(--dn-dim)] dark:text-[var(--accent-secondary)] dark:opacity-70 pb-5">:</span>
              <TimeDrumPicker
                value={timerForm.seconds}
                min={0}
                max={59}
                label="Seconds"
                caption="SEC"
                size="md"
                onChange={(val) => setTimerForm((p) => ({ ...p, seconds: val }))}
              />
            </div>

            <p className="text-[11px] text-[var(--dn-subtle)] text-center">
              Scroll, click digits to type, or use arrow keys
            </p>
          </>
        }
        rightPane={
          <>
            <div>
              <label className="block text-xs font-semibold text-[var(--dn-text-strong)] mb-1.5">
                Name
              </label>
              <input
                type="text"
                value={timerForm.label}
                onChange={(e) => setTimerForm((p) => ({ ...p, label: e.target.value }))}
                placeholder="Deep work, tea steep, short break..."
                className="ld-clock-glass-input w-full rounded-xl border px-3 py-2 text-sm text-[var(--dn-text)] placeholder:text-[var(--dn-dim)] transition-[border-color,box-shadow,background-color] duration-150 focus:outline-none"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-[var(--dn-text-strong)] mb-1.5">
                Presets
              </span>
              <LayoutGroup id="clock-modal-quick-presets">
              <div className="flex flex-wrap gap-1.5">
                {TIMER_QUICK_PRESETS.map((p) => {
                  const selected =
                    timerForm.hours === p.h &&
                    timerForm.minutes === p.m &&
                    timerForm.seconds === p.s;
                  return (
                    <motion.button
                      key={p.label}
                      type="button"
                      whileTap={prefersReduced ? undefined : TACTILE_TAP}
                      transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                      onClick={() =>
                        setTimerForm((prev) => ({
                          ...prev,
                          hours: p.h,
                          minutes: p.m,
                          seconds: p.s,
                        }))
                      }
                      className={`relative rounded-xl px-3.5 py-2 text-xs tabular-nums font-bold transition-colors cursor-pointer ${
                        selected
                          ? 'text-[var(--dn-data-fg)]'
                          : 'ld-clock-selector text-[var(--dn-text-strong)]'
                      }`}
                    >
                      {selected && (
                        <motion.span
                          layoutId="clock-modal-quick-preset-pill"
                          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                          className="ld-clock-selector-pill absolute inset-0 rounded-xl dn-glow-cyan"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{p.label}</span>
                    </motion.button>
                  );
                })}
                {customPresets.map((cp) => {
                  const { h, m, s } = splitDurationMs(cp.durationMs);
                  const builtInMatch = TIMER_QUICK_PRESETS.some(
                    (p) => p.h === h && p.m === m && p.s === s
                  );
                  const selected =
                    !builtInMatch &&
                    timerForm.hours === h &&
                    timerForm.minutes === m &&
                    timerForm.seconds === s;
                  return (
                    <motion.button
                      key={cp.id}
                      type="button"
                      whileTap={prefersReduced ? undefined : TACTILE_TAP}
                      transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                      onClick={() =>
                        setTimerForm((prev) => ({
                          ...prev,
                          label: prev.label.trim() ? prev.label : cp.name,
                          hours: h,
                          minutes: m,
                          seconds: s,
                        }))
                      }
                      className={`relative rounded-xl px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                        selected
                          ? 'text-[var(--dn-data-fg)]'
                          : 'ld-clock-selector text-[var(--dn-text-strong)]'
                      }`}
                    >
                      {selected && (
                        <motion.span
                          layoutId="clock-modal-quick-preset-pill"
                          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                          className="ld-clock-selector-pill absolute inset-0 rounded-xl dn-glow-cyan"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">
                        {cp.name} ·{' '}
                        <span className="tabular-nums opacity-85">
                          {formatPresetShortDuration(cp.durationMs)}
                        </span>
                      </span>
                    </motion.button>
                  );
                })}
              </div>
              </LayoutGroup>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[var(--dn-text-strong)]">
                Completion Sound
              </label>
              <div ref={timerSoundPreview.containerRef} className="flex gap-2">
                <GlassSoundSelect
                  ariaLabel="Completion Sound"
                  layoutNamespace="timer"
                  value={normalizeAlarmSoundId(
                    timerForm.sound,
                    Boolean(settings.customSoundDataUrl)
                  )}
                  options={[
                    ...BUILTIN_SOUNDS.map((s) => ({
                      id: s.id,
                      label: `${s.label} — ${s.description}`,
                    })),
                    ...(settings.customSoundDataUrl
                      ? [
                          {
                            id: 'custom' as AlarmSoundId,
                            label: `Custom (${settings.customSoundName || 'audio'})`,
                          },
                        ]
                      : []),
                  ]}
                  onChange={(nextSoundId) => {
                    setTimerForm((p) => ({ ...p, sound: nextSoundId }));
                    timerSoundPreview.previewSelectedSound(nextSoundId);
                  }}
                />
                <motion.button
                  type="button"
                  whileTap={prefersReduced ? undefined : { scale: 0.94 }}
                  transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
                  onClick={timerSoundPreview.togglePreview}
                  aria-pressed={timerSoundPreview.isPlaying}
                  aria-label={timerSoundPreview.isPlaying ? 'Stop timer sound preview' : 'Preview timer sound'}
                  title={timerSoundPreview.isPlaying ? 'Stop preview' : 'Preview sound'}
                  className={`flex w-10 items-center justify-center rounded-xl border transition-colors cursor-pointer shrink-0 ${
                    timerSoundPreview.isPlaying
                      ? 'ld-clock-selector-pill text-[var(--dn-data-fg)]'
                      : 'ld-clock-selector text-[var(--dn-data-text)] hover:opacity-95'
                  }`}
                >
                  {timerSoundPreview.isPlaying ? (
                    <Square className="h-3.5 w-3.5 fill-current" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                </motion.button>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--dn-data-text)] hover:underline cursor-pointer pt-0.5">
                <Upload className="h-3.5 w-3.5" />
                <span>
                  {settings.customSoundName ? 'Replace custom audio' : 'Upload custom sound'}
                </span>
                <input
                  type="file"
                  accept="audio/*"
                  onChange={handleUploadCustomSound}
                  className="sr-only"
                />
              </label>
              {soundUploadError && (
                <p className="text-xs text-[var(--dn-accent-text)]">{soundUploadError}</p>
              )}
            </div>
          </>
        }
        footer={
          <>
            <motion.button
              type="button"
              whileTap={prefersReduced ? undefined : { scale: 0.96 }}
              transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
              onClick={() => setShowTimerModal(false)}
              className="ld-clock-selector rounded-xl px-4 py-2 text-xs font-semibold text-[var(--dn-text-strong)] transition-colors cursor-pointer"
            >
              Cancel
            </motion.button>
            <motion.button
              type="submit"
              whileTap={
                prefersReduced ||
                (timerForm.hours === 0 && timerForm.minutes === 0 && timerForm.seconds === 0)
                  ? undefined
                  : { scale: 0.96 }
              }
              transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
              disabled={timerForm.hours === 0 && timerForm.minutes === 0 && timerForm.seconds === 0}
              className="ld-clock-accent-pill inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-semibold text-[var(--dn-accent-fg)] transition-opacity hover:opacity-95 cursor-pointer disabled:opacity-40"
            >
              <Check className="h-4 w-4" />
              Save Timer
            </motion.button>
          </>
        }
      />



      {/* CUSTOM QUICK PRESET MODAL */}
      <ClockModalShell
        open={showPresetModal}
        title={editingPreset ? 'Edit Custom Preset' : 'New Custom Preset'}
        subtitle="Create a reusable preset with name and duration alongside built-in quick presets."
        onClose={() => setShowPresetModal(false)}
        onSubmit={handleSavePresetForm}
        leftPane={
          <>
            <div className="tabular-nums text-xs font-semibold tracking-wider text-[var(--dn-data-text)] dark:text-[var(--accent-secondary)] bg-[var(--dn-data-soft)] border border-[var(--dn-data-border)] rounded-full px-3 py-1">
              {String(presetForm.hours).padStart(2, '0')}:{String(presetForm.minutes).padStart(2, '0')}:
              {String(presetForm.seconds).padStart(2, '0')}
            </div>

            <div className="flex items-center justify-center gap-1 py-1">
              <TimeDrumPicker
                value={presetForm.hours}
                min={0}
                max={99}
                label="Hours"
                caption="HR"
                size="md"
                onChange={(val) => setPresetForm((p) => ({ ...p, hours: val }))}
              />
              <span className="text-3xl font-bold text-[var(--dn-dim)] dark:text-[var(--accent-secondary)] dark:opacity-70 pb-5">:</span>
              <TimeDrumPicker
                value={presetForm.minutes}
                min={0}
                max={59}
                label="Minutes"
                caption="MIN"
                size="md"
                onChange={(val) => setPresetForm((p) => ({ ...p, minutes: val }))}
              />
              <span className="text-3xl font-bold text-[var(--dn-dim)] dark:text-[var(--accent-secondary)] dark:opacity-70 pb-5">:</span>
              <TimeDrumPicker
                value={presetForm.seconds}
                min={0}
                max={59}
                label="Seconds"
                caption="SEC"
                size="md"
                onChange={(val) => setPresetForm((p) => ({ ...p, seconds: val }))}
              />
            </div>

            <p className="text-[11px] text-[var(--dn-subtle)] text-center">
              Scroll, click digits to type, or use arrow keys
            </p>
          </>
        }
        rightPane={
          <>
            <div>
              <label className="block text-xs font-semibold text-[var(--dn-text-strong)] mb-1.5">
                Preset Name
              </label>
              <input
                type="text"
                value={presetForm.name}
                onChange={(e) => setPresetForm((p) => ({ ...p, name: e.target.value }))}
                maxLength={40}
                placeholder="Pomodoro 50m, Tea steep, Sprint..."
                className="ld-clock-glass-input w-full rounded-xl border px-3 py-2 text-sm text-[var(--dn-text)] placeholder:text-[var(--dn-dim)] transition-[border-color,box-shadow,background-color] duration-150 focus:outline-none"
                autoFocus
              />
              {(!presetForm.name.trim() ||
                (presetForm.hours === 0 && presetForm.minutes === 0 && presetForm.seconds === 0)) && (
                <p className="mt-1.5 text-[11px] text-[var(--dn-subtle)]">
                  Enter a preset name and set a duration of at least 1 second.
                </p>
              )}
            </div>
          </>
        }
        footer={
          <>
            <motion.button
              type="button"
              whileTap={prefersReduced ? undefined : { scale: 0.96 }}
              transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
              onClick={() => setShowPresetModal(false)}
              className="ld-clock-selector rounded-xl px-4 py-2 text-xs font-semibold text-[var(--dn-text-strong)] transition-colors cursor-pointer"
            >
              Cancel
            </motion.button>
            <motion.button
              type="submit"
              whileTap={
                prefersReduced ||
                !presetForm.name.trim() ||
                (presetForm.hours === 0 && presetForm.minutes === 0 && presetForm.seconds === 0)
                  ? undefined
                  : { scale: 0.96 }
              }
              transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
              disabled={
                !presetForm.name.trim() ||
                (presetForm.hours === 0 && presetForm.minutes === 0 && presetForm.seconds === 0)
              }
              className="ld-clock-accent-pill inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-semibold text-[var(--dn-accent-fg)] transition-opacity hover:opacity-95 cursor-pointer disabled:opacity-40"
            >
              <Check className="h-4 w-4" />
              {editingPreset ? 'Save Changes' : 'Save Preset'}
            </motion.button>
          </>
        }
      />

      <ConfirmDialog
        open={!!confirmDelete}
        title={`Delete ${confirmDelete?.kind}?`}
        description={`"${confirmDelete?.label}" will be removed from local storage.`}
        confirmLabel="Delete"
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (!confirmDelete) return;
          if (confirmDelete.kind === 'alarm') onDeleteAlarm(confirmDelete.id);
          if (confirmDelete.kind === 'timer') {
            if (timerPreStartState.active && timerPreStartState.targetId === confirmDelete.id) {
              onCancelTimerPreStart();
            }
            onDeleteTimer(confirmDelete.id);
          }
          if (confirmDelete.kind === 'preset') {
            onUpdateSettings({
              customTimerPresets: customPresets.filter((p) => p.id !== confirmDelete.id),
            });
          }
          setConfirmDelete(null);
        }}
      />
    </div>
    </>
  );
});
