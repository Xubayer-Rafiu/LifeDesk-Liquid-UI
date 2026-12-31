import {
  AlarmItem,
  CalendarEvent,
  DeviceSyncQueueItem,
  FinanceAccount,
  FinanceBudget,
  FinanceGoal,
  FinanceRecurring,
  FinanceTransaction,
  HabitItem,
  HabitLog,
  LifeArea,
  LifeGoal,
  LocalDeviceIdentity,
  NearbyDeviceReport,
  NearbyDeviceStatus,
  NearbyDeviceType,
  NearbyEntityType,
  NearbyPairingBundle,
  NearbyRecordEnvelope,
  NearbySyncPacket,
  NearbySyncRunReport,
  NearbyTransport,
  NoteFolder,
  NoteItem,
  PairedDevice,
  StudyChapter,
  StudySession,
  StudySubject,
  SyncConflict,
  SyncTombstone,
  SyncableRecord,
  TimerItem,
  WallpaperAsset,
} from '../types';
import {
  addNearbyHistoryEntry,
  applyNearbyCommitBatch,
  clearNearbyQueueForDevice,
  generateId,
  getNearbyQueueForDevice,
  getPairedDevices,
  getSyncTombstones,
  loadWorkspace,
  putNearbyQueueItem,
  putPairedDevice,
  putSyncConflict,
} from './db';

const DEVICE_IDENTITY_KEY = 'lifedesk_device_identity_v1';
const NEARBY_CHANNEL_NAME = 'lifedesk_nearby_v1';
const PAIRING_TTL_MS = 10 * 60 * 1000; // 10 minutes
const DISCOVERY_TIMEOUT_MS = 600;

export type NearbySyncStage =
  | 'idle'
  | 'discovering'
  | 'syncing'
  | 'distributing'
  | 'verifying'
  | 'paused'
  | 'completed';

export interface NearbyProgressEvent {
  stage: NearbySyncStage;
  overallProgress: number; // 0..100
  message: string;
  deviceStates: Record<
    string,
    {
      status: NearbyDeviceStatus;
      progress: number;
      transport: NearbyTransport;
      recordsSent: number;
      recordsReceived: number;
      conflictsCount: number;
      pendingCount: number;
      errorMessage?: string;
    }
  >;
}

export interface NearbySyncController {
  isPaused: () => boolean;
  setPaused: (paused: boolean) => void;
  waitWhilePaused: () => Promise<void>;
}

export function createSyncController(): NearbySyncController {
  let paused = false;
  let waiters: (() => void)[] = [];
  return {
    isPaused: () => paused,
    setPaused: (next: boolean) => {
      paused = next;
      if (!paused) {
        const list = waiters;
        waiters = [];
        list.forEach((resolve) => resolve());
      }
    },
    waitWhilePaused: async () => {
      if (!paused) return;
      await new Promise<void>((resolve) => {
        waiters.push(resolve);
      });
    },
  };
}

// --- Mutex preventing simultaneous full-sync runs ---
let activeFullSyncPromise: Promise<NearbySyncRunReport> | null = null;

export function isNearbySyncRunning(): boolean {
  return activeFullSyncPromise !== null;
}

// --- Device Identity Detection (Windows / Android Phone / Android Tablet) ---
export function detectLocalDeviceType(): NearbyDeviceType {
  if (typeof navigator === 'undefined') return 'laptop';
  const ua = navigator.userAgent.toLowerCase();
  const isAndroid = ua.includes('android');
  if (isAndroid) {
    return ua.includes('mobile') ? 'phone' : 'tablet';
  }
  if (ua.includes('ipad') || ua.includes('tablet')) return 'tablet';
  if (ua.includes('iphone') || ua.includes('mobile')) return 'phone';
  if (ua.includes('windows') || ua.includes('macintosh') || ua.includes('linux')) return 'laptop';
  return 'desktop';
}

export function defaultDeviceNameForType(type: NearbyDeviceType): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
  if (ua.includes('android')) {
    return type === 'tablet' ? 'Android Tablet' : 'Android Phone';
  }
  if (ua.includes('windows')) return 'Windows Laptop';
  if (ua.includes('macintosh')) return 'Mac Laptop';
  if (ua.includes('ipad')) return 'iPad';
  if (ua.includes('iphone')) return 'iPhone';
  if (type === 'tablet') return 'Tablet';
  if (type === 'phone') return 'Smartphone';
  if (type === 'desktop') return 'Desktop';
  return 'Laptop';
}

export function getOrCreateLocalDeviceIdentity(
  preferredName?: string,
  preferredType?: NearbyDeviceType
): LocalDeviceIdentity {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(DEVICE_IDENTITY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LocalDeviceIdentity>;
        if (typeof parsed.deviceId === 'string' && parsed.deviceId.length >= 6) {
          const identity: LocalDeviceIdentity = {
            deviceId: parsed.deviceId,
            deviceName:
              (preferredName && preferredName.trim()) ||
              parsed.deviceName ||
              defaultDeviceNameForType(preferredType || parsed.deviceType || detectLocalDeviceType()),
            deviceType: preferredType || parsed.deviceType || detectLocalDeviceType(),
            createdAt: parsed.createdAt || new Date().toISOString(),
          };
          return identity;
        }
      }
    } catch {
      // Regenerate below if localStorage unreadable
    }
  }

  const detectedType = preferredType || detectLocalDeviceType();
  const created: LocalDeviceIdentity = {
    deviceId: `dev_${generateId().replace(/-/g, '').slice(0, 20)}`,
    deviceName: (preferredName && preferredName.trim()) || defaultDeviceNameForType(detectedType),
    deviceType: detectedType,
    createdAt: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DEVICE_IDENTITY_KEY, JSON.stringify(created));
    } catch {
      // Non-fatal
    }
  }
  return created;
}

export function updateLocalDeviceIdentity(
  deviceName: string,
  deviceType: NearbyDeviceType
): LocalDeviceIdentity {
  const current = getOrCreateLocalDeviceIdentity();
  const updated: LocalDeviceIdentity = {
    ...current,
    deviceName: deviceName.trim().slice(0, 60) || defaultDeviceNameForType(deviceType),
    deviceType,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DEVICE_IDENTITY_KEY, JSON.stringify(updated));
    } catch {
      // Non-fatal
    }
  }
  return updated;
}

