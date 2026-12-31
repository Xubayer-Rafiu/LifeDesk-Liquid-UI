import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, Laptop, RefreshCw, Settings as SettingsIcon, Wifi, WifiOff } from 'lucide-react';
import { BUTTON_TAP, SPRING_CONTROL } from '../../lib/motion';

interface SyncStatusButtonProps {
  online: boolean;
  syncing: boolean;
  nearbySyncing: boolean;
  pendingCount: number;
  nearbyPendingCount: number;
  conflictCount: number;
  pairedDeviceCount: number;
  googleConnected: boolean;
  onSyncNow: () => void;
  onSyncAllDevices: () => void;
  onOpenConflicts: () => void;
  onOpenNearbySettings: () => void;
}

export const SyncStatusButton: React.FC<SyncStatusButtonProps> = ({
  online,
  syncing,
  nearbySyncing,
  pendingCount,
  nearbyPendingCount,
  conflictCount,
  pairedDeviceCount,
  googleConnected,
  onSyncNow,
  onSyncAllDevices,
  onOpenConflicts,
  onOpenNearbySettings,
}) => {
  const prefersReduced = useReducedMotion();
  const [menuOpen, setMenuOpen] = useState(false);
  const totalPending = pendingCount + nearbyPendingCount;
  const anySyncing = syncing || nearbySyncing;

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  if (conflictCount > 0) {
    return (
      <motion.button
        whileTap={BUTTON_TAP}
        type="button"
        onClick={onOpenConflicts}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-highlight)]/45 bg-[var(--accent-highlight)]/15 px-2.5 py-1.5 text-xs font-medium text-[var(--accent-highlight-text)] hover:bg-[var(--accent-highlight)]/25 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        title="Resolve synchronization conflicts"
      >
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        <span className="hidden sm:inline">
          {conflictCount} Conflict{conflictCount === 1 ? '' : 's'}
        </span>
        <span className="sm:hidden">{conflictCount}</span>
      </motion.button>
    );
  }

  return (
    <div className="relative">
      <motion.button
        whileTap={BUTTON_TAP}
        type="button"
        onClick={() => setMenuOpen((v) => !v)}
        disabled={anySyncing}
        title={
          anySyncing
            ? 'Synchronizing…'
            : !online
            ? 'Offline — local & nearby options available'
            : 'Synchronization actions'
        }
        className="ld-glass-control relative inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-muted)] bg-[var(--app-background)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-strong)] hover:border-[var(--focus-ring)]/50 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
      >
        {!online && !anySyncing ? (
          <WifiOff className="h-3.5 w-3.5 text-[var(--color-warning-text)] shrink-0" />
        ) : (
          <RefreshCw
            className={`h-3.5 w-3.5 shrink-0 ${anySyncing ? 'animate-spin text-[var(--accent-secondary)]' : ''}`}
          />
        )}
        <span className="hidden sm:inline">
          {anySyncing ? 'Syncing…' : !online ? 'Offline' : 'Sync'}
        </span>
        {totalPending > 0 && (
          <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent-primary)] px-1 font-mono text-[10px] font-semibold text-[var(--accent-primary-fg)]">
            {totalPending}
          </span>
        )}
      </motion.button>

      <AnimatePresence>
        {menuOpen && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
            <motion.div
              role="menu"
              aria-label="Sync options"
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
              transition={prefersReduced ? { duration: 0 } : SPRING_CONTROL}
              className="ld-popover absolute right-0 top-full z-20 mt-1.5 w-60 origin-top-right rounded-xl border border-[var(--border-muted)] bg-[var(--surface-elevated)] p-1.5 shadow-xl space-y-0.5"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onSyncAllDevices();
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] hover:bg-[var(--accent-primary)]/12 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Wifi className="h-3.5 w-3.5" />
                  Sync All My Devices
                </span>
                {pairedDeviceCount > 0 && (
                  <span className="font-mono text-[10px] text-[var(--text-secondary)]">{pairedDeviceCount}</span>
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onSyncNow();
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Laptop className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  {googleConnected ? 'Sync Google Calendar' : 'Refresh Local Workspace'}
                </span>
                {pendingCount > 0 && (
                  <span className="font-mono text-[10px] text-[var(--accent-secondary)]">{pendingCount}</span>
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenNearbySettings();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
              >
                <SettingsIcon className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                Nearby Sync Settings
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};
