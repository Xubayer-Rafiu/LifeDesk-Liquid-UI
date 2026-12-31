import React from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, Copy, Laptop, Cloud, Trash2, X } from 'lucide-react';
import {
  AlarmItem,
  AppSettings,
  CalendarEvent,
  FinanceAccount,
  FinanceBudget,
  FinanceGoal,
  FinanceRecurring,
  FinanceTransaction,
  HabitItem,
  HabitLog,
  LifeArea,
  LifeGoal,
  NoteFolder,
  NoteItem,
  SyncConflict,
  SyncableRecord,
  TimerItem,
  WallpaperAsset,
} from '../../types';
import { formatDate, formatTime } from '../../lib/datetime';
import { MotionModal } from '../common/MotionModal';
import { BUTTON_TAP } from '../../lib/motion';

interface ConflictResolverModalProps {
  open: boolean;
  conflicts: SyncConflict[];
  settings: AppSettings;
  onClose: () => void;
  onResolve: (conflict: SyncConflict, resolution: 'local' | 'remote' | 'both') => void;
}

export const ConflictResolverModal: React.FC<ConflictResolverModalProps> = ({
  open,
  conflicts,
  settings,
  onClose,
  onResolve,
}) => {
  const renderRecordSummary = (entityType: SyncConflict['entityType'], record: SyncableRecord | null) => {
    if (!record) {
      return (
        <div className="flex items-center gap-1.5 text-[var(--color-error-text)] text-[11px] font-medium">
          <Trash2 className="h-3.5 w-3.5 shrink-0" />
          Deleted on this side
        </div>
      );
    }

    if (entityType === 'event') {
      const ev = record as CalendarEvent;
      const s = new Date(ev.start);
      const e = new Date(ev.end);
      const when = ev.allDay
        ? `${formatDate(s, settings.dateFormat)} (All day)`
        : `${formatDate(s, settings.dateFormat)} · ${formatTime(s, settings.timeFormat)} – ${formatTime(e, settings.timeFormat)}`;
      return (
        <>
          <p className="font-medium text-[var(--text-primary)]">{ev.title}</p>
          <p className="font-mono tabular-nums text-[11px] text-[var(--text-secondary)]">{when}</p>
          {ev.location && <p className="text-[11px] text-[var(--text-secondary)]">{ev.location}</p>}
          {ev.description && <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2">{ev.description}</p>}
          <p className="text-[10px] text-[var(--text-secondary)]">
            v{ev.syncVersion || 1} · Modified {new Date(ev.updatedAt).toLocaleString()}
          </p>
        </>
      );
    }

    if (entityType === 'note') {
      const note = record as NoteItem;
      return (
        <>
          <p className="font-medium text-[var(--text-primary)]">{note.title || 'Untitled Note'}</p>
          {note.plainText && <p className="text-[11px] text-[var(--text-secondary)] line-clamp-3">{note.plainText}</p>}
          <p className="text-[10px] text-[var(--text-secondary)]">
            v{note.syncVersion || 1} · Modified {new Date(note.updatedAt).toLocaleString()}
          </p>
        </>
      );
    }

    if (entityType === 'folder') {
      const folder = record as NoteFolder;
      return (
        <>
          <p className="font-medium text-[var(--text-primary)]">{folder.name}</p>
          <p className="text-[10px] text-[var(--text-secondary)]">v{folder.syncVersion || 1}</p>
        </>
      );
    }

    if (entityType === 'alarm') {
      const alarm = record as AlarmItem;
      return (
        <>
          <p className="font-medium text-[var(--text-primary)]">{alarm.label}</p>
          <p className="font-mono text-[11px] text-[var(--text-secondary)]">
            {alarm.time} · {alarm.enabled ? 'Enabled' : 'Disabled'}
          </p>
          <p className="text-[10px] text-[var(--text-secondary)]">v{alarm.syncVersion || 1}</p>
        </>
      );
    }

    if (entityType === 'timer') {
      const timer = record as TimerItem;
      return (
        <>
          <p className="font-medium text-[var(--text-primary)]">{timer.label}</p>
          <p className="font-mono text-[11px] text-[var(--text-secondary)]">
            {Math.round(timer.durationMs / 1000)}s
          </p>
          <p className="text-[10px] text-[var(--text-secondary)]">v{timer.syncVersion || 1}</p>
        </>
      );
    }

    if (entityType === 'finance_account') {
      const acc = record as FinanceAccount;
      return (
        <>
          <p className="font-medium text-[var(--text-primary)]">{acc.name}</p>
          <p className="font-mono text-[11px] text-[var(--text-secondary)]">
            {acc.type} · Opening {acc.currency} {acc.openingBalance}
          </p>
          <p className="text-[10px] text-[var(--text-secondary)]">v{acc.syncVersion || 1}</p>
        </>
      );
    }

    if (entityType === 'finance_transaction') {
      const tx = record as FinanceTransaction;
      return (
        <>
          <p className="font-medium text-[var(--text-primary)]">{tx.title}</p>
          <p className="font-mono text-[11px] text-[var(--text-secondary)]">
            {tx.type} · {tx.currency} {tx.amount} · {tx.date}
          </p>
          <p className="text-[10px] text-[var(--text-secondary)]">
            {tx.category} · v{tx.syncVersion || 1}
          </p>
        </>
      );
    }

    if (entityType === 'finance_budget') {
      const b = record as FinanceBudget;
      return (
        <>
          <p className="font-medium text-[var(--text-primary)]">
            {b.category === '__overall__' ? 'Overall Limit' : b.category}
          </p>
          <p className="font-mono text-[11px] text-[var(--text-secondary)]">
            {b.monthKey} · {b.currency} {b.limitAmount}
          </p>
          <p className="text-[10px] text-[var(--text-secondary)]">v{b.syncVersion || 1}</p>
        </>
      );
    }

    if (entityType === 'finance_goal') {
      const g = record as FinanceGoal;
      return (
        <>
          <p className="font-medium text-[var(--text-primary)]">{g.name}</p>
          <p className="font-mono text-[11px] text-[var(--text-secondary)]">
            {g.currency} {g.currentAmount} / {g.targetAmount}
          </p>
          <p className="text-[10px] text-[var(--text-secondary)]">v{g.syncVersion || 1}</p>
        </>
      );
    }

    if (entityType === 'finance_recurring') {
      const r = record as FinanceRecurring;
      return (
        <>
          <p className="font-medium text-[var(--text-primary)]">{r.title}</p>
          <p className="font-mono text-[11px] text-[var(--text-secondary)]">
            {r.type} · {r.currency} {r.amount} · {r.frequency}
          </p>
          <p className="text-[10px] text-[var(--text-secondary)]">v{r.syncVersion || 1}</p>
        </>
      );
    }

    if (entityType === 'life_area') {
      const a = record as LifeArea;
      return (
        <>
          <p className="font-medium text-[var(--text-primary)]">{a.name}</p>
          {a.description && <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2">{a.description}</p>}
          <p className="text-[10px] text-[var(--text-secondary)]">v{a.syncVersion || 1}</p>
        </>
      );
    }

    if (entityType === 'life_goal') {
      const g = record as LifeGoal;
      return (
        <>
          <p className="font-medium text-[var(--text-primary)]">{g.title}</p>
          <p className="text-[11px] text-[var(--text-secondary)] capitalize">
            {g.status}{g.targetDate ? ` · Target ${g.targetDate}` : ''}
          </p>
          <p className="text-[10px] text-[var(--text-secondary)]">v{g.syncVersion || 1}</p>
        </>
      );
    }

    if (entityType === 'habit') {
      const h = record as HabitItem;
      return (
        <>
          <p className="font-medium text-[var(--text-primary)]">{h.name}</p>
          <p className="text-[11px] text-[var(--text-secondary)] capitalize">
            {h.frequency} · {h.category} · {h.status}
          </p>
          <p className="text-[10px] text-[var(--text-secondary)]">v{h.syncVersion || 1}</p>
        </>
      );
    }

    if (entityType === 'habit_log') {
      const l = record as HabitLog;
      return (
        <>
          <p className="font-medium text-[var(--text-primary)]">{l.dateKey}</p>
          <p className="text-[11px] text-[var(--text-secondary)] capitalize">{l.status}</p>
          {l.note && <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2">{l.note}</p>}
          <p className="text-[10px] text-[var(--text-secondary)]">v{l.syncVersion || 1}</p>
        </>
      );
    }

    const wp = record as WallpaperAsset;
    return (
      <>
        <p className="font-medium text-[var(--text-primary)]">{wp.name}</p>
        <p className="font-mono text-[11px] text-[var(--text-secondary)]">
          {wp.width}×{wp.height} · {Math.round(wp.sizeBytes / 1024)} KB
        </p>
        <p className="text-[10px] text-[var(--text-secondary)]">v{wp.syncVersion || 1}</p>
      </>
    );
  };

  return (
    <MotionModal open={open} onClose={onClose} maxWidthClass="sm:max-w-2xl" ariaLabel="Resolve sync conflicts">
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--accent-highlight)]/20 text-[var(--accent-highlight-text)] shrink-0">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                Resolve Sync Conflicts ({conflicts.length})
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Conflicting versions were safely preserved. Choose which version to keep without losing data.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
            aria-label="Close conflict resolver"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {conflicts.length === 0 ? (
          <div className="rounded-lg border border-[var(--border-muted)] bg-[var(--surface-elevated)]/60 p-6 text-center text-xs text-[var(--text-secondary)]">
            All conflicts have been resolved.
          </div>
        ) : (
          <div className="space-y-4 max-h-[65vh] overflow-y-auto pr-1">
            {conflicts.map((conflict) => {
              const canKeepBoth = Boolean(conflict.localData && conflict.remoteData);
              return (
                <div
                  key={conflict.id}
                  className="rounded-xl border border-[var(--border-muted)] bg-[var(--input-background)]/70 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {conflict.title}
                    </span>
                    <span className="text-[11px] font-medium text-[var(--text-secondary)] capitalize">
                      {conflict.entityType} ·{' '}
                      {conflict.sourceDeviceName
                        ? conflict.sourceDeviceName
                        : conflict.provider}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] p-3 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                        <Laptop className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                        This Device (Local)
                      </div>
                      {renderRecordSummary(conflict.entityType, conflict.localData)}
                    </div>

                    <div className="rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] p-3 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                        <Cloud className="h-3.5 w-3.5 text-[var(--color-success-text)]" />
                        {conflict.sourceDeviceName
                          ? `Remote (${conflict.sourceDeviceName})`
                          : `Remote (${conflict.provider})`}
                      </div>
                      {renderRecordSummary(conflict.entityType, conflict.remoteData)}
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-end gap-2">
                    <motion.button
                      whileTap={BUTTON_TAP}
                      type="button"
                      onClick={() => onResolve(conflict, 'local')}
                      className="min-h-[38px] rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                    >
                      Keep Local
                    </motion.button>
                    {canKeepBoth && (
                      <motion.button
                        whileTap={BUTTON_TAP}
                        type="button"
                        onClick={() => onResolve(conflict, 'both')}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] hover:bg-[var(--accent-primary)]/15 cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Keep Both
                      </motion.button>
                    )}
                    <motion.button
                      whileTap={BUTTON_TAP}
                      type="button"
                      onClick={() => onResolve(conflict, 'remote')}
                      className="min-h-[38px] rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
                    >
                      Use Remote
                    </motion.button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </MotionModal>
  );
};
