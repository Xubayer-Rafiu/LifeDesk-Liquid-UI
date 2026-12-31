import { CalendarEvent, PendingSyncChange, SyncConflict } from '../types';
import {
  generateId,
  putPendingSyncChange,
  putSyncConflict,
  removePendingSyncChange,
} from './db';
import {
  GoogleRawEvent,
  createGoogleCalendarEvent,
  deleteGoogleCalendarEvent,
  fetchGoogleCalendarEvents,
  mapGoogleEventToLocal,
  updateGoogleCalendarEvent,
} from './googleCalendar';

// Real cross-tab synchronization via BroadcastChannel (works offline with zero servers)
const CHANNEL_NAME = 'lifedesk_sync_v1';

export type CrossTabMessage =
  | { type: 'workspace_updated'; sourceTabId: string; timestamp: number }
  | { type: 'conflict_detected'; sourceTabId: string; timestamp: number };

const TAB_ID = typeof crypto !== 'undefined' && crypto.randomUUID
  ? crypto.randomUUID()
  : `tab-${Math.random().toString(36).slice(2)}`;

let channel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!channel) {
    channel = new BroadcastChannel(CHANNEL_NAME);
  }
  return channel;
}

export function broadcastWorkspaceUpdate(type: CrossTabMessage['type'] = 'workspace_updated'): void {
  try {
    getChannel()?.postMessage({
      type,
      sourceTabId: TAB_ID,
      timestamp: Date.now(),
    } satisfies CrossTabMessage);
  } catch {
    // Ignore if browser blocks BroadcastChannel in restricted context
  }
}

export function subscribeCrossTabSync(onMessage: (msg: CrossTabMessage) => void): () => void {
  const ch = getChannel();
  if (!ch) return () => {};
  const handler = (event: MessageEvent<CrossTabMessage>) => {
    const data = event.data;
    if (!data || data.sourceTabId === TAB_ID) return;
    onMessage(data);
  };
  ch.addEventListener('message', handler);
  return () => ch.removeEventListener('message', handler);
}

export function eventsHaveMaterialDiff(a: CalendarEvent, b: CalendarEvent): boolean {
  return (
    a.title.trim() !== b.title.trim() ||
    (a.description || '').trim() !== (b.description || '').trim() ||
    (a.location || '').trim() !== (b.location || '').trim() ||
    new Date(a.start).getTime() !== new Date(b.start).getTime() ||
    new Date(a.end).getTime() !== new Date(b.end).getTime() ||
    a.allDay !== b.allDay ||
    a.recurrence !== b.recurrence
  );
}

export interface ReconcileResult {
  mergedEvents: CalendarEvent[];
  addedCount: number;
  updatedCount: number;
  newConflicts: SyncConflict[];
}

/**
 * Pure, duplicate-free reconciliation between local events and remote Google Calendar events.
 * Detects true edit conflicts when BOTH local and remote changed since the last sync anchor.
 */