// --- Offline Web Crypto Helpers ---
function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function timingSafeStringEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function generatePairingSecret(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export async function derivePairGroupId(pairingSecret: string): Promise<string> {
  const hex = await sha256Hex(`lifedesk-pair-group:${pairingSecret}`);
  return `grp_${hex.slice(0, 32)}`;
}

export async function deriveRelayAuthProof(pairingSecret: string): Promise<string> {
  // Separate derived proof so the raw pairingSecret is never transmitted over HTTP
  return sha256Hex(`lifedesk-relay-auth:${pairingSecret}`);
}

export async function computePacketSignature(
  pairingSecret: string,
  packetWithoutSig: Omit<NearbySyncPacket, 'signature'>
): Promise<string> {
  const keyBytes = new TextEncoder().encode(pairingSecret);
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const payload = new TextEncoder().encode(
    JSON.stringify({
      packetId: packetWithoutSig.packetId,
      fromDeviceId: packetWithoutSig.fromDeviceId,
      pairGroupId: packetWithoutSig.pairGroupId,
      createdAt: packetWithoutSig.createdAt,
      count: packetWithoutSig.records.length,
      recordKeys: packetWithoutSig.records.map((r) => `${r.entityType}:${r.entityId}:${r.version}:${r.deleted ? 1 : 0}`),
    })
  );
  const sig = await crypto.subtle.sign('HMAC', key, payload);
  return bytesToHex(new Uint8Array(sig));
}

export async function verifyPacketSignature(
  pairingSecret: string,
  packet: NearbySyncPacket
): Promise<boolean> {
  if (!packet || typeof packet.signature !== 'string' || !packet.signature) return false;
  const { signature, ...rest } = packet;
  const expected = await computePacketSignature(pairingSecret, rest);
  return timingSafeStringEqual(expected, signature);
}

// --- QR Pairing Bundle Helpers ---
export async function createPairingBundle(
  identity: LocalDeviceIdentity,
  existingGroupSecret?: string
): Promise<NearbyPairingBundle> {
  const pairingSecret = existingGroupSecret || generatePairingSecret();
  const pairGroupId = await derivePairGroupId(pairingSecret);
  const issuedAt = new Date();
  const expiresAt = new Date(issuedAt.getTime() + PAIRING_TTL_MS);
  return {
    app: 'LifeDesk',
    kind: 'nearby-pair',
    version: 1,
    deviceId: identity.deviceId,
    deviceName: identity.deviceName,
    deviceType: identity.deviceType,
    pairingSecret,
    pairGroupId,
    issuedAt: issuedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
  };
}

export async function parsePairingBundle(
  rawInput: string
): Promise<{ valid: boolean; bundle?: NearbyPairingBundle; error?: string }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawInput.trim());
  } catch {
    return { valid: false, error: 'Pairing data is not valid JSON or QR text.' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, error: 'Invalid pairing bundle format.' };
  }
  const b = parsed as Partial<NearbyPairingBundle>;
  if (b.app !== 'LifeDesk' || b.kind !== 'nearby-pair' || b.version !== 1) {
    return { valid: false, error: 'This QR code is not a LifeDesk trusted-device pairing code.' };
  }
  if (
    typeof b.deviceId !== 'string' ||
    b.deviceId.length < 6 ||
    typeof b.pairingSecret !== 'string' ||
    b.pairingSecret.length < 16 ||
    typeof b.deviceName !== 'string'
  ) {
    return { valid: false, error: 'Pairing code is missing required device verification fields.' };
  }
  if (b.expiresAt && new Date(b.expiresAt).getTime() < Date.now()) {
    return { valid: false, error: 'This pairing QR code has expired. Generate a fresh one on the other device.' };
  }

  const derivedGroup = await derivePairGroupId(b.pairingSecret);
  if (b.pairGroupId && b.pairGroupId !== derivedGroup) {
    return { valid: false, error: 'Pairing group verification check failed.' };
  }

  const validTypes: NearbyDeviceType[] = ['laptop', 'desktop', 'phone', 'tablet'];
  const deviceType: NearbyDeviceType = validTypes.includes(b.deviceType as NearbyDeviceType)
    ? (b.deviceType as NearbyDeviceType)
    : 'laptop';

  return {
    valid: true,
    bundle: {
      app: 'LifeDesk',
      kind: 'nearby-pair',
      version: 1,
      deviceId: b.deviceId.slice(0, 64),
      deviceName: b.deviceName.trim().slice(0, 60) || defaultDeviceNameForType(deviceType),
      deviceType,
      pairingSecret: b.pairingSecret,
      pairGroupId: derivedGroup,
      issuedAt: b.issuedAt || new Date().toISOString(),
      expiresAt: b.expiresAt || new Date(Date.now() + PAIRING_TTL_MS).toISOString(),
    },
  };
}

export function buildPairedDeviceFromBundle(bundle: NearbyPairingBundle): PairedDevice {
  return {
    id: bundle.deviceId,
    name: bundle.deviceName,
    type: bundle.deviceType,
    trusted: true,
    pairingSecret: bundle.pairingSecret,
    pairGroupId: bundle.pairGroupId,
    pairedAt: new Date().toISOString(),
    transport: 'local_relay',
    lastSeenAt: null,
    lastSyncedAt: null,
    lastStatus: 'offline',
    lastError: null,
    lastRecordsSent: 0,
    lastRecordsReceived: 0,
    lastConflictCount: 0,
  };
}

// --- Pure Deterministic Record Helpers (Versions, Timestamps, Tombstones, Loop Prevention) ---
export function getRecordTitle(entityType: NearbyEntityType, record: SyncableRecord | null): string {
  if (!record) return `Deleted ${entityType.replace('_', ' ')}`;
  switch (entityType) {
    case 'note':
      return (record as NoteItem).title || 'Untitled Note';
    case 'folder':
      return (record as NoteFolder).name || 'Untitled Folder';
    case 'event':
      return (record as CalendarEvent).title || 'Untitled Event';
    case 'alarm':
      return (record as AlarmItem).label || 'Alarm';
    case 'timer':
      return (record as TimerItem).label || 'Timer';
    case 'finance_account':
      return (record as FinanceAccount).name || 'Account';
    case 'finance_transaction':
      return (record as FinanceTransaction).title || 'Transaction';
    case 'finance_budget': {
      const b = record as FinanceBudget;
      return `${b.monthKey} · ${b.category === '__overall__' ? 'Overall Budget' : b.category}`;
    }
    case 'finance_goal':
      return (record as FinanceGoal).name || 'Savings Goal';
    case 'finance_recurring':
      return (record as FinanceRecurring).title || 'Recurring Item';
    case 'wallpaper_asset':
      return (record as WallpaperAsset).name || 'Wallpaper';
    case 'life_area':
      return (record as LifeArea).name || 'Life Area';
    case 'life_goal':
      return (record as LifeGoal).title || 'Goal';
    case 'habit':
      return (record as HabitItem).name || 'Habit';
    case 'habit_log': {
      const l = record as HabitLog;
      return `Habit log (${l.dateKey})`;
    }
    case 'study_subject':
      return (record as StudySubject).name || 'Study Subject';
    case 'study_chapter':
      return (record as StudyChapter).title || 'Study Chapter';
    case 'study_session': {
      const s = record as StudySession;
      return `Study session (${s.dateKey})`;
    }
  }
}

export function getRecordUpdatedAt(entityType: NearbyEntityType, record: SyncableRecord): string {
  if (entityType === 'note') return (record as NoteItem).updatedAt || (record as NoteItem).createdAt;
  if (entityType === 'event') return (record as CalendarEvent).updatedAt || (record as CalendarEvent).createdAt;
  if (entityType === 'habit_log') return (record as HabitLog).updatedAt || (record as HabitLog).completedAt || new Date(0).toISOString();
  if ('updatedAt' in record && typeof record.updatedAt === 'string') return record.updatedAt;
  if ('createdAt' in record && typeof record.createdAt === 'string') return record.createdAt;
  return new Date(0).toISOString();
}

