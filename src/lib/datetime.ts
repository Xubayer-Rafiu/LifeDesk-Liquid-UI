import { CalendarEvent, DateFormatOption, EventOccurrence, TimeFormat } from '../types';

const FALLBACK_TIMEZONES: string[] = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'America/Sao_Paulo',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Amsterdam',
  'Europe/Zurich',
  'Africa/Cairo',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Dhaka',
  'Asia/Bangkok',
  'Asia/Singapore',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Australia/Sydney',
  'Pacific/Auckland',
];

let cachedTimezones: string[] | null = null;

export function getSupportedTimezones(): string[] {
  if (cachedTimezones) return cachedTimezones;
  try {
    const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
    if (intl.supportedValuesOf) {
      cachedTimezones = intl.supportedValuesOf('timeZone');
      return cachedTimezones;
    }
  } catch {
    // fallback
  }
  cachedTimezones = FALLBACK_TIMEZONES;
  return cachedTimezones;
}

const MAX_FORMATTER_CACHE = 64;
const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getCachedFormatter(
  cacheKey: string,
  opts: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  let fmt = formatterCache.get(cacheKey);
  if (!fmt) {
    if (formatterCache.size >= MAX_FORMATTER_CACHE) {
      const oldestKey = formatterCache.keys().next().value;
      if (oldestKey !== undefined) formatterCache.delete(oldestKey);
    }
    fmt = new Intl.DateTimeFormat('en-US', opts);
    formatterCache.set(cacheKey, fmt);
  }
  return fmt;
}

export function formatTime(
  date: Date,
  timeFormat: TimeFormat,
  timezone?: string,
  showSeconds = false
): string {
  const tzKey = timezone || '';
  const key = `t|${timeFormat}|${showSeconds ? 1 : 0}|${tzKey}`;
  const opts: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
    ...(showSeconds ? { second: '2-digit' } : {}),
    hour12: timeFormat === '12h',
    ...(timezone ? { timeZone: timezone } : {}),
  };
  try {
    return getCachedFormatter(key, opts).format(date);
  } catch {
    const fallbackKey = `t|${timeFormat}|${showSeconds ? 1 : 0}|`;
    return getCachedFormatter(fallbackKey, { ...opts, timeZone: undefined }).format(date);
  }
}

export function getTimeParts(
  date: Date,
  timeFormat: TimeFormat,
  timezone?: string
): { main: string; seconds: string; period: string } {
  const key = `tp|${timeFormat}|${timezone || ''}`;
  const opts: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: timeFormat === '12h',
    ...(timezone ? { timeZone: timezone } : {}),
  };
  try {
    const parts = getCachedFormatter(key, opts).formatToParts(date);
    const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
    const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
    const second = parts.find((p) => p.type === 'second')?.value ?? '00';
    const period = parts.find((p) => p.type === 'dayPeriod')?.value ?? '';
    return { main: `${hour}:${minute}`, seconds: second, period };
  } catch {
    const h = date.getHours();
    const m = String(date.getMinutes()).padStart(2, '0');
    const s = String(date.getSeconds()).padStart(2, '0');
    if (timeFormat === '12h') {
      const p = h >= 12 ? 'PM' : 'AM';
      const h12 = String(h % 12 || 12).padStart(2, '0');
      return { main: `${h12}:${m}`, seconds: s, period: p };
    }
    return { main: `${String(h).padStart(2, '0')}:${m}`, seconds: s, period: '' };
  }
}

export function formatDate(
  date: Date,
  dateFormat: DateFormatOption,
  timezone?: string
): string {
  const tzKey = timezone || '';
  try {
    if (dateFormat === 'MMM D, YYYY') {
      return getCachedFormatter(`dl|${tzKey}`, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        ...(timezone ? { timeZone: timezone } : {}),
      }).format(date);
    }

    const parts = getCachedFormatter(`dp|${tzKey}`, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      ...(timezone ? { timeZone: timezone } : {}),
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value ?? '';
    const m = parts.find((p) => p.type === 'month')?.value ?? '';
    const d = parts.find((p) => p.type === 'day')?.value ?? '';

    if (dateFormat === 'YYYY-MM-DD') return `${y}-${m}-${d}`;
    if (dateFormat === 'DD/MM/YYYY') return `${d}/${m}/${y}`;
    return `${m}/${d}/${y}`;
  } catch {
    return date.toLocaleDateString();
  }
}

