import React, { useEffect, useMemo, useState } from 'react';
import {
  AlarmClock,
  ArrowRight,
  Bell,
  Calendar,
  Check,
  FileText,
  Flag,
  LayoutGrid,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SquareDot,
  Timer,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { SPRING_CONTROL, SPRING_LAYOUT, VIEW_TRANSITION } from '../../lib/motion';
import {
  AlarmItem,
  AppRoute,
  AppSettings,
  CalendarEvent,
  ClockTab,
  DEFAULT_DASHBOARD_WIDGETS,
  DashboardWidgetId,
  NoteItem,
  StudyChapter,
  StudySession,
  StudySubject,
  TimerItem,
} from '../../types';
import { formatCompactStudyTime, getOverallStudySummary } from '../../lib/study';
import { toDateKey } from '../../lib/habits';
import {
  addDays,
  combineDateAndTime,
  endOfDay,
  expandEventsForRange,
  formatDate,
  formatDuration,
  formatTime,
  formatWeekdayAndDate,
  getRelativeDayLabel,
  getTimeParts,
  getTimezoneOffsetLabel,
  startOfDay,
} from '../../lib/datetime';
import { isValidDateString, isValidTimeString } from '../../lib/inputValidation';
import { PreStartState } from '../../hooks/usePreStartCountdown';
import { useWidgetLayout } from '../../hooks/useWidgetLayout';
import {
  EditableWidgetCard,
  WidgetLayoutToolbar,
} from '../common/WidgetLayoutControls';

interface DashboardModuleProps {
  now: Date;
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  notes: NoteItem[];
  events: CalendarEvent[];
  alarms: AlarmItem[];
  timers: TimerItem[];
  studySubjects: StudySubject[];
  studyChapters: StudyChapter[];
  studySessions: StudySession[];
  onNavigate: (route: AppRoute) => void;
  onNavigateClock: (tab: ClockTab) => void;
  onOpenNote: (noteId: string) => void;
  onOpenEvent: (event: CalendarEvent) => void;
  onQuickCreateEvent: () => void;
  onQuickCreateTimer: () => void;
  onQuickCreateAlarm: () => void;
  onQuickCreateNote: () => void;
  onStartTimer: (id: string, usePreStart: boolean, preStartSeconds: number) => void;
  onPauseTimer: (id: string) => void;
  onResetTimer: (id: string) => void;
  timerPreStartState: PreStartState;
  onCancelTimerPreStart: () => void;
}

interface DashboardLiveClockProps {
  settings: AppSettings;
}

const DashboardLiveClock: React.FC<DashboardLiveClockProps> = ({ settings }) => {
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

  const timeParts = getTimeParts(tickNow, settings.timeFormat, settings.timezone);
  const fullDate = formatWeekdayAndDate(tickNow, settings.dateFormat, settings.timezone);
  const tzOffset = getTimezoneOffsetLabel(tickNow, settings.timezone);

  const hourFormatter = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        hour12: false,
        timeZone: settings.timezone,
      });
    } catch {
      return new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false });
    }
  }, [settings.timezone]);
  const h = Number(hourFormatter.format(tickNow));
  const greeting = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--ed-muted)] dark:text-[var(--accent-primary)] dark:opacity-85 truncate">
        {greeting} · {settings.timezone} · {tzOffset}
      </p>
      <div className="mt-2.5 sm:mt-3 flex flex-wrap items-baseline gap-1.5 sm:gap-2.5 tabular-nums text-[var(--ed-ink)] dark:text-[var(--accent-primary)]">
        <span className="text-[clamp(2.35rem,8vw,5.25rem)] font-bold leading-none tracking-[-0.045em]">
          {timeParts.main}
        </span>
        <span className="inline-block w-[2.5ch] text-left text-[clamp(1.15rem,3vw,2.2rem)] font-medium leading-none tracking-[-0.03em] text-[var(--ed-muted)] dark:text-[var(--accent-primary)] dark:opacity-80">
          :{timeParts.seconds}
        </span>
        {timeParts.period && (
          <span className="ml-0.5 inline-flex min-w-[3.1em] items-center justify-center rounded-md border border-[var(--ed-hairline)] bg-[var(--ed-surface-alt)] px-2 py-0.5 text-[11px] sm:text-xs font-semibold tracking-wider text-[var(--ed-ink)] dark:text-[var(--accent-primary)]">
            {timeParts.period}
          </span>
        )}
      </div>
      <p className="mt-2.5 sm:mt-3 text-xs sm:text-sm font-medium text-[var(--ed-muted)] dark:text-[var(--accent-primary)] dark:opacity-85">{fullDate}</p>
    </div>
  );
};

