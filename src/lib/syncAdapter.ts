import { LifeDeskBackup } from '../types';

/**
 * Optional future encrypted cloud-sync architecture contract.
 *
 * LifeDesk is strictly local-first and offline-first: IndexedDB is the single
 * source of truth and NO user data is ever transmitted to any server by default.
 *
 * To add optional end-to-end encrypted (E2EE) cross-device sync later:
 * 1. Encrypt `LifeDeskBackup` payloads client-side using Web Crypto API (AES-GCM 256)
 *    with a user-derived key (PBKDF2 / Argon2id) before uploading.
 * 2. Implement this `SyncAdapter` interface against a user-chosen backend
 *    (e.g., WebDAV, S3-compatible bucket, Google Drive appDataFolder, or self-hosted API).
 * 3. Merge remote snapshots deterministically by `updatedAt` timestamps and tombstones.
 */
export interface SyncStatus {
  enabled: boolean;
  configured: boolean;
  lastSyncedAt: string | null;
  providerName: string | null;
}

export interface SyncAdapter {
  readonly id: string;
  readonly name: string;
  getStatus(): Promise<SyncStatus>;
  pushEncryptedSnapshot(payload: LifeDeskBackup, passphrase: string): Promise<{ syncedAt: string }>;
  pullEncryptedSnapshot(passphrase: string): Promise<LifeDeskBackup | null>;
}

export const LOCAL_ONLY_SYNC_STATUS: SyncStatus = {
  enabled: false,
  configured: false,
  lastSyncedAt: null,
  providerName: null,
};
