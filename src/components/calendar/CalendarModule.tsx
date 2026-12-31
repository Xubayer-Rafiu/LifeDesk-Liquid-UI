import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { BACKDROP_TRANSITION, SPRING_SHEET, SPRING_SNAPPY, EASE_APPLE } from '../../lib/motion';
import {
  Cake,
  CalendarCheck,
  CalendarSearch,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  Flag,
  Pencil,
  Plus,
  Repeat,
  Upload,
  X,
} from 'lucide-react';
import {
  AppSettings,
  CalendarEvent,
  CalendarViewMode,
  EventOccurrence,
} from '../../types';
import {
  addDays,
  endOfDay,
  enumerateDateRange,
  expandEventsForRange,
  exportEventsToICS,
  formatDate,
  formatTime,
  getRelativeDayLabel,
  isSameDay,
  previewICSImport,
  startOfDay,
  startOfWeek,
  toLocalDateInputValue,
} from '../../lib/datetime';
import {
  VERIFIED_NATIONAL_DATASETS,
  clearStoredNationalDataset,
  getActiveVerifiedNationalDatasets,
  getNationalOccurrencesForRange,
  loadStoredNationalDataset,
  parseVerifiedNationalDatasetFile,
  saveStoredNationalDataset,
} from '../../lib/nationalEvents';
import { generateId } from '../../lib/db';
import { downloadTextFile } from '../../lib/export';
import { EventModal } from './EventModal';
import { BulkEditEventsModal } from './BulkEditEventsModal';
import { EventBulkEditPatch, applyBulkEditToEvents } from '../../lib/calendarBulkEdit';
import { buildWeekRowLayout } from '../../lib/calendarLayout';
import { MotionModal } from '../common/MotionModal';
import { AnimatedSwitch } from '../common/AnimatedSwitch';

const MAX_MONTH_LANES = 3;

interface CalendarModuleProps {
  now: Date;
  events: CalendarEvent[];
  settings: AppSettings;
  onUpdateSettings?: (partial: Partial<AppSettings>) => void;
  onSaveEvent: (event: CalendarEvent) => void;
  onDeleteEvent: (id: string) => void;
  onImportEvents: (events: CalendarEvent[]) => void;
  pendingOpenEvent: boolean;
  onConsumeOpenEvent: () => void;
  externalEditEvent: CalendarEvent | null;
  onClearExternalEdit: () => void;
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const HOUR_HEIGHT = 56; // px per hour

export const CalendarModule: React.FC<CalendarModuleProps> = React.memo(({
  now,
  events,
  settings,
  onUpdateSettings,
  onSaveEvent,
  onDeleteEvent,
  onImportEvents,
  pendingOpenEvent,
  onConsumeOpenEvent,
  externalEditEvent,
  onClearExternalEdit,
}) => {
  const prefersReduced = useReducedMotion();
  const [viewMode, setViewMode] = useState<CalendarViewMode>(settings.calendarDefaultView || 'month');
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [defaultModalDate, setDefaultModalDate] = useState<Date | undefined>(undefined);
  const [defaultModalDates, setDefaultModalDates] = useState<string[] | undefined>(undefined);
  const [selectedDateKeys, setSelectedDateKeys] = useState<string[]>([]);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [eventSelectMode, setEventSelectMode] = useState(false);
  const [selectedEventIds, setSelectedEventIds] = useState<string[]>([]);
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [dragEventId, setDragEventId] = useState<string | null>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);
  const [showIntegrationsModal, setShowIntegrationsModal] = useState(false);
  const [nationalInfoEvent, setNationalInfoEvent] = useState<CalendarEvent | null>(null);
  const [storedNationalDataset, setStoredNationalDataset] = useState(() =>
    loadStoredNationalDataset()
  );
  const [agendaDrawerOpen, setAgendaDrawerOpen] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [navDirection, setNavDirection] = useState<-1 | 0 | 1>(0);
  const [goToDateOpen, setGoToDateOpen] = useState(false);
  const [goToDateDraft, setGoToDateDraft] = useState(() => toLocalDateInputValue(new Date()));
  const [focusedDateKey, setFocusedDateKey] = useState<string | null>(null);
  const scrollGridRef = useRef<HTMLDivElement>(null);
  const monthGridRef = useRef<HTMLDivElement>(null);
  const goToDateRef = useRef<HTMLDivElement>(null);
  const focusTimerRef = useRef<number | null>(null);
  const wheelNavRef = useRef<{ lastStepAt: number; lastEventAt: number; accum: number; lastDir: number }>({
    lastStepAt: 0,
    lastEventAt: 0,
    accum: 0,
    lastDir: 0,
  });
  const icsInputRef = useRef<HTMLInputElement>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  const showImportFeedback = useCallback((msg: string, durationMs = 4000) => {
    setImportFeedback(msg);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setImportFeedback((prev) => (prev === msg ? null : prev));
      feedbackTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!goToDateOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (goToDateRef.current && !goToDateRef.current.contains(e.target as Node)) {
        setGoToDateOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setGoToDateOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [goToDateOpen]);

  // Month-view drag-selection refs
  const isPointerSelectingRef = useRef(false);
  const dragStartKeyRef = useRef<string | null>(null);
  const dragMovedRef = useRef(false);
  const dragBaseKeysRef = useRef<string[]>([]);
  const suppressNextCellClickRef = useRef(false);

  const handleCloseModal = useCallback(() => {
    setModalOpen(false);
  }, []);

  // Scroll to ~6:30am so 7am starts cleanly visible below the sticky day header
  useEffect(() => {
    if ((viewMode === 'week' || viewMode === 'day') && scrollGridRef.current) {
      scrollGridRef.current.scrollTop = Math.max(0, 6 * HOUR_HEIGHT);
    }
  }, [viewMode]);

  // Global pointer-move / pointer-up handlers for Month View drag date-range selection
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!isPointerSelectingRef.current || !dragStartKeyRef.current) return;
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-cal-date]');
      const hoverKey = el?.dataset.calDate;
      if (!hoverKey) return;
      if (hoverKey !== dragStartKeyRef.current) {
        dragMovedRef.current = true;
      }
      if (dragMovedRef.current) {
        window.getSelection()?.removeAllRanges();
        const rangeKeys = enumerateDateRange(dragStartKeyRef.current, hoverKey);
        const merged = Array.from(new Set([...dragBaseKeysRef.current, ...rangeKeys])).sort();
        setSelectedDateKeys(merged);
      }
    };