export function getRecordFingerprint(entityType: NearbyEntityType, record: SyncableRecord): string {
  switch (entityType) {
    case 'note': {
      const n = record as NoteItem;
      return JSON.stringify([n.title, n.plainText, n.folderId, n.pinned, [...(n.tags || [])].sort()]);
    }
    case 'folder': {
      return JSON.stringify([(record as NoteFolder).name]);
    }
    case 'event': {
      const e = record as CalendarEvent;
      return JSON.stringify([e.title, e.description, e.location, e.start, e.end, e.allDay, e.recurrence, e.recurrenceUntil]);
    }
    case 'alarm': {
      const a = record as AlarmItem;
      return JSON.stringify([a.label, a.time, [...(a.days || [])].sort(), a.enabled, a.sound, a.snoozeMinutes]);
    }
    case 'timer': {
      const t = record as TimerItem;
      return JSON.stringify([t.label, t.durationMs, t.sound, t.isSavedPreset]);
    }
    case 'finance_account': {
      const a = record as FinanceAccount;
      return JSON.stringify([a.name, a.type, a.currency, a.openingBalance, a.description, a.color, a.includeInBalance]);
    }
    case 'finance_transaction': {
      const t = record as FinanceTransaction;
      return JSON.stringify([t.type, t.amount, t.adjustmentDirection, t.currency, t.title, t.category, t.date, t.accountId, t.toAccountId, t.notes]);
    }
    case 'finance_budget': {
      const b = record as FinanceBudget;
      return JSON.stringify([b.monthKey, b.category, b.limitAmount, b.currency, b.alertThresholdPercent]);
    }
    case 'finance_goal': {
      const g = record as FinanceGoal;
      return JSON.stringify([g.name, g.targetAmount, g.currentAmount, g.targetDate, g.currency, (g.contributions || []).length]);
    }
    case 'finance_recurring': {
      const r = record as FinanceRecurring;
      return JSON.stringify([r.title, r.type, r.amount, r.category, r.accountId, r.frequency, r.interval, r.startDate, r.endDate, r.active, [...(r.paidOccurrenceKeys || [])].sort()]);
    }
    case 'wallpaper_asset': {
      const w = record as WallpaperAsset;
      return JSON.stringify([w.name, w.sizeBytes, w.width, w.height, w.updatedAt]);
    }
    case 'life_area': {
      const a = record as LifeArea;
      return JSON.stringify([a.name, a.description, a.color, a.icon]);
    }
    case 'life_goal': {
      const g = record as LifeGoal;
      return JSON.stringify([g.title, g.description, g.areaId, g.targetDate, g.status]);
    }
    case 'habit': {
      const h = record as HabitItem;
      return JSON.stringify([h.name, h.description, h.category, h.color, h.icon, h.frequency, h.targetPerWeek, [...(h.weekdays || [])].sort(), h.preferredTime, h.reminderEnabled, h.status, h.areaId, [...(h.goalIds || [])].sort(), h.notes]);
    }
    case 'habit_log': {
      const l = record as HabitLog;
      return JSON.stringify([l.habitId, l.dateKey, l.status, l.note]);
    }
    case 'study_subject': {
      const s = record as StudySubject;
      return JSON.stringify([s.name, s.code, s.description, s.color, s.targetDate, s.targetHours, s.order]);
    }
    case 'study_chapter': {
      const c = record as StudyChapter;
      return JSON.stringify([c.subjectId, c.title, c.notes, c.completed, c.order, c.startDate, c.dueDate, [...(c.scheduledDates || [])].sort(), c.estimatedMinutes]);
    }
    case 'study_session': {
      const s = record as StudySession;
      return JSON.stringify([s.subjectId, s.chapterId, s.mode, s.durationMs, s.targetDurationMs, s.dateKey, s.note]);
    }
  }
}

export function stampLocalRecord<T extends SyncableRecord>(
  record: T,
  localDeviceId: string
): T {
  const nextVersion = Math.max(1, (record.syncVersion || 0) + 1);
  return {
    ...record,
    syncVersion: nextVersion,
    originDeviceId: localDeviceId,
  };
}

export function createTombstoneRecord(
  entityType: NearbyEntityType,
  entityId: string,
  prevVersion: number | undefined,
  localDeviceId: string
): SyncTombstone {
  return {
    id: `${entityType}:${entityId}`,
    entityType,
    entityId,
    version: Math.max(1, (prevVersion || 0) + 1),
    deletedAt: new Date().toISOString(),
    originDeviceId: localDeviceId,
  };
}

export interface MergeEnvelopeOutcome {
  action: 'skip' | 'put' | 'delete' | 'conflict';
  record?: SyncableRecord;
  tombstone?: SyncTombstone;
  conflict?: SyncConflict;
}

/**
 * Pure, deterministic two-way merge for one record envelope using stable ID,
 * version number, updatedAt timestamp, originDeviceId, and deletion tombstone.
 * Preserves conflicts safely whenever automatic resolution could overwrite user edits.
 */
export function mergeNearbyEnvelope(
  envelope: NearbyRecordEnvelope,
  localRecord: SyncableRecord | null,
  localTombstone: SyncTombstone | null,
  localDeviceId: string,
  sourceDeviceName: string
): MergeEnvelopeOutcome {
  // Loop prevention: ignore records that originated from this very device
  if (envelope.originDeviceId === localDeviceId) {
    return { action: 'skip' };
  }

  const remoteUpdatedMs = new Date(envelope.updatedAt || 0).getTime();

  // Case A: Incoming deletion tombstone
  if (envelope.deleted) {
    const tombstone: SyncTombstone = envelope.tombstone || {
      id: `${envelope.entityType}:${envelope.entityId}`,
      entityType: envelope.entityType,
      entityId: envelope.entityId,
      version: Math.max(1, envelope.version),
      deletedAt: envelope.updatedAt || new Date().toISOString(),
      originDeviceId: envelope.originDeviceId,
    };

    if (!localRecord) {
      if (!localTombstone || tombstone.version > localTombstone.version) {
        return { action: 'delete', tombstone };
      }
      return { action: 'skip' };
    }

    const localVersion = localRecord.syncVersion || 1;
    const localUpdatedMs = new Date(getRecordUpdatedAt(envelope.entityType, localRecord)).getTime();

    // If local record was edited strictly after deletion or has a higher version from a different device, preserve as conflict
    if (localVersion >= tombstone.version && localUpdatedMs > remoteUpdatedMs + 1000) {
      return {
        action: 'conflict',
        conflict: {
          id: `conflict-nearby-${envelope.entityType}-${envelope.entityId}`,
          entityType: envelope.entityType,
          entityId: envelope.entityId,
          provider: 'nearby',
          externalId: envelope.entityId,
          sourceDeviceName,
          title: getRecordTitle(envelope.entityType, localRecord),
          localData: localRecord,
          remoteData: null,
          detectedAt: new Date().toISOString(),
          resolved: false,
        },
      };
    }

    return { action: 'delete', tombstone };
  }

  // Case B: Incoming live record create/update
  if (!envelope.data) return { action: 'skip' };
  const remoteRecord: SyncableRecord = {
    ...envelope.data,
    syncVersion: Math.max(1, envelope.version),
    originDeviceId: envelope.originDeviceId,
  };

  if (!localRecord) {
    // Check local tombstone so stale copies don't resurrect a newer deletion
    if (localTombstone) {
      const tombMs = new Date(localTombstone.deletedAt).getTime();
      if (envelope.version <= localTombstone.version && remoteUpdatedMs <= tombMs + 1000) {
        return { action: 'skip' };
      }
      // Concurrent edit vs local delete -> preserve conflict
      return {
        action: 'conflict',
        conflict: {
          id: `conflict-nearby-${envelope.entityType}-${envelope.entityId}`,
          entityType: envelope.entityType,
          entityId: envelope.entityId,
          provider: 'nearby',
          externalId: envelope.entityId,
          sourceDeviceName,
          title: getRecordTitle(envelope.entityType, remoteRecord),
          localData: null,
          remoteData: remoteRecord,
          detectedAt: new Date().toISOString(),
          resolved: false,
        },
      };
    }
    return { action: 'put', record: remoteRecord };
  }

  // Both local and remote exist: skip if materially identical
  if (
    getRecordFingerprint(envelope.entityType, localRecord) ===
    getRecordFingerprint(envelope.entityType, remoteRecord)
  ) {
    return { action: 'skip' };
  }

  const localVersion = localRecord.syncVersion || 1;
  const localUpdatedMs = new Date(getRecordUpdatedAt(envelope.entityType, localRecord)).getTime();
  const bothEditedByDifferentDevices =
    localRecord.originDeviceId &&
    localRecord.originDeviceId !== envelope.originDeviceId &&
    localVersion === envelope.version;

  if (bothEditedByDifferentDevices) {
    // True concurrent conflict: never silently overwrite!
    return {
      action: 'conflict',
      conflict: {
        id: `conflict-nearby-${envelope.entityType}-${envelope.entityId}`,
        entityType: envelope.entityType,
        entityId: envelope.entityId,
        provider: 'nearby',
        externalId: envelope.entityId,
        sourceDeviceName,
        title: getRecordTitle(envelope.entityType, localRecord),
        localData: localRecord,
        remoteData: remoteRecord,
        detectedAt: new Date().toISOString(),
        resolved: false,
      },
    };
  }

  if (envelope.version > localVersion) {
    // If local was edited more recently AND from a different origin, preserve as conflict
    if (localRecord.originDeviceId === localDeviceId && localUpdatedMs > remoteUpdatedMs + 5000) {
      return {
        action: 'conflict',
        conflict: {
          id: `conflict-nearby-${envelope.entityType}-${envelope.entityId}`,
          entityType: envelope.entityType,
          entityId: envelope.entityId,
          provider: 'nearby',
          externalId: envelope.entityId,
          sourceDeviceName,
          title: getRecordTitle(envelope.entityType, localRecord),
          localData: localRecord,
          remoteData: remoteRecord,
          detectedAt: new Date().toISOString(),
          resolved: false,
        },
      };
    }
    return { action: 'put', record: remoteRecord };
  }

  if (envelope.version === localVersion && remoteUpdatedMs > localUpdatedMs + 1000) {
    return { action: 'put', record: remoteRecord };
  }

  return { action: 'skip' };
}