const DashboardTimerDigits: React.FC<{ timer: TimerItem; size?: 'lg' | 'sm' }> = ({
  timer,
  size = 'lg',
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const isRunning = timer.status === 'running' && timer.startedAt !== null;

  useEffect(() => {
    if (!isRunning) return;
    let id: number | null = null;
    const start = () => {
      if (id !== null || document.visibilityState === 'hidden') return;
      setNowMs(Date.now());
      id = window.setInterval(() => setNowMs(Date.now()), 500);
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
  }, [isRunning, timer.startedAt, timer.remainingMs]);

  const liveRem =
    isRunning && timer.startedAt !== null
      ? Math.max(0, timer.remainingMs - (nowMs - timer.startedAt))
      : timer.remainingMs;

  return (
    <div
      className={
        size === 'sm'
          ? 'tabular-nums text-xl font-bold tracking-[-0.02em] text-[var(--ed-ink)] dark:text-[var(--accent-primary)]'
          : 'mt-1 tabular-nums text-5xl font-bold tracking-[-0.03em] text-[var(--ed-ink)] dark:text-[var(--accent-primary)]'
      }
    >
      {formatDuration(liveRem)}
    </div>
  );
};

export const DashboardModule: React.FC<DashboardModuleProps> = React.memo(({
  now,
  settings,
  onUpdateSettings,
  notes,
  events,
  alarms,
  timers,
  studySubjects,
  studyChapters,
  studySessions,
  onNavigate,
  onNavigateClock,
  onOpenNote,
  onOpenEvent,
  onQuickCreateEvent,
  onQuickCreateTimer,
  onQuickCreateAlarm,
  onQuickCreateNote,
  onStartTimer,
  onPauseTimer,
  onResetTimer,
  timerPreStartState,
  onCancelTimerPreStart,
}) => {

  const widgetLayout = useWidgetLayout({
    widgets: settings.dashboardWidgets,
    defaultWidgets: DEFAULT_DASHBOARD_WIDGETS,
    onChangeWidgets: (next) => onUpdateSettings({ dashboardWidgets: next }),
  });
  const {
    enabledWidgets,
    hiddenWidgets,
    isEditing,
    setIsEditing,
    showAddWidgets,
    setShowAddWidgets,
    layoutSavedToast,
    dragSource,
    dragOverTarget,
    setDragOverTarget,
    dragSourceRef,
    addWidgetsWrapRef,
    hideWidget,
    showWidget,
    moveWidgetByOffset,
    restoreDefaultLayout,
    handleEnterEdit,
    handleSaveAndExitEdit,
    clearDragState,
    beginDrag,
    handleDropOnTarget,
  } = widgetLayout;

  const todayKey = toDateKey(now);

  const todayEvents = useMemo(() => {
    const [y, m, d] = todayKey.split('-').map(Number);
    const dayRef = new Date(y, m - 1, d);
    return expandEventsForRange(events, startOfDay(dayRef), endOfDay(dayRef));
  }, [events, todayKey]);

  const weekOccurrencesRaw = useMemo(() => {
    const [y, m, d] = todayKey.split('-').map(Number);
    const dayRef = new Date(y, m - 1, d);
    return expandEventsForRange(events, startOfDay(dayRef), endOfDay(addDays(dayRef, 7)));
  }, [events, todayKey]);

  const weekAgenda = useMemo(
    () => weekOccurrencesRaw.filter((occ) => occ.end >= now),
    [weekOccurrencesRaw, now]
  );

  const upcomingReminders = useMemo(() => {
    const presetReminders = weekAgenda
      .filter((occ) => occ.event.reminderMinutes !== null && occ.event.reminderMinutes !== undefined)
      .slice(0, 5)
      .map((occ) => {
        const remindAt = new Date(
          occ.start.getTime() - (occ.event.reminderMinutes || 0) * 60000
        );
        return {
          id: occ.occurrenceKey,
          kind: 'event' as const,
          title: occ.event.title,
          when: `${getRelativeDayLabel(remindAt, now)} · ${formatTime(remindAt, settings.timeFormat)}`,
          event: occ.event,
        };
      });

    const sevenDaysLater = endOfDay(addDays(now, 7));
    const customReminders = events
      .filter((ev) => ev.reminderDate && ev.reminderTime && isValidDateString(ev.reminderDate) && isValidTimeString(ev.reminderTime))
      .map((ev) => {
        const remindAt = combineDateAndTime(ev.reminderDate!, ev.reminderTime!);
        return { ev, remindAt };
      })
      .filter(({ remindAt }) => remindAt >= now && remindAt <= sevenDaysLater)
      .slice(0, 5)
      .map(({ ev, remindAt }) => ({
        id: `${ev.id}_custom_${ev.reminderDate}`,
        kind: 'event' as const,
        title: ev.title,
        when: `${getRelativeDayLabel(remindAt, now)} · ${formatTime(remindAt, settings.timeFormat)}`,
        event: ev,
      }));

    const enabledAlarms = alarms
      .filter((a) => a.enabled)
      .slice(0, 4)
      .map((a) => {
        const [h, m] = a.time.split(':').map(Number);
        const dt = new Date();
        dt.setHours(h || 0, m || 0, 0, 0);
        return {
          id: a.id,
          kind: 'alarm' as const,
          title: a.label,
          when: `${formatTime(dt, settings.timeFormat)} · ${a.days.length === 0 ? 'Once' : 'Repeating'}`,
        };
      });

    return [...enabledAlarms, ...customReminders, ...presetReminders];
  }, [weekAgenda, events, alarms, now, settings.timeFormat]);

  const prefersReduced = useReducedMotion();

  const [dashTimerMode, setDashTimerMode] = useState<'selected' | 'all'>(() => {
    try {
      const saved = localStorage.getItem('lifedesk_dash_timer_view_mode');
      return saved === 'all' ? 'all' : 'selected';
    } catch {
      return 'selected';
    }
  });

  const [dashSelectedTimerId, setDashSelectedTimerId] = useState<string>(() => {
    try {
      return localStorage.getItem('lifedesk_dash_selected_timer_id') || '';
    } catch {
      return '';
    }
  });

  const handleChangeDashTimerMode = (mode: 'selected' | 'all') => {
    setDashTimerMode(mode);
    try {
      localStorage.setItem('lifedesk_dash_timer_view_mode', mode);
    } catch {
      // ignore storage errors
    }
  };

  const handleSelectDashTimer = (timerId: string) => {
    setDashSelectedTimerId(timerId);
    try {
      localStorage.setItem('lifedesk_dash_selected_timer_id', timerId);
    } catch {
      // ignore storage errors
    }
  };

  const selectedTimer = useMemo(() => {
    if (timers.length === 0) return null;
    const explicit = dashSelectedTimerId
      ? timers.find((t) => t.id === dashSelectedTimerId)
      : undefined;
    if (explicit) return explicit;
    return (
      timers.find((t) => t.status === 'running') ||
      timers.find((t) => t.status === 'paused') ||
      timers[0]
    );
  }, [timers, dashSelectedTimerId]);

  const recentNotes = useMemo(
    () =>
      [...notes]
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        .slice(0, 5),
    [notes]
  );

  const studySummary = useMemo(
    () =>
      getOverallStudySummary(
        studySubjects,
        studyChapters,
        studySessions,
        todayKey
      ),
    [studySubjects, studyChapters, studySessions, todayKey]
  );

  const renderWidget = (id: DashboardWidgetId) => {
    switch (id) {
      case 'clock':
        return (
          <section
            key={id}
            className="editorial-card md:col-span-2 p-4 sm:p-8"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <DashboardLiveClock settings={settings} />

              <div className="flex flex-col items-end gap-3">
                {/* 12h / 24h Segmented Toggle */}
                <div
                  role="radiogroup"
                  aria-label="Clock time format"
                  className="relative inline-flex rounded-lg border border-[var(--ed-hairline)] bg-[var(--ed-surface-alt)] p-0.5"
                >
                  {(['12h', '24h'] as const).map((fmt) => {
                    const active = settings.timeFormat === fmt;
                    return (
                      <button
                        key={fmt}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onUpdateSettings({ timeFormat: fmt })}
                        className={`relative z-10 rounded-md px-3 py-1 text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer ${
                          active
                            ? 'text-[var(--ed-active-fg)] dark:text-[var(--accent-primary-fg)]'
                            : 'text-[var(--ed-muted)] hover:text-[var(--ed-ink)]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId={prefersReduced ? undefined : 'dash-clock-fmt-pill'}
                            transition={prefersReduced ? { duration: 0 } : SPRING_CONTROL}
                            className="absolute inset-0 -z-10 rounded-md bg-[var(--ed-active-bg)] dark:bg-[var(--accent-primary)]"
                            aria-hidden="true"
                          />
                        )}
                        {fmt}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => onNavigateClock('clock')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ed-muted)] hover:text-[var(--ed-ink)] dark:text-[var(--accent-primary)] dark:hover:opacity-80 transition-colors cursor-pointer"
                >
                  Open Clock
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </section>
        );

      case 'quickActions':
        return (
          <section key={id} className="editorial-card md:col-span-2 p-3 sm:p-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {[
                { label: 'New Note', icon: <FileText className="h-4 w-4" />, onClick: onQuickCreateNote },
                { label: 'New Event', icon: <Calendar className="h-4 w-4" />, onClick: onQuickCreateEvent },
                { label: 'New Timer', icon: <Timer className="h-4 w-4" />, onClick: onQuickCreateTimer },
                { label: 'New Alarm', icon: <AlarmClock className="h-4 w-4" />, onClick: onQuickCreateAlarm },
                {
                  label: 'Stopwatch',
                  icon: <Flag className="h-4 w-4" />,
                  onClick: () => onNavigateClock('stopwatch'),
                },
              ].map((action) => (
                <button
                  key={action.label}
                  type="button"
                  onClick={action.onClick}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[var(--ed-hairline)] bg-[var(--ed-surface-alt)] px-3 py-2.5 text-xs font-semibold text-[var(--ed-ink)] hover:border-[var(--ed-ink)]/40 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span className="text-[var(--ed-muted)]">{action.icon}</span>
                  {action.label}
                </button>
              ))}
            </div>
          </section>
        );

      case 'todaySchedule':
        return (
          <section key={id} className="editorial-card p-5 flex flex-col">
            <div className="flex items-center justify-between border-b border-[var(--ed-hairline)] pb-3">
              <div className="flex items-baseline gap-2">
                <h2 className="text-sm font-semibold tracking-tight text-[var(--ed-ink)]">
                  Today&apos;s Schedule
                </h2>
                <span className="tabular-nums text-xs font-medium text-[var(--ed-muted)]">
                  {todayEvents.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="text-xs font-medium text-[var(--ed-muted)] hover:text-[var(--ed-ink)] transition-colors cursor-pointer"
              >
                Calendar →
              </button>
            </div>
            {todayEvents.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
                <p className="text-xs text-[var(--ed-muted)]">
                  No events scheduled for today.
                </p>
                <button
                  type="button"
                  onClick={onQuickCreateEvent}
                  className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-[var(--ed-ink)] hover:underline cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add event
                </button>
              </div>
            ) : (
              <div className="mt-2 divide-y divide-[var(--ed-hairline)]">
                {todayEvents.map((occ) => (
                  <button
                    key={occ.occurrenceKey}
                    type="button"
                    onClick={() => onOpenEvent(occ.event)}
                    className="flex w-full items-start justify-between gap-3 py-2.5 text-left hover:opacity-75 transition-opacity cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className="mt-1.5 h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: occ.event.color }}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[var(--ed-ink)]">
                          {occ.event.title}
                        </div>
                        {occ.event.location && (
                          <div className="truncate text-xs text-[var(--ed-muted)]">
                            {occ.event.location}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="tabular-nums text-xs font-medium text-[var(--ed-muted)] shrink-0">
                      {occ.event.allDay
                        ? 'All day'
                        : formatTime(occ.start, settings.timeFormat)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        );

      case 'activeTimer': {
        const isSelectedPreparing =
          !!selectedTimer &&
          timerPreStartState.active &&
          (!timerPreStartState.targetId || timerPreStartState.targetId === selectedTimer.id);

        return (
          <section key={id} className="editorial-card p-5 flex flex-col overflow-hidden">
            <div>
              <div className="flex items-center justify-between border-b border-[var(--ed-hairline)] pb-3 gap-2">
                <div className="flex items-baseline gap-2 min-w-0">
                  <h2 className="text-sm font-semibold tracking-tight text-[var(--ed-ink)] truncate">
                    Countdown Timer
                  </h2>
                  {timers.length > 0 && (
                    <span className="tabular-nums text-xs font-medium text-[var(--ed-muted)]">
                      {timers.length}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateClock('timers')}
                  className="text-xs font-medium text-[var(--ed-muted)] hover:text-[var(--ed-ink)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  All Timers →
                </button>
              </div>

              {timers.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 min-h-[28px]">
                  <div
                    role="radiogroup"
                    aria-label="Countdown widget display mode"
                    className="relative inline-flex rounded-lg border border-[var(--ed-hairline)] bg-[var(--ed-surface-alt)] p-0.5"
                  >
                    {(
                      [
                        { id: 'selected', label: 'Selected', icon: SquareDot },
                        { id: 'all', label: 'All Timers', icon: LayoutGrid },
                      ] as const
                    ).map((opt) => {
                      const active = dashTimerMode === opt.id;
                      const Icon = opt.icon;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => handleChangeDashTimerMode(opt.id)}
                          className={`relative inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'text-[var(--ed-active-fg)]'
                              : 'text-[var(--ed-muted)] hover:text-[var(--ed-ink)]'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId={prefersReduced ? undefined : 'dash-timer-mode-pill'}
                              transition={prefersReduced ? { duration: 0 } : SPRING_CONTROL}
                              className="absolute inset-0 rounded-md bg-[var(--ed-active-bg)]"
                              aria-hidden="true"
                            />
                          )}
                          <Icon className="relative z-10 h-3 w-3 shrink-0" />
                          <span className="relative z-10">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <AnimatePresence initial={false}>
                    {dashTimerMode === 'selected' && timers.length > 1 && selectedTimer && (
                      <motion.select
                        key="dash-timer-picker"
                        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
                        transition={prefersReduced ? { duration: 0 } : SPRING_CONTROL}
                        aria-label="Choose displayed timer"
                        value={selectedTimer.id}
                        onChange={(e) => handleSelectDashTimer(e.target.value)}
                        className="h-7 max-w-[165px] rounded-lg border border-[var(--ed-hairline)] bg-[var(--ed-surface-alt)] px-2 text-[11px] font-medium text-[var(--ed-ink)] focus:border-[var(--focus-ring)] focus:outline-none cursor-pointer truncate"
                      >
                        {timers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label} ({t.status})
                          </option>
                        ))}
                      </motion.select>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </div>

            {timers.length === 0 || !selectedTimer ? (
              <div className="py-8 text-center">
                <p className="text-xs text-[var(--ed-muted)]">
                  No timers configured yet.
                </p>
                <button
                  type="button"
                  onClick={onQuickCreateTimer}
                  className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-[var(--ed-ink)] hover:underline cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create timer
                </button>
              </div>
            ) : (
              <motion.div
                layout={prefersReduced ? false : 'size'}
                transition={prefersReduced ? { duration: 0 } : SPRING_LAYOUT}
                className="relative overflow-hidden"
              >
                <AnimatePresence mode="popLayout" initial={false}>
                  {dashTimerMode === 'selected' ? (
                    <motion.div
                      key="dash-mode-selected"
                      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                      transition={prefersReduced ? { duration: 0 } : VIEW_TRANSITION}
                      className="w-full mt-3.5"
                    >
                      <AnimatePresence mode="popLayout" initial={false}>
                        <motion.div
                          key={selectedTimer.id}
                          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                          transition={prefersReduced ? { duration: 0 } : VIEW_TRANSITION}
                          className="w-full"
                        >
                          {isSelectedPreparing ? (
                            <div>
                              <p className="text-xs font-medium text-[var(--accent-amber)]">
                                {timerPreStartState.label || selectedTimer.label} · Preparing to start
                              </p>
                              <div className="mt-1 tabular-nums text-5xl font-bold tracking-tight text-[var(--ed-ink)] dark:text-[var(--accent-primary)]">
                                {timerPreStartState.remainingSeconds}s
                              </div>
                              <div className="mt-4 flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={onCancelTimerPreStart}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ed-active-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--ed-active-fg)] hover:opacity-90 cursor-pointer"
                                >
                                  <X className="h-3.5 w-3.5" />
                                  Cancel Countdown
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div>
                              <p className="text-xs text-[var(--ed-muted)] truncate">
                                {selectedTimer.label} ·{' '}
                                <span className="capitalize">{selectedTimer.status}</span>
                              </p>
                              <DashboardTimerDigits timer={selectedTimer} size="lg" />
                              <div className="mt-4 flex items-center gap-2">
                                {selectedTimer.status === 'running' ? (
                                  <button
                                    type="button"
                                    onClick={() => onPauseTimer(selectedTimer.id)}
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-warning)] px-3.5 py-2 text-xs font-semibold text-[var(--color-warning-fg)] hover:opacity-90 cursor-pointer"
                                  >
                                    <Pause className="h-3.5 w-3.5" />
                                    Pause
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onStartTimer(
                                        selectedTimer.id,
                                        settings.timerPreStartEnabled,
                                        settings.timerPreStartSeconds
                                      )
                                    }
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ed-active-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--ed-active-fg)] hover:opacity-90 cursor-pointer"
                                  >
                                    <Play className="h-3.5 w-3.5" />
                                    {selectedTimer.status === 'paused' ? 'Resume' : 'Start'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onResetTimer(selectedTimer.id)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ed-hairline)] bg-[var(--ed-surface-alt)] px-3 py-2 text-xs font-semibold text-[var(--ed-ink)] hover:opacity-85 cursor-pointer"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  Reset
                                </button>
                              </div>
                            </div>
                          )}
                        </motion.div>
                      </AnimatePresence>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="dash-mode-all"
                      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                      transition={prefersReduced ? { duration: 0 } : VIEW_TRANSITION}
                      className="w-full mt-3 max-h-[250px] overflow-y-auto divide-y divide-[var(--ed-hairline)] pr-0.5"
                    >
                      {timers.map((t) => {
                        const preparing =
                          timerPreStartState.active && timerPreStartState.targetId === t.id;
                        const isRowRunning = t.status === 'running';
                        return (
                          <div
                            key={t.id}
                            className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-1"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {(isRowRunning || preparing) && (
                                  <span
                                    aria-hidden="true"
                                    className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                                      preparing ? 'bg-[var(--accent-amber)]' : 'bg-[var(--accent-primary)]'
                                    }`}
                                  />
                                )}
                                <span className="truncate text-xs font-semibold text-[var(--ed-ink)]">
                                  {t.label}
                                </span>
                              </div>
                              <div className="mt-0.5 flex items-center gap-2">
                                {preparing ? (
                                  <span className="tabular-nums text-lg font-bold text-[var(--accent-amber)]">
                                    {timerPreStartState.remainingSeconds}s · Preparing
                                  </span>
                                ) : (
                                  <>
                                    <DashboardTimerDigits timer={t} size="sm" />
                                    <span className="text-[10px] font-medium capitalize text-[var(--ed-muted)]">
                                      {t.status}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {preparing ? (
                                <button
                                  type="button"
                                  onClick={onCancelTimerPreStart}
                                  className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--ed-hairline)] bg-[var(--ed-surface-alt)] px-2 text-[11px] font-semibold text-[var(--ed-ink)] hover:opacity-85 cursor-pointer"
                                  title="Cancel countdown"
                                >
                                  <X className="h-3 w-3" />
                                  Cancel
                                </button>
                              ) : (
                                <>
                                  {t.status === 'running' ? (
                                    <button
                                      type="button"
                                      onClick={() => onPauseTimer(t.id)}
                                      aria-label={`Pause ${t.label}`}
                                      title="Pause"
                                      className="inline-flex h-7 items-center gap-1 rounded-md bg-[var(--color-warning)] px-2 text-[11px] font-semibold text-[var(--color-warning-fg)] hover:opacity-90 cursor-pointer"
                                    >
                                      <Pause className="h-3 w-3" />
                                      <span className="hidden sm:inline">Pause</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onStartTimer(
                                          t.id,
                                          settings.timerPreStartEnabled,
                                          settings.timerPreStartSeconds
                                        )
                                      }
                                      aria-label={`${t.status === 'paused' ? 'Resume' : 'Start'} ${t.label}`}
                                      title={t.status === 'paused' ? 'Resume' : 'Start'}
                                      className="inline-flex h-7 items-center gap-1 rounded-md bg-[var(--ed-active-bg)] px-2 text-[11px] font-semibold text-[var(--ed-active-fg)] hover:opacity-90 cursor-pointer"
                                    >
                                      <Play className="h-3 w-3" />
                                      <span className="hidden sm:inline">
                                        {t.status === 'paused' ? 'Resume' : 'Start'}
                                      </span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => onResetTimer(t.id)}
                                    aria-label={`Reset ${t.label}`}
                                    title="Reset"
                                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--ed-hairline)] bg-[var(--ed-surface-alt)] text-[var(--ed-ink)] hover:opacity-85 cursor-pointer"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            )}
          </section>
        );
      }

      case 'upcomingReminders':
        return (
          <section key={id} className="editorial-card p-5">
            <div className="flex items-center justify-between border-b border-[var(--ed-hairline)] pb-3">
              <div className="flex items-baseline gap-2">
                <h2 className="text-sm font-semibold tracking-tight text-[var(--ed-ink)]">
                  Upcoming Reminders &amp; Alarms
                </h2>
                <span className="tabular-nums text-xs font-medium text-[var(--ed-muted)]">
                  {upcomingReminders.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigateClock('alarms')}
                className="text-xs font-medium text-[var(--ed-muted)] hover:text-[var(--ed-ink)] transition-colors cursor-pointer"
              >
                Alarms →
              </button>
            </div>
            {upcomingReminders.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--ed-muted)]">
                No active alarms or upcoming reminders.
              </p>
            ) : (
              <div className="mt-2 divide-y divide-[var(--ed-hairline)]">
                {upcomingReminders.map((item) => (
                  <div
                    key={`${item.kind}-${item.id}`}
                    onClick={() =>
                      item.kind === 'event' ? onOpenEvent(item.event) : onNavigateClock('alarms')
                    }
                    className="flex items-center justify-between gap-3 py-2.5 cursor-pointer hover:opacity-75 transition-opacity"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.kind === 'alarm' ? (
                        <AlarmClock className="h-3.5 w-3.5 text-[var(--ed-muted)] shrink-0" />
                      ) : (
                        <Bell className="h-3.5 w-3.5 text-[var(--ed-muted)] shrink-0" />
                      )}
                      <span className="truncate text-sm font-medium text-[var(--ed-ink)]">
                        {item.title}
                      </span>
                    </div>
                    <span className="tabular-nums text-xs text-[var(--ed-muted)] whitespace-nowrap shrink-0">
                      {item.when}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        );

      case 'studySummary':
        return (
          <section key={id} className="editorial-card p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between border-b border-[var(--ed-hairline)] pb-3">
              <div className="flex items-baseline gap-2">
                <h2 className="text-sm font-semibold tracking-tight text-[var(--ed-ink)]">
                  Study Progress
                </h2>
                <span className="tabular-nums text-xs font-medium text-[var(--accent-teal)]">
                  {studySummary.overallPercent}%
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('study')}
                className="text-xs font-medium text-[var(--ed-muted)] hover:text-[var(--ed-ink)] transition-colors cursor-pointer"
              >
                Study Tracker →
              </button>
            </div>
            {studySubjects.length === 0 ? (
              <div className="py-7 text-center">
                <p className="text-xs text-[var(--ed-muted)]">No subjects added yet.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('study')}
                  className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-[var(--ed-ink)] hover:underline cursor-pointer"
                >
                  Open Study Tracker →
                </button>
              </div>
            ) : (
              <div className="mt-3 space-y-3.5">
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-[var(--ed-muted)]">Chapters completed</span>
                    <span className="tabular-nums font-semibold text-[var(--ed-ink)]">
                      {studySummary.completedChapters}/{studySummary.totalChapters}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[var(--ed-surface-alt)] border border-[var(--ed-hairline)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--accent-teal)] transition-[width] duration-300"
                      style={{ width: `${studySummary.overallPercent}%` }}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="editorial-card-alt px-3 py-2">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-[var(--ed-muted)]">
                      Due Today
                    </div>
                    <div className="mt-0.5 tabular-nums text-lg font-bold text-[var(--ed-ink)]">
                      {studySummary.todayChapters}
                    </div>
                  </div>
                  <div className="editorial-card-alt px-3 py-2">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-[var(--accent-amber)]">
                      Overdue
                    </div>
                    <div className="mt-0.5 tabular-nums text-lg font-bold text-[var(--ed-ink)]">
                      {studySummary.overdueChapters}
                    </div>
                  </div>
                  <div className="editorial-card-alt px-3 py-2">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-[var(--ed-muted)]">
                      Today
                    </div>
                    <div className="mt-0.5 tabular-nums text-lg font-bold text-[var(--ed-ink)]">
                      {formatCompactStudyTime(studySummary.todayStudyMs)}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        );

      case 'recentNotes':
        return (
          <section key={id} className="editorial-card p-5">
            <div className="flex items-center justify-between border-b border-[var(--ed-hairline)] pb-3">
              <div className="flex items-baseline gap-2">
                <h2 className="text-sm font-semibold tracking-tight text-[var(--ed-ink)]">
                  Recently Edited Notes
                </h2>
                <span className="tabular-nums text-xs font-medium text-[var(--ed-muted)]">
                  {notes.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('notes')}
                className="text-xs font-medium text-[var(--ed-muted)] hover:text-[var(--ed-ink)] transition-colors cursor-pointer"
              >
                All Notes →
              </button>
            </div>
            {recentNotes.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-xs text-[var(--ed-muted)]">No notes created yet.</p>
                <button
                  type="button"
                  onClick={onQuickCreateNote}
                  className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-[var(--ed-ink)] hover:underline cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create note
                </button>
              </div>
            ) : (
              <div className="mt-2 divide-y divide-[var(--ed-hairline)]">
                {recentNotes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => onOpenNote(n.id)}
                    className="flex w-full items-start justify-between gap-3 py-2.5 text-left hover:opacity-75 transition-opacity cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-[var(--ed-ink)]">
                        {n.title || 'Untitled Note'}
                      </div>
                      <p className="truncate text-xs text-[var(--ed-muted)]">
                        {n.plainText || 'Empty note'}
                      </p>
                    </div>
                    <span className="tabular-nums text-[11px] text-[var(--ed-muted)] whitespace-nowrap shrink-0">
                      {formatDate(new Date(n.updatedAt), settings.dateFormat)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        );

      case 'dailyAgenda':
        return (
          <section key={id} className="editorial-card p-5">
            <div className="flex items-center justify-between border-b border-[var(--ed-hairline)] pb-3">
              <div className="flex items-baseline gap-2">
                <h2 className="text-sm font-semibold tracking-tight text-[var(--ed-ink)]">
                  7-Day Agenda
                </h2>
                <span className="tabular-nums text-xs font-medium text-[var(--ed-muted)]">
                  {weekAgenda.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="text-xs font-medium text-[var(--ed-muted)] hover:text-[var(--ed-ink)] transition-colors cursor-pointer"
              >
                Open Week →
              </button>
            </div>
            {weekAgenda.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--ed-muted)]">
                No upcoming events in the next 7 days.
              </p>
            ) : (
              <div className="mt-2 divide-y divide-[var(--ed-hairline)]">
                {weekAgenda.slice(0, 6).map((occ) => (
                  <button
                    key={occ.occurrenceKey}
                    type="button"
                    onClick={() => onOpenEvent(occ.event)}
                    className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:opacity-75 transition-opacity cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: occ.event.color }}
                      />
                      <span className="truncate text-sm font-medium text-[var(--ed-ink)]">
                        {occ.event.title}
                      </span>
                    </div>
                    <span className="tabular-nums text-xs text-[var(--ed-muted)] whitespace-nowrap shrink-0">
                      {getRelativeDayLabel(occ.start, now)} ·{' '}
                      {occ.event.allDay
                        ? 'All day'
                        : formatTime(occ.start, settings.timeFormat)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        );
    }
  };

  return (
    <div className="editorial-dashboard mx-auto w-full max-w-6xl rounded-2xl border p-4 sm:p-6 space-y-5">
      {/* Sticky Toolbar — stays reachable without scrolling the Dashboard */}
      <div
        className={`ld-floating-bar sticky top-0 z-20 -mx-2 px-2 py-2 rounded-xl transition-colors ${
          isEditing
            ? 'bg-[var(--ed-frame)] border border-dashed border-[var(--accent-primary)]/45 shadow-sm'
            : 'bg-[var(--ed-frame)] border border-transparent'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="font-display text-2xl font-bold tracking-[-0.03em] text-[var(--ed-ink)]">
                Dashboard
              </h1>
              {isEditing && (
                <span className="inline-flex items-center gap-1 rounded-md border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/12 px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-primary)]">
                  Editing layout
                </span>
              )}
              {!isEditing && layoutSavedToast && (
                <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-success-border)] bg-[var(--color-success-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-success-text)]">
                  <Check className="h-3 w-3" />
                  Saved
                </span>
              )}
            </div>
            <p className="mt-0.5 tabular-nums text-xs text-[var(--ed-muted)]">
              {isEditing
                ? 'Drag widgets to rearrange, click × to hide, or drag from Widgets.'
                : `${todayEvents.length} event${todayEvents.length === 1 ? '' : 's'} today · ${notes.length} note${notes.length === 1 ? '' : 's'} · ${alarms.filter((a) => a.enabled).length} active alarm${alarms.filter((a) => a.enabled).length === 1 ? '' : 's'}`}
            </p>
          </div>

          <WidgetLayoutToolbar
            surfaceLabel="your Dashboard"
            customizeLabel="Customize Dashboard"
            hiddenWidgets={hiddenWidgets}
            isEditing={isEditing}
            setIsEditing={setIsEditing}
            showAddWidgets={showAddWidgets}
            setShowAddWidgets={setShowAddWidgets}
            addWidgetsWrapRef={addWidgetsWrapRef}
            dragSource={dragSource}
            beginDrag={beginDrag}
            clearDragState={clearDragState}
            showWidget={showWidget}
            restoreDefaultLayout={restoreDefaultLayout}
            handleEnterEdit={handleEnterEdit}
            handleSaveAndExitEdit={handleSaveAndExitEdit}
          />
        </div>
      </div>

      {/* Dashboard Widget Grid (preserves exact DOM keys across view/edit toggle so scroll never jumps) */}
      {enabledWidgets.length === 0 ? (
        <div
          onDragOver={(e) => {
            if (!dragSourceRef.current) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            if (dragOverTarget !== 'grid-end') setDragOverTarget('grid-end');
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setDragOverTarget(null);
            }
          }}
          onDrop={(e) => handleDropOnTarget(e, 'grid-end')}
          className={`editorial-card p-12 text-center border-dashed transition-colors ${
            dragOverTarget === 'grid-end'
              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/8 ring-2 ring-[var(--accent-primary)]/30'
              : ''
          }`}
        >
          <p className="text-sm font-medium text-[var(--ed-muted)]">
            {dragSource?.from === 'available'
              ? 'Drop widget here to add it to your Dashboard.'
              : 'All dashboard widgets are hidden.'}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                setIsEditing(true);
                setShowAddWidgets(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Widgets
            </button>
            <button
              type="button"
              onClick={restoreDefaultLayout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ed-hairline)] bg-[var(--ed-surface-alt)] px-4 py-2 text-xs font-semibold text-[var(--ed-ink)] hover:opacity-90 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restore Default Layout
            </button>
          </div>
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 md:grid-cols-2 gap-4 ${
            isEditing ? 'pb-4' : ''
          }`}
        >
          {enabledWidgets.map((w, idx) => (
            <EditableWidgetCard
              key={w.id}
              id={w.id}
              label={w.label}
              surfaceLabel="Dashboard"
              index={idx}
              totalCount={enabledWidgets.length}
              isFullWidth={w.id === 'clock' || w.id === 'quickActions'}
              isEditing={isEditing}
              dragSource={dragSource}
              dragOverTarget={dragOverTarget}
              dragSourceRef={dragSourceRef}
              setDragOverTarget={setDragOverTarget}
              beginDrag={beginDrag}
              clearDragState={clearDragState}
              handleDropOnTarget={handleDropOnTarget}
              hideWidget={hideWidget}
              moveWidgetByOffset={moveWidgetByOffset}
            >
              {renderWidget(w.id)}
            </EditableWidgetCard>
          ))}

          {/* Drop zone at the end of the grid when dragging */}
          {isEditing && dragSource !== null && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect =
                  dragSourceRef.current?.from === 'available' ? 'copy' : 'move';
                if (dragOverTarget !== 'grid-end') setDragOverTarget('grid-end');
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  if (dragOverTarget === 'grid-end') setDragOverTarget(null);
                }
              }}
              onDrop={(e) => handleDropOnTarget(e, 'grid-end')}
              className={`md:col-span-2 flex items-center justify-center rounded-2xl border-2 border-dashed py-6 text-xs font-semibold transition-colors ${
                dragOverTarget === 'grid-end'
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]'
                  : 'border-[var(--ed-hairline)] bg-[var(--ed-surface)]/50 text-[var(--ed-muted)]'
              }`}
            >
              Drop here to place widget at the end
            </div>
          )}
        </div>
      )}
    </div>
  );
});
