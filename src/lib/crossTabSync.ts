import { CalendarEvent, PendingSyncChange, SyncConflict } from '../types';
import { generateId } from './db';

// Zero-dependency cross-tab synchronization via BroadcastChannel (works offline with zero servers)
const CHANNEL_NAME = 'lifedesk_sync_v1';

export type CrossTabMessage =
  | { type: 'workspace_updated'; sourceTabId: string; timestamp: number }
  | { type: 'conflict_detected'; sourceTabId: string; timestamp: number };

const TAB_ID =
  typeof crypto !== 'undefined' && crypto.randomUUID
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

export function broadcastWorkspaceUpdate(
  type: CrossTabMessage['type'] = 'workspace_updated'
): void {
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
