import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  History,
  Laptop,
  Monitor,
  Pause,
  Play,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  AppSettings,
  DeviceSyncQueueItem,
  LocalDeviceIdentity,
  NearbyDeviceStatus,
  NearbyDeviceType,
  NearbySyncRunReport,
  PairedDevice,
  SyncConflict,
} from '../../types';
import {
  NearbyProgressEvent,
  buildManualSyncPacket,
  importManualSyncPacket,
} from '../../lib/nearbySync';
import { downloadTextFile } from '../../lib/export';
import { MICRO_TRANSITION, VIEW_TRANSITION } from '../../lib/motion';
import { SPRING_TACTILE, SPRING_WIDGET, TACTILE_TAP } from '../../motion/springs';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { AnimatedSwitch } from '../common/AnimatedSwitch';
import { DevicePairingModal } from './DevicePairingModal';
import { SyncHistoryModal } from './SyncHistoryModal';

interface NearbySyncPanelProps {
  identity: LocalDeviceIdentity;
  settings: AppSettings;
  pairedDevices: PairedDevice[];
  nearbyQueue: DeviceSyncQueueItem[];
  nearbyHistory: NearbySyncRunReport[];
  conflicts: SyncConflict[];
  nearbySyncing: boolean;
  nearbyPaused: boolean;
  progress: NearbyProgressEvent | null;
  lastReport: NearbySyncRunReport | null;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onUpdateDeviceIdentity: (name: string, type: NearbyDeviceType) => void;
  onPairDevice: (device: PairedDevice) => Promise<void>;
  onUnpairDevice: (device: PairedDevice) => Promise<void>;
  onSyncAllDevices: () => Promise<void>;
  onSyncThisDevice: () => Promise<void>;
  onTogglePause: () => void;
  onRetryFailedDevices: () => Promise<void>;
  onOpenConflicts: () => void;
  onManualDeltaImported: () => Promise<void>;
  onStatus: (kind: 'ok' | 'error', text: string) => void;
}

const STATUS_META: Record<
  NearbyDeviceStatus,
  { label: string; colorClass: string; dotClass: string }
> = {
  online: {
    label: 'Online',
    colorClass: 'text-[var(--color-success-text)]',
    dotClass: 'bg-[var(--color-success)]',
  },
  syncing: {
    label: 'Syncing',
    colorClass: 'text-[var(--accent-secondary)]',
    dotClass: 'bg-[var(--accent-primary)] animate-pulse',
  },
  synced: {
    label: 'Synced',
    colorClass: 'text-[var(--color-success-text)]',
    dotClass: 'bg-[var(--color-success)]',
  },
  offline: {
    label: 'Offline',
    colorClass: 'text-[var(--text-secondary)]',
    dotClass: 'bg-[var(--text-secondary)]/60',
  },
  failed: {
    label: 'Failed',
    colorClass: 'text-[var(--color-error-text)]',
    dotClass: 'bg-[var(--color-error)]',
  },
  needs_attention: {
    label: 'Needs attention',
    colorClass: 'text-[var(--accent-highlight-text)]',
    dotClass: 'bg-[var(--color-warning)]',
  },
};

function DeviceIcon({ type, className = 'h-4 w-4' }: { type: NearbyDeviceType; className?: string }) {
  switch (type) {
    case 'phone':
      return <Smartphone className={className} />;
    case 'tablet':
      return <Tablet className={className} />;
    case 'desktop':
      return <Monitor className={className} />;
    default:
      return <Laptop className={className} />;
  }
}