export function formatWeekdayAndDate(date: Date, dateFormat: DateFormatOption, timezone?: string): string {
  try {
    const weekday = getCachedFormatter(`wd|${timezone || ''}`, {
      weekday: 'long',
      ...(timezone ? { timeZone: timezone } : {}),
    }).format(date);
    return `${weekday}, ${formatDate(date, dateFormat, timezone)}`;
  } catch {
    return date.toDateString();
  }
}

export function getTimezoneOffsetLabel(date: Date, timezone: string): string {
  try {
    const parts = getCachedFormatter(`tzo|${timezone}`, {
      timeZone: timezone,
      timeZoneName: 'shortOffset',
    }).formatToParts(date);
    return parts.find((p) => p.type === 'timeZoneName')?.value || timezone;
  } catch {
    return timezone;
  }
}

export function toLocalDateInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toLocalTimeInputValue(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function combineDateAndTime(dateStr: string, timeStr: string): Date {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const [h, mi] = timeStr.split(':').map(Number);
  const dt = new Date(2000, (mo || 1) - 1, d || 1, h || 0, mi || 0, 0, 0);
  if (Number.isFinite(y) && y > 0) {
    dt.setFullYear(Math.min(9999, Math.max(1, y)));
  }
  return dt;
}

export function enumerateDateRange(startKey: string, endKey: string): string[] {
  const [sY, sM, sD] = startKey.split('-').map(Number);
  const [eY, eM, eD] = endKey.split('-').map(Number);
  if (!Number.isFinite(sY) || !Number.isFinite(eY)) return [];
  const startDt = new Date(sY, (sM || 1) - 1, sD || 1, 12, 0, 0, 0);
  const endDt = new Date(eY, (eM || 1) - 1, eD || 1, 12, 0, 0, 0);
  const from = startDt <= endDt ? startDt : endDt;
  const to = startDt <= endDt ? endDt : startDt;
  const list: string[] = [];
  let cursor = new Date(from);
  let guard = 0;
  while (cursor <= to && guard < 120) {
    list.push(toLocalDateInputValue(cursor));
    cursor = addDays(cursor, 1);
    guard++;
  }
  return list;
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

export function endOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

export function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function startOfWeek(date: Date, firstDayOfWeek: 0 | 1): Date {
  const d = startOfDay(date);
  const day = d.getDay();
  const diff = (day - firstDayOfWeek + 7) % 7;
  return addDays(d, -diff);
}

export function formatDuration(ms: number, includeMillis = false): string {
  const safe = Math.max(0, Math.floor(ms));
  const hours = Math.floor(safe / 3600000);
  const minutes = Math.floor((safe % 3600000) / 60000);
  const seconds = Math.floor((safe % 60000) / 1000);
  const centis = Math.floor((safe % 1000) / 10);

  const hh = hours > 0 ? `${String(hours).padStart(2, '0')}:` : '';
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');

  if (includeMillis) {
    return `${hh}${mm}:${ss}.${String(centis).padStart(2, '0')}`;
  }
  return `${hh}${mm}:${ss}`;
}

export function expandEventsForRange(
  events: CalendarEvent[],
  rangeStart: Date,
  rangeEnd: Date
): EventOccurrence[] {
  const result: EventOccurrence[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (occ: EventOccurrence) => {
    if (seenKeys.has(occ.occurrenceKey)) return;
    seenKeys.add(occ.occurrenceKey);
    result.push(occ);
  };

  for (const event of events) {
    const baseStart = new Date(event.start);
    const baseEnd = new Date(event.end);
    const duration = Math.max(15 * 60 * 1000, baseEnd.getTime() - baseStart.getTime());

    if (event.recurrence === 'none') {
      if (Array.isArray(event.selectedDates) && event.selectedDates.length > 0) {
        const primaryKey = toLocalDateInputValue(baseStart);
        const uniqueDates = Array.from(new Set(event.selectedDates)).sort();
        for (const dateKey of uniqueDates) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
          const [y, mo, d] = dateKey.split('-').map(Number);
          const occStart = event.allDay
            ? new Date(y, mo - 1, d, 0, 0, 0, 0)
            : new Date(y, mo - 1, d, baseStart.getHours(), baseStart.getMinutes(), 0, 0);
          const occEnd = event.allDay
            ? endOfDay(occStart)
            : new Date(occStart.getTime() + duration);
          if (occEnd >= rangeStart && occStart <= rangeEnd) {
            pushUnique({
              occurrenceKey: `${event.id}_${dateKey}`,
              event,
              start: occStart,
              end: occEnd,
              isRecurringInstance: dateKey !== primaryKey,
            });
          }
        }
        continue;
      }

      if (baseEnd >= rangeStart && baseStart <= rangeEnd) {
        pushUnique({
          occurrenceKey: `${event.id}_${baseStart.toISOString()}`,
          event,
          start: baseStart,
          end: baseEnd,
          isRecurringInstance: false,
        });
      }
      continue;
    }

    const untilLimit = event.recurrenceUntil
      ? endOfDay(new Date(`${event.recurrenceUntil}T00:00:00`))
      : null;

    const baseYear = baseStart.getFullYear();
    const baseMonth = baseStart.getMonth();
    const baseDay = baseStart.getDate();
    const baseHour = baseStart.getHours();
    const baseMin = baseStart.getMinutes();

    let step = 0;
    if (event.recurrence === 'yearly' && rangeStart.getFullYear() > baseYear) {
      step = Math.max(0, rangeStart.getFullYear() - baseYear - 1);
    }

    let cursor: Date;
    let safety = 0;

    while (safety < 730) {
      safety++;

      if (event.recurrence === 'daily') {
        cursor = new Date(baseYear, baseMonth, baseDay + step, baseHour, baseMin, 0, 0);
      } else if (event.recurrence === 'weekly') {
        cursor = new Date(baseYear, baseMonth, baseDay + step * 7, baseHour, baseMin, 0, 0);
      } else if (event.recurrence === 'monthly') {
        const totalMonths = baseYear * 12 + baseMonth + step;
        const targetYear = Math.floor(totalMonths / 12);
        const targetMonth = totalMonths % 12;
        const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
        cursor = new Date(targetYear, targetMonth, Math.min(baseDay, maxDay), baseHour, baseMin, 0, 0);
      } else if (event.recurrence === 'yearly') {
        const targetYear = baseYear + step;
        const maxDay = new Date(targetYear, baseMonth + 1, 0).getDate();
        cursor = new Date(targetYear, baseMonth, Math.min(baseDay, maxDay), baseHour, baseMin, 0, 0);
      } else {
        break;
      }

      if (untilLimit && cursor > untilLimit) break;
      if (cursor > rangeEnd) break;

      const occEnd = new Date(cursor.getTime() + duration);
      if (occEnd >= rangeStart) {
        pushUnique({
          occurrenceKey: `${event.id}_${cursor.toISOString()}`,
          event,
          start: new Date(cursor),
          end: occEnd,
          isRecurringInstance: cursor.getTime() !== baseStart.getTime(),
        });
      }

      step++;
    }
  }

  result.sort((a, b) => a.start.getTime() - b.start.getTime());
  return result;
}

export function getRelativeDayLabel(date: Date, now: Date): string {
  if (isSameDay(date, now)) return 'Today';
  if (isSameDay(date, addDays(now, 1))) return 'Tomorrow';
  if (isSameDay(date, addDays(now, -1))) return 'Yesterday';
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(date);
}

// ICS Export
function formatICSDate(date: Date, allDay: boolean): string {
  if (allDay) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}${m}${d}`;
  }
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function escapeICS(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

export function exportEventsToICS(events: CalendarEvent[]): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//LifeDesk//Productivity Hub//EN',
    'CALSCALE:GREGORIAN',
  ];

  for (const ev of events) {
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@lifedesk.local`);
    lines.push(`DTSTAMP:${formatICSDate(new Date(ev.updatedAt), false)}`);
    if (ev.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${formatICSDate(new Date(ev.start), true)}`);
      lines.push(`DTEND;VALUE=DATE:${formatICSDate(addDays(new Date(ev.end), 1), true)}`);
    } else {
      lines.push(`DTSTART:${formatICSDate(new Date(ev.start), false)}`);
      lines.push(`DTEND:${formatICSDate(new Date(ev.end), false)}`);
    }
    lines.push(`SUMMARY:${escapeICS(ev.title)}`);
    if (ev.description) lines.push(`DESCRIPTION:${escapeICS(ev.description)}`);
    if (ev.location) lines.push(`LOCATION:${escapeICS(ev.location)}`);
    if (ev.category) lines.push(`CATEGORIES:${escapeICS(ev.category)}`);
    if (ev.recurrence !== 'none') {
      const freq = ev.recurrence.toUpperCase();
      const until = ev.recurrenceUntil
        ? `;UNTIL=${ev.recurrenceUntil.replace(/-/g, '')}T235959Z`
        : '';
      lines.push(`RRULE:FREQ=${freq}${until}`);
    } else if (Array.isArray(ev.selectedDates) && ev.selectedDates.length > 1) {
      const baseDate = toLocalDateInputValue(new Date(ev.start));
      const extraDates = ev.selectedDates.filter((d) => d !== baseDate);
      if (extraDates.length > 0) {
        const startDt = new Date(ev.start);
        const rdates = extraDates.map((dk) => {
          const [y, mo, d] = dk.split('-').map(Number);
          const dt = new Date(y, mo - 1, d, startDt.getHours(), startDt.getMinutes(), 0, 0);
          return formatICSDate(dt, ev.allDay);
        });
        lines.push(`RDATE${ev.allDay ? ';VALUE=DATE' : ''}:${rdates.join(',')}`);
      }
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

function parseICSDate(raw: string): { date: Date; allDay: boolean } | null {
  const cleaned = raw.trim();
  if (/^\d{8}$/.test(cleaned)) {
    const y = Number(cleaned.slice(0, 4));
    const m = Number(cleaned.slice(4, 6)) - 1;
    const d = Number(cleaned.slice(6, 8));
    return { date: new Date(y, m, d, 0, 0, 0), allDay: true };
  }
  const match = cleaned.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
  if (match) {
    const [, y, mo, d, h, mi, s, z] = match;
    if (z) {
      return {
        date: new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s))),
        allDay: false,
      };
    }
    return {
      date: new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)),
      allDay: false,
    };
  }
  return null;
}

export interface ICSImportPreview {
  newEvents: CalendarEvent[];
  duplicates: { incoming: CalendarEvent; existing: CalendarEvent }[];
  totalParsed: number;
}

export function parseICSToEvents(icsText: string, defaultTimezone: string, idFactory: () => string): CalendarEvent[] {
  const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
  const blocks = unfolded.split('BEGIN:VEVENT').slice(1);
  const imported: CalendarEvent[] = [];

  for (const block of blocks) {
    const body = block.split('END:VEVENT')[0];
    const lines = body.split(/\r?\n/);
    let title = 'Imported Event';
    let description = '';
    let location = '';
    let uid = '';
    let category: CalendarEvent['category'] = 'Other';
    let start: Date | null = null;
    let end: Date | null = null;
    let allDay = false;
    let recurrence: CalendarEvent['recurrence'] = 'none';
    let recurrenceUntil: string | null = null;
    let lastModified: string | null = null;
    const rdateList: string[] = [];

    for (const line of lines) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const keyPart = line.slice(0, idx).toUpperCase();
      const val = line
        .slice(idx + 1)
        .replace(/\\n/g, '\n')
        .replace(/\\,/g, ',')
        .replace(/\\;/g, ';')
        .replace(/\\\\/g, '\\');

      if (keyPart === 'SUMMARY') title = val.trim() || title;
      else if (keyPart === 'UID') uid = val.trim();
      else if (keyPart === 'DESCRIPTION') description = val;
      else if (keyPart === 'LOCATION') location = val;
      else if (keyPart === 'CATEGORIES') {
        const first = val.split(',')[0]?.trim().toLowerCase();
        if (first === 'work') category = 'Work';
        else if (first === 'personal') category = 'Personal';
        else if (first === 'meeting') category = 'Meeting';
        else if (first === 'focus') category = 'Focus';
        else if (first === 'health') category = 'Health';
        else if (first === 'birthday') category = 'Birthday';
      } else if (keyPart.startsWith('DTSTART')) {
        const parsed = parseICSDate(val);
        if (parsed) {
          start = parsed.date;
          allDay = parsed.allDay;
        }
      } else if (keyPart.startsWith('DTEND')) {
        const parsed = parseICSDate(val);
        if (parsed) {
          end = parsed.date;
        }
      } else if (keyPart.startsWith('RDATE')) {
        for (const token of val.split(',')) {
          const parsed = parseICSDate(token);
          if (parsed) {
            rdateList.push(toLocalDateInputValue(parsed.date));
          }
        }
      } else if (keyPart === 'LAST-MODIFIED' || keyPart === 'DTSTAMP') {
        const parsed = parseICSDate(val);
        if (parsed) lastModified = parsed.date.toISOString();
      } else if (keyPart === 'RRULE') {
        if (val.includes('FREQ=DAILY')) recurrence = 'daily';
        else if (val.includes('FREQ=WEEKLY')) recurrence = 'weekly';
        else if (val.includes('FREQ=MONTHLY')) recurrence = 'monthly';
        else if (val.includes('FREQ=YEARLY')) recurrence = 'yearly';
        const untilMatch = val.match(/UNTIL=(\d{4})(\d{2})(\d{2})/);
        if (untilMatch) {
          recurrenceUntil = `${untilMatch[1]}-${untilMatch[2]}-${untilMatch[3]}`;
        }
      }
    }

    if (start) {
      const effectiveEnd = end ? (allDay ? addDays(end, -1) : end) : new Date(start.getTime() + 3600000);
      const safeEnd = effectiveEnd < start ? new Date(start.getTime() + 3600000) : effectiveEnd;
      const nowIso = new Date().toISOString();
      const selectedDates =
        rdateList.length > 0
          ? Array.from(new Set([toLocalDateInputValue(start), ...rdateList])).sort()
          : undefined;
      imported.push({
        id: idFactory(),
        title,
        description,
        location,
        start: start.toISOString(),
        end: safeEnd.toISOString(),
        allDay,
        color: '#2563EB',
        category,
        reminderMinutes: 15,
        selectedDates,
        recurrence,
        recurrenceUntil,
        timezone: defaultTimezone,
        createdAt: nowIso,
        updatedAt: lastModified || nowIso,
        externalSource: 'ics',
        externalId: uid || undefined,
        externalUpdatedAt: lastModified || undefined,
      });
    }
  }

  return imported;
}

export function previewICSImport(
  icsText: string,
  existingEvents: CalendarEvent[],
  defaultTimezone: string,
  idFactory: () => string
): ICSImportPreview {
  const parsed = parseICSToEvents(icsText, defaultTimezone, idFactory);
  const newEvents: CalendarEvent[] = [];
  const duplicates: { incoming: CalendarEvent; existing: CalendarEvent }[] = [];

  for (const incoming of parsed) {
    const match = existingEvents.find((ev) => {
      if (incoming.externalId && ev.externalId && incoming.externalId === ev.externalId) {
        return true;
      }
      if (incoming.externalId && `${ev.id}@lifedesk.local` === incoming.externalId) {
        return true;
      }
      return (
        ev.title.trim().toLowerCase() === incoming.title.trim().toLowerCase() &&
        Math.abs(new Date(ev.start).getTime() - new Date(incoming.start).getTime()) < 60000
      );
    });
    if (match) {
      duplicates.push({ incoming, existing: match });
    } else {
      newEvents.push(incoming);
    }
  }

  return { newEvents, duplicates, totalParsed: parsed.length };
}

