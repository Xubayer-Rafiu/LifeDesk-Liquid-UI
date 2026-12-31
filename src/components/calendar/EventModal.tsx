import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Bell, Cake, Calendar, CalendarPlus, MapPin, Plus, Repeat, Trash2, X } from 'lucide-react';
import { RightDrawer } from '../common/RightDrawer';
import { AnimatedSwitch } from '../common/AnimatedSwitch';
import { ColorPickerField } from '../common/ColorPickerField';
import { SPRING_CONTROL, VIEW_TRANSITION } from '../../lib/motion';
import {
  AppSettings,
  CalendarEvent,
  EVENT_CATEGORIES,
  EVENT_COLORS,
  EventCategory,
  REMINDER_OPTIONS,
  RecurrenceRule,
  normalizeEventCategories,
} from '../../types';
import {
  addDays,
  combineDateAndTime,
  formatDate,
  getSupportedTimezones,
  toLocalDateInputValue,
  toLocalTimeInputValue,
} from '../../lib/datetime';
import {
  DATE_INPUT_MAX,
  DATE_INPUT_MIN,
  clampDateInputValue,
  isValidDateString,
  isValidTimeString,
} from '../../lib/inputValidation';
import { generateId } from '../../lib/db';

const BIRTHDAY_COLOR = '#E11D48';

interface EventModalProps {
  open: boolean;
  initialEvent: CalendarEvent | null;
  defaultDate?: Date;
  defaultDates?: string[];
  settings: AppSettings;
  onUpdateSettings?: (partial: Partial<AppSettings>) => void;
  onSave: (event: CalendarEvent) => void;
  onDelete?: (id: string) => void;
  onClose: () => void;
}