    const handlePointerUp = () => {
      if (!isPointerSelectingRef.current) return;
      if (dragMovedRef.current) {
        suppressNextCellClickRef.current = true;
        window.getSelection()?.removeAllRanges();
      }
      isPointerSelectingRef.current = false;
      dragStartKeyRef.current = null;
      dragMovedRef.current = false;
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  // Quick-add trigger
  useEffect(() => {
    if (pendingOpenEvent) {
      onConsumeOpenEvent();
      openCreateModal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingOpenEvent]);

  // External edit request (from Global Search or Dashboard)
  useEffect(() => {
    if (externalEditEvent) {
      setEditingEvent(externalEditEvent);
      setDefaultModalDate(undefined);
      setDefaultModalDates(undefined);
      setModalOpen(true);
      onClearExternalEdit();
    }
  }, [externalEditEvent, onClearExternalEdit]);

  const openCreateModal = (date?: Date, datesOverride?: string[]) => {
    setEditingEvent(null);
    const activeDates =
      datesOverride && datesOverride.length > 0
        ? datesOverride
        : !date && selectedDateKeys.length > 0
        ? selectedDateKeys
        : undefined;
    if (activeDates && activeDates.length > 0) {
      const [y, m, d] = activeDates[0].split('-').map(Number);
      setDefaultModalDate(new Date(y, m - 1, d, 9, 0));
      setDefaultModalDates(activeDates);
    } else {
      setDefaultModalDate(date);
      setDefaultModalDates(undefined);
    }
    setModalOpen(true);
  };

  const openEditModal = (event: CalendarEvent) => {
    if (event.isNationalEvent) {
      setNationalInfoEvent(event);
      return;
    }
    setEditingEvent(event);
    setDefaultModalDate(undefined);
    setDefaultModalDates(undefined);
    setModalOpen(true);
  };

  // Range calculation
  const { rangeStart, rangeEnd, weekDays, monthGridDays } = useMemo(() => {
    if (viewMode === 'day') {
      const rs = startOfDay(cursorDate);
      const re = endOfDay(cursorDate);
      return { rangeStart: rs, rangeEnd: re, weekDays: [rs], monthGridDays: [] as Date[] };
    }
    if (viewMode === 'week') {
      const ws = startOfWeek(cursorDate, settings.firstDayOfWeek);
      const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
      return {
        rangeStart: ws,
        rangeEnd: endOfDay(days[6]),
        weekDays: days,
        monthGridDays: [] as Date[],
      };
    }
    const firstOfMonth = new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1);
    const gridStart = startOfWeek(firstOfMonth, settings.firstDayOfWeek);
    const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
    return {
      rangeStart: gridStart,
      rangeEnd: endOfDay(days[41]),
      weekDays: [] as Date[],
      monthGridDays: days,
    };
  }, [viewMode, cursorDate, settings.firstDayOfWeek]);

  const activeNationalDatasets = useMemo(
    () =>
      settings.showNationalEvents
        ? getActiveVerifiedNationalDatasets(storedNationalDataset)
        : [],
    [settings.showNationalEvents, storedNationalDataset]
  );

  const occurrences = useMemo(() => {
    const personal = expandEventsForRange(events, rangeStart, rangeEnd);
    if (!settings.showNationalEvents || activeNationalDatasets.length === 0) {
      return personal;
    }
    const national = getNationalOccurrencesForRange(
      activeNationalDatasets,
      rangeStart,
      rangeEnd,
      settings.timezone
    );
    return [...personal, ...national].sort((a, b) => a.start.getTime() - b.start.getTime());
  }, [events, rangeStart, rangeEnd, settings.showNationalEvents, activeNationalDatasets, settings.timezone]);

  const todayKey = toLocalDateInputValue(now);

  // Keep selectedEventIds valid if events are removed externally
  useEffect(() => {
    setSelectedEventIds((prev) => {
      if (prev.length === 0) return prev;
      const validIds = new Set(events.filter((e) => !e.isNationalEvent).map((e) => e.id));
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [events]);

  const selectedEventIdSet = useMemo(() => new Set(selectedEventIds), [selectedEventIds]);

  const selectedEditableEvents = useMemo(
    () => events.filter((ev) => !ev.isNationalEvent && selectedEventIdSet.has(ev.id)),
    [events, selectedEventIdSet]
  );

  const toggleEventSelection = useCallback((eventId: string) => {
    setMultiSelectMode(false);
    setSelectedDateKeys([]);
    setEventSelectMode(true);
    setSelectedEventIds((prev) =>
      prev.includes(eventId) ? prev.filter((id) => id !== eventId) : [...prev, eventId]
    );
  }, []);

  const clearEventSelection = useCallback(() => {
    setSelectedEventIds([]);
    setEventSelectMode(false);
    setBulkEditOpen(false);
  }, []);

  const handleApplyBulkEdit = useCallback(
    (patch: EventBulkEditPatch) => {
      const updated = applyBulkEditToEvents(events, selectedEventIds, patch);
      if (updated.length === 0) return;
      for (const ev of updated) {
        onSaveEvent(ev);
      }
      clearEventSelection();
      showImportFeedback(
        `Updated ${updated.length} event${updated.length === 1 ? '' : 's'}.`
      );
    },
    [events, selectedEventIds, onSaveEvent, clearEventSelection]
  );

  const handleEventItemClick = useCallback(
    (ev: CalendarEvent, e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      const ctrlToggle = Boolean(e && (e.ctrlKey || e.metaKey));
      if (!ev.isNationalEvent && (eventSelectMode || ctrlToggle)) {
        toggleEventSelection(ev.id);
        return;
      }
      if (ev.isNationalEvent && eventSelectMode) {
        return;
      }
      openEditModal(ev);
    },
    [eventSelectMode, toggleEventSelection]
  );

  // Pre-bucket timed occurrences for Week / Day grids so columns do O(1) lookup
  const weekTimedByKey = useMemo(() => {
    const timedMap = new Map<string, EventOccurrence[]>();
    if (viewMode !== 'month') {
      for (const occ of occurrences) {
        if (!occ.event.allDay) {
          const key = toLocalDateInputValue(occ.start);
          const list = timedMap.get(key);
          if (list) list.push(occ);
          else timedMap.set(key, [occ]);
        }
      }
    }
    return timedMap;
  }, [occurrences, viewMode]);

  const monthWeekRows = useMemo(() => {
    if (viewMode !== 'month' || monthGridDays.length === 0) return [] as Date[][];
    const rows: Date[][] = [];
    for (let i = 0; i < monthGridDays.length; i += 7) {
      rows.push(monthGridDays.slice(i, i + 7));
    }
    return rows;
  }, [viewMode, monthGridDays]);

  const monthWeekLayouts = useMemo(() => {
    if (viewMode !== 'month') return [];
    return monthWeekRows.map((week) => buildWeekRowLayout(week, occurrences, MAX_MONTH_LANES));
  }, [viewMode, monthWeekRows, occurrences]);

  const weekAllDayLayout = useMemo(() => {
    if (viewMode === 'month' || weekDays.length === 0) return null;
    const allDayOccs = occurrences.filter((occ) => occ.event.allDay);
    return buildWeekRowLayout(weekDays, allDayOccs, 12);
  }, [viewMode, weekDays, occurrences]);

  const periodKey = useMemo(() => {
    if (viewMode === 'day') return `d-${toLocalDateInputValue(cursorDate)}`;
    if (viewMode === 'week' && weekDays.length > 0) {
      return `w-${toLocalDateInputValue(weekDays[0])}`;
    }
    return `m-${cursorDate.getFullYear()}-${String(cursorDate.getMonth() + 1).padStart(2, '0')}`;
  }, [viewMode, cursorDate, weekDays]);

  const todayOccurrences = useMemo(() => {
    const [y, m, d] = todayKey.split('-').map(Number);
    const dayRef = new Date(y, m - 1, d);
    const rs = startOfDay(dayRef);
    const re = endOfDay(dayRef);
    const personal = expandEventsForRange(events, rs, re);
    if (!settings.showNationalEvents || activeNationalDatasets.length === 0) {
      return personal;
    }
    const national = getNationalOccurrencesForRange(
      activeNationalDatasets,
      rs,
      re,
      settings.timezone
    );
    return [...personal, ...national].sort((a, b) => a.start.getTime() - b.start.getTime());
  }, [events, todayKey, settings.showNationalEvents, activeNationalDatasets, settings.timezone]);

  const upcomingOccurrencesRaw = useMemo(() => {
    const [y, m, d] = todayKey.split('-').map(Number);
    const dayRef = new Date(y, m - 1, d);
    const start = startOfDay(dayRef);
    const end = endOfDay(addDays(dayRef, 14));
    const personal = expandEventsForRange(events, start, end);
    return settings.showNationalEvents && activeNationalDatasets.length > 0
      ? [
          ...personal,
          ...getNationalOccurrencesForRange(
            activeNationalDatasets,
            start,
            end,
            settings.timezone
          ),
        ].sort((a, b) => a.start.getTime() - b.start.getTime())
      : personal;
  }, [events, todayKey, settings.showNationalEvents, activeNationalDatasets, settings.timezone]);

  const upcomingOccurrences = useMemo(
    () => upcomingOccurrencesRaw.filter((occ) => occ.end >= now),
    [upcomingOccurrencesRaw, now]
  );

  const handleNavigate = useCallback(
    (dir: -1 | 0 | 1) => {
      if (dir === 0) {
        const target = new Date();
        setNavDirection(target >= cursorDate ? 1 : -1);
        setCursorDate(target);
        return;
      }
      setNavDirection(dir);
      if (viewMode === 'day') setCursorDate((d) => addDays(d, dir));
      else if (viewMode === 'week') setCursorDate((d) => addDays(d, dir * 7));
      else {
        setCursorDate((d) => new Date(d.getFullYear(), d.getMonth() + dir, 1));
      }
    },
    [viewMode, cursorDate]
  );

  const handleGoToDateSubmit = useCallback(
    (dateStr: string) => {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
      if (!match) return;
      const y = Number(match[1]);
      const m = Number(match[2]);
      const d = Number(match[3]);
      const target = new Date(y, m - 1, d);
      if (Number.isNaN(target.getTime()) || target.getFullYear() !== y || target.getMonth() !== m - 1 || target.getDate() !== d) {
        return;
      }
      const nextCursor = viewMode === 'month' ? new Date(y, m - 1, 1) : target;
      setNavDirection(nextCursor >= cursorDate ? 1 : -1);
      setCursorDate(nextCursor);
      const targetKey = toLocalDateInputValue(target);
      setSelectedDateKeys([targetKey]);
      setMultiSelectMode(false);
      setFocusedDateKey(targetKey);
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
      }
      focusTimerRef.current = window.setTimeout(() => {
        setFocusedDateKey((prev) => (prev === targetKey ? null : prev));
        focusTimerRef.current = null;
      }, 1800);
      setGoToDateOpen(false);
    },
    [viewMode, cursorDate]
  );

  // Throttled scroll-wheel / trackpad month navigation inside Month view
  useEffect(() => {
    if (viewMode !== 'month') return;
    const container = monthGridRef.current;
    if (!container) return;

    const WHEEL_THRESHOLD_PX = 50;
    const COOLDOWN_MS = 420;
    const IDLE_RESET_MS = 220;

    const isScrollableAncestor = (target: EventTarget | null, deltaY: number): boolean => {
      let el = target instanceof HTMLElement ? target : null;
      while (el && el !== container) {
        const tag = el.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
        const style = window.getComputedStyle(el);
        const overflowY = style.overflowY;
        const canScrollY =
          (overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1;
        if (canScrollY) {
          if (deltaY > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
          if (deltaY < 0 && el.scrollTop > 1) return true;
        }
        el = el.parentElement;
      }
      return false;
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Ignore predominantly horizontal gestures
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;

      const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
      const dy = e.deltaY * scale;
      if (dy === 0) return;

      // Respect nested scrollable elements
      if (isScrollableAncestor(e.target, dy)) return;

      // Also let container scroll vertically if its grid overflows the viewport height
      if (container.scrollHeight > container.clientHeight + 2) {
        if (dy > 0 && container.scrollTop + container.clientHeight < container.scrollHeight - 2) {
          return;
        }
        if (dy < 0 && container.scrollTop > 2) {
          return;
        }
      }

      e.preventDefault();

      const nowMs = Date.now();
      const state = wheelNavRef.current;
      const dir = dy > 0 ? 1 : -1;

      if (nowMs - state.lastEventAt > IDLE_RESET_MS || dir !== state.lastDir) {
        state.accum = 0;
        state.lastDir = dir;
      }
      state.lastEventAt = nowMs;

      if (nowMs - state.lastStepAt < COOLDOWN_MS) {
        return;
      }

      state.accum += dy;
      if (Math.abs(state.accum) >= WHEEL_THRESHOLD_PX) {
        state.lastStepAt = nowMs;
        state.accum = 0;
        handleNavigate(dir as -1 | 1);
      }
    };

    container.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      container.removeEventListener('wheel', onWheel);
    };
  }, [viewMode, handleNavigate]);

  const headerTitle = useMemo(() => {
    if (viewMode === 'day') {
      return new Intl.DateTimeFormat('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      }).format(cursorDate);
    }
    if (viewMode === 'week' && weekDays.length === 7) {
      const a = weekDays[0];
      const b = weekDays[6];
      const mA = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(a);
      const mB = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(b);
      if (a.getMonth() === b.getMonth()) {
        return `${mA} ${a.getDate()}–${b.getDate()}, ${b.getFullYear()}`;
      }
      return `${mA} ${a.getDate()} – ${mB} ${b.getDate()}, ${b.getFullYear()}`;
    }
    return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(cursorDate);
  }, [viewMode, cursorDate, weekDays]);

  // Drag & Drop handlers
  const handleDragStart = (e: React.DragEvent, occ: EventOccurrence) => {
    if (occ.event.isNationalEvent) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData('text/plain', occ.event.id);
    e.dataTransfer.effectAllowed = 'move';
    setDragEventId(occ.event.id);
  };

  const handleDropOnDay = (targetDay: Date, targetHour?: number) => {
    if (!dragEventId) return;
    const ev = events.find((item) => item.id === dragEventId);
    setDragEventId(null);
    setDropTargetKey(null);
    if (!ev) return;

    const oldStart = new Date(ev.start);
    const oldEnd = new Date(ev.end);
    const durationMs = Math.max(15 * 60 * 1000, oldEnd.getTime() - oldStart.getTime());

    const newStart = new Date(
      targetDay.getFullYear(),
      targetDay.getMonth(),
      targetDay.getDate(),
      targetHour !== undefined ? targetHour : oldStart.getHours(),
      targetHour !== undefined ? 0 : oldStart.getMinutes(),
      0,
      0
    );
    const newEnd = ev.allDay
      ? endOfDay(new Date(targetDay.getFullYear(), targetDay.getMonth(), targetDay.getDate()))
      : new Date(newStart.getTime() + durationMs);

    onSaveEvent({
      ...ev,
      start: newStart.toISOString(),
      end: newEnd.toISOString(),
      selectedDates: undefined,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleExportICS = () => {
    if (events.length === 0) {
      showImportFeedback('No calendar events to export yet.');
      return;
    }
    const ics = exportEventsToICS(events);
    downloadTextFile(`lifedesk-calendar-${new Date().toISOString().slice(0, 10)}.ics`, ics, 'text/calendar;charset=utf-8');
    showImportFeedback(`Exported ${events.length} event${events.length === 1 ? '' : 's'} to .ics.`);
  };

  const handleImportICSFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const preview = previewICSImport(reader.result, events, settings.timezone, generateId);
        if (preview.newEvents.length > 0) {
          onImportEvents(preview.newEvents);
          const skipped = preview.duplicates.length;
          showImportFeedback(
            `Imported ${preview.newEvents.length} new event${preview.newEvents.length === 1 ? '' : 's'} from ${file.name}${
              skipped > 0 ? ` (${skipped} duplicate${skipped === 1 ? '' : 's'} skipped)` : ''
            }.`,
            4500
          );
        } else if (preview.duplicates.length > 0) {
          showImportFeedback(`All ${preview.duplicates.length} events in ${file.name} already exist in your calendar.`, 4500);
        } else {
          showImportFeedback('No valid events found in that .ics file.', 4500);
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const currentMinutesOfDay = now.getHours() * 60 + now.getMinutes();

  const weekdayHeaders = useMemo(() => {
    const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return settings.firstDayOfWeek === 1 ? [...labels.slice(1), labels[0]] : labels;
  }, [settings.firstDayOfWeek]);

  return (
    <div className="ld-module-canvas flex flex-1 h-full min-h-0 w-full flex-col lg:flex-row overflow-hidden bg-[var(--surface-card)]">
      {/* Main Calendar Canvas */}
      <div className="flex flex-1 min-w-0 min-h-0 flex-col overflow-hidden">
        {/* Toolbar: crisp single-row h-14 on sm+; balanced two-row layout on phones */}
        <div className="ld-liquid-bar ld-frosted-bar relative z-30 flex shrink-0 flex-col gap-2 border-b border-[var(--border-muted)] px-3 py-2.5 sm:h-14 sm:flex-row sm:flex-nowrap sm:items-center sm:justify-between sm:gap-3 sm:px-4 sm:py-0">
          <div className="flex min-w-0 flex-1 items-center justify-between gap-2 sm:justify-start">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => handleNavigate(0)}
                className="ld-liquid-control ld-frosted-control min-h-[36px] sm:min-h-0 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer shrink-0 whitespace-nowrap"
              >
                Today
              </button>
              <div className="flex items-center shrink-0">
                <button
                  type="button"
                  onClick={() => handleNavigate(-1)}
                  className="flex h-9 w-9 sm:h-auto sm:w-auto items-center justify-center rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                  aria-label="Previous"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate(1)}
                  className="flex h-9 w-9 sm:h-auto sm:w-auto items-center justify-center rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                  aria-label="Next"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              <h2
                title={headerTitle}
                className="min-w-0 truncate font-display text-sm sm:text-base font-semibold leading-tight text-[var(--text-primary)]"
              >
                {headerTitle}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => openCreateModal()}
              className="ld-glass-primary sm:hidden inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-2.5 py-1.5 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New</span>
            </button>
          </div>

          <div className="flex w-full sm:w-auto shrink-0 items-center justify-between sm:justify-end gap-1.5 sm:gap-2">
            <div className="ld-liquid-segmented ld-frosted-segmented relative flex flex-1 sm:flex-initial items-center gap-0.5 rounded-lg bg-[var(--surface-elevated)] p-0.5 border border-transparent">
              {(['day', 'week', 'month'] as CalendarViewMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewMode(mode)}
                  className={`relative z-10 flex-1 sm:flex-initial min-h-[32px] sm:min-h-0 rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    viewMode === mode
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {viewMode === mode && (
                    <span
                      className="ld-liquid-thumb ld-frosted-thumb absolute inset-0 -z-10 rounded-md bg-[var(--surface-card)] shadow-sm transition-opacity duration-150"
                      aria-hidden="true"
                    />
                  )}
                  {mode}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setAgendaDrawerOpen(true)}
              className="ld-liquid-control ld-frosted-control xl:hidden min-h-[34px] sm:min-h-0 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              Agenda
            </button>

            <button
              type="button"
              onClick={() => setShowIntegrationsModal(true)}
              title="Calendar Import, Export & Sync (.ics)"
              aria-label="Export Calendar (.ics)"
              className="ld-liquid-control ld-frosted-control min-h-[34px] sm:min-h-0 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Export
            </button>

            <div ref={goToDateRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setGoToDateOpen((prev) => {
                    const next = !prev;
                    if (next) {
                      setGoToDateDraft(
                        selectedDateKeys[selectedDateKeys.length - 1] ||
                          toLocalDateInputValue(cursorDate)
                      );
                    }
                    return next;
                  });
                }}
                aria-expanded={goToDateOpen}
                aria-haspopup="dialog"
                title="Jump directly to any date"
                className={`ld-liquid-control ld-frosted-control min-h-[34px] sm:min-h-0 rounded-lg border px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  goToDateOpen
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12 text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]'
                    : 'border-[var(--input-border)] bg-[var(--surface-elevated)] text-[var(--text-strong)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <CalendarSearch className="h-3.5 w-3.5 shrink-0" />
                <span>Go to Date</span>
              </button>

              <AnimatePresence>
                {goToDateOpen && (
                  <motion.div
                    key="go-to-date-popover"
                    role="dialog"
                    aria-label="Go to Date"
                    initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
                    transition={prefersReduced ? { duration: 0 } : { duration: 0.16, ease: EASE_APPLE }}
                    className="ld-popover ld-frosted-popover absolute right-0 top-[calc(100%+6px)] z-50 w-64 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3 shadow-lg"
                  >
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleGoToDateSubmit(goToDateDraft);
                      }}
                      className="space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="calendar-go-to-date-input"
                          className="text-xs font-semibold text-[var(--text-primary)]"
                        >
                          Jump to date
                        </label>
                        <button
                          type="button"
                          onClick={() => handleGoToDateSubmit(todayKey)}
                          className="rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                        >
                          Today
                        </button>
                      </div>
                      <input
                        id="calendar-go-to-date-input"
                        type="date"
                        autoFocus
                        value={goToDateDraft}
                        onChange={(e) => setGoToDateDraft(e.target.value)}
                        className="ld-inner-tile w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
                      />
                      <div className="flex items-center justify-end gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => setGoToDateOpen(false)}
                          className="ld-frosted-control rounded-lg border border-[var(--input-border)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={!goToDateDraft}
                          className="ld-glass-primary rounded-lg bg-[var(--accent-primary)] px-3 py-1 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-40 cursor-pointer"
                        >
                          Go
                        </button>
                      </div>
                    </form>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <button
              type="button"
              onClick={() => openCreateModal()}
              className="ld-glass-primary hidden sm:inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Event</span>
            </button>
          </div>
        </div>

        {importFeedback && (
          <div className="border-b border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/12 px-4 py-2 text-xs text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]">
            {importFeedback}
          </div>
        )}

        {/* MONTH VIEW */}
        {viewMode === 'month' && (
          <motion.div
            key="cal-month"
            initial={prefersReduced ? false : { opacity: 0.92, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            transition={prefersReduced ? { duration: 0 } : { duration: 0.16, ease: EASE_APPLE }}
            className="flex flex-1 min-h-0 flex-col overflow-hidden"
          >
            {/* Touch-friendly Multi-Date & Multi-Event Selection Helper Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-muted)] bg-[var(--surface-elevated)]/45 px-3 py-1.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMultiSelectMode((prev) => {
                      const next = !prev;
                      if (next) {
                        setEventSelectMode(false);
                        setSelectedEventIds([]);
                      }
                      return next;
                    });
                  }}
                  aria-pressed={multiSelectMode}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    multiSelectMode
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'border-[var(--input-border)] bg-[var(--surface-card)] text-[var(--text-strong)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <CalendarCheck className="h-3.5 w-3.5" />
                  <span>{multiSelectMode ? 'Multi-Select On' : 'Select Dates'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (eventSelectMode) {
                      clearEventSelection();
                    } else {
                      setMultiSelectMode(false);
                      setSelectedDateKeys([]);
                      setEventSelectMode(true);
                    }
                  }}
                  aria-pressed={eventSelectMode}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    eventSelectMode
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'border-[var(--input-border)] bg-[var(--surface-card)] text-[var(--text-strong)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  <span>{eventSelectMode ? 'Selecting Events' : 'Select Events'}</span>
                </button>
                <span className="hidden lg:inline text-[11px] text-[var(--text-secondary)]">
                  {eventSelectMode
                    ? 'Click events to select or deselect them for bulk editing.'
                    : multiSelectMode
                    ? 'Tap dates to select/deselect, or drag across a range.'
                    : 'Click to select date · Double-click to add event · Scroll to switch months.'}
                </span>
              </div>

              <AnimatePresence initial={false}>
                {selectedEventIds.length > 0 || eventSelectMode ? (
                  <motion.div
                    key="cal-sel-events"
                    initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -2 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -2 }}
                    transition={prefersReduced ? { duration: 0 } : { duration: 0.16, ease: EASE_APPLE }}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <span className="rounded-md bg-[var(--accent-primary)]/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] tabular-nums">
                      {selectedEventIds.length} event{selectedEventIds.length === 1 ? '' : 's'} selected
                    </span>
                    <button
                      type="button"
                      disabled={selectedEditableEvents.length === 0}
                      onClick={() => setBulkEditOpen(true)}
                      className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" />
                      Bulk Edit
                    </button>
                    <button
                      type="button"
                      onClick={clearEventSelection}
                      className="rounded-md border border-[var(--input-border)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </motion.div>
                ) : selectedDateKeys.length > 0 ? (
                  <motion.div
                    key="cal-sel-dates"
                    initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -2 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -2 }}
                    transition={prefersReduced ? { duration: 0 } : { duration: 0.16, ease: EASE_APPLE }}
                    className="flex items-center gap-2"
                  >
                    <span className="rounded-md bg-[var(--accent-primary)]/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] tabular-nums">
                      {selectedDateKeys.length} date{selectedDateKeys.length === 1 ? '' : 's'} selected
                    </span>
                    <button
                      type="button"
                      onClick={() => openCreateModal(undefined, selectedDateKeys)}
                      className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      Create Event
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDateKeys([]);
                        setMultiSelectMode(false);
                      }}
                      className="rounded-md border border-[var(--input-border)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Clear
                    </button>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>

            <div className="grid grid-cols-7 border-b border-[var(--border-muted)] bg-[var(--input-background)]/70 select-none">
              {weekdayHeaders.map((dayName) => (
                <div
                  key={dayName}
                  className="px-2 py-2 text-center text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  {dayName}
                </div>
              ))}
            </div>

            <div
              ref={monthGridRef}
              className="flex flex-1 min-h-0 flex-col overflow-y-auto overflow-x-hidden select-none"
            >
                <motion.div
                  key={periodKey}
                  initial={
                    prefersReduced
                      ? false
                      : { opacity: 0.92, x: navDirection === 0 ? 0 : navDirection > 0 ? 16 : -16 }
                  }
                  animate={{ opacity: 1, x: 0 }}
                  transition={prefersReduced ? { duration: 0 } : { duration: 0.18, ease: EASE_APPLE }}
                  className="flex flex-1 min-h-[504px] flex-col divide-y divide-[var(--border-muted)]/80"
                >
                  {monthWeekRows.map((week, rowIdx) => {
                    const rowLayout = monthWeekLayouts[rowIdx];
                    return (
                      <div
                        key={`wk-${rowLayout?.weekKeys[0] ?? rowIdx}`}
                        className="relative flex-1 min-h-[84px] sm:min-h-[98px]"
                      >
                        {/* Background 7 day cells */}
                        <div className="grid h-full grid-cols-7 divide-x divide-[var(--border-muted)]/80">
                          {week.map((day, colIdx) => {
                            const isCurrentMonth = day.getMonth() === cursorDate.getMonth();
                            const dateKey = toLocalDateInputValue(day);
                            const isToday = dateKey === todayKey;
                            const key = `m-${dateKey}`;
                            const isSelected = selectedDateKeys.includes(dateKey);
                            const isFocused = focusedDateKey === dateKey;
                            const dayCount = rowLayout?.totalByCol[colIdx] ?? 0;
                            const overflowCount = rowLayout?.overflowByCol[colIdx] ?? 0;
                            const cellDateLabel = formatDate(day, settings.dateFormat);

                            return (
                              <div
                                key={key}
                                data-cal-date={dateKey}
                                role="gridcell"
                                tabIndex={0}
                                aria-selected={isSelected}
                                aria-label={`${cellDateLabel}${dayCount > 0 ? `, ${dayCount} event${dayCount === 1 ? '' : 's'}` : ''}. Press Enter to add event.`}
                                onPointerDown={(e) => {
                                  if (e.button !== 0) return;
                                  if ((e.target as HTMLElement).closest('[data-cal-event]')) return;
                                  isPointerSelectingRef.current = true;
                                  dragStartKeyRef.current = dateKey;
                                  dragMovedRef.current = false;
                                  dragBaseKeysRef.current =
                                    e.ctrlKey || e.metaKey || multiSelectMode ? selectedDateKeys : [];
                                }}
                                onClick={(e) => {
                                  if (suppressNextCellClickRef.current) {
                                    suppressNextCellClickRef.current = false;
                                    return;
                                  }
                                  if (e.ctrlKey || e.metaKey || multiSelectMode) {
                                    e.preventDefault();
                                    window.getSelection()?.removeAllRanges();
                                    setSelectedDateKeys((prev) =>
                                      prev.includes(dateKey)
                                        ? prev.filter((d) => d !== dateKey)
                                        : [...prev, dateKey].sort()
                                    );
                                    return;
                                  }
                                  setSelectedDateKeys([dateKey]);
                                }}
                                onDoubleClick={(e) => {
                                  if ((e.target as HTMLElement).closest('[data-cal-event]')) return;
                                  if (eventSelectMode) return;
                                  e.preventDefault();
                                  window.getSelection()?.removeAllRanges();
                                  const preserveMulti =
                                    selectedDateKeys.length > 1 &&
                                    selectedDateKeys.includes(dateKey);
                                  if (preserveMulti) {
                                    openCreateModal(undefined, selectedDateKeys);
                                  } else {
                                    setSelectedDateKeys([dateKey]);
                                    openCreateModal(
                                      new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0),
                                      [dateKey]
                                    );
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.target !== e.currentTarget) return;
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    if (eventSelectMode) return;
                                    const preserveMulti =
                                      selectedDateKeys.length > 1 &&
                                      selectedDateKeys.includes(dateKey);
                                    if (preserveMulti) {
                                      openCreateModal(undefined, selectedDateKeys);
                                    } else {
                                      setSelectedDateKeys([dateKey]);
                                      openCreateModal(
                                        new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0),
                                        [dateKey]
                                      );
                                    }
                                  }
                                }}
                                onDragOver={(e) => {
                                  e.preventDefault();
                                  setDropTargetKey(key);
                                }}
                                onDragLeave={() => setDropTargetKey((prev) => (prev === key ? null : prev))}
                                onDrop={(e) => {
                                  e.preventDefault();
                                  handleDropOnDay(day);
                                }}
                                className={`flex h-full flex-col justify-between p-1 sm:p-1.5 transition-[background-color,box-shadow] duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)] ${
                                  dropTargetKey === key
                                    ? 'bg-[var(--accent-primary)]/18'
                                    : isFocused
                                    ? 'bg-[var(--accent-primary)]/20 ring-2 ring-inset ring-[var(--accent-primary)]'
                                    : isSelected
                                    ? 'bg-[var(--accent-primary)]/14 ring-2 ring-inset ring-[var(--accent-primary)]'
                                    : isCurrentMonth
                                    ? 'ld-cal-cell bg-[var(--surface-card)]'
                                    : 'ld-cal-cell-muted bg-[var(--surface-elevated)]/85'
                                }`}
                              >
                                <div className="flex items-center justify-between">
                                  <span
                                    className={`inline-flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-full font-mono tabular-nums text-[11px] sm:text-xs transition-[background-color,color,transform] duration-200 ${
                                      isToday
                                        ? 'ld-cal-today-badge bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] font-semibold'
                                        : isSelected
                                        ? 'bg-[var(--accent-primary)]/20 text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] font-semibold scale-[1.03]'
                                        : isCurrentMonth
                                        ? 'text-[var(--text-primary)] font-medium'
                                        : 'text-[var(--text-secondary)] font-medium'
                                    }`}
                                  >
                                    {day.getDate()}
                                  </span>
                                </div>

                                {overflowCount > 0 ? (
                                  <div className="relative z-20 px-0.5 text-[10px] font-medium text-[var(--text-secondary)] leading-tight">
                                    +{overflowCount}
                                  </div>
                                ) : (
                                  <span aria-hidden="true" />
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {/* Continuous Event Bars Overlay (non-blocking wrapper so clicks/drags pass through) */}
                        {rowLayout && rowLayout.visibleSegments.length > 0 && (
                          <div
                            className="pointer-events-none absolute inset-x-0 top-[26px] sm:top-[30px] grid grid-cols-7 gap-y-[2px] sm:gap-y-[3px]"
                            style={{
                              gridAutoRows: 'minmax(0, auto)',
                            }}
                          >
                            {rowLayout.visibleSegments.map((seg) => {
                              const isNational = Boolean(seg.event.isNationalEvent);
                              const isEvSelected =
                                !isNational && selectedEventIdSet.has(seg.event.id);
                              const startPct = seg.continuesLeft ? '0px' : '2px';
                              const endPct = seg.continuesRight ? '0px' : '2px';
                              const roundingClass =
                                seg.continuesLeft && seg.continuesRight
                                  ? 'rounded-none'
                                  : seg.continuesLeft
                                  ? 'rounded-l-none rounded-r'
                                  : seg.continuesRight
                                  ? 'rounded-l rounded-r-none'
                                  : 'rounded';
                              const borderClass = isNational
                                ? `border-y border-dashed border-[var(--color-success-border)] ${
                                    seg.continuesLeft ? '' : 'border-l'
                                  } ${seg.continuesRight ? '' : 'border-r'} bg-[var(--color-success-soft)]`
                                : '';
                              const showTimePrefix =
                                !seg.event.allDay &&
                                !seg.continuesLeft &&
                                seg.startCol === seg.endCol;

                              return (
                                <button
                                  key={seg.segmentKey}
                                  type="button"
                                  data-cal-event="true"
                                  draggable={!isNational && !eventSelectMode}
                                  onDragStart={(e) => handleDragStart(e, seg.occurrence)}
                                  onClick={(e) => handleEventItemClick(seg.event, e)}
                                  aria-selected={isEvSelected || undefined}
                                  title={
                                    isNational
                                      ? `${seg.event.title} (National Event)`
                                      : eventSelectMode
                                      ? `Click to ${isEvSelected ? 'deselect' : 'select'} ${seg.event.title}`
                                      : seg.event.title
                                  }
                                  className={`ld-event-bar pointer-events-auto relative z-10 flex h-[15px] sm:h-[20px] min-w-0 items-center gap-1 overflow-hidden px-1 sm:px-1.5 text-left text-[9px] sm:text-[11px] font-medium leading-none transition-[opacity,box-shadow,transform] duration-150 hover:opacity-90 ${roundingClass} ${borderClass} ${
                                    isNational
                                      ? `text-[var(--color-success-text)] ${
                                          eventSelectMode
                                            ? 'opacity-50 cursor-not-allowed'
                                            : 'cursor-pointer'
                                        }`
                                      : eventSelectMode
                                      ? 'text-white cursor-pointer'
                                      : 'text-white cursor-grab active:cursor-grabbing'
                                  } ${
                                    isEvSelected
                                      ? 'ring-2 ring-[var(--text-primary)] ring-offset-1 ring-offset-[var(--surface-card)] z-20'
                                      : ''
                                  }`}
                                  style={{
                                    gridColumn: `${seg.startCol + 1} / ${seg.endCol + 2}`,
                                    gridRow: seg.lane + 1,
                                    marginLeft: startPct,
                                    marginRight: endPct,
                                    ...(isNational ? {} : { backgroundColor: seg.event.color }),
                                  }}
                                >
                                  {isEvSelected && (
                                    <Check
                                      className="hidden sm:block h-3 w-3 shrink-0 stroke-[2.75]"
                                      aria-hidden="true"
                                    />
                                  )}
                                  {isNational && !seg.continuesLeft && (
                                    <Flag className="hidden sm:block h-2.5 w-2.5 shrink-0" />
                                  )}
                                  {seg.event.category === 'Birthday' && !seg.continuesLeft && (
                                    <Cake className="hidden sm:block h-3 w-3 shrink-0 opacity-95" />
                                  )}
                                  {showTimePrefix && (
                                    <span className="hidden sm:inline font-mono tabular-nums opacity-85 shrink-0">
                                      {formatTime(
                                        seg.occurrence.start,
                                        settings.timeFormat,
                                        settings.timezone
                                      ).replace(':00', '')}
                                    </span>
                                  )}
                                  <span className="truncate">
                                    {seg.continuesLeft ? `\u00A0${seg.event.title}` : seg.event.title}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </motion.div>
            </div>
          </motion.div>
        )}

        {/* WEEK & DAY TIME-GRID VIEWS */}
        {(viewMode === 'week' || viewMode === 'day') && (
          <motion.div
            key={`cal-${viewMode}`}
            initial={prefersReduced ? false : { opacity: 0.92, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            transition={prefersReduced ? { duration: 0 } : { duration: 0.16, ease: EASE_APPLE }}
            className="flex flex-1 min-h-0 flex-col overflow-hidden"
          >
            {/* Event Multi-Select Strip for Week & Day views */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-muted)] bg-[var(--surface-elevated)]/45 px-3 py-1.5 text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (eventSelectMode) clearEventSelection();
                    else setEventSelectMode(true);
                  }}
                  aria-pressed={eventSelectMode}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    eventSelectMode
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'border-[var(--input-border)] bg-[var(--surface-card)] text-[var(--text-strong)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  <span>{eventSelectMode ? 'Selecting Events' : 'Select Events'}</span>
                </button>
              </div>
              {(eventSelectMode || selectedEventIds.length > 0) && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-[var(--accent-primary)]/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] tabular-nums">
                    {selectedEventIds.length} event{selectedEventIds.length === 1 ? '' : 's'} selected
                  </span>
                  <button
                    type="button"
                    disabled={selectedEditableEvents.length === 0}
                    onClick={() => setBulkEditOpen(true)}
                    className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Pencil className="h-3 w-3" />
                    Bulk Edit
                  </button>
                  <button
                    type="button"
                    onClick={clearEventSelection}
                    className="rounded-md border border-[var(--input-border)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>

            {/* Single unified scroll container keeps sticky header & 24-hour grid locked pixel-for-pixel */}
            <div ref={scrollGridRef} className="flex-1 min-h-0 overflow-auto">
              <div className={viewMode === 'week' ? 'min-w-[640px]' : 'w-full'}>
                {/* Sticky Column Headers with continuous all-day event bars */}
                <div className="ld-cal-sticky sticky top-0 z-20 border-b border-[var(--border-muted)] bg-[var(--surface-card)]">
                  <div
                    className="grid"
                    style={{ gridTemplateColumns: `64px repeat(${weekDays.length}, minmax(0, 1fr))` }}
                  >
                    <div className="flex items-center justify-center border-r border-[var(--border-muted)] bg-[var(--surface-elevated)]/40 px-1 py-2 text-[10px] text-[var(--text-secondary)] font-mono">
                      {new Intl.DateTimeFormat('en-US', { timeZone: settings.timezone, timeZoneName: 'short' })
                        .formatToParts(now)
                        .find((p) => p.type === 'timeZoneName')?.value || ''}
                    </div>
                    {weekDays.map((day) => {
                      const dayKey = toLocalDateInputValue(day);
                      const isToday = dayKey === todayKey;
                      const isSelected = selectedDateKeys.includes(dayKey) || focusedDateKey === dayKey;
                      return (
                        <div
                          key={day.toISOString()}
                          className={`border-r last:border-r-0 border-[var(--border-muted)] px-2 py-2 transition-colors duration-200 ${
                            isSelected ? 'bg-[var(--accent-primary)]/12' : 'bg-[var(--surface-elevated)]/40'
                          }`}
                        >
                          <div className="flex items-center justify-center gap-1.5">
                            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                              {new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(day)}
                            </span>
                            <span
                              className={`inline-flex h-6 w-6 items-center justify-center rounded-full font-mono tabular-nums text-xs font-semibold transition-colors duration-200 ${
                                isToday
                                  ? 'ld-cal-today-badge bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                                  : isSelected
                                  ? 'bg-[var(--accent-primary)]/20 text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]'
                                  : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {day.getDate()}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {weekAllDayLayout && weekAllDayLayout.segments.length > 0 && (
                    <div
                      className="grid border-t border-[var(--border-muted)]/70 bg-[var(--surface-elevated)]/25 py-1"
                      style={{ gridTemplateColumns: `64px repeat(${weekDays.length}, minmax(0, 1fr))` }}
                    >
                      <div className="flex items-center justify-center border-r border-[var(--border-muted)] px-1 text-[9px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                        All day
                      </div>
                      <div
                        className="grid gap-y-1 px-0"
                        style={{
                          gridColumn: `2 / ${weekDays.length + 2}`,
                          gridTemplateColumns: `repeat(${weekDays.length}, minmax(0, 1fr))`,
                        }}
                      >
                        {weekAllDayLayout.segments.map((seg) => {
                          const isNational = Boolean(seg.event.isNationalEvent);
                          const isEvSelected = !isNational && selectedEventIdSet.has(seg.event.id);
                          const roundingClass =
                            seg.continuesLeft && seg.continuesRight
                              ? 'rounded-none'
                              : seg.continuesLeft
                              ? 'rounded-l-none rounded-r'
                              : seg.continuesRight
                              ? 'rounded-l rounded-r-none'
                              : 'rounded';
                          return (
                            <button
                              key={seg.segmentKey}
                              type="button"
                              onClick={(e) => handleEventItemClick(seg.event, e)}
                              aria-pressed={eventSelectMode && !isNational ? isEvSelected : undefined}
                              className={`ld-event-bar flex items-center gap-1 truncate px-1.5 py-0.5 text-left text-[10px] font-medium transition-all ${roundingClass} ${
                                isNational
                                  ? `border border-dashed border-[var(--color-success-border)] bg-[var(--color-success-soft)] text-[var(--color-success-text)] ${
                                      eventSelectMode ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                                    }`
                                  : 'text-white cursor-pointer'
                              } ${
                                isEvSelected
                                  ? 'ring-2 ring-[var(--text-primary)] ring-offset-1 ring-offset-[var(--surface-card)]'
                                  : ''
                              }`}
                              style={{
                                gridColumn: `${seg.startCol + 1} / ${seg.endCol + 2}`,
                                gridRow: seg.lane + 1,
                                marginLeft: seg.continuesLeft ? '0px' : '2px',
                                marginRight: seg.continuesRight ? '0px' : '2px',
                                ...(isNational ? {} : { backgroundColor: seg.event.color }),
                              }}
                            >
                              {isEvSelected && <Check className="h-2.5 w-2.5 shrink-0 stroke-[2.75]" />}
                              {isNational && !seg.continuesLeft && <Flag className="h-2.5 w-2.5 shrink-0" />}
                              {seg.event.category === 'Birthday' && !seg.continuesLeft && (
                                <Cake className="h-2.5 w-2.5 shrink-0" />
                              )}
                              <span className="truncate">{seg.event.title}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* 24-hour Grid sharing identical column tracks */}
                <div
                  className="relative grid"
                  style={{
                    gridTemplateColumns: `64px repeat(${weekDays.length}, minmax(0, 1fr))`,
                    height: `${HOURS.length * HOUR_HEIGHT}px`,
                  }}
                >
                  {/* Time gutter */}
                  <div className="ld-cal-gutter border-r border-[var(--border-muted)] bg-[var(--surface-card)]">
                    {HOURS.map((hour) => {
                      const labelDate = new Date();
                      labelDate.setHours(hour, 0, 0, 0);
                      return (
                        <div
                          key={hour}
                          style={{ height: `${HOUR_HEIGHT}px` }}
                          className="relative font-mono tabular-nums text-[10px] text-[var(--text-secondary)]"
                        >
                          {hour > 0 && (
                            <>
                              <span className="absolute right-2.5 top-0 -translate-y-1/2 leading-none whitespace-nowrap">
                                {formatTime(labelDate, settings.timeFormat).replace(':00', '')}
                              </span>
                              <span
                                aria-hidden="true"
                                className="absolute right-0 top-0 h-px w-1.5 -translate-y-px bg-[var(--border-muted)]"
                              />
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Day Columns */}
                  {weekDays.map((day) => {
                    const dayKey = toLocalDateInputValue(day);
                    const isToday = dayKey === todayKey;
                    const timedEvents = weekTimedByKey.get(dayKey) || [];
                    return (
                      <div
                        key={day.toISOString()}
                        className="relative border-r last:border-r-0 border-[var(--border-muted)]"
                      >
                        {HOURS.map((hour) => {
                          const slotKey = `${day.toISOString().slice(0, 10)}-${hour}`;
                          return (
                            <div
                              key={hour}
                              style={{ height: `${HOUR_HEIGHT}px` }}
                              onClick={() =>
                                openCreateModal(
                                  new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, 0)
                                )
                              }
                              onDragOver={(e) => {
                                e.preventDefault();
                                setDropTargetKey(slotKey);
                              }}
                              onDragLeave={() => setDropTargetKey((prev) => (prev === slotKey ? null : prev))}
                              onDrop={(e) => {
                                e.preventDefault();
                                handleDropOnDay(day, hour);
                              }}
                              className={`border-b border-[var(--border-muted)] transition-colors cursor-pointer ${
                                dropTargetKey === slotKey
                                  ? 'bg-[var(--accent-primary)]/15'
                                  : 'hover:bg-[var(--surface-hover)]'
                              }`}
                            />
                          );
                        })}

                        {/* Live current time line */}
                        {isToday && (
                          <div
                            className="pointer-events-none absolute left-0 right-0 z-10 flex items-center"
                            style={{ top: `${(currentMinutesOfDay / 60) * HOUR_HEIGHT}px` }}
                          >
                            <div className="ld-cal-today-dot h-2 w-2 rounded-full bg-[var(--accent-primary)] -ml-1" />
                            <div className="h-[1.5px] flex-1 bg-[var(--accent-primary)]" />
                          </div>
                        )}

                        {/* Timed Event Blocks */}
                        {timedEvents.map((occ) => {
                          const startMin = occ.start.getHours() * 60 + occ.start.getMinutes();
                          const durMin = Math.max(
                            25,
                            (occ.end.getTime() - occ.start.getTime()) / 60000
                          );
                          const topPx = (startMin / 60) * HOUR_HEIGHT;
                          const heightPx = Math.min(
                            HOURS.length * HOUR_HEIGHT - topPx,
                            Math.max(24, (durMin / 60) * HOUR_HEIGHT)
                          );
                          const isEvSelected = selectedEventIdSet.has(occ.event.id);
                          return (
                            <div
                              key={occ.occurrenceKey}
                              draggable={!eventSelectMode}
                              onDragStart={(e) => handleDragStart(e, occ)}
                              onClick={(e) => handleEventItemClick(occ.event, e)}
                              aria-selected={isEvSelected || undefined}
                              style={{
                                top: `${topPx + 1}px`,
                                height: `${heightPx - 2}px`,
                                backgroundColor: `${occ.event.color}20`,
                                borderColor: isEvSelected ? 'var(--accent-primary)' : `${occ.event.color}66`,
                              }}
                              className={`ld-event-bar absolute left-1 right-1 z-10 overflow-hidden rounded-md border px-2 py-1 text-left transition-all hover:opacity-90 ${
                                eventSelectMode ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
                              } ${
                                isEvSelected ? 'ring-2 ring-[var(--accent-primary)]' : ''
                              }`}
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                {isEvSelected ? (
                                  <Check className="h-3 w-3 shrink-0 text-[var(--accent-primary)] stroke-[2.75]" />
                                ) : (
                                  <span
                                    className="h-2 w-2 rounded-sm shrink-0"
                                    style={{ backgroundColor: occ.event.color }}
                                  />
                                )}
                                {occ.event.category === 'Birthday' && (
                                  <Cake className="h-3 w-3 shrink-0" style={{ color: occ.event.color }} />
                                )}
                                <span className="truncate text-[11px] font-semibold text-[var(--text-primary)]">
                                  {occ.event.title}
                                </span>
                              </div>
                              {heightPx >= 38 && (
                                <div className="mt-0.5 truncate font-mono tabular-nums text-[10px] text-[var(--text-strong)]">
                                  {formatTime(occ.start, settings.timeFormat)} –{' '}
                                  {formatTime(occ.end, settings.timeFormat)}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </div>

      {/* Right Rail: Today & Upcoming Agenda */}
      <aside className="ld-frosted-surface hidden xl:flex w-72 shrink-0 flex-col border-l border-[var(--border-muted)] bg-[var(--surface-card)]">
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          <div>
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
              Today&apos;s Schedule
            </h3>
            {todayOccurrences.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--text-secondary)]">
                No events scheduled for today.
              </p>
            ) : (
              <div className="mt-2.5 space-y-2">
                {todayOccurrences.map((occ) => {
                  const isNational = Boolean(occ.event.isNationalEvent);
                  const isEvSelected = !isNational && selectedEventIdSet.has(occ.event.id);
                  return (
                    <button
                      key={occ.occurrenceKey}
                      type="button"
                      onClick={(e) => handleEventItemClick(occ.event, e)}
                      aria-pressed={eventSelectMode && !isNational ? isEvSelected : undefined}
                      className={`flex w-full items-start gap-2.5 rounded-lg p-2 text-left transition-colors ${
                        isEvSelected
                          ? 'bg-[var(--accent-primary)]/12 ring-1 ring-[var(--accent-primary)]'
                          : 'hover:bg-[var(--surface-hover)]'
                      } ${isNational && eventSelectMode ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      {isEvSelected ? (
                        <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)] stroke-[2.75]" />
                      ) : isNational ? (
                        <Flag className="mt-1 h-3 w-3 shrink-0 text-[var(--color-success-text)]" />
                      ) : (
                        <span
                          className="mt-1 h-2.5 w-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: occ.event.color }}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 truncate text-xs font-medium text-[var(--text-primary)]">
                          {occ.event.category === 'Birthday' && (
                            <Cake className="h-3 w-3 shrink-0" style={{ color: occ.event.color }} />
                          )}
                          <span className="truncate">{occ.event.title}</span>
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] font-mono tabular-nums">
                          {isNational
                            ? 'National Event · All day'
                            : occ.event.allDay
                            ? 'All day'
                            : `${formatTime(occ.start, settings.timeFormat)} – ${formatTime(occ.end, settings.timeFormat)}`}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="border-t border-[var(--border-muted)] pt-4">
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
              Upcoming (14 days)
            </h3>
            {upcomingOccurrences.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--text-secondary)]">
                Your upcoming agenda is clear.
              </p>
            ) : (
              <div className="mt-2.5 space-y-2">
                {upcomingOccurrences.slice(0, 10).map((occ) => {
                  const isNational = Boolean(occ.event.isNationalEvent);
                  const isEvSelected = !isNational && selectedEventIdSet.has(occ.event.id);
                  return (
                    <button
                      key={occ.occurrenceKey}
                      type="button"
                      onClick={(e) => handleEventItemClick(occ.event, e)}
                      aria-pressed={eventSelectMode && !isNational ? isEvSelected : undefined}
                      className={`flex w-full items-start gap-2.5 rounded-lg p-2 text-left transition-colors ${
                        isEvSelected
                          ? 'bg-[var(--accent-primary)]/12 ring-1 ring-[var(--accent-primary)]'
                          : 'hover:bg-[var(--surface-hover)]'
                      } ${isNational && eventSelectMode ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      {isEvSelected ? (
                        <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)] stroke-[2.75]" />
                      ) : isNational ? (
                        <Flag className="mt-1 h-3 w-3 shrink-0 text-[var(--color-success-text)]" />
                      ) : (
                        <span
                          className="mt-1 h-2.5 w-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: occ.event.color }}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {occ.event.category === 'Birthday' && (
                            <Cake className="h-3 w-3 shrink-0" style={{ color: occ.event.color }} />
                          )}
                          <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                            {occ.event.title}
                          </span>
                          {occ.event.recurrence !== 'none' && (
                            <Repeat className="h-3 w-3 shrink-0 text-[var(--text-secondary)]" />
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          {getRelativeDayLabel(occ.start, now)} ·{' '}
                          {isNational
                            ? 'National Event'
                            : occ.event.allDay
                            ? 'All day'
                            : formatTime(occ.start, settings.timeFormat)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Event Modal */}
      <EventModal
        open={modalOpen}
        initialEvent={editingEvent}
        defaultDate={defaultModalDate}
        defaultDates={defaultModalDates}
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onSave={(ev) => {
          onSaveEvent(ev);
          setSelectedDateKeys([]);
          setMultiSelectMode(false);
        }}
        onDelete={onDeleteEvent}
        onClose={handleCloseModal}
      />

      {/* Bulk Edit Drawer */}
      <BulkEditEventsModal
        open={bulkEditOpen}
        selectedEvents={selectedEditableEvents}
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onApply={handleApplyBulkEdit}
        onClose={() => setBulkEditOpen(false)}
      />

      {/* Mobile / Tablet Agenda Drawer */}
      <AnimatePresence>
      {agendaDrawerOpen && (
        <motion.div
          key="agenda-drawer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={prefersReduced ? { duration: 0 } : BACKDROP_TRANSITION}
          className="ld-modal-backdrop fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/45 sm:p-4 xl:hidden backdrop-blur-[4px]"
          role="dialog"
          aria-modal="true"
          onClick={() => setAgendaDrawerOpen(false)}
        >
          <motion.div
            key="agenda-drawer-panel"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.99 }}
            transition={prefersReduced ? { duration: 0 } : SPRING_SHEET}
            className="ld-modal-surface w-full sm:max-w-md max-h-[82dvh] overflow-y-auto rounded-t-2xl sm:rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:pb-5 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto -mt-1 mb-1 h-1 w-10 rounded-full bg-[var(--border-muted)] sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                Agenda
              </h3>
              <button
                type="button"
                onClick={() => setAgendaDrawerOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                aria-label="Close agenda"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <h4 className="text-xs font-semibold text-[var(--text-secondary)]">
                Today&apos;s Schedule
              </h4>
              {todayOccurrences.length === 0 ? (
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                  No events scheduled for today.
                </p>
              ) : (
                <div className="mt-2 space-y-1.5">
                  {todayOccurrences.map((occ) => (
                    <button
                      key={occ.occurrenceKey}
                      type="button"
                      onClick={() => {
                        setAgendaDrawerOpen(false);
                        openEditModal(occ.event);
                      }}
                      className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg p-2 text-left hover:bg-[var(--surface-hover)]"
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: occ.event.color }}
                      />
                      <span className="flex items-center gap-1.5 truncate text-sm font-medium text-[var(--text-primary)]">
                        {occ.event.category === 'Birthday' && (
                          <Cake className="h-3.5 w-3.5 shrink-0" style={{ color: occ.event.color }} />
                        )}
                        <span className="truncate">{occ.event.title}</span>
                      </span>
                      <span className="ml-auto font-mono tabular-nums text-xs text-[var(--text-secondary)] shrink-0">
                        {occ.event.allDay ? 'All day' : formatTime(occ.start, settings.timeFormat)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="border-t border-[var(--border-muted)] pt-4">
              <h4 className="text-xs font-semibold text-[var(--text-secondary)]">
                Upcoming (14 days)
              </h4>
              {upcomingOccurrences.length === 0 ? (
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                  Your upcoming agenda is clear.
                </p>
              ) : (
                <div className="mt-2 space-y-1.5">
                  {upcomingOccurrences.slice(0, 10).map((occ) => (
                    <button
                      key={occ.occurrenceKey}
                      type="button"
                      onClick={() => {
                        setAgendaDrawerOpen(false);
                        openEditModal(occ.event);
                      }}
                      className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg p-2 text-left hover:bg-[var(--surface-hover)]"
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: occ.event.color }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 truncate text-sm font-medium text-[var(--text-primary)]">
                          {occ.event.category === 'Birthday' && (
                            <Cake className="h-3.5 w-3.5 shrink-0" style={{ color: occ.event.color }} />
                          )}
                          <span className="truncate">{occ.event.title}</span>
                        </div>
                        <div className="text-xs text-[var(--text-secondary)]">
                          {getRelativeDayLabel(occ.start, now)} ·{' '}
                          {occ.event.allDay ? 'All day' : formatTime(occ.start, settings.timeFormat)}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Calendar Integrations & ICS Modal */}
      <MotionModal
        open={showIntegrationsModal}
        onClose={() => setShowIntegrationsModal(false)}
        maxWidthClass="sm:max-w-lg"
        ariaLabel="Calendar Import, Export and Integrations"
      >
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Calendar Import, Export & Integrations
            </h3>
            <button
              type="button"
              onClick={() => setShowIntegrationsModal(false)}
              className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
              aria-label="Close integrations"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-[var(--text-primary)]">
              Standard iCalendar (.ics) Exchange
            </h4>
            <p className="text-xs text-[var(--text-secondary)]">
              Works offline with zero account required. Import events exported from Google Calendar, Outlook, or Apple Calendar, or export your LifeDesk calendar.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => icsInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                Import .ics
              </button>
              <button
                type="button"
                disabled={events.length === 0}
                onClick={handleExportICS}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                Export .ics ({events.length})
              </button>
              <input
                ref={icsInputRef}
                type="file"
                accept=".ics,text/calendar"
                onChange={handleImportICSFile}
                className="sr-only"
              />
            </div>
          </div>

          <div className="border-t border-[var(--border-muted)] pt-4 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-semibold text-[var(--text-primary)]">
                  National Events (Verified Dataset)
                </h4>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Default OFF. Shows verified national holidays distinctly without altering personal events.
                </p>
              </div>
              {onUpdateSettings && (
                <AnimatedSwitch
                  size="sm"
                  checked={Boolean(settings.showNationalEvents)}
                  onChange={(checked) => onUpdateSettings({ showNationalEvents: checked })}
                  ariaLabel="Show National Events in Calendar"
                />
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-muted)] bg-[var(--app-background)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
              <span className="min-w-0">
                {storedNationalDataset && storedNationalDataset.events.length > 0
                  ? `${storedNationalDataset.countryName}: ${storedNationalDataset.events.length} verified events loaded`
                  : VERIFIED_NATIONAL_DATASETS.length > 0
                  ? `${VERIFIED_NATIONAL_DATASETS.length} verified dataset(s) active`
                  : 'No verified dataset loaded yet.'}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <label className="inline-flex items-center gap-1 rounded-md border border-[var(--input-border)] bg-[var(--surface-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer">
                  <Upload className="h-3 w-3" />
                  Load .ics / .json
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
                          showImportFeedback('Could not load valid verified events from that file.');
                          return;
                        }
                        saveStoredNationalDataset(parsed);
                        setStoredNationalDataset(parsed);
                        showImportFeedback(
                          `Loaded ${parsed.events.length} verified national events from ${file.name}.`
                        );
                      };
                      reader.readAsText(file);
                      e.target.value = '';
                    }}
                  />
                </label>
                {storedNationalDataset && (
                  <button
                    type="button"
                    onClick={() => {
                      clearStoredNationalDataset();
                      setStoredNationalDataset(null);
                    }}
                    className="text-[11px] font-medium text-[var(--color-error-text)] hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="border-t border-[var(--border-muted)] pt-4 space-y-2 text-xs text-[var(--text-secondary)]">
            <h4 className="font-semibold text-[var(--text-primary)]">
              Google Calendar & Notion Sync
            </h4>
            <p>
              Open <strong>Settings → Sync &amp; Integrations</strong> to sign in with Google Calendar
              for automatic &amp; manual two-way sync with conflict resolution, or connect Notion to
              import and export notes.
            </p>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowIntegrationsModal(false)}
              className="rounded-lg border border-[var(--input-border)] px-4 py-2 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </MotionModal>

      {/* Read-only National Event Details Modal */}
      <MotionModal
        open={Boolean(nationalInfoEvent)}
        onClose={() => setNationalInfoEvent(null)}
        maxWidthClass="sm:max-w-sm"
        ariaLabel={nationalInfoEvent?.title || 'National Event Details'}
      >
        {nationalInfoEvent && (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--color-success-soft)] text-[var(--color-success-text)]">
                  <Flag className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--color-success-text)]">
                    National Event
                  </span>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                    {nationalInfoEvent.title}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setNationalInfoEvent(null)}
                className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                aria-label="Close details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Date:{' '}
              <strong className="text-[var(--text-primary)]">
                {formatDate(new Date(nationalInfoEvent.start), settings.dateFormat, settings.timezone)}
              </strong>
            </p>
            {nationalInfoEvent.description && (
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {nationalInfoEvent.description}
              </p>
            )}
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setNationalInfoEvent(null)}
                className="rounded-lg border border-[var(--input-border)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </MotionModal>
    </div>
  );
});