export function reconcileGoogleEvents(
  localEvents: CalendarEvent[],
  remoteRawEvents: GoogleRawEvent[],
  calendarId: string,
  defaultTimezone: string
): ReconcileResult {
  const mapById = new Map<string, CalendarEvent>(localEvents.map((e) => [e.id, e]));
  const byExternalId = new Map<string, CalendarEvent>();
  localEvents.forEach((e) => {
    if (e.externalSource === 'google' && e.externalId) {
      byExternalId.set(e.externalId, e);
    }
  });

  let addedCount = 0;
  let updatedCount = 0;
  const newConflicts: SyncConflict[] = [];

  for (const raw of remoteRawEvents) {
    const existing = byExternalId.get(raw.id);
    if (!existing) {
      // Avoid duplicates by title + start time fingerprint
      const mapped = mapGoogleEventToLocal(raw, calendarId, defaultTimezone);
      const fingerprintDup = localEvents.find(
        (ev) =>
          ev.title.trim().toLowerCase() === mapped.title.trim().toLowerCase() &&
          Math.abs(new Date(ev.start).getTime() - new Date(mapped.start).getTime()) < 60000
      );
      if (fingerprintDup) {
        const linked: CalendarEvent = {
          ...fingerprintDup,
          externalSource: 'google',
          externalId: raw.id,
          externalCalendarId: calendarId,
          externalEtag: raw.etag,
          externalUpdatedAt: mapped.externalUpdatedAt,
          lastSyncedUpdatedAt: fingerprintDup.updatedAt,
        };
        mapById.set(linked.id, linked);
      } else {
        mapById.set(mapped.id, mapped);
        addedCount++;
      }
      continue;
    }

    const remoteMapped = mapGoogleEventToLocal(raw, calendarId, defaultTimezone, existing.id);
    const remoteChanged =
      (raw.updated && existing.externalUpdatedAt && new Date(raw.updated).getTime() > new Date(existing.externalUpdatedAt).getTime()) ||
      (raw.etag && existing.externalEtag && raw.etag !== existing.externalEtag);

    if (!remoteChanged && !eventsHaveMaterialDiff(existing, remoteMapped)) {
      continue;
    }

    const localEditedSinceSync =
      Boolean(existing.lastSyncedUpdatedAt) &&
      new Date(existing.updatedAt).getTime() > new Date(existing.lastSyncedUpdatedAt!).getTime() + 1000;

    if (localEditedSinceSync && remoteChanged && eventsHaveMaterialDiff(existing, remoteMapped)) {
      // True conflict: preserve local event safely and queue conflict for user resolution
      newConflicts.push({
        id: `conflict-google-${existing.id}-${Date.now()}`,
        entityType: 'event',
        entityId: existing.id,
        provider: 'google',
        externalId: raw.id,
        title: existing.title || remoteMapped.title,
        localData: existing,
        remoteData: remoteMapped,
        detectedAt: new Date().toISOString(),
        resolved: false,
      });
      continue;
    }

    if (eventsHaveMaterialDiff(existing, remoteMapped)) {
      // Preserve local color/category/reminder preferences while updating schedule fields
      mapById.set(existing.id, {
        ...remoteMapped,
        color: existing.color,
        category: existing.category,
        reminderMinutes: existing.reminderMinutes,
        lastSyncedUpdatedAt: remoteMapped.updatedAt,
      });
      updatedCount++;
    }
  }

  const mergedEvents = Array.from(mapById.values()).sort(
    (a, b) => new Date(a.start).getTime() - new Date(b.start).getTime()
  );

  return { mergedEvents, addedCount, updatedCount, newConflicts };
}

export interface SyncRunOutcome {
  ok: boolean;
  uploadedCount: number;
  downloadedAdded: number;
  downloadedUpdated: number;
  conflictsCreated: number;
  failedChanges: number;
  mergedEvents: CalendarEvent[];
  newConflicts: SyncConflict[];
  errorMessage?: string;
}

/**
 * Uploads queued local Google Calendar changes (skipping destructive deletes unless explicitly queued)
 * and pulls remote updates with duplicate avoidance & conflict detection.
 */