// --- Workspace Snapshot Envelope Builders ---
export async function buildWorkspaceEnvelopes(
  localDeviceId: string
): Promise<NearbyRecordEnvelope[]> {
  const [ws, tombstones] = await Promise.all([loadWorkspace(), getSyncTombstones()]);
  const envelopes: NearbyRecordEnvelope[] = [];

  for (const note of ws.notes) {
    envelopes.push({
      entityType: 'note',
      entityId: note.id,
      version: note.syncVersion || 1,
      updatedAt: note.updatedAt || note.createdAt,
      originDeviceId: note.originDeviceId || localDeviceId,
      deleted: false,
      data: note,
    });
  }
  for (const folder of ws.folders) {
    envelopes.push({
      entityType: 'folder',
      entityId: folder.id,
      version: folder.syncVersion || 1,
      updatedAt: folder.createdAt,
      originDeviceId: folder.originDeviceId || localDeviceId,
      deleted: false,
      data: folder,
    });
  }
  for (const event of ws.events) {
    envelopes.push({
      entityType: 'event',
      entityId: event.id,
      version: event.syncVersion || 1,
      updatedAt: event.updatedAt || event.createdAt,
      originDeviceId: event.originDeviceId || localDeviceId,
      deleted: false,
      data: event,
    });
  }
  for (const alarm of ws.alarms) {
    envelopes.push({
      entityType: 'alarm',
      entityId: alarm.id,
      version: alarm.syncVersion || 1,
      updatedAt: alarm.createdAt,
      originDeviceId: alarm.originDeviceId || localDeviceId,
      deleted: false,
      data: alarm,
    });
  }
  for (const timer of ws.timers) {
    envelopes.push({
      entityType: 'timer',
      entityId: timer.id,
      version: timer.syncVersion || 1,
      updatedAt: timer.createdAt,
      originDeviceId: timer.originDeviceId || localDeviceId,
      deleted: false,
      data: timer,
    });
  }
  const pushList = (type: NearbyEntityType, items: SyncableRecord[]) => {
    for (const item of items) {
      envelopes.push({
        entityType: type,
        entityId: item.id,
        version: item.syncVersion || 1,
        updatedAt: getRecordUpdatedAt(type, item),
        originDeviceId: item.originDeviceId || localDeviceId,
        deleted: false,
        data: item,
      });
    }
  };
  pushList('finance_account', ws.financeAccounts);
  pushList('finance_transaction', ws.financeTransactions);
  pushList('finance_budget', ws.financeBudgets);
  pushList('finance_goal', ws.financeGoals);
  pushList('finance_recurring', ws.financeRecurring);
  pushList('wallpaper_asset', ws.wallpaperAssets);
  pushList('life_area', ws.lifeAreas);
  pushList('life_goal', ws.lifeGoals);
  pushList('habit', ws.habits);
  pushList('habit_log', ws.habitLogs);
  pushList('study_subject', ws.studySubjects);
  pushList('study_chapter', ws.studyChapters);
  pushList('study_session', ws.studySessions);

  for (const t of tombstones) {
    envelopes.push({
      entityType: t.entityType,
      entityId: t.entityId,
      version: t.version,
      updatedAt: t.deletedAt,
      originDeviceId: t.originDeviceId,
      deleted: true,
      tombstone: t,
    });
  }

  return envelopes;
}

export async function queueChangeForOfflineDevices(
  entityType: NearbyEntityType,
  entityId: string,
  operation: 'create' | 'update' | 'delete',
  version: number,
  updatedAt: string,
  originDeviceId: string,
  payload?: SyncableRecord,
  tombstone?: SyncTombstone,
  excludeDeviceId?: string
): Promise<void> {
  const devices = await getPairedDevices();
  if (devices.length === 0) return;

  const nowIso = new Date().toISOString();
  const tasks: Promise<void>[] = [];
  for (const device of devices) {
    if (excludeDeviceId && device.id === excludeDeviceId) continue;
    const item: DeviceSyncQueueItem = {
      id: `${device.id}:${entityType}:${entityId}`,
      targetDeviceId: device.id,
      entityType,
      entityId,
      operation,
      version,
      updatedAt,
      originDeviceId,
      payload,
      tombstone,
      createdAt: nowIso,
    };
    tasks.push(putNearbyQueueItem(item));
  }
  await Promise.all(tasks);
}

// --- Signed Packet Builders ---
export async function buildSignedDeltaPacket(
  identity: LocalDeviceIdentity,
  device: PairedDevice,
  records: NearbyRecordEnvelope[]
): Promise<NearbySyncPacket> {
  const unsigned: Omit<NearbySyncPacket, 'signature'> = {
    app: 'LifeDesk',
    kind: 'nearby-delta',
    version: 1,
    packetId: `pkt_${generateId().replace(/-/g, '').slice(0, 18)}`,
    fromDeviceId: identity.deviceId,
    fromDeviceName: identity.deviceName,
    fromDeviceType: identity.deviceType,
    targetDeviceId: device.id,
    pairGroupId: device.pairGroupId,
    createdAt: new Date().toISOString(),
    records,
  };
  const signature = await computePacketSignature(device.pairingSecret, unsigned);
  return { ...unsigned, signature };
}

export async function buildManualSyncPacket(
  identity: LocalDeviceIdentity,
  device: PairedDevice
): Promise<NearbySyncPacket> {
  const queue = await getNearbyQueueForDevice(device.id);
  const records: NearbyRecordEnvelope[] =
    queue.length > 0
      ? queue.map((q) => ({
          entityType: q.entityType,
          entityId: q.entityId,
          version: q.version,
          updatedAt: q.updatedAt,
          originDeviceId: q.originDeviceId,
          deleted: q.operation === 'delete',
          data: q.payload,
          tombstone: q.tombstone,
        }))
      : await buildWorkspaceEnvelopes(identity.deviceId);
  return buildSignedDeltaPacket(identity, device, records);
}

