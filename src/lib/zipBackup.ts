import JSZip from 'jszip';
import { LifeDeskBackup } from '../types';
import { BackupValidationResult, createBackupObject, validateBackupPayload } from './db';
import { exportEventsToICS } from './datetime';
import { transactionsToCSV } from './finance';
import { htmlToMarkdown, sanitizeFilename } from './export';

function triggerBlobDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// --- Web Crypto AES-256-GCM Encrypted Backup Helpers ---
export interface EncryptedBackupEnvelope {
  app: 'LifeDesk';
  encrypted: true;
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
  exportedAt: string;
}

function bufToB64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function b64ToBuf(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function isEncryptedBackupEnvelope(raw: unknown): raw is EncryptedBackupEnvelope {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Partial<EncryptedBackupEnvelope>;
  return (
    obj.app === 'LifeDesk' &&
    obj.encrypted === true &&
    obj.alg === 'AES-256-GCM' &&
    typeof obj.saltB64 === 'string' &&
    typeof obj.ivB64 === 'string' &&
    typeof obj.ciphertextB64 === 'string'
  );
}

export async function encryptBackupPayload(
  backup: LifeDeskBackup,
  passphrase: string
): Promise<EncryptedBackupEnvelope> {
  if (!passphrase || passphrase.length < 4) {
    throw new Error('Passphrase must be at least 4 characters.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const iterations = 150000;
  const key = await deriveAesKey(passphrase, salt, iterations);
  const plaintext = new TextEncoder().encode(JSON.stringify(backup));
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return {
    app: 'LifeDesk',
    encrypted: true,
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations,
    saltB64: bufToB64(salt),
    ivB64: bufToB64(iv),
    ciphertextB64: bufToB64(new Uint8Array(cipherBuf)),
    exportedAt: backup.exportedAt,
  };
}

export async function decryptBackupPayload(
  envelope: EncryptedBackupEnvelope,
  passphrase: string
): Promise<BackupValidationResult> {
  try {
    const salt = b64ToBuf(envelope.saltB64);
    const iv = b64ToBuf(envelope.ivB64);
    const ciphertext = b64ToBuf(envelope.ciphertextB64);
    const key = await deriveAesKey(passphrase, salt, envelope.iterations || 150000);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
    const parsed = JSON.parse(new TextDecoder().decode(plainBuf));
    return validateBackupPayload(parsed);
  } catch {
    return {
      valid: false,
      error: 'Incorrect passphrase or corrupted encrypted backup.',
      warnings: [],
    };
  }
}

/**
 * Generates and downloads a complete, human-readable & restorable ZIP archive
 * containing JSON snapshot, Markdown/TXT notes, ICS calendar, clock alarms/timers,
 * Money Management exports (JSON + CSV), custom wallpapers, and settings.
 */
export async function exportFullZipBackup(passphrase?: string): Promise<LifeDeskBackup> {
  const backup = await createBackupObject();
  const zip = new JSZip();

  const dateStamp = backup.exportedAt.slice(0, 10);
  const folderMap = new Map(backup.data.folders.map((f) => [f.id, sanitizeFilename(f.name)]));

  if (passphrase && passphrase.trim().length >= 4) {
    const enc = await encryptBackupPayload(backup, passphrase.trim());
    zip.file('backup.encrypted.json', JSON.stringify(enc, null, 2));
    zip.file(
      'README.txt',
      [
        'LifeDesk Encrypted Backup',
        `Exported: ${new Date(backup.exportedAt).toLocaleString()}`,
        '',
        'Your workspace and Money Management data are encrypted with AES-256-GCM.',
        'Import this .zip archive into LifeDesk and enter your passphrase to restore.',
      ].join('\n')
    );
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    triggerBlobDownload(`lifedesk-encrypted-backup-${dateStamp}.zip`, blob);
    return backup;
  }

  zip.file('backup.json', JSON.stringify(backup, null, 2));
  zip.file(
    'manifest.json',
    JSON.stringify(
      {
        app: 'LifeDesk',
        version: backup.version,
        exportedAt: backup.exportedAt,
        counts: {
          notes: backup.data.notes.length,
          folders: backup.data.folders.length,
          events: backup.data.events.length,
          alarms: backup.data.alarms.length,
          timers: backup.data.timers.length,
          financeAccounts: backup.data.financeAccounts?.length || 0,
          financeTransactions: backup.data.financeTransactions?.length || 0,
          financeBudgets: backup.data.financeBudgets?.length || 0,
          financeGoals: backup.data.financeGoals?.length || 0,
          financeRecurring: backup.data.financeRecurring?.length || 0,
          wallpaperAssets: backup.data.wallpaperAssets?.length || 0,
          lifeAreas: backup.data.lifeAreas?.length || 0,
          lifeGoals: backup.data.lifeGoals?.length || 0,
          habits: backup.data.habits?.length || 0,
          habitLogs: backup.data.habitLogs?.length || 0,
          studySubjects: backup.data.studySubjects?.length || 0,
          studyChapters: backup.data.studyChapters?.length || 0,
          studySessions: backup.data.studySessions?.length || 0,
        },
      },
      null,
      2
    )
  );

  zip.file(
    'README.txt',
    [
      'LifeDesk Full ZIP Backup',
      `Exported: ${new Date(backup.exportedAt).toLocaleString()}`,
      '',
      'Contents:',
      '- backup.json        Full restorable workspace snapshot (import directly into LifeDesk)',
      '- manifest.json      Export metadata and record counts',
      '- notes/             Human-readable Markdown (.md) and plain-text (.txt) notes by folder',
      '- calendar/events.ics Standard iCalendar export for Google, Outlook, or Apple Calendar',
      '- clock/             Alarms and saved timers JSON exports',
      '- finance/           Accounts, transactions (JSON & CSV), budgets, goals, and recurring bills',
      '- habits/            Life areas, goals, habits, and habit completion logs (JSON & CSV)',
      '- study/             Study subjects, chapters, schedules, and study sessions (JSON & CSV)',
      '- wallpapers/        Custom wallpaper assets manifest',
      '- settings/          Workspace preferences JSON',
    ].join('\n')
  );

  // Notes grouped by folder
  const notesRoot = zip.folder('notes');
  if (notesRoot) {
    const usedPaths = new Set<string>();
    for (const note of backup.data.notes) {
      const folderName = note.folderId ? folderMap.get(note.folderId) || 'Unfiled' : 'Unfiled';
      const baseTitle = sanitizeFilename(note.title || 'Untitled Note');
      let uniqueName = `${folderName}/${baseTitle}`;
      let suffix = 2;
      while (usedPaths.has(uniqueName)) {
        uniqueName = `${folderName}/${baseTitle}-${suffix++}`;
      }
      usedPaths.add(uniqueName);

      const mdBody = htmlToMarkdown(note.content);
      const mdFile = [
        '---',
        `title: "${(note.title || 'Untitled Note').replace(/"/g, '\\"')}"`,
        note.tags.length ? `tags: [${note.tags.map((t) => `"${t}"`).join(', ')}]` : null,
        `created: ${note.createdAt}`,
        `updated: ${note.updatedAt}`,
        '---',
        '',
        `# ${note.title || 'Untitled Note'}`,
        '',
        mdBody,
      ]
        .filter((line) => line !== null)
        .join('\n');

      notesRoot.file(`${uniqueName}.md`, mdFile);
      notesRoot.file(`${uniqueName}.txt`, note.plainText || mdBody);
    }
  }

  // Calendar ICS
  zip.file('calendar/events.ics', exportEventsToICS(backup.data.events));

  // Clock
  zip.file('clock/alarms.json', JSON.stringify(backup.data.alarms, null, 2));
  zip.file('clock/timers.json', JSON.stringify(backup.data.timers, null, 2));

  // Money Management
  const accounts = backup.data.financeAccounts || [];
  const txs = backup.data.financeTransactions || [];
  zip.file('finance/accounts.json', JSON.stringify(accounts, null, 2));
  zip.file('finance/transactions.json', JSON.stringify(txs, null, 2));
  zip.file('finance/transactions.csv', transactionsToCSV(txs, accounts));
  zip.file('finance/budgets.json', JSON.stringify(backup.data.financeBudgets || [], null, 2));
  zip.file('finance/goals.json', JSON.stringify(backup.data.financeGoals || [], null, 2));
  zip.file('finance/recurring.json', JSON.stringify(backup.data.financeRecurring || [], null, 2));

  // Habit Tracker
  const habitLogs = backup.data.habitLogs || [];
  const habits = backup.data.habits || [];
  const habitNameMap = new Map(habits.map((h) => [h.id, h.name]));
  const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const habitLogsCsv = [
    'date,habit,status,note,completedAt',
    ...habitLogs.map((l) =>
      [
        l.dateKey,
        escapeCsv(habitNameMap.get(l.habitId) || l.habitId),
        l.status,
        escapeCsv(l.note || ''),
        l.completedAt || '',
      ].join(',')
    ),
  ].join('\n');
  zip.file('habits/life-areas.json', JSON.stringify(backup.data.lifeAreas || [], null, 2));
  zip.file('habits/goals.json', JSON.stringify(backup.data.lifeGoals || [], null, 2));
  zip.file('habits/habits.json', JSON.stringify(habits, null, 2));
  zip.file('habits/logs.json', JSON.stringify(habitLogs, null, 2));
  zip.file('habits/logs.csv', habitLogsCsv);

  // Study Tracker
  const studySubjects = backup.data.studySubjects || [];
  const studyChapters = backup.data.studyChapters || [];
  const studySessions = backup.data.studySessions || [];
  const subjectNameMap = new Map(studySubjects.map((s) => [s.id, s.name]));
  const chapterNameMap = new Map(studyChapters.map((c) => [c.id, c.title]));
  const studySessionsCsv = [
    'date,subject,chapter,mode,durationMinutes,note',
    ...studySessions.map((s) =>
      [
        s.dateKey,
        escapeCsv(subjectNameMap.get(s.subjectId) || s.subjectId),
        escapeCsv(s.chapterId ? chapterNameMap.get(s.chapterId) || s.chapterId : ''),
        s.mode,
        ((s.durationMs || 0) / 60000).toFixed(2),
        escapeCsv(s.note || ''),
      ].join(',')
    ),
  ].join('\n');
  zip.file('study/subjects.json', JSON.stringify(studySubjects, null, 2));
  zip.file('study/chapters.json', JSON.stringify(studyChapters, null, 2));
  zip.file('study/sessions.json', JSON.stringify(studySessions, null, 2));
  zip.file('study/sessions.csv', studySessionsCsv);

  // Settings
  zip.file('settings/preferences.json', JSON.stringify(backup.data.settings, null, 2));

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  triggerBlobDownload(`lifedesk-backup-${dateStamp}.zip`, blob);
  return backup;
}

export interface ParsedBackupFileResult extends BackupValidationResult {
  encryptedEnvelope?: EncryptedBackupEnvelope;
}

/**
 * Parses either a `.json` or `.zip` LifeDesk backup file (including AES-256-GCM encrypted backups).
 */
export async function parseBackupFile(file: File): Promise<ParsedBackupFileResult> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.zip') || file.type === 'application/zip' || file.type === 'application/x-zip-compressed') {
    try {
      const zip = await JSZip.loadAsync(file);
      const encEntry = zip.file('backup.encrypted.json');
      if (encEntry) {
        const jsonText = await encEntry.async('text');
        const parsed = JSON.parse(jsonText);
        if (isEncryptedBackupEnvelope(parsed)) {
          return { valid: false, warnings: [], encryptedEnvelope: parsed };
        }
      }
      const backupEntry =
        zip.file('backup.json') ||
        Object.values(zip.files).find((f) => !f.dir && f.name.toLowerCase().endsWith('backup.json'));

      if (!backupEntry) {
        return {
          valid: false,
          error: 'ZIP archive does not contain a LifeDesk backup.json file.',
          warnings: [],
        };
      }
      const jsonText = await backupEntry.async('text');
      const parsed = JSON.parse(jsonText);
      if (isEncryptedBackupEnvelope(parsed)) {
        return { valid: false, warnings: [], encryptedEnvelope: parsed };
      }
      return validateBackupPayload(parsed);
    } catch {
      return {
        valid: false,
        error: 'Could not read that ZIP backup archive. It may be corrupted.',
        warnings: [],
      };
    }
  }

  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (isEncryptedBackupEnvelope(parsed)) {
      return { valid: false, warnings: [], encryptedEnvelope: parsed };
    }
    return validateBackupPayload(parsed);
  } catch {
    return {
      valid: false,
      error: 'That file is not a valid LifeDesk JSON or ZIP backup.',
      warnings: [],
    };
  }
}