export async function runGoogleCalendarSync(
  localEvents: CalendarEvent[],
  pendingQueue: PendingSyncChange[],
  calendarId: string,
  defaultTimezone: string,
  options: { uploadPending?: boolean } = {}
): Promise<SyncRunOutcome> {
  let uploadedCount = 0;
  let failedChanges = 0;
  const workingEvents = [...localEvents];
  const googleQueue = pendingQueue.filter((c) => c.provider === 'google' && c.entityType === 'event');

  if (options.uploadPending) {
    for (const change of googleQueue) {
      try {
        if (change.operation === 'create' && change.payload) {
          const created = await createGoogleCalendarEvent(change.payload as CalendarEvent, calendarId);
          const idx = workingEvents.findIndex((e) => e.id === change.entityId);
          if (idx >= 0) {
            const nowIso = new Date().toISOString();
            workingEvents[idx] = {
              ...workingEvents[idx],
              externalSource: 'google',
              externalId: created.id,
              externalCalendarId: calendarId,
              externalEtag: created.etag,
              externalUpdatedAt: created.updated || nowIso,
              lastSyncedUpdatedAt: workingEvents[idx].updatedAt,
            };
          }
          await removePendingSyncChange(change.id);
          uploadedCount++;
        } else if (change.operation === 'update' && change.payload && change.externalId) {
          const updated = await updateGoogleCalendarEvent(
            change.payload as CalendarEvent,
            change.externalId,
            change.externalCalendarId || calendarId
          );
          const idx = workingEvents.findIndex((e) => e.id === change.entityId);
          if (idx >= 0) {
            workingEvents[idx] = {
              ...workingEvents[idx],
              externalEtag: updated.etag,
              externalUpdatedAt: updated.updated || new Date().toISOString(),
              lastSyncedUpdatedAt: workingEvents[idx].updatedAt,
            };
          }
          await removePendingSyncChange(change.id);
          uploadedCount++;
        } else if (change.operation === 'delete' && change.externalId) {
          await deleteGoogleCalendarEvent(change.externalId, change.externalCalendarId || calendarId);
          await removePendingSyncChange(change.id);
          uploadedCount++;
        }
      } catch (err) {
        failedChanges++;
        const msg = err instanceof Error ? err.message : 'Sync failed';
        await putPendingSyncChange({
          ...change,
          retryCount: change.retryCount + 1,
          lastError: msg === 'AUTH_REQUIRED' ? 'Sign in again to resume Google Calendar sync.' : msg,
        });
        if (msg === 'AUTH_REQUIRED') {
          return {
            ok: false,
            uploadedCount,
            downloadedAdded: 0,
            downloadedUpdated: 0,
            conflictsCreated: 0,
            failedChanges,
            mergedEvents: workingEvents,
            newConflicts: [],
            errorMessage: 'AUTH_REQUIRED',
          };
        }
      }
    }
  }

  try {
    const remoteRaw = await fetchGoogleCalendarEvents(calendarId);
    const reconciled = reconcileGoogleEvents(workingEvents, remoteRaw, calendarId, defaultTimezone);

    for (const conflict of reconciled.newConflicts) {
      await putSyncConflict(conflict);
    }
    if (reconciled.newConflicts.length > 0) {
      broadcastWorkspaceUpdate('conflict_detected');
    }

    return {
      ok: failedChanges === 0,
      uploadedCount,
      downloadedAdded: reconciled.addedCount,
      downloadedUpdated: reconciled.updatedCount,
      conflictsCreated: reconciled.newConflicts.length,
      failedChanges,
      mergedEvents: reconciled.mergedEvents,
      newConflicts: reconciled.newConflicts,
      errorMessage: failedChanges > 0 ? `${failedChanges} pending change(s) failed and remain queued.` : undefined,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Could not reach Google Calendar.';
    return {
      ok: false,
      uploadedCount,
      downloadedAdded: 0,
      downloadedUpdated: 0,
      conflictsCreated: 0,
      failedChanges,
      mergedEvents: workingEvents,
      newConflicts: [],
      errorMessage: msg,
    };
  }
}

export function buildPendingEventChange(
  event: CalendarEvent,
  operation: 'create' | 'update' | 'delete'
): PendingSyncChange {
  return {
    id: `google-event-${event.id}`,
    entityType: 'event',
    entityId: event.id,
    operation,
    provider: 'google',
    title: event.title || 'Untitled Event',
    externalId: event.externalId,
    externalCalendarId: event.externalCalendarId,
    payload: operation === 'delete' ? undefined : event,
    createdAt: new Date().toISOString(),
    retryCount: 0,
    lastError: null,
  };
}

export function resolveConflictPayload(
  conflict: SyncConflict,
  resolution: 'local' | 'remote' | 'both'
): { primary: CalendarEvent; copy?: CalendarEvent } {
  const localEv = conflict.localData as CalendarEvent;
  const remoteEv = conflict.remoteData as CalendarEvent;
  const nowIso = new Date().toISOString();

  if (resolution === 'local') {
    return {
      primary: {
        ...localEv,
        updatedAt: nowIso,
        lastSyncedUpdatedAt: nowIso,
      },
    };
  }
  if (resolution === 'remote') {
    return {
      primary: {
        ...remoteEv,
        id: localEv.id,
        color: localEv.color,
        category: localEv.category,
        reminderMinutes: localEv.reminderMinutes,
        lastSyncedUpdatedAt: remoteEv.updatedAt,
      },
    };
  }
  return {
    primary: {
      ...localEv,
      title: `${localEv.title} (Local Copy)`,
      externalSource: undefined,
      externalId: undefined,
      externalEtag: undefined,
      updatedAt: nowIso,
    },
    copy: {
      ...remoteEv,
      id: generateId(),
      title: `${remoteEv.title} (Remote Copy)`,
      color: localEv.color,
      category: localEv.category,
      reminderMinutes: localEv.reminderMinutes,
      lastSyncedUpdatedAt: remoteEv.updatedAt,
    },
  };
}