// --- Same-Device Offline BroadcastChannel Transport ---
type NearbyBroadcastMsg =
  | { type: 'nearby_ping'; fromDeviceId: string; fromDeviceName: string; fromDeviceType: NearbyDeviceType; nonce: string }
  | { type: 'nearby_pong'; fromDeviceId: string; fromDeviceName: string; fromDeviceType: NearbyDeviceType; nonce: string }
  | { type: 'nearby_packet'; packet: NearbySyncPacket; nonce: string }
  | { type: 'nearby_ack'; fromDeviceId: string; packetId: string; ok: boolean; nonce: string };

let nearbyChannel: BroadcastChannel | null = null;
function getNearbyChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!nearbyChannel) {
    nearbyChannel = new BroadcastChannel(NEARBY_CHANNEL_NAME);
  }
  return nearbyChannel;
}

export function startNearbyBroadcastResponder(
  identityRef: { current: LocalDeviceIdentity },
  onIncomingApplied: () => Promise<void>
): () => void {
  const ch = getNearbyChannel();
  if (!ch) return () => {};

  const handler = async (ev: MessageEvent<NearbyBroadcastMsg>) => {
    const msg = ev.data;
    if (!msg) return;
    const identity = identityRef.current;

    if (msg.type === 'nearby_ping' && msg.fromDeviceId !== identity.deviceId) {
      ch.postMessage({
        type: 'nearby_pong',
        fromDeviceId: identity.deviceId,
        fromDeviceName: identity.deviceName,
        fromDeviceType: identity.deviceType,
        nonce: msg.nonce,
      } satisfies NearbyBroadcastMsg);
      return;
    }

    if (msg.type === 'nearby_packet' && msg.packet.fromDeviceId !== identity.deviceId) {
      const devices = await getPairedDevices();
      const sender = devices.find((d) => d.id === msg.packet.fromDeviceId);
      if (!sender) return;
      const valid = await verifyPacketSignature(sender.pairingSecret, msg.packet);
      if (!valid) return;

      const applied = await applyIncomingPackets([msg.packet], sender, identity.deviceId);
      ch.postMessage({
        type: 'nearby_ack',
        fromDeviceId: identity.deviceId,
        packetId: msg.packet.packetId,
        ok: applied.verifiedCommit,
        nonce: msg.nonce,
      } satisfies NearbyBroadcastMsg);
      if (applied.recordsReceived > 0 || applied.conflictsCount > 0) {
        await onIncomingApplied();
      }
    }
  };

  ch.addEventListener('message', handler);
  return () => ch.removeEventListener('message', handler);
}

// --- Local Relay HTTP Helpers (Zero Cloud Services) ---
async function relayPost<T>(
  endpoint: string,
  pairingSecret: string,
  body: Record<string, unknown>
): Promise<T> {
  const authProof = await deriveRelayAuthProof(pairingSecret);
  const resp = await fetch(`/api/nearby/${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authProof}`,
    },
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    const err = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `Nearby relay request failed (${resp.status})`);
  }
  return (await resp.json()) as T;
}

export async function announceLocalRelayPresence(
  identity: LocalDeviceIdentity,
  pairedDevices: PairedDevice[]
): Promise<Map<string, { lastSeenAt: string; transport: NearbyTransport }>> {
  const reachable = new Map<string, { lastSeenAt: string; transport: NearbyTransport }>();
  if (pairedDevices.length === 0) return reachable;

  // Group by unique pairGroupId to avoid duplicate presence calls
  const byGroup = new Map<string, PairedDevice>();
  for (const d of pairedDevices) {
    if (!byGroup.has(d.pairGroupId)) byGroup.set(d.pairGroupId, d);
  }

  for (const [pairGroupId, rep] of byGroup.entries()) {
    try {
      const res = await relayPost<{
        ok: boolean;
        peers: { deviceId: string; lastSeenAt: string }[];
      }>('presence', rep.pairingSecret, {
        pairGroupId,
        deviceId: identity.deviceId,
        deviceName: identity.deviceName,
        deviceType: identity.deviceType,
      });
      if (Array.isArray(res.peers)) {
        for (const p of res.peers) {
          reachable.set(p.deviceId, { lastSeenAt: p.lastSeenAt, transport: 'local_relay' });
        }
      }
    } catch {
      // Relay unreachable (e.g. strictly offline air-gapped device) — skip gracefully
    }
  }
  return reachable;
}

export async function revokeDeviceFromRelay(
  device: PairedDevice
): Promise<void> {
  try {
    await relayPost('revoke', device.pairingSecret, {
      pairGroupId: device.pairGroupId,
      deviceId: device.id,
    });
  } catch {
    // Non-fatal when offline
  }
}

export async function discoverReachablePeers(
  identity: LocalDeviceIdentity,
  pairedDevices: PairedDevice[]
): Promise<Map<string, { transport: NearbyTransport; lastSeenAt: string }>> {
  const found = new Map<string, { transport: NearbyTransport; lastSeenAt: string }>();
  const pairedIds = new Set(pairedDevices.map((d) => d.id));

  // 1. Check same-device BroadcastChannel windows (works 100% offline)
  const ch = getNearbyChannel();
  if (ch) {
    const nonce = generateId();
    await new Promise<void>((resolve) => {
      const handler = (ev: MessageEvent<NearbyBroadcastMsg>) => {
        if (ev.data?.type === 'nearby_pong' && ev.data.nonce === nonce) {
          if (pairedIds.has(ev.data.fromDeviceId)) {
            found.set(ev.data.fromDeviceId, {
              transport: 'broadcast',
              lastSeenAt: new Date().toISOString(),
            });
          }
        }
      };
      ch.addEventListener('message', handler);
      ch.postMessage({
        type: 'nearby_ping',
        fromDeviceId: identity.deviceId,
        fromDeviceName: identity.deviceName,
        fromDeviceType: identity.deviceType,
        nonce,
      } satisfies NearbyBroadcastMsg);
      setTimeout(() => {
        ch.removeEventListener('message', handler);
        resolve();
      }, DISCOVERY_TIMEOUT_MS);
    });
  }

  // 2. Check local-network server relay (zero cloud)
  if (typeof navigator === 'undefined' || navigator.onLine) {
    const relayPeers = await announceLocalRelayPresence(identity, pairedDevices);
    for (const [id, info] of relayPeers.entries()) {
      if (pairedIds.has(id) && !found.has(id)) {
        found.set(id, info);
      }
    }
  }

  return found;
}

// --- Incoming Packet Merge & Atomic Commit ---
export interface ApplyPacketsOutcome {
  recordsReceived: number;
  conflictsCount: number;
  acceptedEnvelopes: NearbyRecordEnvelope[];
  verifiedCommit: boolean;
}

