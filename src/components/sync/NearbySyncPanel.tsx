import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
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
import { BUTTON_TAP, EASE_APPLE } from '../../lib/motion';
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
    <div className="ld-frosted-surface space-y-4 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 sm:p-5">
      {/* Header + Primary "Sync All My Devices" CTA */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2">
            <Wifi className="h-4 w-4 text-[var(--accent-secondary)] shrink-0" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Nearby Sync (Trusted Devices)
            </h3>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Synchronize Windows laptops, Android phones, and tablets directly using QR-paired trust — no internet or cloud hosting required.
          </p>
        </div>

        <motion.button
          whileTap={BUTTON_TAP}
          type="button"
          disabled={nearbySyncing}
          onClick={() => void onSyncAllDevices()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 transition-colors cursor-pointer shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${nearbySyncing && !nearbyPaused ? 'animate-spin' : ''}`} />
          {nearbySyncing ? (nearbyPaused ? 'Sync Paused' : 'Syncing Devices…') : 'Sync All My Devices'}
        </motion.button>
      </div>

      {/* Controls toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <motion.button
          whileTap={BUTTON_TAP}
          type="button"
          disabled={nearbySyncing}
          onClick={() => void onSyncThisDevice()}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-50 cursor-pointer"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--color-success-text)]" />
          Sync This Device
        </motion.button>

        {nearbySyncing && (
          <motion.button
            whileTap={BUTTON_TAP}
            type="button"
            onClick={onTogglePause}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--accent-highlight)]/45 bg-[var(--accent-highlight)]/15 px-3 py-1.5 text-xs font-medium text-[var(--accent-highlight-text)] cursor-pointer"
          >
            {nearbyPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {nearbyPaused ? 'Resume Sync' : 'Pause Sync'}
          </motion.button>
        )}

        <motion.button
          whileTap={BUTTON_TAP}
          type="button"
          disabled={nearbySyncing || failedCount === 0}
          onClick={() => void onRetryFailedDevices()}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--input-border)] px-3 py-1.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] disabled:opacity-40 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Retry Failed Devices{failedCount > 0 ? ` (${failedCount})` : ''}
        </motion.button>

        <motion.button
          whileTap={BUTTON_TAP}
          type="button"
          onClick={() => setPairingOpen(true)}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/12 px-3 py-1.5 text-xs font-medium text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] hover:bg-[var(--accent-primary)]/20 cursor-pointer"
        >
          <QrCode className="h-3.5 w-3.5" />
          Pair Device (QR)
        </motion.button>

        <motion.button
          whileTap={BUTTON_TAP}
          type="button"
          onClick={() => setHistoryOpen(true)}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--input-border)] px-3 py-1.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
        >
          <History className="h-3.5 w-3.5" />
          View Sync History
        </motion.button>

        {conflicts.length > 0 && (
          <motion.button
            whileTap={BUTTON_TAP}
            type="button"
            onClick={onOpenConflicts}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--accent-highlight)]/45 bg-[var(--accent-highlight)]/15 px-3 py-1.5 text-xs font-medium text-[var(--accent-highlight-text)] cursor-pointer"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Resolve Conflicts ({nearbyConflictCount || conflicts.length})
          </motion.button>
        )}
      </div>

      {/* Live Overall Progress */}
      <AnimatePresence>
        {(nearbySyncing || (progress && progress.stage !== 'idle' && progress.stage !== 'completed')) && progress && (
          <motion.div
            key="nearby-progress"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_APPLE }}
            className="rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/12 p-4 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--text-primary)] capitalize">
                {progress.stage} · {progress.message}
              </span>
              <span className="font-mono tabular-nums font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-secondary)]">
                {progress.overallProgress}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--accent-primary)]/20">
              <motion.div
                className="h-full rounded-full bg-[var(--accent-primary)]"
                initial={{ width: 0 }}
                animate={{ width: `${progress.overallProgress}%` }}
                transition={{ duration: 0.28, ease: EASE_APPLE }}
              />
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--text-secondary)]">
              <span>Pending queued changes: <strong>{totalPendingChanges}</strong></span>
              <span>Conflicts requiring review: <strong>{conflicts.length}</strong></span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Final Synchronization Report (real results only) */}
      <AnimatePresence>
        {lastReport && !nearbySyncing && (
          <motion.div
            key={lastReport.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: EASE_APPLE }}
            className="rounded-xl border border-[var(--border-muted)] bg-[var(--input-background)]/80 p-4 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                {lastReport.overallStatus === 'completed' ? (
                  <CheckCircle2 className="h-4 w-4 text-[var(--color-success-text)]" />
                ) : lastReport.overallStatus === 'failed' ? (
                  <XCircle className="h-4 w-4 text-[var(--color-error-text)]" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-[var(--color-warning-text)]" />
                )}
                <span>
                  {lastReport.overallStatus === 'completed'
                    ? 'Synchronization completed'
                    : lastReport.overallStatus === 'failed'
                    ? 'Synchronization encountered errors'
                    : 'Synchronization completed with items to review'}
                </span>
              </div>
              <span className="text-[11px] text-[var(--text-secondary)]">
                {new Date(lastReport.completedAt).toLocaleTimeString()}
              </span>
            </div>

            {lastReport.devices.length > 0 && (
              <ul className="space-y-1 text-xs text-[var(--text-strong)]">
                {lastReport.devices.map((d) => (
                  <li key={d.deviceId} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <DeviceIcon type={d.deviceType} className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                      {d.deviceName}:{' '}
                      <span className={STATUS_META[d.status].colorClass}>
                        {STATUS_META[d.status].label}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-[var(--text-secondary)]">
                      ↑{d.recordsSent} ↓{d.recordsReceived}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 border-t border-[var(--border-muted)] text-[11px] text-[var(--text-secondary)]">
              <span>Records transferred: <strong>{lastReport.recordsTransferred}</strong></span>
              <span>Conflicts requiring review: <strong>{lastReport.conflictsCount}</strong></span>
              <span>Offline skipped: <strong>{lastReport.offlineDevices}</strong></span>
              <span>Commit verified: <strong>{lastReport.verifiedCommit ? 'Yes' : 'No'}</strong></span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* This Device Identity & Auto-Sync Toggle */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-[var(--border-muted)]/70 pt-4">
        <div className="space-y-2">
          <p className="text-xs font-medium text-[var(--text-primary)]">
            This Device
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              maxLength={60}
              value={editingName}
              onChange={(e) => setEditingName(e.target.value)}
              aria-label="This device name"
              className="h-9 flex-1 min-w-[140px] rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
            />
            <select
              value={editingType}
              onChange={(e) => setEditingType(e.target.value as NearbyDeviceType)}
              aria-label="This device type"
              className="h-9 rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
            >
              <option value="laptop">Laptop</option>
              <option value="desktop">Desktop</option>
              <option value="phone">Android Phone</option>
              <option value="tablet">Android Tablet</option>
            </select>
            <button
              type="button"
              onClick={handleSaveIdentity}
              className="h-9 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              {savingIdentity ? 'Saved' : 'Save'}
            </button>
          </div>
          <p className="font-mono text-[10px] text-[var(--text-secondary)]">ID: {identity.deviceId}</p>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[var(--text-primary)]">
              Auto-sync on reconnect
            </p>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Automatically synchronize skipped offline devices when they come back online.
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
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-[var(--text-primary)]">
            Paired Trusted Devices ({pairedDevices.length})
          </h4>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--accent-secondary)] hover:underline cursor-pointer"
          >
            <Upload className="h-3 w-3" />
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
          <div className="rounded-xl border border-dashed border-[var(--input-border)] p-6 text-center space-y-2">
            <WifiOff className="h-5 w-5 mx-auto text-[var(--text-secondary)]" />
            <p className="text-xs font-medium text-[var(--text-primary)]">
              No trusted devices paired yet
            </p>
            <p className="text-[11px] text-[var(--text-secondary)] max-w-md mx-auto">
              Pair your Windows laptop, Android phone, or Android tablet using a one-time QR code to start offline-safe, two-way synchronization.
            </p>
            <motion.button
              whileTap={BUTTON_TAP}
              type="button"
              onClick={() => setPairingOpen(true)}
              className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
            >
              <QrCode className="h-3.5 w-3.5" />
              Pair First Device
            </motion.button>
          </div>
        ) : (
          <div className="space-y-2.5">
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
                <div
                  key={device.id}
                  className="rounded-xl border border-[var(--border-muted)] bg-[var(--input-background)]/60 p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--surface-elevated)] border border-[var(--input-border)] text-[var(--text-strong)] shrink-0">
                        <DeviceIcon type={device.type} className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {device.name}
                          </span>
                          <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${meta.colorClass}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                            {meta.label}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[var(--text-secondary)]">
                          <span className="capitalize">{device.type}</span>
                          <span>· {transportLabel}</span>
                          <span>
                            · Last sync:{' '}
                            {device.lastSyncedAt
                              ? new Date(device.lastSyncedAt).toLocaleString()
                              : 'Never'}
                          </span>
                          {pending > 0 && (
                            <span className="font-medium text-[var(--accent-secondary)]">
                              · {pending} pending
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleExportDeltaForDevice(device)}
                        title="Export signed offline delta file for this device"
                        className="rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] p-1.5 text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
                        aria-label={`Export offline sync delta for ${device.name}`}
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setUnpairTarget(device)}
                        title="Unpair device"
                        className="rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--color-error-text)] hover:border-[var(--color-error-border)] cursor-pointer"
                        aria-label={`Unpair ${device.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {(status === 'syncing' || (live && live.progress > 0 && status !== 'offline')) && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-hover)]">
                      <motion.div
                        className={`h-full rounded-full ${
                          status === 'failed'
                            ? 'bg-[var(--color-error)]'
                            : status === 'needs_attention'
                            ? 'bg-[var(--color-warning)]'
                            : status === 'synced'
                            ? 'bg-[var(--color-success)]'
                            : 'bg-[var(--accent-primary)]'
                        }`}
                        initial={{ width: 0 }}
                        animate={{ width: `${devProgress}%` }}
                        transition={{ duration: 0.25, ease: EASE_APPLE }}
                      />
                    </div>
                  )}

                  {errMsg && (
                    <p className="text-[11px] text-[var(--color-error-text)]">{errMsg}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Honest Transport Notice */}
      <p className="border-t border-[var(--border-muted)]/70 pt-3 text-[11px] text-[var(--text-secondary)] leading-relaxed">
        <strong className="font-medium text-[var(--text-primary)]">How offline Nearby Sync works:</strong> Standard browser PWAs cannot run silent Bluetooth or mDNS radio discovery without a native wrapper. LifeDesk synchronizes paired devices over same-device windows (instant offline BroadcastChannel), the built-in local server relay (LAN/Wi-Fi), or signed offline delta files when air-gapped.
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
