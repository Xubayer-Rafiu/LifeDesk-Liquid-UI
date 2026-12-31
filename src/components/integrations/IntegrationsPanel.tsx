import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Calendar,
  Download,
  LogOut,
  RefreshCw,
  Upload,
} from 'lucide-react';
import {
  AppSettings,
  CalendarEvent,
  PendingSyncChange,
  SyncConflict,
} from '../../types';
import {
  GoogleCalendarListItem,
  listGoogleCalendars,
  createGoogleCalendarEvent,
} from '../../lib/googleCalendar';
import { ICSImportPreview, exportEventsToICS, previewICSImport } from '../../lib/datetime';
import { generateId } from '../../lib/db';
import { downloadTextFile } from '../../lib/export';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { AnimatedSwitch } from '../common/AnimatedSwitch';
import { BUTTON_TAP } from '../../lib/motion';

interface IntegrationsPanelProps {
  settings: AppSettings;
  events: CalendarEvent[];
  online: boolean;
  syncing: boolean;
  googleUserEmail: string | null;
  googleConnected: boolean;
  pendingChanges: PendingSyncChange[];
  conflicts: SyncConflict[];
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onOpenConflicts: () => void;
  onSaveEvent: (ev: CalendarEvent) => void;
  onImportEvents: (incoming: CalendarEvent[]) => void;
  onStatus: (kind: 'ok' | 'error', text: string) => void;
}