export async function applyIncomingPackets(
  packets: NearbySyncPacket[],
  sender: PairedDevice,
  localDeviceId: string
): Promise<ApplyPacketsOutcome> {
  const [ws, tombstones] = await Promise.all([loadWorkspace(), getSyncTombstones()]);

  const noteMap = new Map<string, SyncableRecord>(ws.notes.map((r) => [r.id, r]));
  const folderMap = new Map<string, SyncableRecord>(ws.folders.map((r) => [r.id, r]));
  const eventMap = new Map<string, SyncableRecord>(ws.events.map((r) => [r.id, r]));
  const alarmMap = new Map<string, SyncableRecord>(ws.alarms.map((r) => [r.id, r]));
  const timerMap = new Map<string, SyncableRecord>(ws.timers.map((r) => [r.id, r]));
  const finAccMap = new Map<string, SyncableRecord>(ws.financeAccounts.map((r) => [r.id, r]));
  const finTxMap = new Map<string, SyncableRecord>(ws.financeTransactions.map((r) => [r.id, r]));
  const finBudMap = new Map<string, SyncableRecord>(ws.financeBudgets.map((r) => [r.id, r]));
  const finGoalMap = new Map<string, SyncableRecord>(ws.financeGoals.map((r) => [r.id, r]));
  const finRecMap = new Map<string, SyncableRecord>(ws.financeRecurring.map((r) => [r.id, r]));
  const wpAssetMap = new Map<string, SyncableRecord>(ws.wallpaperAssets.map((r) => [r.id, r]));
  const lifeAreaMap = new Map<string, SyncableRecord>(ws.lifeAreas.map((r) => [r.id, r]));
  const lifeGoalMap = new Map<string, SyncableRecord>(ws.lifeGoals.map((r) => [r.id, r]));
  const habitMap = new Map<string, SyncableRecord>(ws.habits.map((r) => [r.id, r]));
  const habitLogMap = new Map<string, SyncableRecord>(ws.habitLogs.map((r) => [r.id, r]));
  const studySubjectMap = new Map<string, SyncableRecord>(ws.studySubjects.map((r) => [r.id, r]));
  const studyChapterMap = new Map<string, SyncableRecord>(ws.studyChapters.map((r) => [r.id, r]));
  const studySessionMap = new Map<string, SyncableRecord>(ws.studySessions.map((r) => [r.id, r]));
  const tombMap = new Map<string, SyncTombstone>(tombstones.map((t) => [t.id, t]));

  const getMap = (type: NearbyEntityType) => {
    switch (type) {
      case 'note':
        return noteMap;
      case 'folder':
        return folderMap;
      case 'event':
        return eventMap;
      case 'alarm':
        return alarmMap;
      case 'timer':
        return timerMap;
      case 'finance_account':
        return finAccMap;
      case 'finance_transaction':
        return finTxMap;
      case 'finance_budget':
        return finBudMap;
      case 'finance_goal':
        return finGoalMap;
      case 'finance_recurring':
        return finRecMap;
      case 'wallpaper_asset':
        return wpAssetMap;
      case 'life_area':
        return lifeAreaMap;
      case 'life_goal':
        return lifeGoalMap;
      case 'habit':
        return habitMap;
      case 'habit_log':
        return habitLogMap;
      case 'study_subject':
        return studySubjectMap;
      case 'study_chapter':
        return studyChapterMap;
      case 'study_session':
        return studySessionMap;
    }
  };

  const puts: { entityType: NearbyEntityType; record: SyncableRecord }[] = [];
  const deletes: { entityType: NearbyEntityType; entityId: string }[] = [];
  const newTombstones: SyncTombstone[] = [];
  const conflicts: SyncConflict[] = [];
  const acceptedEnvelopes: NearbyRecordEnvelope[] = [];

  for (const packet of packets) {
    for (const env of packet.records) {
      const storeMap = getMap(env.entityType);
      const localRecord = storeMap.get(env.entityId) || null;
      const localTomb = tombMap.get(`${env.entityType}:${env.entityId}`) || null;

      const outcome = mergeNearbyEnvelope(env, localRecord, localTomb, localDeviceId, sender.name);
      if (outcome.action === 'put' && outcome.record) {
        puts.push({ entityType: env.entityType, record: outcome.record });
        storeMap.set(env.entityId, outcome.record);
        acceptedEnvelopes.push(env);
      } else if (outcome.action === 'delete' && outcome.tombstone) {
        deletes.push({ entityType: env.entityType, entityId: env.entityId });
        newTombstones.push(outcome.tombstone);
        storeMap.delete(env.entityId);
        tombMap.set(outcome.tombstone.id, outcome.tombstone);
        acceptedEnvelopes.push(env);
      } else if (outcome.action === 'conflict' && outcome.conflict) {
        conflicts.push(outcome.conflict);
      }
    }
  }

  let verifiedCommit = true;
  if (puts.length > 0 || deletes.length > 0 || newTombstones.length > 0) {
    verifiedCommit = await applyNearbyCommitBatch({ puts, deletes, tombstones: newTombstones });
  }
  for (const conflict of conflicts) {
    await putSyncConflict(conflict);
  }

  return {
    recordsReceived: acceptedEnvelopes.length,
    conflictsCount: conflicts.length,
    acceptedEnvelopes,
    verifiedCommit,
  };
}

export async function importManualSyncPacket(
  rawJson: string,
  localDeviceId: string
): Promise<{
  ok: boolean;
  error?: string;
  senderName?: string;
  recordsReceived: number;
  conflictsCount: number;
}> {
  let packet: NearbySyncPacket;
  try {
    packet = JSON.parse(rawJson.trim()) as NearbySyncPacket;
  } catch {
    return { ok: false, error: 'Selected file is not a valid LifeDesk sync packet.', recordsReceived: 0, conflictsCount: 0 };
  }
  if (packet.app !== 'LifeDesk' || packet.kind !== 'nearby-delta' || !Array.isArray(packet.records)) {
    return { ok: false, error: 'Not a recognized LifeDesk Nearby Sync delta file.', recordsReceived: 0, conflictsCount: 0 };
  }

  const devices = await getPairedDevices();
  const sender = devices.find((d) => d.id === packet.fromDeviceId);
  if (!sender) {
    return {
      ok: false,
      error: 'This sync file came from an untrusted or unpaired device. Pair the device via QR first.',
      recordsReceived: 0,
      conflictsCount: 0,
    };
  }

  const sigOk = await verifyPacketSignature(sender.pairingSecret, packet);
  if (!sigOk) {
    return {
      ok: false,
      error: 'Sync packet integrity verification failed (signature mismatch).',
      recordsReceived: 0,
      conflictsCount: 0,
    };
  }

  const result = await applyIncomingPackets([packet], sender, localDeviceId);
  await putPairedDevice({
    ...sender,
    lastSeenAt: new Date().toISOString(),
    lastSyncedAt: new Date().toISOString(),
    lastStatus: result.conflictsCount > 0 ? 'needs_attention' : 'synced',
    lastError: null,
    lastRecordsReceived: result.recordsReceived,
    lastConflictCount: result.conflictsCount,
  });

  return {
    ok: result.verifiedCommit,
    senderName: sender.name,
    recordsReceived: result.recordsReceived,
    conflictsCount: result.conflictsCount,
  };
}

// --- Full-Mesh "Sync All My Devices" Coordinator ---
export interface RunNearbySyncOptions {
  mode: 'all' | 'this' | 'retry';
  onlyDeviceIds?: string[];
  controller?: NearbySyncController;
  onProgress?: (event: NearbyProgressEvent) => void;
}