export const NearbySyncPanel: React.FC<NearbySyncPanelProps> = ({
  identity,
  settings,
  pairedDevices,
  nearbyQueue,
  nearbyHistory,
  conflicts,
  nearbySyncing,
  nearbyPaused,
  progress,
  lastReport,
  onUpdateSettings,
  onUpdateDeviceIdentity,
  onPairDevice,
  onUnpairDevice,
  onSyncAllDevices,
  onSyncThisDevice,
  onTogglePause,
  onRetryFailedDevices,
  onOpenConflicts,
  onManualDeltaImported,
  onStatus,
}) => {
  const prefersReduced = useReducedMotion();
  const [pairingOpen, setPairingOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [unpairTarget, setUnpairTarget] = useState<PairedDevice | null>(null);
  const [editingName, setEditingName] = useState(identity.deviceName);
  const [editingType, setEditingType] = useState<NearbyDeviceType>(identity.deviceType);
  const [savingIdentity, setSavingIdentity] = useState(false);
  const savingIdentityTimerRef = useRef<number | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (savingIdentityTimerRef.current) {
        window.clearTimeout(savingIdentityTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setEditingName(identity.deviceName);
    setEditingType(identity.deviceType);
  }, [identity.deviceName, identity.deviceType]);

  const pendingByDevice = new Map<string, number>();
  for (const item of nearbyQueue) {
    pendingByDevice.set(item.targetDeviceId, (pendingByDevice.get(item.targetDeviceId) || 0) + 1);
  }

  const failedCount = pairedDevices.filter((d) => {
    const liveStatus = progress?.deviceStates[d.id]?.status || d.lastStatus;
    return liveStatus === 'failed' || liveStatus === 'needs_attention';
  }).length;

  const nearbyConflictCount = conflicts.filter((c) => c.provider === 'nearby').length;
  const totalPendingChanges = nearbyQueue.length;

  const handleSaveIdentity = () => {
    setSavingIdentity(true);
    onUpdateDeviceIdentity(editingName, editingType);
    if (savingIdentityTimerRef.current) window.clearTimeout(savingIdentityTimerRef.current);
    savingIdentityTimerRef.current = window.setTimeout(() => setSavingIdentity(false), 300);
    onStatus('ok', 'Device identity updated.');
  };

  const handleExportDeltaForDevice = async (device: PairedDevice) => {
    try {
      const packet = await buildManualSyncPacket(identity, device);
      downloadTextFile(
        JSON.stringify(packet, null, 2),
        `lifedesk-delta-to-${device.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`,
        'application/json'
      );
      onStatus(
        'ok',
        `Exported ${packet.records.length} signed record(s) for ${device.name}.`
      );
    } catch {
      onStatus('error', 'Could not create delta sync file.');
    }
  };

  const handleImportDeltaFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      const res = await importManualSyncPacket(raw, identity.deviceId);
      if (!res.ok) {
        onStatus('error', res.error || 'Delta import failed.');
        return;
      }
      await onManualDeltaImported();
      onStatus(
        'ok',
        `Imported ${res.recordsReceived} record(s) from ${res.senderName || 'paired device'}${
          res.conflictsCount > 0 ? ` (${res.conflictsCount} conflict(s) saved for review).` : '.'
        }`
      );
    } catch {
      onStatus('error', 'Could not read sync delta file.');
    }
  };

  return (
    <div className="ld-frosted-surface h-full flex flex-col gap-3.5 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3.5 sm:p-4">
      {/* Header + Primary "Sync All My Devices" CTA */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Wifi className="h-4 w-4 text-[var(--accent-secondary)] shrink-0" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Nearby Sync (Trusted Devices)
            </h3>
            <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border-muted)] bg-[var(--surface-elevated)]/70 px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  nearbySyncing
                    ? 'bg-[var(--accent-primary)] animate-pulse'
                    : failedCount > 0
                    ? 'bg-[var(--color-error)]'
                    : pairedDevices.length > 0
                    ? 'bg-[var(--color-success)]'
                    : 'bg-[var(--text-secondary)]/50'
                }`}
              />
              {nearbySyncing
                ? nearbyPaused
                  ? 'Paused'
                  : 'Syncing'
                : pairedDevices.length === 0
                ? 'Unpaired'
                : failedCount > 0
                ? `${failedCount} need attention`
                : `${pairedDevices.length} paired`}
            </span>
          </div>
          <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
            Sync Windows laptops, Android phones, and tablets via QR-paired trust — no cloud hosting required.
          </p>
        </div>

        <motion.button
          whileTap={prefersReduced ? undefined : TACTILE_TAP}
          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
          type="button"
          disabled={nearbySyncing}
          onClick={() => void onSyncAllDevices()}
          className="ld-glass-primary inline-flex h-8 w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 transition-colors duration-[var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${nearbySyncing && !nearbyPaused ? 'animate-spin' : ''}`} />
          {nearbySyncing ? (nearbyPaused ? 'Sync Paused' : 'Syncing…') : 'Sync All My Devices'}
        </motion.button>
      </div>

      {/* Controls toolbar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <motion.button
          whileTap={prefersReduced ? undefined : TACTILE_TAP}
          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
          type="button"
          disabled={nearbySyncing}
          onClick={() => void onSyncThisDevice()}
          className="ld-glass-control inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-50 transition-colors duration-[var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--color-success-text)] shrink-0" />
          Sync This Device
        </motion.button>

        {nearbySyncing && (
          <motion.button
            whileTap={prefersReduced ? undefined : TACTILE_TAP}
            transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
            type="button"
            onClick={onTogglePause}
            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[var(--accent-highlight)]/45 bg-[var(--accent-highlight)]/15 px-2.5 py-1 text-[11px] font-medium text-[var(--accent-highlight-text)] cursor-pointer"
          >
            {nearbyPaused ? <Play className="h-3 w-3 shrink-0" /> : <Pause className="h-3 w-3 shrink-0" />}
            {nearbyPaused ? 'Resume Sync' : 'Pause Sync'}
          </motion.button>
        )}

        <motion.button
          whileTap={prefersReduced ? undefined : TACTILE_TAP}
          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
          type="button"
          disabled={nearbySyncing || failedCount === 0}
          onClick={() => void onRetryFailedDevices()}
          className="ld-glass-control inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[var(--input-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] disabled:opacity-40 transition-colors duration-[var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer"
        >
          <RotateCcw className="h-3 w-3 shrink-0" />
          Retry Failed Devices{failedCount > 0 ? ` (${failedCount})` : ''}
        </motion.button>

        <motion.button
          whileTap={prefersReduced ? undefined : TACTILE_TAP}
          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
          type="button"
          onClick={() => setPairingOpen(true)}
          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/12 px-2.5 py-1 text-[11px] font-medium text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] hover:bg-[var(--accent-primary)]/20 transition-colors duration-[var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer"
        >
          <QrCode className="h-3.5 w-3.5 shrink-0" />
          Pair Device (QR)
        </motion.button>

        <motion.button
          whileTap={prefersReduced ? undefined : TACTILE_TAP}
          transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
          type="button"
          onClick={() => setHistoryOpen(true)}
          className="ld-glass-control inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[var(--input-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] transition-colors duration-[var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer"
        >
          <History className="h-3 w-3 shrink-0" />
          View Sync History
        </motion.button>

        {conflicts.length > 0 && (
          <motion.button
            whileTap={prefersReduced ? undefined : TACTILE_TAP}
            transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
            type="button"
            onClick={onOpenConflicts}
            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[var(--accent-highlight)]/45 bg-[var(--accent-highlight)]/15 px-2.5 py-1 text-[11px] font-medium text-[var(--accent-highlight-text)] cursor-pointer"
          >
            <AlertTriangle className="h-3 w-3 shrink-0" />
            Resolve Conflicts ({nearbyConflictCount || conflicts.length})
          </motion.button>
        )}
      </div>

      {/* Live Overall Progress */}
      <AnimatePresence>
        {(nearbySyncing || (progress && progress.stage !== 'idle' && progress.stage !== 'completed')) && progress && (
          <motion.div
            key="nearby-progress"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={prefersReduced ? { duration: 0 } : MICRO_TRANSITION}
            className="rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/12 p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--text-primary)] capitalize min-w-0 truncate">
                {progress.stage} · {progress.message}
              </span>
              <span className="font-mono tabular-nums font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] shrink-0">
                {progress.overallProgress}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--accent-primary)]/20">
              <motion.div
                className="h-full w-full origin-left rounded-full bg-[var(--accent-primary)]"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: Math.max(0, Math.min(1, progress.overallProgress / 100)) }}
                transition={prefersReduced ? { duration: 0 } : VIEW_TRANSITION}
              />
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-[var(--text-secondary)]">
              <span>Queued changes: <strong>{totalPendingChanges}</strong></span>
              <span>Conflicts: <strong>{conflicts.length}</strong></span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Final Synchronization Report (real results only) */}
      <AnimatePresence>
        {lastReport && !nearbySyncing && (
          <motion.div
            key={lastReport.id}
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={prefersReduced ? { duration: 0 } : VIEW_TRANSITION}
            className="rounded-lg border border-[var(--border-muted)] bg-[var(--input-background)]/80 p-3 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                {lastReport.overallStatus === 'completed' ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--color-success-text)] shrink-0" />
                ) : lastReport.overallStatus === 'failed' ? (
                  <XCircle className="h-3.5 w-3.5 text-[var(--color-error-text)] shrink-0" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 text-[var(--color-warning-text)] shrink-0" />
                )}
                <span>
                  {lastReport.overallStatus === 'completed'
                    ? 'Synchronization completed'
                    : lastReport.overallStatus === 'failed'
                    ? 'Synchronization encountered errors'
                    : 'Completed with items to review'}
                </span>
              </div>
              <span className="font-mono tabular-nums text-[10px] text-[var(--text-secondary)]">
                {new Date(lastReport.completedAt).toLocaleTimeString()}
              </span>
            </div>

            {lastReport.devices.length > 0 && (
              <ul className="space-y-1 text-[11px] text-[var(--text-strong)]">
                {lastReport.devices.map((d) => (
                  <li key={d.deviceId} className="flex items-center justify-between gap-2 min-w-0">
                    <span className="inline-flex items-center gap-1.5 font-medium truncate">
                      <DeviceIcon type={d.deviceType} className="h-3.5 w-3.5 text-[var(--text-secondary)] shrink-0" />
                      <span className="truncate">{d.deviceName}:</span>{' '}
                      <span className={`${STATUS_META[d.status].colorClass} shrink-0`}>
                        {STATUS_META[d.status].label}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-[10px] text-[var(--text-secondary)] shrink-0">
                      ↑{d.recordsSent} ↓{d.recordsReceived}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap gap-x-3 gap-y-0.5 pt-1.5 border-t border-[var(--border-muted)] text-[10px] text-[var(--text-secondary)]">
              <span>Transferred: <strong>{lastReport.recordsTransferred}</strong></span>
              <span>Conflicts: <strong>{lastReport.conflictsCount}</strong></span>
              <span>Offline skipped: <strong>{lastReport.offlineDevices}</strong></span>
              <span>Verified: <strong>{lastReport.verifiedCommit ? 'Yes' : 'No'}</strong></span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* This Device Identity & Auto-Sync Toggle */}
      <div className="grid grid-cols-1 gap-3 border-t border-[var(--border-muted)]/70 pt-3">
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            This Device
          </p>
          <div className="flex flex-wrap sm:flex-nowrap gap-1.5">
            <input
              type="text"
              maxLength={60}
              value={editingName}
              onChange={(e) => setEditingName(e.target.value)}
              aria-label="This device name"
              className="h-8 flex-1 min-w-[130px] rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
            />
            <select
              value={editingType}
              onChange={(e) => setEditingType(e.target.value as NearbyDeviceType)}
              aria-label="This device type"
              className="h-8 rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none shrink-0"
            >
              <option value="laptop">Laptop</option>
              <option value="desktop">Desktop</option>
              <option value="phone">Android Phone</option>
              <option value="tablet">Android Tablet</option>
            </select>
            <button
              type="button"
              onClick={handleSaveIdentity}
              className="h-8 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors duration-[var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer shrink-0"
            >
              {savingIdentity ? 'Saved' : 'Save'}
            </button>
          </div>
          <p className="font-mono text-[10px] text-[var(--text-secondary)] break-all">
            ID: {identity.deviceId}
          </p>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-muted)]/70 bg-[var(--input-background)]/40 px-3 py-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--text-primary)]">
              Auto-sync on reconnect
            </p>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Sync skipped offline devices automatically when they return online.
            </p>
          </div>
          <AnimatedSwitch
            checked={settings.nearbyAutoSyncEnabled}
            onChange={(checked) => onUpdateSettings({ nearbyAutoSyncEnabled: checked })}
            ariaLabel="Auto-sync on reconnect"
          />
        </div>
      </div>

      {/* Paired Trusted Devices List */}
      <div className="space-y-2 border-t border-[var(--border-muted)]/70 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            Paired Trusted Devices ({pairedDevices.length})
          </h4>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-secondary)] hover:underline cursor-pointer"
          >
            <Upload className="h-3 w-3 shrink-0" />
            Import Offline Delta File
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImportDeltaFile(e)}
            className="sr-only"
          />
        </div>

        {pairedDevices.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--input-border)] bg-[var(--input-background)]/25 p-5 text-center space-y-2">
            <WifiOff className="h-4.5 w-4.5 mx-auto text-[var(--text-secondary)]" />
            <p className="text-xs font-medium text-[var(--text-primary)]">
              No trusted devices paired yet
            </p>
            <p className="text-[11px] text-[var(--text-secondary)] max-w-xs mx-auto leading-relaxed">
              Pair your laptop, phone, or tablet with a one-time QR code for offline-safe, two-way synchronization.
            </p>
            <motion.button
              whileTap={prefersReduced ? undefined : TACTILE_TAP}
              transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
              type="button"
              onClick={() => setPairingOpen(true)}
              className="ld-glass-primary mt-0.5 inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors duration-[var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer"
            >
              <QrCode className="h-3.5 w-3.5" />
              Pair First Device
            </motion.button>
          </div>
        ) : (
          <div className="space-y-2 max-h-60 overflow-y-auto overflow-x-hidden pr-0.5">
            <AnimatePresence mode="popLayout" initial={false}>
            {pairedDevices.map((device) => {
              const live = progress?.deviceStates[device.id];
              const status: NearbyDeviceStatus = live?.status || device.lastStatus || 'offline';
              const meta = STATUS_META[status];
              const pending = live?.pendingCount ?? pendingByDevice.get(device.id) ?? 0;
              const devProgress = live?.progress ?? (status === 'synced' ? 100 : 0);
              const errMsg = live?.errorMessage || device.lastError;
              const transportLabel =
                (live?.transport || device.transport) === 'broadcast'
                  ? 'Same-device window'
                  : (live?.transport || device.transport) === 'manual_exchange'
                  ? 'Offline delta file'
                  : 'Local server relay';

              return (
                <motion.div
                  key={device.id}
                  layout={prefersReduced ? false : 'position'}
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
                  transition={prefersReduced ? { duration: 0 } : SPRING_WIDGET}
                  className="ld-inner-tile rounded-lg border border-[var(--border-muted)] bg-[var(--input-background)]/55 p-2.5 sm:p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--surface-elevated)] border border-[var(--input-border)] text-[var(--text-strong)] shrink-0 mt-0.5">
                        <DeviceIcon type={device.type} className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {device.name}
                          </span>
                          <span className={`inline-flex items-center gap-1 text-[10px] font-medium ${meta.colorClass} shrink-0`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                            {meta.label}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-[var(--text-secondary)]">
                          <span className="capitalize">{device.type}</span>
                          <span>· {transportLabel}</span>
                          <span>
                            ·{' '}
                            {device.lastSyncedAt
                              ? new Date(device.lastSyncedAt).toLocaleString()
                              : 'Never synced'}
                          </span>
                          {pending > 0 && (
                            <span className="font-medium text-[var(--accent-secondary)]">
                              · {pending} pending
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleExportDeltaForDevice(device)}
                        title="Export signed offline delta file for this device"
                        className="rounded-md border border-[var(--input-border)] bg-[var(--surface-elevated)] p-1.5 text-[var(--text-strong)] hover:bg-[var(--surface-hover)] transition-colors duration-[var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer"
                        aria-label={`Export offline sync delta for ${device.name}`}
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setUnpairTarget(device)}
                        title="Unpair device"
                        className="rounded-md border border-[var(--input-border)] bg-[var(--surface-elevated)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--color-error-text)] hover:border-[var(--color-error-border)] transition-colors duration-[var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer"
                        aria-label={`Unpair ${device.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {(status === 'syncing' || (live && live.progress > 0 && status !== 'offline')) && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-hover)]">
                      <motion.div
                        className={`h-full w-full origin-left rounded-full ${
                          status === 'failed'
                            ? 'bg-[var(--color-error)]'
                            : status === 'needs_attention'
                            ? 'bg-[var(--color-warning)]'
                            : status === 'synced'
                            ? 'bg-[var(--color-success)]'
                            : 'bg-[var(--accent-primary)]'
                        }`}
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: Math.max(0, Math.min(1, devProgress / 100)) }}
                        transition={prefersReduced ? { duration: 0 } : VIEW_TRANSITION}
                      />
                    </div>
                  )}

                  {errMsg && (
                    <p className="text-[11px] text-[var(--color-error-text)] break-words">{errMsg}</p>
                  )}
                </motion.div>
              );
            })}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Honest Transport Notice */}
      <p className="mt-auto border-t border-[var(--border-muted)]/70 pt-2.5 text-[10px] text-[var(--text-secondary)] leading-relaxed">
        <strong className="font-medium text-[var(--text-primary)]">Offline transport note:</strong> Browser PWAs cannot run silent Bluetooth/mDNS radio discovery without a native wrapper. LifeDesk syncs via same-device windows (BroadcastChannel), the local server relay (LAN/Wi-Fi), or signed offline delta files.
      </p>

      <DevicePairingModal
        open={pairingOpen}
        identity={identity}
        existingDevices={pairedDevices}
        onClose={() => setPairingOpen(false)}
        onPairDevice={onPairDevice}
        onStatus={onStatus}
      />

      <SyncHistoryModal
        open={historyOpen}
        history={nearbyHistory}
        onClose={() => setHistoryOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(unpairTarget)}
        title={unpairTarget ? `Unpair "${unpairTarget.name}"?` : 'Unpair device?'}
        description="This removes trust and clears queued updates for this device. Local notes, events, alarms, and timers on this device are preserved."
        confirmLabel="Unpair"
        danger
        onCancel={() => setUnpairTarget(null)}
        onConfirm={() => {
          const target = unpairTarget;
          setUnpairTarget(null);
          if (target) {
            void onUnpairDevice(target).then(() =>
              onStatus('ok', `Unpaired "${target.name}".`)
            );
          }
        }}
      />
    </div>
  );
};
