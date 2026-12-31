import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { CalendarEvent, RecurrenceRule } from '../types';
import { generateId } from './db';

export const GOOGLE_CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events',
];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
GOOGLE_CALENDAR_SCOPES.forEach((scope) => provider.addScope(scope));

// Access token is kept STRICTLY in memory — never in localStorage or sessionStorage.
let cachedAccessToken: string | null = null;
let isSigningIn = false;

export interface GoogleCalendarListItem {
  id: string;
  summary: string;
  primary?: boolean;
  backgroundColor?: string;
  accessRole?: string;
}

export interface GoogleRawEvent {
  id: string;
  status?: string;
  etag?: string;
  updated?: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: { dateTime?: string; date?: string; timeZone?: string };
  end?: { dateTime?: string; date?: string; timeZone?: string };
  recurrence?: string[];
  iCalUID?: string;
}

export function initGoogleAuth(
  onSignedIn: (user: User, token: string) => void,
  onSignedOut: () => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (user && cachedAccessToken) {
      onSignedIn(user, cachedAccessToken);
    } else if (!isSigningIn) {
      if (!user) cachedAccessToken = null;
      onSignedOut();
    }
  });
}

export async function signInWithGoogleCalendar(): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Calendar access token. Please try signing in again.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleCalendar(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

export function getCachedGoogleToken(): string | null {
  return cachedAccessToken;
}

export function clearCachedGoogleToken(): void {
  cachedAccessToken = null;
}

async function googleFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  if (!cachedAccessToken) {
    throw new Error('AUTH_REQUIRED');
  }
  const resp = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${cachedAccessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });

  if (resp.status === 401) {
    cachedAccessToken = null;
    throw new Error('AUTH_REQUIRED');
  }
  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    throw new Error(text || `Google Calendar request failed (${resp.status})`);
  }
  if (resp.status === 204) return undefined as T;
  return (await resp.json()) as T;
}

export async function listGoogleCalendars(): Promise<GoogleCalendarListItem[]> {
  const data = await googleFetch<{ items?: GoogleCalendarListItem[] }>(
    'https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=50'
  );
  return data.items || [];
}