export async function runNearbyFullSync(
  identity: LocalDeviceIdentity,
  options: RunNearbySyncOptions
): Promise<NearbySyncRunReport> {
  if (activeFullSyncPromise) {
    return activeFullSyncPromise;
  }

  const execute = async (): Promise<NearbySyncRunReport> => {
    const startedAt = new Date().toISOString();
    const allDevices = await getPairedDevices();
    const targetDevices =
      options.onlyDeviceIds && options.onlyDeviceIds.length > 0
        ? allDevices.filter((d) => options.onlyDeviceIds!.includes(d.id))
        : allDevices;

    const deviceStates: NearbyProgressEvent['deviceStates'] = {};
    for (const d of allDevices) {
      const q = await getNearbyQueueForDevice(d.id);
      deviceStates[d.id] = {
        status: 'offline',
        progress: 0,
        transport: d.transport,
        recordsSent: 0,
        recordsReceived: 0,
        conflictsCount: 0,
        pendingCount: q.length,
      };
    }

    const emit = (stage: NearbySyncStage, overallProgress: number, message: string) => {
      options.onProgress?.({
        stage,
        overallProgress,
        message,
        deviceStates: { ...deviceStates },
      });
    };

    const reports: NearbyDeviceReport[] = [];
    let totalSent = 0;
    let totalReceived = 0;
    let totalConflicts = 0;
    let verifiedAll = true;
    const newlyReceivedByOrigin: { originId: string; envelopes: NearbyRecordEnvelope[] }[] = [];

    // Handle "Sync This Device" or zero paired devices cleanly
    if (options.mode === 'this' || targetDevices.length === 0) {
      emit('verifying', 60, 'Verifying local IndexedDB records and versions…');
      await loadWorkspace();
      emit('discovering', 85, 'Checking open local windows and local relay inbox…');

      const reachable = await discoverReachablePeers(identity, allDevices);
      // Pull any packets addressed specifically to this device
      const byGroup = new Map<string, PairedDevice>();
      for (const d of allDevices) {
        if (!byGroup.has(d.pairGroupId)) byGroup.set(d.pairGroupId, d);
      }
      for (const [pairGroupId, rep] of byGroup.entries()) {
        try {
          const pullRes = await relayPost<{ ok: boolean; packets: NearbySyncPacket[] }>(
            'pull',
            rep.pairingSecret,
            { pairGroupId, deviceId: identity.deviceId }
          );
          const ackIds: string[] = [];
          for (const pkt of pullRes.packets || []) {
            const sender = allDevices.find((d) => d.id === pkt.fromDeviceId);
            if (!sender) continue;
            const okSig = await verifyPacketSignature(sender.pairingSecret, pkt);
            if (!okSig) continue;
            const applied = await applyIncomingPackets([pkt], sender, identity.deviceId);
            totalReceived += applied.recordsReceived;
            totalConflicts += applied.conflictsCount;
            verifiedAll = verifiedAll && applied.verifiedCommit;
            ackIds.push(pkt.packetId);
          }
          if (ackIds.length > 0) {
            await relayPost('pull', rep.pairingSecret, {
              pairGroupId,
              deviceId: identity.deviceId,
              ackIds,
            });
          }
        } catch {
          // Offline — local verification still succeeded
        }
      }

      for (const d of allDevices) {
        const reach = reachable.get(d.id);
        if (reach && deviceStates[d.id]) {
          deviceStates[d.id].status = 'online';
          deviceStates[d.id].transport = reach.transport;
        }
      }

      const report: NearbySyncRunReport = {
        id: `run_${generateId().slice(0, 12)}`,
        startedAt,
        completedAt: new Date().toISOString(),
        mode: options.mode,
        overallStatus: 'completed',
        totalDevices: allDevices.length,
        syncedDevices: 0,
        offlineDevices: allDevices.filter((d) => !reachable.has(d.id)).length,
        failedDevices: 0,
        recordsSent: totalSent,
        recordsReceived: totalReceived,
        recordsTransferred: totalSent + totalReceived,
        conflictsCount: totalConflicts,
        verifiedCommit: verifiedAll,
        devices: reports,
      };
      await addNearbyHistoryEntry(report);
      emit('completed', 100, 'This device is verified and up to date.');
      return report;
    }

    // Pass 1: Discover all reachable paired trusted devices
    emit('discovering', 10, 'Discovering reachable trusted devices…');
    const reachableMap = await discoverReachablePeers(identity, targetDevices);

    const onlineDevices: PairedDevice[] = [];
    for (const d of targetDevices) {
      const reach = reachableMap.get(d.id);
      if (reach) {
        onlineDevices.push({ ...d, transport: reach.transport, lastSeenAt: reach.lastSeenAt });
        deviceStates[d.id] = {
          ...deviceStates[d.id],
          status: 'online',
          transport: reach.transport,
          progress: 15,
        };
      } else {
        // Offline devices are skipped cleanly without interrupting reachable peers
        deviceStates[d.id] = {
          ...deviceStates[d.id],
          status: 'offline',
          progress: 100,
        };
        const updated: PairedDevice = {
          ...d,
          lastStatus: 'offline',
          lastError: null,
        };
        await putPairedDevice(updated);
        reports.push({
          deviceId: d.id,
          deviceName: d.name,
          deviceType: d.type,
          transport: d.transport,
          status: 'offline',
          recordsSent: 0,
          recordsReceived: 0,
          conflictsCount: 0,
          pendingRemaining: deviceStates[d.id].pendingCount,
          completedAt: new Date().toISOString(),
        });
      }
    }

    emit(
      'syncing',
      22,
      onlineDevices.length > 0
        ? `Found ${onlineDevices.length} reachable device${onlineDevices.length === 1 ? '' : 's'}. Starting two-way sync…`
        : 'No paired devices are currently online. Pending changes stay queued.'
    );

    // Pre-build full snapshot once for peers with no targeted queue yet
    const fullSnapshot = await buildWorkspaceEnvelopes(identity.deviceId);
    let idx = 0;

    // Pass 1: Two-way sync with every reachable device
    for (const device of onlineDevices) {
      if (options.controller?.isPaused()) {
        emit('paused', Math.round(25 + (idx / Math.max(1, onlineDevices.length)) * 45), 'Sync paused.');
        await options.controller.waitWhilePaused();
      }

      idx++;
      deviceStates[device.id] = {
        ...deviceStates[device.id],
        status: 'syncing',
        progress: 35,
      };
      emit(
        'syncing',
        Math.round(25 + ((idx - 0.5) / Math.max(1, onlineDevices.length)) * 45),
        `Syncing with ${device.name}…`
      );

      let sent = 0;
      let received = 0;
      let conflictsCount = 0;
      let errorMessage: string | undefined;
      let status: NearbyDeviceStatus = 'synced';

      try {
        // 1. Pull incoming packets from relay if using local_relay
        if (device.transport === 'local_relay') {
          const pullRes = await relayPost<{ ok: boolean; packets: NearbySyncPacket[] }>(
            'pull',
            device.pairingSecret,
            { pairGroupId: device.pairGroupId, deviceId: identity.deviceId }
          );
          const validPackets: NearbySyncPacket[] = [];
          const ackIds: string[] = [];
          for (const pkt of pullRes.packets || []) {
            if (pkt.fromDeviceId !== device.id) continue;
            const sigOk = await verifyPacketSignature(device.pairingSecret, pkt);
            if (!sigOk) {
              errorMessage = 'Received packet with invalid signature (ignored safely).';
              status = 'needs_attention';
              continue;
            }
            validPackets.push(pkt);
            ackIds.push(pkt.packetId);
          }

          if (validPackets.length > 0) {
            const applied = await applyIncomingPackets(validPackets, device, identity.deviceId);
            received = applied.recordsReceived;
            conflictsCount = applied.conflictsCount;
            verifiedAll = verifiedAll && applied.verifiedCommit;
            if (applied.acceptedEnvelopes.length > 0) {
              newlyReceivedByOrigin.push({ originId: device.id, envelopes: applied.acceptedEnvelopes });
            }
          }

          if (ackIds.length > 0) {
            await relayPost('pull', device.pairingSecret, {
              pairGroupId: device.pairGroupId,
              deviceId: identity.deviceId,
              ackIds,
            });
          }
        }

        deviceStates[device.id].progress = 65;

        // 2. Push pending queued changes (or full versioned snapshot on first sync)
        const pendingQueue = await getNearbyQueueForDevice(device.id);
        const outgoingRecords: NearbyRecordEnvelope[] =
          pendingQueue.length > 0
            ? pendingQueue.map((q) => ({
                entityType: q.entityType,
                entityId: q.entityId,
                version: q.version,
                updatedAt: q.updatedAt,
                originDeviceId: q.originDeviceId,
                deleted: q.operation === 'delete',
                data: q.payload,
                tombstone: q.tombstone,
              }))
            : !device.lastSyncedAt
            ? fullSnapshot
            : fullSnapshot.filter((e) => e.originDeviceId === identity.deviceId);

        if (outgoingRecords.length > 0) {
          const packet = await buildSignedDeltaPacket(identity, device, outgoingRecords);
          if (device.transport === 'broadcast') {
            const ch = getNearbyChannel();
            if (ch) {
              const nonce = generateId();
              await new Promise<void>((resolve, reject) => {
                const timer = setTimeout(() => {
                  ch.removeEventListener('message', ackHandler);
                  reject(new Error('Same-device window did not acknowledge transfer.'));
                }, 2500);
                const ackHandler = (ev: MessageEvent<NearbyBroadcastMsg>) => {
                  if (ev.data?.type === 'nearby_ack' && ev.data.packetId === packet.packetId) {
                    clearTimeout(timer);
                    ch.removeEventListener('message', ackHandler);
                    if (ev.data.ok) resolve();
                    else reject(new Error('Commit verification failed on peer window.'));
                  }
                };
                ch.addEventListener('message', ackHandler);
                ch.postMessage({ type: 'nearby_packet', packet, nonce } satisfies NearbyBroadcastMsg);
              });
            }
          } else {
            await relayPost('push', device.pairingSecret, {
              pairGroupId: device.pairGroupId,
              targetDeviceId: device.id,
              packet,
            });
          }
          sent = outgoingRecords.length;
          await clearNearbyQueueForDevice(device.id);
        }

        if (conflictsCount > 0) {
          status = 'needs_attention';
        }
      } catch (err) {
        status = 'failed';
        errorMessage = err instanceof Error ? err.message : 'Transfer failed.';
      }

      const remainingQueue = await getNearbyQueueForDevice(device.id);
      deviceStates[device.id] = {
        status,
        progress: 100,
        transport: device.transport,
        recordsSent: sent,
        recordsReceived: received,
        conflictsCount,
        pendingCount: remainingQueue.length,
        errorMessage,
      };

      totalSent += sent;
      totalReceived += received;
      totalConflicts += conflictsCount;

      await putPairedDevice({
        ...device,
        lastStatus: status,
        lastError: errorMessage || null,
        lastSyncedAt: status === 'synced' || status === 'needs_attention' ? new Date().toISOString() : device.lastSyncedAt,
        lastRecordsSent: sent,
        lastRecordsReceived: received,
        lastConflictCount: conflictsCount,
      });

      reports.push({
        deviceId: device.id,
        deviceName: device.name,
        deviceType: device.type,
        transport: device.transport,
        status,
        recordsSent: sent,
        recordsReceived: received,
        conflictsCount,
        pendingRemaining: remainingQueue.length,
        errorMessage,
        completedAt: new Date().toISOString(),
      });
    }

    // Pass 2: Distribute newly received changes to other reachable devices (and queue for offline peers)
    if (newlyReceivedByOrigin.length > 0) {
      emit('distributing', 82, 'Distributing received updates to other trusted devices…');
      for (const batch of newlyReceivedByOrigin) {
        for (const other of allDevices) {
          if (other.id === batch.originId) continue;
          const reach = reachableMap.get(other.id);
          if (reach) {
            try {
              const filtered = batch.envelopes.filter((e) => e.originDeviceId !== other.id);
              if (filtered.length === 0) continue;
              const packet = await buildSignedDeltaPacket(identity, other, filtered);
              if (reach.transport === 'local_relay') {
                await relayPost('push', other.pairingSecret, {
                  pairGroupId: other.pairGroupId,
                  targetDeviceId: other.id,
                  packet,
                });
              } else if (reach.transport === 'broadcast') {
                getNearbyChannel()?.postMessage({
                  type: 'nearby_packet',
                  packet,
                  nonce: generateId(),
                } satisfies NearbyBroadcastMsg);
              }
              totalSent += filtered.length;
              const rep = reports.find((r) => r.deviceId === other.id);
              if (rep) rep.recordsSent += filtered.length;
              if (deviceStates[other.id]) {
                deviceStates[other.id].recordsSent += filtered.length;
              }
            } catch {
              // Queue for later delivery if distribution fails
              for (const env of batch.envelopes) {
                if (env.originDeviceId === other.id) continue;
                await putNearbyQueueItem({
                  id: `${other.id}:${env.entityType}:${env.entityId}`,
                  targetDeviceId: other.id,
                  entityType: env.entityType,
                  entityId: env.entityId,
                  operation: env.deleted ? 'delete' : 'update',
                  version: env.version,
                  updatedAt: env.updatedAt,
                  originDeviceId: env.originDeviceId,
                  payload: env.data,
                  tombstone: env.tombstone,
                  createdAt: new Date().toISOString(),
                });
              }
            }
          } else {
            // Offline device: queue received changes so it catches up on reconnect
            for (const env of batch.envelopes) {
              if (env.originDeviceId === other.id) continue;
              await putNearbyQueueItem({
                id: `${other.id}:${env.entityType}:${env.entityId}`,
                targetDeviceId: other.id,
                entityType: env.entityType,
                entityId: env.entityId,
                operation: env.deleted ? 'delete' : 'update',
                version: env.version,
                updatedAt: env.updatedAt,
                originDeviceId: env.originDeviceId,
                payload: env.data,
                tombstone: env.tombstone,
                createdAt: new Date().toISOString(),
              });
            }
            const rep = reports.find((r) => r.deviceId === other.id);
            if (rep) {
              rep.pendingRemaining = (await getNearbyQueueForDevice(other.id)).length;
              deviceStates[other.id].pendingCount = rep.pendingRemaining;
            }
          }
        }
      }
    }

    emit('verifying', 95, 'Verifying committed records…');
    const syncedDevices = reports.filter((r) => r.status === 'synced' || r.status === 'needs_attention').length;
    const offlineDevices = reports.filter((r) => r.status === 'offline').length;
    const failedDevices = reports.filter((r) => r.status === 'failed').length;

    const overallStatus: NearbySyncRunReport['overallStatus'] =
      failedDevices > 0 && syncedDevices === 0
        ? 'failed'
        : failedDevices > 0 || totalConflicts > 0
        ? 'partial'
        : 'completed';

    const finalReport: NearbySyncRunReport = {
      id: `run_${generateId().slice(0, 12)}`,
      startedAt,
      completedAt: new Date().toISOString(),
      mode: options.mode,
      overallStatus,
      totalDevices: targetDevices.length,
      syncedDevices,
      offlineDevices,
      failedDevices,
      recordsSent: totalSent,
      recordsReceived: totalReceived,
      recordsTransferred: totalSent + totalReceived,
      conflictsCount: totalConflicts,
      verifiedCommit: verifiedAll,
      devices: reports,
    };

    await addNearbyHistoryEntry(finalReport);
    emit('completed', 100, 'Synchronization completed.');
    return finalReport;
  };

  activeFullSyncPromise = execute().finally(() => {
    activeFullSyncPromise = null;
  });
  return activeFullSyncPromise;
}
