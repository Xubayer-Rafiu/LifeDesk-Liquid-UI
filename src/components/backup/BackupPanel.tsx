import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Archive,
  CloudOff,
  Download,
  HardDrive,
  History,
  Lock,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AppSettings,
  BackupSelection,
  CalendarEvent,
  LifeDeskBackup,
  LocalBackupSnapshot,
  NoteItem,
} from '../../types';
import {
  IntegrityReport,
  createBackupObject,
  deleteLocalSnapshotSafe,
  estimateStorageUsage,
  listLocalSnapshots,
  requestPersistentStorage,
  saveLocalSnapshot,
  verifyWorkspaceIntegrity,
} from '../../lib/db';
import {
  EncryptedBackupEnvelope,
  decryptBackupPayload,
  exportFullZipBackup,
  parseBackupFile,
} from '../../lib/zipBackup';
import { downloadTextFile, exportAllNotesBackup } from '../../lib/export';
import { exportEventsToICS } from '../../lib/datetime';
import { MotionModal } from '../common/MotionModal';
import { BUTTON_TAP } from '../../lib/motion';

interface BackupPanelProps {
  settings: AppSettings;
  notes: NoteItem[];
  events: CalendarEvent[];
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onRestoreSelective: (
    backup: LifeDeskBackup,
    selection: BackupSelection,
    mode: 'replace' | 'merge'
  ) => Promise<void>;
  onStatus: (kind: 'ok' | 'error', text: string) => void;
}

const DEFAULT_SELECTION: BackupSelection = {
  notes: true,
  folders: true,
  events: true,
  alarms: true,
  timers: true,
  finance: true,
  wallpapers: true,
  habits: true,
  study: true,
  settings: false,
};

