import React, { useEffect, useState } from 'react';
import { Bell, Calendar, Globe, MapPin, Plus, Repeat, Tag } from 'lucide-react';
import { RightDrawer } from '../common/RightDrawer';
import { AnimatedSwitch } from '../common/AnimatedSwitch';
import { ColorPickerField } from '../common/ColorPickerField';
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
import { getSupportedTimezones, toLocalDateInputValue } from '../../lib/datetime';
import {
  DATE_INPUT_MAX,
  DATE_INPUT_MIN,
  clampDateInputValue,
  isValidDateString,
  isValidTimeString,
} from '../../lib/inputValidation';
import { EventBulkEditPatch } from '../../lib/calendarBulkEdit';

interface BulkEditEventsModalProps {
  open: boolean;
  selectedEvents: CalendarEvent[];
  settings: AppSettings;
  onUpdateSettings?: (partial: Partial<AppSettings>) => void;
  onApply: (patch: EventBulkEditPatch) => void;
  onClose: () => void;
}

export const BulkEditEventsModal: React.FC<BulkEditEventsModalProps> = ({
  open,
  selectedEvents,
  settings,
  onUpdateSettings,
  onApply,
  onClose,
}) => {
  const [applyColor, setApplyColor] = useState(false);
  const [color, setColor] = useState(EVENT_COLORS[0].value);

  const [applyCategory, setApplyCategory] = useState(false);
  const [category, setCategory] = useState<EventCategory>('Work');
  const [addingCustomCategory, setAddingCustomCategory] = useState(false);
  const [customCategoryDraft, setCustomCategoryDraft] = useState('');
  const [customCategoryError, setCustomCategoryError] = useState('');

  const [applyReminder, setApplyReminder] = useState(false);
  const [reminderMode, setReminderMode] = useState<'preset' | 'custom'>('preset');
  const [reminderMinutes, setReminderMinutes] = useState<number | null>(null);
  const [reminderDate, setReminderDate] = useState('');
  const [reminderTime, setReminderTime] = useState('09:00');

  const [applyAllDay, setApplyAllDay] = useState(false);
  const [allDay, setAllDay] = useState(true);

  const [applyRecurrence, setApplyRecurrence] = useState(false);
  const [recurrence, setRecurrence] = useState<RecurrenceRule>('none');

  const [applyLocation, setApplyLocation] = useState(false);
  const [location, setLocation] = useState('');

  const [applyTimezone, setApplyTimezone] = useState(false);
  const [timezone, setTimezone] = useState(settings.timezone);

  const [error, setError] = useState('');

  const customCategories = normalizeEventCategories(settings.customEventCategories);
  const availableCategories: string[] = [...EVENT_CATEGORIES, ...customCategories];

  useEffect(() => {
    if (!open) return;
    setApplyColor(false);
    setColor(selectedEvents[0]?.color || EVENT_COLORS[0].value);

    setApplyCategory(false);
    setCategory(selectedEvents[0]?.category || 'Work');
    setAddingCustomCategory(false);
    setCustomCategoryDraft('');
    setCustomCategoryError('');

    setApplyReminder(false);
    setReminderMode('preset');
    setReminderMinutes(null);
    setReminderDate(
      selectedEvents[0]
        ? toLocalDateInputValue(new Date(selectedEvents[0].start))
        : toLocalDateInputValue(new Date())
    );
    setReminderTime('09:00');

    setApplyAllDay(false);
    setAllDay(selectedEvents[0]?.allDay ?? true);

    setApplyRecurrence(false);
    setRecurrence('none');

    setApplyLocation(false);
    setLocation('');

    setApplyTimezone(false);
    setTimezone(settings.timezone);

    setError('');
  }, [open, selectedEvents, settings.timezone]);

  const anyFieldEnabled =
    applyColor ||
    applyCategory ||
    applyReminder ||
    applyAllDay ||
    applyRecurrence ||
    applyLocation ||
    applyTimezone;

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
      setCategory(existingMatch);
      setApplyCategory(true);
      setCustomCategoryDraft('');
      setCustomCategoryError('');
      setAddingCustomCategory(false);
      return;
    }
    const nextCustom = normalizeEventCategories([...customCategories, trimmed]);
    onUpdateSettings?.({ customEventCategories: nextCustom });
    setCategory(trimmed);
    setApplyCategory(true);
    setCustomCategoryDraft('');
    setCustomCategoryError('');
    setAddingCustomCategory(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!anyFieldEnabled) {
      setError('Select at least one property to update.');
      return;
    }

    if (applyReminder && reminderMode === 'custom') {
      if (!isValidDateString(reminderDate)) {
        setError('Please enter a valid reminder date (YYYY-MM-DD).');
        return;
      }
      if (!isValidTimeString(reminderTime)) {
        setError('Please enter a valid reminder time (HH:MM).');
        return;
      }
    }

    setError('');
    const patch: EventBulkEditPatch = {};
    if (applyColor) patch.color = color;
    if (applyCategory) patch.category = category;
    if (applyReminder) {
      patch.reminder =
        reminderMode === 'custom'
          ? { mode: 'custom', date: reminderDate, time: reminderTime }
          : { mode: 'preset', minutes: reminderMinutes };
    }
    if (applyAllDay) patch.allDay = allDay;
    if (applyRecurrence) patch.recurrence = recurrence;
    if (applyLocation) patch.location = location;
    if (applyTimezone) patch.timezone = timezone;

    onApply(patch);
    onClose();
  };

  const inputClass =
    'w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none disabled:opacity-50';

  const count = selectedEvents.length;

  return (
    <RightDrawer
      open={open}
      onClose={onClose}
      title={`Bulk Edit (${count})`}
      subtitle="Only checked properties will be updated. Unchecked fields keep each event's existing value."
      ariaLabel={`Bulk edit ${count} selected events`}
      widthClass="sm:w-[460px]"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--input-border)] px-3.5 py-2 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="calendar-bulk-edit-form"
            disabled={!anyFieldEnabled || count === 0}
            className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            Apply to {count} Event{count === 1 ? '' : 's'}
          </button>
        </div>
      }
    >
      <form id="calendar-bulk-edit-form" onSubmit={handleSubmit} className="space-y-4">
        {/* Selected Events Summary */}
        <div className="rounded-xl border border-[var(--border-muted)] bg-[var(--surface-elevated)]/55 p-3">
          <div className="text-[11px] font-semibold text-[var(--text-primary)]">
            Selected events ({count})
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {selectedEvents.slice(0, 6).map((ev) => (
              <span
                key={ev.id}
                className="inline-flex max-w-[180px] items-center gap-1.5 rounded-md border border-[var(--border-muted)] bg-[var(--surface-card)] px-2 py-0.5 text-[11px] text-[var(--text-primary)]"
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: ev.color }}
                  aria-hidden="true"
                />
                <span className="truncate">{ev.title}</span>
              </span>
            ))}
            {count > 6 && (
              <span className="inline-flex items-center rounded-md bg-[var(--surface-card)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                +{count - 6} more
              </span>
            )}
          </div>
        </div>

        {error && (
          <p className="rounded-lg border border-[var(--color-error-border)] bg-[var(--color-error-soft)] px-3 py-2 text-xs text-[var(--color-error-text)]">
            {error}
          </p>
        )}

        {/* Color */}
        <div className="rounded-xl border border-[var(--border-muted)] p-3 space-y-2.5">
          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={applyColor}
              onChange={(e) => setApplyColor(e.target.checked)}
              className="h-4 w-4 rounded border-[var(--input-border)] accent-[var(--accent-primary)]"
            />
            <span>Change event color</span>
          </label>
          <div className={applyColor ? '' : 'opacity-45 pointer-events-none'}>
            <ColorPickerField
              value={color}
              onChange={(hex) => {
                setColor(hex);
                setApplyColor(true);
              }}
              onCommit={(hex) => {
                setColor(hex);
                setApplyColor(true);
              }}
              presets={EVENT_COLORS.map((c) => ({ value: c.value, label: c.name }))}
              inlineWithPresets
              ariaLabel="Bulk event color"
              presetSizeClass="h-6 w-6 rounded-full"
              swatchShapeClass="rounded-full"
            />
          </div>
        </div>

        {/* Category */}
        <div className="rounded-xl border border-[var(--border-muted)] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={applyCategory}
                onChange={(e) => setApplyCategory(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--input-border)] accent-[var(--accent-primary)]"
              />
              <Tag className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <span>Change category</span>
            </label>
            {onUpdateSettings && (
              <button
                type="button"
                onClick={() => {
                  setAddingCustomCategory((prev) => !prev);
                  setCustomCategoryError('');
                }}
                className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                {addingCustomCategory ? 'Close' : 'Custom'}
              </button>
            )}
          </div>
          <select
            value={category}
            disabled={!applyCategory}
            onChange={(e) => setCategory(e.target.value as EventCategory)}
            aria-label="Bulk event category"
            className={inputClass}
          >
            {availableCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          {addingCustomCategory && (
            <div className="space-y-1">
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
                    }
                  }}
                  placeholder="New category name"
                  aria-label="New custom category name"
                  className="h-8 flex-1 min-w-0 rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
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
                <p className="text-[11px] text-[var(--color-error-text)]">{customCategoryError}</p>
              )}
            </div>
          )}
        </div>

        {/* Reminder */}
        <div className="rounded-xl border border-[var(--border-muted)] p-3 space-y-2.5">
          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={applyReminder}
              onChange={(e) => setApplyReminder(e.target.checked)}
              className="h-4 w-4 rounded border-[var(--input-border)] accent-[var(--accent-primary)]"
            />
            <Bell className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <span>Change reminder</span>
          </label>
          <select
            disabled={!applyReminder}
            value={
              reminderMode === 'custom'
                ? 'custom'
                : reminderMinutes === null
                ? 'none'
                : String(reminderMinutes)
            }
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'custom') {
                setReminderMode('custom');
                setReminderMinutes(null);
              } else {
                setReminderMode('preset');
                setReminderMinutes(val === 'none' ? null : Number(val));
              }
            }}
            aria-label="Bulk event reminder"
            className={inputClass}
          >
            {REMINDER_OPTIONS.map((opt) => (
              <option key={opt.label} value={opt.value === null ? 'none' : String(opt.value)}>
                {opt.label}
              </option>
            ))}
            <option value="custom">Custom date &amp; time…</option>
          </select>
          {applyReminder && reminderMode === 'custom' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="date"
                min={DATE_INPUT_MIN}
                max={DATE_INPUT_MAX}
                value={reminderDate}
                onChange={(e) => setReminderDate(clampDateInputValue(e.target.value))}
                aria-label="Bulk reminder date"
                className={inputClass}
              />
              <input
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
                aria-label="Bulk reminder time"
                className={`${inputClass} font-mono`}
              />
            </div>
          )}
        </div>

        {/* All-day */}
        <div className="rounded-xl border border-[var(--border-muted)] p-3 flex items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={applyAllDay}
              onChange={(e) => setApplyAllDay(e.target.checked)}
              className="h-4 w-4 rounded border-[var(--input-border)] accent-[var(--accent-primary)]"
            />
            <Calendar className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <span>Change all-day setting</span>
          </label>
          <div className={`flex items-center gap-2 ${applyAllDay ? '' : 'opacity-45'}`}>
            <span className="text-[11px] text-[var(--text-secondary)]">
              {allDay ? 'All-day' : 'Timed'}
            </span>
            <AnimatedSwitch
              id="bulk-edit-all-day-switch"
              size="sm"
              checked={allDay}
              onChange={(checked) => {
                setAllDay(checked);
                setApplyAllDay(true);
              }}
            />
          </div>
        </div>

        {/* Repeat */}
        <div className="rounded-xl border border-[var(--border-muted)] p-3 space-y-2.5">
          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={applyRecurrence}
              onChange={(e) => setApplyRecurrence(e.target.checked)}
              className="h-4 w-4 rounded border-[var(--input-border)] accent-[var(--accent-primary)]"
            />
            <Repeat className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <span>Change repeat rule</span>
          </label>
          <select
            disabled={!applyRecurrence}
            value={recurrence}
            onChange={(e) => setRecurrence(e.target.value as RecurrenceRule)}
            aria-label="Bulk repeat rule"
            className={inputClass}
          >
            <option value="none">Does not repeat</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </select>
        </div>

        {/* Location */}
        <div className="rounded-xl border border-[var(--border-muted)] p-3 space-y-2.5">
          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={applyLocation}
              onChange={(e) => setApplyLocation(e.target.checked)}
              className="h-4 w-4 rounded border-[var(--input-border)] accent-[var(--accent-primary)]"
            />
            <MapPin className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <span>Change location</span>
          </label>
          <input
            type="text"
            disabled={!applyLocation}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Leave blank to clear location"
            aria-label="Bulk event location"
            className={inputClass}
          />
        </div>

        {/* Time zone */}
        <div className="rounded-xl border border-[var(--border-muted)] p-3 space-y-2.5">
          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={applyTimezone}
              onChange={(e) => setApplyTimezone(e.target.checked)}
              className="h-4 w-4 rounded border-[var(--input-border)] accent-[var(--accent-primary)]"
            />
            <Globe className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <span>Change time zone</span>
          </label>
          <select
            disabled={!applyTimezone}
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            aria-label="Bulk event time zone"
            className={inputClass}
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