export async function fetchGoogleCalendarEvents(
  calendarId = 'primary'
): Promise<GoogleRawEvent[]> {
  const now = new Date();
  const timeMin = new Date(now.getFullYear(), now.getMonth() - 3, 1).toISOString();
  const timeMax = new Date(now.getFullYear(), now.getMonth() + 12, 0).toISOString();
  const params = new URLSearchParams({
    singleEvents: 'false',
    showDeleted: 'false',
    maxResults: '250',
    timeMin,
    timeMax,
  });
  const data = await googleFetch<{ items?: GoogleRawEvent[] }>(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`
  );
  return (data.items || []).filter((item) => item.status !== 'cancelled' && (item.start?.dateTime || item.start?.date));
}

function parseGoogleRecurrence(rules?: string[]): { rule: RecurrenceRule; until: string | null } {
  if (!rules || rules.length === 0) return { rule: 'none', until: null };
  const rrule = rules.find((r) => r.startsWith('RRULE:'));
  if (!rrule) return { rule: 'none', until: null };
  let rule: RecurrenceRule = 'none';
  if (rrule.includes('FREQ=DAILY')) rule = 'daily';
  else if (rrule.includes('FREQ=WEEKLY')) rule = 'weekly';
  else if (rrule.includes('FREQ=MONTHLY')) rule = 'monthly';
  else if (rrule.includes('FREQ=YEARLY')) rule = 'yearly';

  const untilMatch = rrule.match(/UNTIL=(\d{4})(\d{2})(\d{2})/);
  const until = untilMatch ? `${untilMatch[1]}-${untilMatch[2]}-${untilMatch[3]}` : null;
  return { rule, until };
}

export function mapGoogleEventToLocal(
  raw: GoogleRawEvent,
  calendarId: string,
  defaultTimezone: string,
  existingId?: string
): CalendarEvent {
  const allDay = Boolean(raw.start?.date && !raw.start?.dateTime);
  let startIso: string;
  let endIso: string;

  if (allDay) {
    const startDate = new Date(`${raw.start!.date}T00:00:00`);
    const rawEndDate = raw.end?.date ? new Date(`${raw.end.date}T00:00:00`) : startDate;
    // Google all-day end date is exclusive
    const adjustedEnd =
      rawEndDate.getTime() > startDate.getTime()
        ? new Date(rawEndDate.getTime() - 24 * 60 * 60 * 1000)
        : startDate;
    startIso = startDate.toISOString();
    endIso = new Date(
      adjustedEnd.getFullYear(),
      adjustedEnd.getMonth(),
      adjustedEnd.getDate(),
      23,
      59,
      59
    ).toISOString();
  } else {
    startIso = new Date(raw.start!.dateTime!).toISOString();
    endIso = raw.end?.dateTime
      ? new Date(raw.end.dateTime).toISOString()
      : new Date(new Date(startIso).getTime() + 3600000).toISOString();
  }

  const { rule, until } = parseGoogleRecurrence(raw.recurrence);
  const updated = raw.updated ? new Date(raw.updated).toISOString() : new Date().toISOString();

  return {
    id: existingId || generateId(),
    title: raw.summary?.trim() || 'Untitled Event',
    description: raw.description || '',
    location: raw.location || '',
    start: startIso,
    end: endIso,
    allDay,
    color: '#2563EB',
    category: 'Meeting',
    reminderMinutes: 15,
    recurrence: rule,
    recurrenceUntil: until,
    timezone: raw.start?.timeZone || defaultTimezone,
    createdAt: updated,
    updatedAt: updated,
    externalSource: 'google',
    externalId: raw.id,
    externalCalendarId: calendarId,
    externalEtag: raw.etag,
    externalUpdatedAt: updated,
    lastSyncedUpdatedAt: updated,
  };
}

function formatGoogleDateOnly(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function localEventToGooglePayload(event: CalendarEvent): Record<string, unknown> {
  const startDate = new Date(event.start);
  const endDate = new Date(event.end);
  const payload: Record<string, unknown> = {
    summary: event.title || 'Untitled Event',
    description: event.description || '',
    location: event.location || '',
  };

  if (event.allDay) {
    const exclEnd = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() + 1);
    payload.start = { date: formatGoogleDateOnly(startDate) };
    payload.end = { date: formatGoogleDateOnly(exclEnd) };
  } else {
    payload.start = { dateTime: startDate.toISOString(), timeZone: event.timezone };
    payload.end = { dateTime: endDate.toISOString(), timeZone: event.timezone };
  }

  if (event.recurrence !== 'none') {
    const freq = event.recurrence.toUpperCase();
    const until = event.recurrenceUntil
      ? `;UNTIL=${event.recurrenceUntil.replace(/-/g, '')}T235959Z`
      : '';
    payload.recurrence = [`RRULE:FREQ=${freq}${until}`];
  }
  return payload;
}

export async function createGoogleCalendarEvent(
  event: CalendarEvent,
  calendarId = 'primary'
): Promise<GoogleRawEvent> {
  return googleFetch<GoogleRawEvent>(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
    {
      method: 'POST',
      body: JSON.stringify(localEventToGooglePayload(event)),
    }
  );
}

export async function updateGoogleCalendarEvent(
  event: CalendarEvent,
  externalId: string,
  calendarId = 'primary'
): Promise<GoogleRawEvent> {
  return googleFetch<GoogleRawEvent>(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(externalId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(localEventToGooglePayload(event)),
    }
  );
}

export async function deleteGoogleCalendarEvent(
  externalId: string,
  calendarId = 'primary'
): Promise<void> {
  await googleFetch<void>(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(externalId)}`,
    { method: 'DELETE' }
  );
}