export const BackupPanel: React.FC<BackupPanelProps> = React.memo(({
  settings,
  notes,
  events,
  onUpdateSettings,
  onRestoreSelective,
  onStatus,
}) => {
  const [storageInfo, setStorageInfo] = useState<{
    usageBytes: number;
    quotaBytes: number;
    persisted: boolean;
  } | null>(null);
  const [snapshots, setSnapshots] = useState<LocalBackupSnapshot[]>([]);
  const [integrityReport, setIntegrityReport] = useState<IntegrityReport | null>(null);
  const [exportingZip, setExportingZip] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<{
    backup: LifeDeskBackup;
    warnings: string[];
    sourceLabel: string;
  } | null>(null);
  const [selection, setSelection] = useState<BackupSelection>(DEFAULT_SELECTION);
  const [encryptModalOpen, setEncryptModalOpen] = useState(false);
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [pendingEncrypted, setPendingEncrypted] = useState<{
    envelope: EncryptedBackupEnvelope;
    sourceLabel: string;
  } | null>(null);
  const [importPassphrase, setImportPassphrase] = useState('');
  const [decryptError, setDecryptError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const refreshMeta = async () => {
    const [est, list] = await Promise.all([estimateStorageUsage(), listLocalSnapshots()]);
    setStorageInfo(est);
    setSnapshots(list);
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshMeta();
    }, 200);
    return () => window.clearTimeout(timer);
  }, [notes.length, events.length]);

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const handleExportJSON = async () => {
    try {
      const backup = await createBackupObject();
      downloadTextFile(
        `lifedesk-backup-${backup.exportedAt.slice(0, 10)}.json`,
        JSON.stringify(backup, null, 2),
        'application/json;charset=utf-8'
      );
      await saveLocalSnapshot('manual');
      onUpdateSettings({ lastBackupAt: backup.exportedAt, lastLocalSnapshotAt: backup.exportedAt });
      await refreshMeta();
      onStatus('ok', 'Full JSON backup exported and local recovery snapshot saved.');
    } catch {
      onStatus('error', 'Failed to export JSON backup.');
    }
  };

  const handleExportZIP = async (passphrase?: string) => {
    setExportingZip(true);
    try {
      const backup = await exportFullZipBackup(passphrase);
      await saveLocalSnapshot('manual');
      onUpdateSettings({ lastBackupAt: backup.exportedAt, lastLocalSnapshotAt: backup.exportedAt });
      await refreshMeta();
      onStatus(
        'ok',
        passphrase
          ? 'Encrypted AES-256-GCM ZIP backup downloaded.'
          : 'Full ZIP backup (Markdown, TXT, ICS, Finance & JSON) downloaded.'
      );
    } catch (err) {
      onStatus(
        'error',
        err instanceof Error ? err.message : 'Could not generate ZIP backup archive.'
      );
    } finally {
      setExportingZip(false);
      setEncryptModalOpen(false);
      setExportPassphrase('');
    }
  };

  const handleCreateSnapshot = async () => {
    try {
      const snap = await saveLocalSnapshot('manual');
      onUpdateSettings({ lastLocalSnapshotAt: snap.createdAt });
      await refreshMeta();
      onStatus('ok', 'Local recovery snapshot saved.');
    } catch {
      onStatus('error', 'Failed to create local snapshot.');
    }
  };

  const handleDeleteSnapshot = async (id: string) => {
    const res = await deleteLocalSnapshotSafe(id);
    if (!res.deleted) {
      onStatus('error', res.reason || 'Cannot delete the last valid backup.');
      return;
    }
    await refreshMeta();
    onStatus('ok', 'Snapshot removed.');
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const result = await parseBackupFile(file);
    if (result.encryptedEnvelope) {
      setImportPassphrase('');
      setDecryptError(null);
      setPendingEncrypted({ envelope: result.encryptedEnvelope, sourceLabel: file.name });
      return;
    }
    if (!result.valid || !result.backup) {
      onStatus('error', result.error || 'Invalid backup file.');
      return;
    }
    setSelection({ ...DEFAULT_SELECTION, settings: false });
    setPendingRestore({ backup: result.backup, warnings: result.warnings, sourceLabel: file.name });
  };

  const handleDecryptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingEncrypted) return;
    const res = await decryptBackupPayload(pendingEncrypted.envelope, importPassphrase);
    if (!res.valid || !res.backup) {
      setDecryptError(res.error || 'Could not decrypt backup with that passphrase.');
      return;
    }
    const label = pendingEncrypted.sourceLabel;
    setPendingEncrypted(null);
    setImportPassphrase('');
    setDecryptError(null);
    setSelection({ ...DEFAULT_SELECTION, settings: false });
    setPendingRestore({ backup: res.backup, warnings: res.warnings, sourceLabel: `${label} (Decrypted)` });
  };

  const handleExecuteRestore = async (mode: 'merge' | 'replace') => {
    if (!pendingRestore) return;
    const anySelected = Object.values(selection).some(Boolean);
    if (!anySelected) {
      onStatus('error', 'Select at least one data section to import.');
      return;
    }
    try {
      await onRestoreSelective(pendingRestore.backup, selection, mode);
      await refreshMeta();
      onStatus(
        'ok',
        mode === 'merge'
          ? 'Selected items merged into your workspace (pre-restore snapshot saved).'
          : 'Selected sections replaced (pre-restore snapshot saved).'
      );
    } catch {
      onStatus('error', 'Could not restore selected backup data.');
    } finally {
      setPendingRestore(null);
    }
  };

  const handleRequestPersistent = async () => {
    const granted = await requestPersistentStorage();
    await refreshMeta();
    onStatus(
      granted ? 'ok' : 'error',
      granted
        ? 'Persistent browser storage granted.'
        : 'Browser kept storage as best-effort. Keep regular JSON/ZIP backups.'
    );
  };

  const handleIntegrityCheck = async () => {
    try {
      const report = await verifyWorkspaceIntegrity(true);
      setIntegrityReport(report);
      onStatus(
        'ok',
        report.ok
          ? 'Database integrity check passed with zero issues.'
          : `Checked database and repaired ${report.repairedCount} item${report.repairedCount === 1 ? '' : 's'}.`
      );
    } catch {
      onStatus('error', 'Could not complete integrity check.');
    }
  };

  return (
    <section className="ld-frosted-surface h-full flex flex-col gap-3 rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <HardDrive className="h-4 w-4 text-[var(--text-secondary)] shrink-0" />
          <h2 className="text-sm font-semibold text-[var(--text-primary)] truncate">
            Local Backup, ZIP Archives &amp; Recovery
          </h2>
        </div>
        {storageInfo && (
          <span className="font-mono tabular-nums text-[10px] text-[var(--text-secondary)] shrink-0">
            {formatBytes(storageInfo.usageBytes)} used · {storageInfo.persisted ? 'Persistent' : 'Standard'}
          </span>
        )}
      </div>

      {/* Honest Cloud Backup Status */}
      <div className="flex items-start gap-2 rounded-lg border border-[var(--border-muted)]/70 bg-[var(--input-background)]/45 px-2.5 py-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
        <CloudOff className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)] mt-0.5" />
        <p>
          <strong className="font-medium text-[var(--text-primary)]">
            Local-only mode:
          </strong>{' '}
          Automatic cloud backups are disabled. Local JSON/ZIP backups, selective restores, and recovery snapshots stay fully functional offline.
        </p>
      </div>

      {/* A. Create Backup */}
      <div className="rounded-lg border border-[var(--border-muted)]/80 bg-[var(--input-background)]/35 p-3 space-y-2.5">
        <div className="space-y-0.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            A. Create Backup
          </p>
          <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
            Exports notes, folders, events, alarms, timers, Money Management, wallpapers, habits, study data, and optional preferences.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <motion.button
            whileTap={BUTTON_TAP}
            type="button"
            onClick={() => void handleExportJSON()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors duration-[var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Full Backup (JSON)
          </motion.button>

          <button
            type="button"
            disabled={notes.length === 0}
            onClick={() => exportAllNotesBackup(notes)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)]/60 px-2.5 text-[11px] font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] transition-colors duration-[var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer disabled:opacity-40"
          >
            Notes JSON
          </button>

          <button
            type="button"
            disabled={events.length === 0}
            onClick={() =>
              downloadTextFile(
                `lifedesk-calendar-${new Date().toISOString().slice(0, 10)}.ics`,
                exportEventsToICS(events),
                'text/calendar;charset=utf-8'
              )
            }
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)]/60 px-2.5 text-[11px] font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] transition-colors duration-[var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer disabled:opacity-40"
          >
            Calendar .ics
          </button>
        </div>

        {/* Auto-Snapshot & Storage Controls */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-[var(--border-muted)]/60 pt-2.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="text-[var(--text-secondary)]">
              Last export:{' '}
              <strong className="font-mono tabular-nums font-medium text-[var(--text-primary)]">
                {settings.lastBackupAt ? new Date(settings.lastBackupAt).toLocaleString() : 'Never'}
              </strong>
            </span>
            <div className="flex items-center gap-1.5">
              <label htmlFor="auto-snapshot-freq" className="text-[var(--text-secondary)]">
                Auto snapshot:
              </label>
              <select
                id="auto-snapshot-freq"
                value={settings.localSnapshotFrequency}
                onChange={(e) => {
                  const freq = e.target.value as AppSettings['localSnapshotFrequency'];
                  onUpdateSettings({
                    localSnapshotFrequency: freq,
                    autoLocalSnapshotEnabled: freq !== 'manual',
                  });
                }}
                className="h-7 rounded-md border border-[var(--input-border)] bg-[var(--app-background)] px-2 text-[11px] text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
              >
                <option value="daily">Daily</option>
                <option value="hourly">Hourly</option>
                <option value="manual">Manual only</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {storageInfo && !storageInfo.persisted && (
              <button
                type="button"
                onClick={() => void handleRequestPersistent()}
                className="inline-flex items-center gap-1 text-[var(--accent-secondary)] font-medium hover:underline cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Request Persistent Storage
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleIntegrityCheck()}
              className="text-[var(--text-strong)] font-medium hover:underline cursor-pointer"
            >
              Check Integrity
            </button>
          </div>
        </div>

        {integrityReport && (
          <div className="rounded-lg border border-[var(--border-muted)] bg-[var(--input-background)] p-2.5 text-[11px] text-[var(--text-strong)] space-y-1">
            <p className="font-medium text-[var(--text-primary)]">
              Integrity check ({new Date(integrityReport.checkedAt).toLocaleTimeString()}):{' '}
              {integrityReport.ok ? 'All records healthy' : `${integrityReport.repairedCount} repaired`}
            </p>
            <p className="font-mono tabular-nums text-[10px] text-[var(--text-secondary)]">
              {integrityReport.counts.notes} notes · {integrityReport.counts.folders} folders ·{' '}
              {integrityReport.counts.events} events · {integrityReport.counts.alarms} alarms ·{' '}
              {integrityReport.counts.timers} timers
            </p>
            {integrityReport.issues.length > 0 && (
              <ul className="list-disc list-inside text-[11px] text-[var(--accent-highlight-text)]">
                {integrityReport.issues.map((issue, i) => (
                  <li key={i}>{issue}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* B. ZIP Archives */}
      <div className="rounded-lg border border-[var(--border-muted)]/80 bg-[var(--input-background)]/35 p-3 space-y-2">
        <div className="space-y-0.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            B. ZIP Archives
          </p>
          <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
            Portable archive bundling Markdown, TXT, ICS, Finance CSV/JSON, and full workspace JSON — optionally protected with AES-256-GCM encryption.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <motion.button
            whileTap={BUTTON_TAP}
            type="button"
            disabled={exportingZip}
            onClick={() => void handleExportZIP()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors duration-[var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer disabled:opacity-50"
          >
            <Archive className="h-3.5 w-3.5" />
            {exportingZip ? 'Building ZIP…' : 'Download ZIP Backup'}
          </motion.button>

          <motion.button
            whileTap={BUTTON_TAP}
            type="button"
            disabled={exportingZip}
            onClick={() => {
              setExportPassphrase('');
              setEncryptModalOpen(true);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors duration-[var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer disabled:opacity-50"
          >
            <Lock className="h-3.5 w-3.5" />
            Encrypted Backup
          </motion.button>
        </div>
      </div>

      {/* C. Restore & Recovery */}
      <div className="rounded-lg border border-[var(--border-muted)]/80 bg-[var(--input-background)]/35 p-3 space-y-2.5 flex-1 flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              C. Restore &amp; Recovery
            </p>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Merge or replace selected sections from a backup file. A safety snapshot is created first.
            </p>
          </div>
          <motion.button
            whileTap={BUTTON_TAP}
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-2.5 text-[11px] font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] transition-colors duration-[var(--duration-fast)] [transition-timing-function:var(--ease-apple-out)] cursor-pointer shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            Restore / Selective Import (.json / .zip)
          </motion.button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.zip,application/json,application/zip"
            onChange={(e) => void handleFileSelected(e)}
            className="sr-only"
          />
        </div>

        {/* Local Snapshot History */}
        <div className="space-y-2 border-t border-[var(--border-muted)]/60 pt-2.5 flex-1 flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-primary)]">
              <History className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              Local Snapshot History ({snapshots.length})
            </div>
            <button
              type="button"
              onClick={() => void handleCreateSnapshot()}
              className="text-[11px] font-medium text-[var(--accent-secondary)] hover:underline cursor-pointer"
            >
              + Save Snapshot Now
            </button>
          </div>
          <p className="text-[10px] text-[var(--text-secondary)] leading-relaxed">
            Captured automatically before restores and clears. The last valid snapshot is protected.
          </p>

          {snapshots.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[var(--border-muted)] p-3 text-center text-[11px] text-[var(--text-secondary)]">
              No local recovery snapshots saved yet.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-muted)]/70 rounded-lg border border-[var(--border-muted)] bg-[var(--surface-card)]/60 max-h-44 overflow-y-auto">
              {snapshots.map((snap, idx) => (
                <div
                  key={snap.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--text-primary)] flex flex-wrap items-center gap-1.5">
                      <span className="font-mono tabular-nums text-[11px]">
                        {new Date(snap.createdAt).toLocaleString()}
                      </span>
                      <span className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 text-[9px] font-medium text-[var(--text-strong)] capitalize">
                        {snap.reason}
                      </span>
                      {idx === 0 && snapshots.length === 1 && (
                        <span className="text-[9px] font-medium text-[var(--color-success-text)]">
                          Protected
                        </span>
                      )}
                    </div>
                    <div className="font-mono tabular-nums text-[10px] text-[var(--text-secondary)]">
                      {snap.counts.notes} notes · {snap.counts.events} events · {snap.counts.alarms}{' '}
                      alarms · {snap.counts.timers} timers
                      {(snap.counts.financeTransactions || 0) > 0
                        ? ` · ${snap.counts.financeTransactions} finance txns`
                        : ''}
                      {(snap.counts.wallpaperAssets || 0) > 0
                        ? ` · ${snap.counts.wallpaperAssets} wallpapers`
                        : ''}
                      {(snap.counts.habits || 0) > 0
                        ? ` · ${snap.counts.habits} habits`
                        : ''}
                      {(snap.counts.studySubjects || 0) > 0 || (snap.counts.studyChapters || 0) > 0
                        ? ` · ${snap.counts.studySubjects || 0} subjects, ${snap.counts.studyChapters || 0} chapters`
                        : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelection({ ...DEFAULT_SELECTION, settings: false });
                        setPendingRestore({
                          backup: snap.backup,
                          warnings: [],
                          sourceLabel: `Snapshot (${new Date(snap.createdAt).toLocaleDateString()})`,
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--input-border)] px-2 py-1 text-[10px] font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restore
                    </button>
                    <button
                      type="button"
                      disabled={snapshots.length <= 1}
                      title={
                        snapshots.length <= 1
                          ? 'The last valid backup snapshot cannot be deleted'
                          : 'Delete snapshot'
                      }
                      onClick={() => void handleDeleteSnapshot(snap.id)}
                      className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--color-error-soft)] hover:text-[var(--color-error-text)] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                      aria-label="Delete snapshot"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Selective Restore / Merge Modal */}
      <MotionModal
        open={Boolean(pendingRestore)}
        onClose={() => setPendingRestore(null)}
        maxWidthClass="sm:max-w-md"
        ariaLabel="Selective restore backup"
      >
        {pendingRestore && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Selective Import & Restore
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              From <strong>{pendingRestore.sourceLabel}</strong> · exported{' '}
              {new Date(pendingRestore.backup.exportedAt).toLocaleString()} (v
              {pendingRestore.backup.version}). A safety snapshot will be saved first.
            </p>

            {pendingRestore.warnings.length > 0 && (
              <div className="rounded-lg border border-[var(--accent-highlight)]/45 bg-[var(--accent-highlight)]/15 p-2.5 text-[11px] text-[var(--accent-highlight-text)] space-y-0.5">
                {pendingRestore.warnings.map((w, i) => (
                  <p key={i}>• {w}</p>
                ))}
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-medium text-[var(--text-primary)]">
                Choose sections to import:
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {(
                  [
                    ['notes', `Notes (${pendingRestore.backup.data.notes.length})`],
                    ['folders', `Folders (${pendingRestore.backup.data.folders.length})`],
                    ['events', `Events (${pendingRestore.backup.data.events.length})`],
                    ['alarms', `Alarms (${pendingRestore.backup.data.alarms.length})`],
                    ['timers', `Timers (${pendingRestore.backup.data.timers.length})`],
                    [
                      'finance',
                      `Money Management (${pendingRestore.backup.data.financeTransactions?.length || 0} txns, ${pendingRestore.backup.data.financeAccounts?.length || 0} accts)`,
                    ],
                    [
                      'wallpapers',
                      `Wallpapers (${pendingRestore.backup.data.wallpaperAssets?.length || 0})`,
                    ],
                    [
                      'habits',
                      `Habit Tracker (${pendingRestore.backup.data.habits?.length || 0} habits, ${pendingRestore.backup.data.lifeGoals?.length || 0} goals)`,
                    ],
                    [
                      'study',
                      `Study Tracker (${pendingRestore.backup.data.studySubjects?.length || 0} subjects, ${pendingRestore.backup.data.studyChapters?.length || 0} chapters, ${pendingRestore.backup.data.studySessions?.length || 0} sessions)`,
                    ],
                    ['settings', 'Preferences'],
                  ] as [keyof BackupSelection, string][]
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex min-h-[38px] items-center gap-2 rounded-lg border border-[var(--input-border)] px-3 py-1.5 cursor-pointer hover:bg-[var(--surface-hover)]"
                  >
                    <input
                      type="checkbox"
                      checked={selection[key]}
                      onChange={() =>
                        setSelection((prev) => ({ ...prev, [key]: !prev[key] }))
                      }
                      className="rounded border-[var(--input-border)] accent-[var(--accent-primary)] focus:ring-[var(--focus-ring)]"
                    />
                    <span className="truncate">{label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="min-h-[42px] sm:min-h-0 rounded-lg border border-[var(--input-border)] px-3.5 py-2 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleExecuteRestore('merge')}
                className="min-h-[42px] sm:min-h-0 rounded-lg border border-[var(--accent-primary)] px-3.5 py-2 text-xs font-medium text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] hover:bg-[var(--accent-primary)]/15 cursor-pointer"
              >
                Merge Selected
              </button>
              <button
                type="button"
                onClick={() => void handleExecuteRestore('replace')}
                className="min-h-[42px] sm:min-h-0 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
              >
                Replace Selected
              </button>
            </div>
          </div>
        )}
      </MotionModal>

      {/* Export Encrypted Backup Modal */}
      <MotionModal
        open={encryptModalOpen}
        onClose={() => setEncryptModalOpen(false)}
        maxWidthClass="sm:max-w-sm"
        ariaLabel="Export encrypted backup"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (exportPassphrase.trim().length < 4) return;
            void handleExportZIP(exportPassphrase.trim());
          }}
          className="space-y-4"
        >
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[var(--accent-secondary)]" />
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              AES-256 Encrypted Backup
            </h3>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Protect your workspace and private Money Management records with a passphrase. LifeDesk never stores this passphrase.
          </p>
          <input
            type="password"
            minLength={4}
            required
            value={exportPassphrase}
            onChange={(e) => setExportPassphrase(e.target.value)}
            placeholder="Enter passphrase (min 4 chars)"
            className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEncryptModalOpen(false)}
              className="rounded-lg border border-[var(--input-border)] px-3.5 py-2 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={exportingZip || exportPassphrase.trim().length < 4}
              className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 cursor-pointer"
            >
              {exportingZip ? 'Encrypting…' : 'Download Encrypted ZIP'}
            </button>
          </div>
        </form>
      </MotionModal>

      {/* Decrypt Imported Backup Modal */}
      <MotionModal
        open={Boolean(pendingEncrypted)}
        onClose={() => setPendingEncrypted(null)}
        maxWidthClass="sm:max-w-sm"
        ariaLabel="Decrypt backup"
      >
        <form onSubmit={(e) => void handleDecryptSubmit(e)} className="space-y-4">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[var(--accent-secondary)]" />
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Unlock Encrypted Backup
            </h3>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Enter the passphrase for <strong>{pendingEncrypted?.sourceLabel}</strong>.
          </p>
          {decryptError && (
            <p className="rounded-lg bg-[var(--color-error-soft)] px-3 py-2 text-xs text-[var(--color-error-text)]">
              {decryptError}
            </p>
          )}
          <input
            type="password"
            required
            value={importPassphrase}
            onChange={(e) => setImportPassphrase(e.target.value)}
            placeholder="Passphrase"
            className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingEncrypted(null)}
              className="rounded-lg border border-[var(--input-border)] px-3.5 py-2 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
            >
              Decrypt & Preview
            </button>
          </div>
        </form>
      </MotionModal>
    </section>
  );
});
