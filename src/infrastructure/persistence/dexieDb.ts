import Dexie, { type Table } from 'dexie';
import type {
  AppearanceSettings,
  Memo,
  ObsidianExportRecord,
  OutboxOperation,
  SavedLayoutPreset,
  SyncMetaRecord,
  Workspace,
} from '@/domain/models/types';

export interface StoredSettingRow {
  key: 'appearance';
  value: AppearanceSettings;
}

export class MemoDeskDexieDb extends Dexie {
  memos!: Table<Memo, string>;
  workspaces!: Table<Workspace, string>;
  presets!: Table<SavedLayoutPreset, string>;
  settings!: Table<StoredSettingRow, string>;
  outbox!: Table<OutboxOperation, string>;
  syncMeta!: Table<SyncMetaRecord, string>;
  exportLedger!: Table<Omit<ObsidianExportRecord, 'vaultId' | 'ownership'>, string>;
  vaultExportLedger!: Table<ObsidianExportRecord & { key: string }, string>;

  constructor(dbName: string = 'MemoDeskDB') {
    super(dbName);
    this.version(1).stores({
      memos: 'id, status, updatedAt, deletedAt, originWorkspaceId',
      workspaces: 'id, updatedAt',
      presets: 'id, createdAt',
      settings: 'key',
      outbox: 'id, entityType, entityId, createdAt',
    });
    this.version(2).stores({
      memos: 'id, status, updatedAt, deletedAt, originWorkspaceId',
      workspaces: 'id, updatedAt',
      presets: 'id, createdAt',
      settings: 'key',
      outbox: 'id, entityType, entityId, createdAt',
      syncMeta: 'key, entityType, entityId',
    });
    this.version(3).stores({
      memos: 'id, status, updatedAt, deletedAt, originWorkspaceId',
      workspaces: 'id, updatedAt',
      presets: 'id, createdAt',
      settings: 'key',
      outbox: 'id, entityType, entityId, createdAt',
      syncMeta: 'key, entityType, entityId',
      exportLedger: 'memoId, exportedAt',
    });
    // Keep legacy rows until they can be bound to the configured original vault.
    this.version(4).stores({ vaultExportLedger: 'key, vaultId, memoId, exportedAt' });
  }
}

export const defaultDexieDb = new MemoDeskDexieDb();
