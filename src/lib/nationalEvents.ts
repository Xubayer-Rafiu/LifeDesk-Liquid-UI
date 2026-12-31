import { CalendarEvent, EventOccurrence } from '../types';
import { endOfDay, parseICSToEvents } from './datetime';
import { isValidDateString } from './inputValidation';

export interface NationalEventRecord {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  countryCode: string;
  description?: string;
  sourceLabel: string;
  verified: true;
}

export interface NationalEventDataset {
  countryCode: string;
  countryName: string;
  sourceName: string;
  lastVerified: string;
  events: NationalEventRecord[];
}

/**
 * Registry reserved exclusively for verified national event datasets.
 * No fabricated or estimated holiday dates are included here by default.
 * External verified datasets can be registered here or imported locally by the user.
 */
export const VERIFIED_NATIONAL_DATASETS: NationalEventDataset[] = [];

const STORAGE_KEY = 'lifedesk_verified_national_dataset_v1';

export function loadStoredNationalDataset(): NationalEventDataset | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NationalEventDataset>;
    if (!parsed || !Array.isArray(parsed.events)) return null;
    const validEvents = parsed.events.filter(
      (item): item is NationalEventRecord =>
        Boolean(
          item &&
            item.verified === true &&
            typeof item.id === 'string' &&
            typeof item.title === 'string' &&
            item.title.trim().length > 0 &&
            typeof item.date === 'string' &&
            isValidDateString(item.date)
        )
    );
    return {
      countryCode: typeof parsed.countryCode === 'string' && parsed.countryCode ? parsed.countryCode : 'CUSTOM',
      countryName: typeof parsed.countryName === 'string' && parsed.countryName ? parsed.countryName : 'Verified Dataset',
      sourceName: typeof parsed.sourceName === 'string' && parsed.sourceName ? parsed.sourceName : 'Imported National Calendar',
      lastVerified: typeof parsed.lastVerified === 'string' ? parsed.lastVerified : new Date().toISOString().slice(0, 10),
      events: validEvents,
    };
  } catch {
    return null;
  }
}

export function saveStoredNationalDataset(dataset: NationalEventDataset): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dataset));
  } catch {
    // ignore storage quota errors
  }
}

export function clearStoredNationalDataset(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function parseVerifiedNationalDatasetFile(
  fileName: string,
  content: string,
  defaultTimezone: string
): NationalEventDataset | null {
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.ics')) {
    let idx = 0;
    const parsed = parseICSToEvents(content, defaultTimezone, () => `nat-${++idx}`);
    if (parsed.length === 0) return null;
    const records: NationalEventRecord[] = [];
    for (const ev of parsed) {
      const dt = new Date(ev.start);
      const dateStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}`;
      if (!isValidDateString(dateStr)) continue;
      records.push({
        id: ev.id,
        title: ev.title,
        date: dateStr,
        countryCode: 'ICS',
        description: ev.description || undefined,
        sourceLabel: fileName,
        verified: true,
      });
    }
    if (records.length === 0) return null;
    return {
      countryCode: 'ICS',
      countryName: fileName.replace(/\.ics$/i, ''),
      sourceName: `Verified iCalendar (${fileName})`,
      lastVerified: new Date().toISOString().slice(0, 10),
      events: records,
    };
  }

  try {
    const json = JSON.parse(content) as unknown;
    const rawItems = Array.isArray(json)
      ? json
      : json && typeof json === 'object' && Array.isArray((json as { events?: unknown[] }).events)
      ? (json as { events: unknown[] }).events
      : [];
    const records: NationalEventRecord[] = [];
    rawItems.forEach((raw, idx) => {
      if (!raw || typeof raw !== 'object') return;
      const rec = raw as Record<string, unknown>;
      const title = String(rec.title ?? rec.name ?? '').trim();
      const date = String(rec.date ?? '').trim();
      if (!title || !isValidDateString(date)) return;
      records.push({
        id: typeof rec.id === 'string' && rec.id ? rec.id : `nat-${idx}-${date}`,
        title,
        date,
        countryCode: typeof rec.countryCode === 'string' ? rec.countryCode : 'CUSTOM',
        description: typeof rec.description === 'string' ? rec.description : undefined,
        sourceLabel: typeof rec.sourceLabel === 'string' ? rec.sourceLabel : fileName,
        verified: true,
      });
    });
    if (records.length === 0) return null;
    const meta = !Array.isArray(json) && json && typeof json === 'object' ? (json as Record<string, unknown>) : {};
    return {
      countryCode: typeof meta.countryCode === 'string' ? meta.countryCode : 'CUSTOM',
      countryName: typeof meta.countryName === 'string' ? meta.countryName : fileName.replace(/\.json$/i, ''),
      sourceName: typeof meta.sourceName === 'string' ? meta.sourceName : fileName,
      lastVerified: typeof meta.lastVerified === 'string' ? meta.lastVerified : new Date().toISOString().slice(0, 10),
      events: records,
    };
  } catch {
    return null;
  }
}

export function getActiveVerifiedNationalDatasets(storedDataset: NationalEventDataset | null): NationalEventDataset[] {
  const sets = [...VERIFIED_NATIONAL_DATASETS];
  if (storedDataset && storedDataset.events.length > 0) {
    sets.push(storedDataset);
  }
  return sets;
}

export function getNationalOccurrencesForRange(
  datasets: NationalEventDataset[],
  rangeStart: Date,
  rangeEnd: Date,
  timezone: string
): EventOccurrence[] {
  if (datasets.length === 0) return [];
  const occurrences: EventOccurrence[] = [];
  const seen = new Set<string>();

  for (const ds of datasets) {
    for (const rec of ds.events) {
      if (!rec.verified || !isValidDateString(rec.date)) continue;
      const [y, m, d] = rec.date.split('-').map(Number);
      const start = new Date(y, m - 1, d, 0, 0, 0, 0);
      const end = endOfDay(start);
      if (end < rangeStart || start > rangeEnd) continue;

      const key = `national_${rec.id}_${rec.date}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const syntheticEvent: CalendarEvent = {
        id: `national:${rec.id}`,
        title: rec.title,
        description: rec.description || `${ds.countryName} · Verified source: ${rec.sourceLabel}`,
        location: ds.countryName,
        start: start.toISOString(),
        end: end.toISOString(),
        allDay: true,
        color: '#0D9488',
        category: 'Other',
        reminderMinutes: null,
        recurrence: 'none',
        recurrenceUntil: null,
        timezone,
        createdAt: start.toISOString(),
        updatedAt: start.toISOString(),
        isNationalEvent: true,
        nationalSourceLabel: rec.sourceLabel,
      };

      occurrences.push({
        occurrenceKey: key,
        event: syntheticEvent,
        start,
        end,
        isRecurringInstance: false,
      });
    }
  }

  occurrences.sort((a, b) => a.start.getTime() - b.start.getTime());
  return occurrences;
}
