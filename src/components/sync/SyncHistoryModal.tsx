import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  AlertTriangle,
  XCircle,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { NearbySyncRunReport } from '../../types';
import { MotionModal } from '../common/MotionModal';
import { SPRING_TACTILE, SPRING_WIDGET, TACTILE_TAP } from '../../motion/springs';

interface SyncHistoryModalProps {
  open: boolean;
  history: NearbySyncRunReport[];
  onClose: () => void;
}

export const SyncHistoryModal: React.FC<SyncHistoryModalProps> = ({ open, history, onClose }) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const prefersReduced = useReducedMotion();

  return (
    <MotionModal open={open} onClose={onClose} maxWidthClass="sm:max-w-2xl" ariaLabel="Nearby sync history">
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Synchronization History ({history.length})
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Actual recorded results from past Nearby Sync runs stored locally on this device.
            </p>
          </div>
          <motion.button
            type="button"
            whileTap={prefersReduced ? undefined : TACTILE_TAP}
            transition={prefersReduced ? { duration: 0 } : SPRING_TACTILE}
            onClick={onClose}
            className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
            aria-label="Close sync history"
          >
            <X className="h-4 w-4" />
          </motion.button>
        </div>

        {history.length === 0 ? (
          <div className="rounded-xl border border-[var(--border-muted)] bg-[var(--input-background)] p-8 text-center text-xs text-[var(--text-secondary)]">
            No synchronization runs have been recorded yet. Click <strong>Sync All My Devices</strong> to start.
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[60vh] overflow-y-auto overflow-x-hidden pr-1">
            <AnimatePresence mode="popLayout" initial={false}>
              {history.map((run) => {
                const expanded = expandedId === run.id;
                return (
                  <motion.div
                    key={run.id}
                    layout={prefersReduced ? false : 'position'}
                    initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
                    transition={prefersReduced ? { duration: 0 } : SPRING_WIDGET}
                    className="ld-inner-tile rounded-xl border border-[var(--border-muted)] bg-[var(--input-background)]/70 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : run.id)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {run.overallStatus === 'completed' ? (
                          <CheckCircle2 className="h-4 w-4 text-[var(--color-success-text)] shrink-0" />
                        ) : run.overallStatus === 'failed' ? (
                          <XCircle className="h-4 w-4 text-[var(--color-error-text)] shrink-0" />
                        ) : (
                          <AlertTriangle className="h-4 w-4 text-[var(--color-warning-text)] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[var(--text-primary)] capitalize">
                            {run.mode === 'all'
                              ? 'Sync All My Devices'
                              : run.mode === 'retry'
                              ? 'Retry Failed Devices'
                              : 'Sync This Device'}{' '}
                            · {run.overallStatus}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                            <Clock className="h-3 w-3" />
                            <span>{new Date(run.completedAt).toLocaleString()}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono tabular-nums text-[11px] text-[var(--text-strong)]">
                          {run.recordsTransferred} transferred
                        </span>
                        {expanded ? (
                          <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-[var(--text-secondary)]" />
                        )}
                      </div>
                    </button>

                    <AnimatePresence initial={false}>
                      {expanded && (
                        <motion.div
                          key={`${run.id}-details`}
                          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                          transition={prefersReduced ? { duration: 0 } : SPRING_WIDGET}
                          className="overflow-hidden border-t border-[var(--border-muted)] bg-[var(--surface-card)]"
                        >
                          <div className="px-4 py-3 space-y-2 text-xs">
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--text-secondary)]">
                              <span>Sent: <strong>{run.recordsSent}</strong></span>
                              <span>Received: <strong>{run.recordsReceived}</strong></span>
                              <span>Conflicts: <strong>{run.conflictsCount}</strong></span>
                              <span>Synced devices: <strong>{run.syncedDevices}</strong></span>
                              <span>Offline: <strong>{run.offlineDevices}</strong></span>
                              <span>Commit verified: <strong>{run.verifiedCommit ? 'Yes' : 'No'}</strong></span>
                            </div>

                            {run.devices.length > 0 && (
                              <div className="divide-y divide-[var(--border-muted)] pt-1">
                                {run.devices.map((d) => (
                                  <div key={d.deviceId} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-[11px]">
                                    <span className="font-medium text-[var(--text-primary)]">
                                      {d.deviceName} <span className="text-[var(--text-secondary)] capitalize">({d.deviceType})</span>
                                    </span>
                                    <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                                      <span className="capitalize font-medium">{d.status.replace('_', ' ')}</span>
                                      <span className="font-mono">↑{d.recordsSent} ↓{d.recordsReceived}</span>
                                      {d.conflictsCount > 0 && (
                                        <span className="text-[var(--color-warning-text)]">{d.conflictsCount} conflict(s)</span>
                                      )}
                                      {d.errorMessage && <span className="text-[var(--color-error-text)]">{d.errorMessage}</span>}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </div>
    </MotionModal>
  );
};