export const IntegrationsPanel: React.FC<IntegrationsPanelProps> = ({
  settings,
  events,
  online,
  syncing,
  googleUserEmail,
  googleConnected,
  pendingChanges,
  conflicts,
  onUpdateSettings,
  onGoogleSignIn,
  onGoogleSignOut,
  onSyncNow,
  onOpenConflicts,
  onSaveEvent,
  onImportEvents,
  onStatus,
}) => {
  // Google Calendar state
  const [calendars, setCalendars] = useState<GoogleCalendarListItem[]>([]);
  const [loadingCalendars, setLoadingCalendars] = useState(false);
  const [pushConfirmOpen, setPushConfirmOpen] = useState(false);
  const [pushingEvents, setPushingEvents] = useState(false);

  // ICS preview state
  const [icsPreview, setIcsPreview] = useState<ICSImportPreview | null>(null);
  const [icsFileName, setIcsFileName] = useState('');
  const icsInputRef = useRef<HTMLInputElement>(null);

  const localOnlyEvents = events.filter((e) => e.externalSource !== 'google');

  // Load Google Calendar list when signed in
  useEffect(() => {
    if (!googleConnected) {
      setCalendars([]);
      return;
    }
    setLoadingCalendars(true);
    listGoogleCalendars()
      .then(setCalendars)
      .catch(() => setCalendars([]))
      .finally(() => setLoadingCalendars(false));
  }, [googleConnected]);

  const handlePushLocalEventsConfirmed = async () => {
    setPushConfirmOpen(false);
    if (!googleConnected || localOnlyEvents.length === 0) return;
    const targetCal = settings.selectedGoogleCalendarId || 'primary';
    setPushingEvents(true);
    let pushed = 0;
    let failed = 0;
    for (const ev of localOnlyEvents) {
      try {
        const created = await createGoogleCalendarEvent(ev, targetCal);
        onSaveEvent({
          ...ev,
          externalSource: 'google',
          externalId: created.id,
          externalCalendarId: targetCal,
          externalEtag: created.etag,
          externalUpdatedAt: created.updated || new Date().toISOString(),
          lastSyncedUpdatedAt: ev.updatedAt,
        });
        pushed++;
      } catch {
        failed++;
      }
    }
    setPushingEvents(false);
    if (failed === 0) {
      onStatus('ok', `Uploaded ${pushed} local event${pushed === 1 ? '' : 's'} to Google Calendar.`);
    } else {
      onStatus('error', `Uploaded ${pushed} event(s); ${failed} failed.`);
    }
  };

  const handleICSFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const preview = previewICSImport(text, events, settings.timezone, generateId);
      setIcsFileName(file.name);
      setIcsPreview(preview);
    };
    reader.readAsText(file);
  };

  const handleCommitICSImport = (includeDuplicates: boolean) => {
    if (!icsPreview) return;
    const toImport = includeDuplicates
      ? [...icsPreview.newEvents, ...icsPreview.duplicates.map((d) => d.incoming)]
      : icsPreview.newEvents;
    if (toImport.length === 0) {
      onStatus('ok', 'No new events to import (all entries already exist).');
    } else {
      onImportEvents(toImport);
      onStatus('ok', `Imported ${toImport.length} event${toImport.length === 1 ? '' : 's'} from ${icsFileName}.`);
    }
    setIcsPreview(null);
  };

  return (
    <section className="ld-frosted-surface rounded-xl border border-[var(--border-muted)] bg-[var(--surface-card)] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Sync & Integrations
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Connect Google Calendar or standard .ics files. Local workspace stays fully usable offline.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {conflicts.length > 0 && (
            <button
              type="button"
              onClick={onOpenConflicts}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--accent-highlight)]/45 bg-[var(--accent-highlight)]/15 px-3 text-xs font-medium text-[var(--accent-highlight-text)] cursor-pointer"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {conflicts.length} Conflict{conflicts.length === 1 ? '' : 's'}
            </button>
          )}
          <motion.button
            whileTap={BUTTON_TAP}
            type="button"
            disabled={syncing || !online || !googleConnected}
            onClick={() => void onSyncNow()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer disabled:opacity-45"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing…' : 'Sync Now'}
          </motion.button>
        </div>
      </div>

      {/* Sync Controls & Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-muted)]/70 pt-3.5 text-xs">
        <div className="space-y-0.5 text-[var(--text-strong)]">
          <div>
            Last successful sync:{' '}
            <strong className="font-mono tabular-nums font-medium text-[var(--text-primary)]">
              {settings.syncLastSuccessAt
                ? new Date(settings.syncLastSuccessAt).toLocaleString()
                : 'Not yet synced'}
            </strong>
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {online ? 'Online' : 'Offline'} · {pendingChanges.length} pending queued change
            {pendingChanges.length === 1 ? '' : 's'} · Cross-tab sync active
          </div>
          {settings.syncLastError && (
            <div className="text-[11px] text-[var(--color-error-text)]">{settings.syncLastError}</div>
          )}
        </div>

        <div className="flex items-center gap-2.5 text-xs text-[var(--text-strong)]">
          <AnimatedSwitch
            id="integrations-autosync-switch"
            size="sm"
            checked={settings.syncAutoEnabled}
            onChange={(checked) => onUpdateSettings({ syncAutoEnabled: checked })}
          />
          <label htmlFor="integrations-autosync-switch" className="cursor-pointer font-medium">
            Auto-sync when online
          </label>
        </div>
      </div>

      {/* 1. Google Calendar */}
      <div className="space-y-3 border-t border-[var(--border-muted)]/70 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[var(--accent-secondary)]" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Google Calendar
            </h3>
          </div>

          {!googleConnected ? (
            <button
              type="button"
              onClick={() => void onGoogleSignIn()}
              disabled={!online}
              className="inline-flex min-h-[40px] items-center gap-2.5 rounded-lg border border-[var(--input-border)] bg-[var(--surface-card)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] shadow-sm hover:bg-[var(--input-background)] transition-colors cursor-pointer disabled:opacity-50"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              Sign in with Google
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--color-success-text)] font-medium truncate max-w-[180px]">
                {googleUserEmail || 'Connected'}
              </span>
              <button
                type="button"
                onClick={() => void onGoogleSignOut()}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--input-border)] px-2.5 py-1.5 text-xs text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          )}
        </div>

        {!googleConnected ? (
          <p className="text-xs text-[var(--text-secondary)]">
            Sign in with Google to import events, sync schedule changes automatically or manually,
            and resolve conflicts side-by-side. Access tokens stay strictly in memory.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label className="text-xs text-[var(--text-strong)]">Calendar:</label>
              <select
                value={settings.selectedGoogleCalendarId || 'primary'}
                onChange={(e) => onUpdateSettings({ selectedGoogleCalendarId: e.target.value })}
                disabled={loadingCalendars}
                className="rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none"
              >
                {calendars.length === 0 ? (
                  <option value="primary">Primary Calendar</option>
                ) : (
                  calendars.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.summary} {c.primary ? '(Primary)' : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            <button
              type="button"
              disabled={pushingEvents || localOnlyEvents.length === 0 || !online}
              onClick={() => setPushConfirmOpen(true)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--input-border)] px-3 py-1.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer disabled:opacity-45"
            >
              <Upload className="h-3.5 w-3.5" />
              {pushingEvents
                ? 'Uploading…'
                : `Upload Local Events (${localOnlyEvents.length})`}
            </button>
          </div>
        )}
      </div>

      {/* 2. Standard iCalendar (.ics) with Duplicate Preview */}
      <div className="space-y-3 border-t border-[var(--border-muted)]/70 pt-4">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            iCalendar (.ics) Exchange
          </h3>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Import or export standard .ics files from Google Calendar, Apple Calendar, or Outlook
            with automatic duplicate detection before importing.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => icsInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--input-border)] bg-[var(--surface-elevated)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            Preview & Import .ics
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
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--input-border)] px-3.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export .ics ({events.length})
          </button>
          <input
            ref={icsInputRef}
            type="file"
            accept=".ics,text/calendar"
            onChange={handleICSFileSelected}
            className="sr-only"
          />
        </div>

        {icsPreview && (
          <div className="rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/12 p-3.5 text-xs space-y-2">
            <div className="font-medium text-[var(--text-primary)]">
              Preview for {icsFileName}: {icsPreview.totalParsed} event
              {icsPreview.totalParsed === 1 ? '' : 's'} found ({icsPreview.newEvents.length} new,{' '}
              {icsPreview.duplicates.length} duplicate{icsPreview.duplicates.length === 1 ? '' : 's'})
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleCommitICSImport(false)}
                className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
              >
                Import New Only ({icsPreview.newEvents.length})
              </button>
              {icsPreview.duplicates.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleCommitICSImport(true)}
                  className="rounded-lg border border-[var(--accent-primary)] px-3 py-1.5 font-medium text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] hover:bg-[var(--accent-primary)]/15 cursor-pointer"
                >
                  Import All Including Duplicates
                </button>
              )}
              <button
                type="button"
                onClick={() => setIcsPreview(null)}
                className="rounded-lg border border-[var(--input-border)] px-3 py-1.5 text-[var(--text-strong)] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Explicit confirmation before pushing local events to Google Calendar */}
      <ConfirmDialog
        open={pushConfirmOpen}
        title="Upload local events to Google Calendar?"
        description={`This will create ${localOnlyEvents.length} event${localOnlyEvents.length === 1 ? '' : 's'} in your selected Google Calendar account.`}
        confirmLabel={`Upload ${localOnlyEvents.length} Event${localOnlyEvents.length === 1 ? '' : 's'}`}
        onCancel={() => setPushConfirmOpen(false)}
        onConfirm={() => void handlePushLocalEventsConfirmed()}
      />
    </section>
  );
};
