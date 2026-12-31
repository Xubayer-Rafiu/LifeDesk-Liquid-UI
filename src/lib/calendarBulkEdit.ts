import { CalendarEvent, EventCategory, RecurrenceRule } from '../types';
import { combineDateAndTime, toLocalDateInputValue, toLocalTimeInputValue } from './datetime';

export type BulkReminderPatch =
  | { mode: 'preset'; minutes: number | null }
  | { mode: 'custom'; date: string; time: string };

export interface EventBulkEditPatch {
  color?: string;
  category?: EventCategory;
  reminder?: BulkReminderPatch;
  allDay?: boolean;
  recurrence?: RecurrenceRule;
  location?: string;
  timezone?: string;
}

/**
 * Applies an opt-in partial patch strictly to the selected editable events.
 * Read-only national events and unselected events are never modified.
 * Unspecified properties in `patch` are preserved verbatim.
 */
export function applyBulkEditToEvents(
  events: CalendarEvent[],
  selectedIds: Iterable<string>,
  patch: EventBulkEditPatch,
  nowIso: string = new Date().toISOString()
): CalendarEvent[] {
  const wanted = new Set(Array.from(selectedIds).filter(Boolean));
  if (wanted.size === 0) return [];

  const hasAnyChange =
    patch.color !== undefined ||
    patch.category !== undefined ||
    patch.reminder !== undefined ||
    patch.allDay !== undefined ||
    patch.recurrence !== undefined ||
    patch.location !== undefined ||
    patch.timezone !== undefined;

  if (!hasAnyChange) return [];

  const updated: CalendarEvent[] = [];

  for (const ev of events) {
    if (!wanted.has(ev.id) || ev.isNationalEvent) continue;

    let nextStart = ev.start;
    let nextEnd = ev.end;
    let nextAllDay = ev.allDay;

    if (patch.allDay !== undefined && patch.allDay !== ev.allDay) {
      const startDt = new Date(ev.start);
      const endDt = new Date(ev.end);
      const startDateKey = toLocalDateInputValue(startDt);
      const endDateKey = toLocalDateInputValue(endDt);
      nextAllDay = patch.allDay;

      if (patch.allDay) {
        nextStart = combineDateAndTime(startDateKey, '00:00').toISOString();
        nextEnd = combineDateAndTime(endDateKey, '23:59').toISOString();
      } else {
        const sTime = toLocalTimeInputValue(startDt);
        const eTime = toLocalTimeInputValue(endDt);
        const isFullDayBounds = sTime === '00:00' && (eTime === '23:59' || eTime === '00:00');
        nextStart = combineDateAndTime(startDateKey, isFullDayBounds ? '09:00' : sTime).toISOString();
        nextEnd = combineDateAndTime(endDateKey, isFullDayBounds ? '10:00' : eTime).toISOString();
      }
    }

    const nextReminder =
      patch.reminder === undefined
        ? {}
        : patch.reminder.mode === 'preset'
        ? {
            reminderMinutes: patch.reminder.minutes,
            reminderDate: null,
            reminderTime: null,
          }
        : {
            reminderMinutes: null,
            reminderDate: patch.reminder.date,
            reminderTime: patch.reminder.time,
          };

    const nextRecurrenceFields =
      patch.recurrence === undefined
        ? {}
        : patch.recurrence === 'none'
        ? { recurrence: 'none' as RecurrenceRule, recurrenceUntil: null }
        : { recurrence: patch.recurrence };

    const nextEvent: CalendarEvent = {
      ...ev,
      start: nextStart,
      end: nextEnd,
      allDay: nextAllDay,
      ...(patch.color !== undefined ? { color: patch.color } : {}),
      ...(patch.category !== undefined ? { category: patch.category } : {}),
      ...nextReminder,
      ...nextRecurrenceFields,
      ...(patch.location !== undefined ? { location: patch.location.trim() } : {}),
      ...(patch.timezone !== undefined ? { timezone: patch.timezone } : {}),
      updatedAt: nowIso,
    };

    updated.push(nextEvent);
  }

  return updated;
}