export const EventModal: React.FC<EventModalProps> = ({
  open,
  initialEvent,
  defaultDate,
  defaultDates,
  settings,
  onUpdateSettings,
  onSave,
  onDelete,
  onClose,
}) => {
  const prefersReduced = useReducedMotion();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [allDay, setAllDay] = useState(true);
  const [startDate, setStartDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endDate, setEndDate] = useState('');
  const [endTime, setEndTime] = useState('10:00');
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [showMultiDatePicker, setShowMultiDatePicker] = useState(false);
  const [extraDateDraft, setExtraDateDraft] = useState('');
  const [color, setColor] = useState(EVENT_COLORS[0].value);
  const [category, setCategory] = useState<EventCategory>('Work');
  const [addingCustomCategory, setAddingCustomCategory] = useState(false);
  const [customCategoryDraft, setCustomCategoryDraft] = useState('');
  const [customCategoryError, setCustomCategoryError] = useState('');
  const [reminderMinutes, setReminderMinutes] = useState<number | null>(null);
  const [reminderMode, setReminderMode] = useState<'preset' | 'custom'>('preset');
  const [reminderDate, setReminderDate] = useState('');
  const [reminderTime, setReminderTime] = useState('09:00');
  const [recurrence, setRecurrence] = useState<RecurrenceRule>('none');
  const [recurrenceUntil, setRecurrenceUntil] = useState('');
  const [timezone, setTimezone] = useState(settings.timezone);
  const [error, setError] = useState('');

  const customCategories = normalizeEventCategories(settings.customEventCategories);
  const availableCategories: string[] = [...EVENT_CATEGORIES, ...customCategories];
  if (
    category &&
    !availableCategories.some((c) => c.toLowerCase() === category.toLowerCase())
  ) {
    availableCategories.push(category);
  }

  const isBirthday = category === 'Birthday';

  useEffect(() => {
    if (!open) return;
    setError('');
    setAddingCustomCategory(false);
    setCustomCategoryDraft('');
    setCustomCategoryError('');
    if (initialEvent) {
      const s = new Date(initialEvent.start);
      const e = new Date(initialEvent.end);
      const startKey = toLocalDateInputValue(s);
      const initDates =
        Array.isArray(initialEvent.selectedDates) && initialEvent.selectedDates.length > 0
          ? Array.from(new Set(initialEvent.selectedDates.filter(isValidDateString))).sort()
          : [startKey];

      setTitle(initialEvent.title);
      setDescription(initialEvent.description);
      setLocation(initialEvent.location);
      setAllDay(initialEvent.allDay);
      setStartDate(initDates[0] || startKey);
      setStartTime(toLocalTimeInputValue(s));
      setEndDate(toLocalDateInputValue(e));
      setEndTime(toLocalTimeInputValue(e));
      setSelectedDates(initDates);
      setShowMultiDatePicker(initDates.length > 1);
      setExtraDateDraft('');
      setColor(initialEvent.color);
      setCategory(initialEvent.category);

      if (initialEvent.reminderDate && initialEvent.reminderTime) {
        setReminderMode('custom');
        setReminderDate(initialEvent.reminderDate);
        setReminderTime(initialEvent.reminderTime);
        setReminderMinutes(null);
      } else {
        setReminderMode('preset');
        setReminderMinutes(initialEvent.reminderMinutes);
        setReminderDate(startKey);
        setReminderTime('09:00');
      }

      setRecurrence(initialEvent.recurrence);
      setRecurrenceUntil(initialEvent.recurrenceUntil || '');
      setTimezone(initialEvent.timezone || settings.timezone);
    } else {
      const validDefaults = Array.isArray(defaultDates)
        ? Array.from(new Set(defaultDates.filter(isValidDateString))).sort()
        : [];
      const base = defaultDate ? new Date(defaultDate) : new Date();
      if (!defaultDate) {
        base.setMinutes(0, 0, 0);
        base.setHours(base.getHours() + 1);
      }
      const end = new Date(base.getTime() + 60 * 60 * 1000);
      const fallbackStartKey = toLocalDateInputValue(base);
      const initialMulti = validDefaults.length > 0 ? validDefaults : [fallbackStartKey];
      const primaryKey = initialMulti[0];

      setTitle('');
      setDescription('');
      setLocation('');
      setAllDay(true);
      setStartDate(primaryKey);
      setStartTime(toLocalTimeInputValue(base));
      setEndDate(primaryKey);
      setEndTime(toLocalTimeInputValue(end));
      setSelectedDates(initialMulti);
      setShowMultiDatePicker(validDefaults.length > 1);
      setExtraDateDraft('');
      setColor(EVENT_COLORS[0].value);
      setCategory('Work');
      setReminderMode('preset');
      setReminderMinutes(null);
      setReminderDate(primaryKey);
      setReminderTime('09:00');
      setRecurrence('none');
      setRecurrenceUntil('');
      setTimezone(settings.timezone);
    }
  }, [open, initialEvent, defaultDate, defaultDates, settings.timezone]);

  const selectBirthdayMode = () => {
    setCategory('Birthday');
    setAllDay(true);
    setEndDate(startDate);
    setShowMultiDatePicker(false);
    if (startDate && isValidDateString(startDate)) {
      setSelectedDates([startDate]);
    }
    if (recurrence !== 'yearly') {
      setRecurrence('yearly');
    }
    if (!initialEvent && color === EVENT_COLORS[0].value) {
      setColor(BIRTHDAY_COLOR);
    }
  };

  const handleCategoryChange = (nextCategory: EventCategory) => {
    if (nextCategory === 'Birthday') {
      selectBirthdayMode();
      return;
    }
    setCategory(nextCategory);
  };

  const handleAddCustomCategory = () => {
    const trimmed = customCategoryDraft.trim();
    if (!trimmed) {
      setCustomCategoryError('Enter a category name.');
      return;
    }
    const existingMatch = availableCategories.find(
      (c) => c.toLowerCase() === trimmed.toLowerCase()
    );
    if (existingMatch) {
      handleCategoryChange(existingMatch);
      setCustomCategoryDraft('');
      setCustomCategoryError('');
      setAddingCustomCategory(false);
      return;
    }
    const nextCustom = normalizeEventCategories([...customCategories, trimmed]);
    onUpdateSettings?.({ customEventCategories: nextCustom });
    handleCategoryChange(trimmed);
    setCustomCategoryDraft('');
    setCustomCategoryError('');
    setAddingCustomCategory(false);
  };

  const handleEventTypeSwitch = (type: 'event' | 'birthday') => {
    if (type === 'birthday') {
      selectBirthdayMode();
      return;
    }
    if (category === 'Birthday') {
      setCategory('Work');
      if (!initialEvent && color === BIRTHDAY_COLOR) {
        setColor(EVENT_COLORS[0].value);
      }
    }
  };

  const handleAddSelectedDate = (rawDate: string) => {
    const clean = clampDateInputValue(rawDate);
    if (!isValidDateString(clean)) {
      setError('Please choose a valid 4-digit year date.');
      return;
    }
    setError('');
    setSelectedDates((prev) => {
      const base = prev.length > 0 ? prev : isValidDateString(startDate) ? [startDate] : [];
      const next = Array.from(new Set([...base, clean])).sort();
      setStartDate(next[0]);
      if (next.length > 1) {
        setEndDate(next[0]);
        setRecurrence('none');
      }
      return next;
    });
    setExtraDateDraft('');
  };

  const handleRemoveSelectedDate = (dateKey: string) => {
    setSelectedDates((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((d) => d !== dateKey);
      setStartDate(next[0]);
      setEndDate(next[0]);
      if (next.length <= 1) {
        setShowMultiDatePicker(false);
      }
      return next;
    });
  };

  const handleReminderSelectChange = (val: string) => {
    if (val === 'custom') {
      setReminderMode('custom');
      setReminderMinutes(null);
      if (!isValidDateString(reminderDate)) {
        if (isValidDateString(startDate)) {
          const [y, m, d] = startDate.split('-').map(Number);
          setReminderDate(toLocalDateInputValue(addDays(new Date(y, m - 1, d), -1)));
        } else {
          setReminderDate(toLocalDateInputValue(new Date()));
        }
      }
      if (!isValidTimeString(reminderTime)) {
        setReminderTime('09:00');
      }
      return;
    }
    setReminderMode('preset');
    setReminderMinutes(val === 'none' ? null : Number(val));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError(
        isBirthday
          ? 'Please enter a name or title for this birthday.'
          : 'Please enter an event title.'
      );
      return;
    }

    const activeMultiDates =
      !isBirthday && selectedDates.length > 1
        ? Array.from(new Set(selectedDates.filter(isValidDateString))).sort()
        : [];
    const primaryDate = activeMultiDates[0] || startDate;

    if (!isValidDateString(primaryDate)) {
      setError('Please enter a valid date with a 4-digit year (YYYY-MM-DD).');
      return;
    }

    const effectiveEndDate =
      isBirthday && allDay
        ? primaryDate
        : activeMultiDates.length > 1
        ? primaryDate
        : endDate || primaryDate;

    if (!isValidDateString(effectiveEndDate)) {
      setError('Please enter a valid end date with a 4-digit year (YYYY-MM-DD).');
      return;
    }

    if (!allDay && (!isValidTimeString(startTime) || !isValidTimeString(endTime))) {
      setError('Please enter valid start and end times (HH:MM).');
      return;
    }

    if (recurrence !== 'none' && !isBirthday && recurrenceUntil && !isValidDateString(recurrenceUntil)) {
      setError('Please enter a valid Repeat Until date (YYYY-MM-DD).');
      return;
    }

    if (reminderMode === 'custom') {
      if (!isValidDateString(reminderDate)) {
        setError('Please enter a valid reminder date with a 4-digit year.');
        return;
      }
      if (!isValidTimeString(reminderTime)) {
        setError('Please enter a valid reminder time (HH:MM).');
        return;
      }
    }

    const startDt = allDay
      ? combineDateAndTime(primaryDate, '00:00')
      : combineDateAndTime(primaryDate, startTime);
    const endDt = allDay
      ? combineDateAndTime(effectiveEndDate, '23:59')
      : combineDateAndTime(effectiveEndDate, endTime);

    if (endDt < startDt) {
      setError(
        activeMultiDates.length > 1
          ? 'End time must be after start time.'
          : 'End date/time must be after start date/time.'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const effectiveRecurrence = activeMultiDates.length > 1 ? 'none' : recurrence;
    const event: CalendarEvent = {
      id: initialEvent?.id || generateId(),
      title: trimmed,
      description: description.trim(),
      location: location.trim(),
      start: startDt.toISOString(),
      end: endDt.toISOString(),
      allDay,
      color,
      category,
      reminderMinutes: reminderMode === 'custom' ? null : reminderMinutes,
      reminderDate: reminderMode === 'custom' ? reminderDate : null,
      reminderTime: reminderMode === 'custom' ? reminderTime : null,
      selectedDates: activeMultiDates.length > 1 ? activeMultiDates : undefined,
      recurrence: effectiveRecurrence,
      recurrenceUntil:
        effectiveRecurrence !== 'none' && recurrenceUntil ? recurrenceUntil : null,
      timezone,
      createdAt: initialEvent?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    onSave(event);
    onClose();
  };

  const drawerTitle = initialEvent
    ? isBirthday
      ? 'Edit Birthday'
      : 'Edit Event'
    : isBirthday
    ? 'New Birthday'
    : 'New Event';

  const submitLabel = initialEvent
    ? 'Save Changes'
    : isBirthday
    ? 'Create Birthday'
    : 'Create Event';

  const inputClass =
    'w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--focus-ring)] focus:outline-none';

  const isMultiDateActive = !isBirthday && (showMultiDatePicker || selectedDates.length > 1);

  return (
    <RightDrawer
      open={open}
      onClose={onClose}
      title={drawerTitle}
      subtitle="Update schedule details while keeping your calendar visible."
      ariaLabel={drawerTitle}
      widthClass="sm:w-[460px]"
      footer={
        <div className="flex items-center justify-between gap-2">
          {initialEvent && onDelete ? (
            <button
              type="button"
              onClick={() => {
                onDelete(initialEvent.id);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-[var(--color-error-text)] hover:bg-[var(--color-error-soft)] transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--input-border)] px-3.5 py-2 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="calendar-event-drawer-form"
              className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors cursor-pointer"
            >
              {submitLabel}
            </button>
          </div>
        </div>
      }
    >
      <form
        id="calendar-event-drawer-form"
        onSubmit={handleSubmit}
        className="space-y-4"
      >
        {/* Event Type Toggle: Event | Birthday */}
        <div
          role="radiogroup"
          aria-label="Event type"
          className="relative grid grid-cols-2 gap-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-elevated)] p-1"
        >
          <button
            type="button"
            role="radio"
            aria-checked={!isBirthday}
            onClick={() => handleEventTypeSwitch('event')}
            className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              !isBirthday
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {!isBirthday && (
              <motion.span
                layoutId="event-type-pill"
                transition={prefersReduced ? { duration: 0 } : SPRING_CONTROL}
                className="absolute inset-0 -z-10 rounded-md bg-[var(--surface-card)] shadow-sm"
              />
            )}
            <Calendar className="h-3.5 w-3.5" />
            Event
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={isBirthday}
            onClick={() => handleEventTypeSwitch('birthday')}
            className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              isBirthday
                ? 'text-[#E11D48]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {isBirthday && (
              <motion.span
                layoutId="event-type-pill"
                transition={prefersReduced ? { duration: 0 } : SPRING_CONTROL}
                className="absolute inset-0 -z-10 rounded-md bg-[var(--surface-card)] shadow-sm"
              />
            )}
            <Cake className="h-3.5 w-3.5" />
            Birthday
          </button>
        </div>

        <div>
          <input
            type="text"
            data-autofocus
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError('');
            }}
            placeholder={isBirthday ? "e.g. Mom's Birthday" : 'Event title'}
            className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-sm font-medium text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--focus-ring)] focus:outline-none"
          />
          {error && <p className="mt-1 text-xs text-[var(--color-error-text)]">{error}</p>}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <div className="inline-flex items-center gap-2 text-xs text-[var(--text-strong)]">
              <AnimatedSwitch
                id="event-all-day-switch"
                size="sm"
                checked={allDay}
                onChange={(checked) => {
                  setAllDay(checked);
                  if (checked && isBirthday) {
                    setEndDate(startDate);
                  }
                }}
              />
              <label htmlFor="event-all-day-switch" className="cursor-pointer">
                All-day event
              </label>
            </div>

            {isBirthday && (
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-strong)]">
                <AnimatedSwitch
                  id="event-repeat-yearly-switch"
                  size="sm"
                  checked={recurrence === 'yearly'}
                  onChange={(checked) => setRecurrence(checked ? 'yearly' : 'none')}
                />
                <label htmlFor="event-repeat-yearly-switch" className="cursor-pointer">
                  Repeat every year
                </label>
              </div>
            )}
          </div>

          {!isBirthday && (
            <button
              type="button"
              onClick={() => {
                setShowMultiDatePicker((v) => !v);
                if (!showMultiDatePicker && selectedDates.length === 0 && isValidDateString(startDate)) {
                  setSelectedDates([startDate]);
                }
              }}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--input-border)] bg-[var(--surface-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              <CalendarPlus className="h-3 w-3" />
              {selectedDates.length > 1
                ? `${selectedDates.length} dates`
                : showMultiDatePicker
                ? 'Single date'
                : 'Multiple dates'}
            </button>
          )}
        </div>

        {/* DATE SELECTION SECTION */}
        <AnimatePresence mode="wait" initial={false}>
          {isBirthday && allDay ? (
            <motion.div
              key="event-date-birthday"
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -3 }}
              transition={prefersReduced ? { duration: 0 } : VIEW_TRANSITION}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Birthday date
                </label>
                <input
                  type="date"
                  min={DATE_INPUT_MIN}
                  max={DATE_INPUT_MAX}
                  required
                  value={startDate}
                  onChange={(e) => {
                    const next = clampDateInputValue(e.target.value);
                    setStartDate(next);
                    setEndDate(next);
                    if (next) setSelectedDates([next]);
                  }}
                  className={inputClass}
                />
                {recurrence === 'yearly' && (
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                    Repeats annually on the same month and day without duplicating events.
                  </p>
                )}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="event-date-standard"
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -3 }}
              transition={prefersReduced ? { duration: 0 } : VIEW_TRANSITION}
              className="space-y-3"
            >
              {isMultiDateActive ? (
                <div className="space-y-2 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-elevated)]/55 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--text-primary)]">
                      Selected dates ({selectedDates.length})
                    </span>
                    {selectedDates.length > 1 && (
                      <span className="text-[10px] text-[var(--text-secondary)]">
                        Applies event to every listed date
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {selectedDates.map((dk) => {
                      const [y, m, d] = dk.split('-').map(Number);
                      const label = isValidDateString(dk)
                        ? formatDate(new Date(y, m - 1, d), settings.dateFormat)
                        : dk;
                      return (
                        <span
                          key={dk}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--accent-primary)]/40 bg-[var(--surface-card)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)]"
                        >
                          <span>{label}</span>
                          {selectedDates.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveSelectedDate(dk)}
                              aria-label={`Remove ${label}`}
                              className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--color-error-text)] cursor-pointer"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </span>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="date"
                      min={DATE_INPUT_MIN}
                      max={DATE_INPUT_MAX}
                      value={extraDateDraft}
                      onChange={(e) => setExtraDateDraft(clampDateInputValue(e.target.value))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && extraDateDraft) {
                          e.preventDefault();
                          handleAddSelectedDate(extraDateDraft);
                        }
                      }}
                      aria-label="Add another event date"
                      className={inputClass}
                    />
                    <button
                      type="button"
                      disabled={!extraDateDraft}
                      onClick={() => handleAddSelectedDate(extraDateDraft)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-2.5 py-1.5 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                      Start date
                    </label>
                    <input
                      type="date"
                      min={DATE_INPUT_MIN}
                      max={DATE_INPUT_MAX}
                      required
                      value={startDate}
                      onChange={(e) => {
                        const next = clampDateInputValue(e.target.value);
                        setStartDate(next);
                        if (next) setSelectedDates([next]);
                        if (next && (!endDate || endDate < next)) {
                          setEndDate(next);
                        }
                      }}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                      End date
                    </label>
                    <input
                      type="date"
                      min={DATE_INPUT_MIN}
                      max={DATE_INPUT_MAX}
                      required
                      value={endDate}
                      onChange={(e) => setEndDate(clampDateInputValue(e.target.value))}
                      className={inputClass}
                    />
                  </div>
                </div>
              )}

              {/* TIME SELECTION SECTION DIRECTLY UNDERNEATH DATE SELECTION */}
              {!allDay && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                      Start time
                    </label>
                    <input
                      type="time"
                      required
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                      End time
                    </label>
                    <input
                      type="time"
                      required
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Category
              </label>
              {onUpdateSettings && (
                <button
                  type="button"
                  onClick={() => {
                    setAddingCustomCategory((prev) => !prev);
                    setCustomCategoryError('');
                  }}
                  aria-expanded={addingCustomCategory}
                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  {addingCustomCategory ? 'Close' : 'Custom'}
                </button>
              )}
            </div>
            <select
              value={category}
              onChange={(e) => handleCategoryChange(e.target.value as EventCategory)}
              aria-label="Event category"
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
            >
              {availableCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            {addingCustomCategory && (
              <div className="mt-1.5 space-y-1">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={customCategoryDraft}
                    onChange={(e) => {
                      setCustomCategoryDraft(e.target.value);
                      if (customCategoryError) setCustomCategoryError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomCategory();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setAddingCustomCategory(false);
                        setCustomCategoryError('');
                      }
                    }}
                    placeholder="New category name"
                    aria-label="New custom category name"
                    className="h-8 flex-1 min-w-0 rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--focus-ring)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomCategory}
                    className="h-8 shrink-0 rounded-lg bg-[var(--accent-primary)] px-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
                  >
                    Add
                  </button>
                </div>
                {customCategoryError && (
                  <p className="text-[11px] text-[var(--color-error-text)]">
                    {customCategoryError}
                  </p>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Color
            </label>
            <ColorPickerField
              value={color}
              onChange={setColor}
              onCommit={setColor}
              presets={EVENT_COLORS.map((c) => ({ value: c.value, label: c.name }))}
              inlineWithPresets
              ariaLabel="Event color"
              presetSizeClass="h-6 w-6 rounded-full"
              swatchShapeClass="rounded-full"
              className="py-1"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {!isBirthday && selectedDates.length <= 1 && (
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] mb-1">
                <Repeat className="h-3.5 w-3.5" />
                Repeat
              </label>
              <select
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value as RecurrenceRule)}
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
              >
                <option value="none">Does not repeat</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
          )}

          <div className={isBirthday || selectedDates.length > 1 ? 'sm:col-span-2' : ''}>
            <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] mb-1">
              <Bell className="h-3.5 w-3.5" />
              Reminder
            </label>
            <select
              value={
                reminderMode === 'custom'
                  ? 'custom'
                  : reminderMinutes === null
                  ? 'none'
                  : String(reminderMinutes)
              }
              onChange={(e) => handleReminderSelectChange(e.target.value)}
              className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
            >
              {REMINDER_OPTIONS.map((opt) => (
                <option key={opt.label} value={opt.value === null ? 'none' : String(opt.value)}>
                  {opt.label}
                </option>
              ))}
              <option value="custom">Custom date &amp; time…</option>
            </select>
          </div>
        </div>

        {/* CUSTOM REMINDER DATE & TIME (unrestricted — supports past & earlier dates) */}
        {reminderMode === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-elevated)]/55 p-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Reminder date
              </label>
              <input
                type="date"
                min={DATE_INPUT_MIN}
                max={DATE_INPUT_MAX}
                required
                value={reminderDate}
                onChange={(e) => setReminderDate(clampDateInputValue(e.target.value))}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Reminder time
              </label>
              <input
                type="time"
                required
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>
        )}

        {recurrence !== 'none' && !isBirthday && selectedDates.length <= 1 && (
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Repeat until (optional)
            </label>
            <input
              type="date"
              min={DATE_INPUT_MIN}
              max={DATE_INPUT_MAX}
              value={recurrenceUntil}
              onChange={(e) => setRecurrenceUntil(clampDateInputValue(e.target.value))}
              className={inputClass}
            />
          </div>
        )}

        <div>
          <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] mb-1">
            <MapPin className="h-3.5 w-3.5" />
            Location
          </label>
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Office, room, address, or meeting link"
            className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--focus-ring)] focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            Description
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={
              isBirthday
                ? 'Gift ideas, celebration notes...'
                : 'Notes, agenda, or context...'
            }
            className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--focus-ring)] focus:outline-none resize-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            Time zone
          </label>
          <select
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
          >
            {getSupportedTimezones().map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </div>
      </form>
    </RightDrawer>
  );
};
