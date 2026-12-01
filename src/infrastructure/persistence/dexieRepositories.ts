import type {
  AppearanceSettings,
  Memo,
  ObsidianExportRecord,
  OutboxOperation,
  SavedLayoutPreset,
  SyncMetaRecord,
  Workspace,
} from '@/domain/models/types';
import type {
  ExportLedgerPort,
  LayoutPresetRepository,
  MemoRepository,
  OutboxPort,
  SettingsRepository,
  SyncMetaPort,
  WorkspaceRepository,
} from '@/domain/ports';
import type { LayoutPresetId, MemoId, WorkspaceId } from '@/domain/value-objects/ids';
import { exportLedgerKey } from '@/domain/services/obsidianExport';
import { MemoDeskDexieDb } from './dexieDb';

export class DexieMemoRepository implements MemoRepository {
  constructor(private readonly db: MemoDeskDexieDb) {}

  async getAll(): Promise<Memo[]> {
    return this.db.memos.toArray();
  }

  async upsert(memo: Memo): Promise<void> {
    await this.db.memos.put(memo);
  }

  async bulkReplace(memos: Memo[]): Promise<void> {
    await this.db.transaction('rw', this.db.memos, async () => {
      await this.db.memos.clear();
      if (memos.length > 0) {
        await this.db.memos.bulkPut(memos);
      }
    });
  }

  async hardDelete(memoId: MemoId): Promise<void> {
    await this.db.memos.delete(memoId);
  }
}

export class DexieWorkspaceRepository implements WorkspaceRepository {
  constructor(private readonly db: MemoDeskDexieDb) {}

  async getAll(): Promise<Workspace[]> {
    const rows = await this.db.workspaces.toArray();
    return rows.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  async upsert(workspace: Workspace): Promise<void> {
    await this.db.workspaces.put(workspace);
  }

  async bulkReplace(workspaces: Workspace[]): Promise<void> {
    await this.db.transaction('rw', this.db.workspaces, async () => {
      await this.db.workspaces.clear();
      if (workspaces.length > 0) {
        await this.db.workspaces.bulkPut(workspaces);
      }
    });
  }

  async delete(workspaceId: WorkspaceId): Promise<void> {
    await this.db.workspaces.delete(workspaceId);
  }

  async commitChanges(change: Parameters<WorkspaceRepository['commitChanges']>[0]): Promise<void> {
    await this.db.transaction('rw', this.db.workspaces, this.db.memos, this.db.outbox, async () => {
      if (change.workspaces.length) await this.db.workspaces.bulkPut(change.workspaces);
      if (change.memos?.length) await this.db.memos.bulkPut(change.memos);
      if (change.deleteIds?.length) await this.db.workspaces.bulkDelete(change.deleteIds);
      const outbox = new DexieOutboxAdapter(this.db);
      for (const op of change.operations) await outbox.enqueue(op);
    });
  }
}

export class DexieLayoutPresetRepository implements LayoutPresetRepository {
  constructor(private readonly db: MemoDeskDexieDb) {}

  async getAll(): Promise<SavedLayoutPreset[]> {
    return this.db.presets.toArray();
  }

  async upsert(preset: SavedLayoutPreset): Promise<void> {
    await this.db.presets.put(preset);
  }

  async bulkReplace(presets: SavedLayoutPreset[]): Promise<void> {
    await this.db.transaction('rw', this.db.presets, async () => {
      await this.db.presets.clear();
      if (presets.length > 0) {
        await this.db.presets.bulkPut(presets);
      }
    });
  }

  async delete(presetId: LayoutPresetId): Promise<void> {
    await this.db.presets.delete(presetId);
  }
}

export class DexieSettingsRepository implements SettingsRepository {
  constructor(private readonly db: MemoDeskDexieDb) {}

  async get(): Promise<AppearanceSettings | null> {
    const row = await this.db.settings.get('appearance');
    return row ? row.value : null;
  }

  async save(settings: AppearanceSettings): Promise<void> {
    await this.db.settings.put({ key: 'appearance', value: settings });
  }
}

export class DexieOutboxAdapter implements OutboxPort {
  constructor(private readonly db: MemoDeskDexieDb) {}

  async enqueue(op: Omit<OutboxOperation, 'id' | 'createdAt' | 'retryCount'>): Promise<void> {
    await this.db.transaction('rw', this.db.outbox, async () => {
      // Coalesce pending ops for the same entity while strictly advancing createdAt
      // so an in-flight sync cannot accidentally erase an edit made during upload.
      const existing = await this.db.outbox
        .where('entityId')
        .equals(op.entityId)
        .filter((item) => item.entityType === op.entityType)
        .first();

      const now = Date.now();
      const createdAt = existing ? Math.max(now, existing.createdAt + 1) : now;
      const row: OutboxOperation = {
        id: existing
          ? existing.id
          : `op-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        entityType: op.entityType,
        entityId: op.entityId,
        op: op.op,
        createdAt,
        retryCount: 0,
      };
      await this.db.outbox.put(row);
    });
  }

  async listPending(): Promise<OutboxOperation[]> {
    return this.db.outbox.orderBy('createdAt').toArray();
  }

  async remove(id: string, expectedCreatedAt?: number): Promise<boolean> {
    return this.db.transaction('rw', this.db.outbox, async () => {
      if (expectedCreatedAt !== undefined) {
        const current = await this.db.outbox.get(id);
        if (!current || current.createdAt !== expectedCreatedAt) {
          return false;
        }
      }
      await this.db.outbox.delete(id);
      return true;
    });
  }

  async clear(): Promise<void> {
    await this.db.outbox.clear();
  }
}

export class DexieSyncMetaAdapter implements SyncMetaPort {
  constructor(private readonly db: MemoDeskDexieDb) {}

  private makeKey(entityType: OutboxOperation['entityType'], entityId: string): string {
    return `${entityType}:${entityId}`;
  }

  async get(
    entityType: OutboxOperation['entityType'],
    entityId: string,
  ): Promise<SyncMetaRecord | null> {
    const row = await this.db.syncMeta.get(this.makeKey(entityType, entityId));
    return row ?? null;
  }

  async getAll(): Promise<SyncMetaRecord[]> {
    return this.db.syncMeta.toArray();
  }

  async set(record: Omit<SyncMetaRecord, 'key'>): Promise<void> {
    const key = this.makeKey(record.entityType, record.entityId);
    await this.db.syncMeta.put({ ...record, key });
  }

  async remove(entityType: OutboxOperation['entityType'], entityId: string): Promise<void> {
    await this.db.syncMeta.delete(this.makeKey(entityType, entityId));
  }

  async clear(): Promise<void> {
    await this.db.syncMeta.clear();
  }
}

export class DexieExportLedgerAdapter implements ExportLedgerPort {
  constructor(private readonly db: MemoDeskDexieDb) {}

  async migrateLegacy(vaultId: string): Promise<void> {
    if (!vaultId) return;
    await this.db.transaction('rw', this.db.exportLedger, this.db.vaultExportLedger, async () => {
      for (const row of await this.db.exportLedger.toArray()) {
        const key = exportLedgerKey(vaultId, row.memoId);
        if (!await this.db.vaultExportLedger.get(key)) {
          await this.db.vaultExportLedger.put({ ...row, key, vaultId,
            // v3 had no vault identity. Even a prior successful hash cannot prove
            // ownership in the currently configured vault after a vault switch.
            ownership: 'unverified', conflictState: row.conflictState ?? 'modified_in_obsidian',
            contentHash: '' });
        }
        await this.db.exportLedger.delete(row.memoId);
      }
    });
  }

  async get(vaultId: string, memoId: MemoId): Promise<ObsidianExportRecord | null> {
    const row = await this.db.vaultExportLedger.get(exportLedgerKey(vaultId, memoId));
    return row ?? null;
  }

  async getAll(): Promise<ObsidianExportRecord[]> {
    return this.db.vaultExportLedger.toArray();
  }

  async upsert(record: ObsidianExportRecord): Promise<void> {
    await this.db.vaultExportLedger.put({ ...record, key: exportLedgerKey(record.vaultId, record.memoId) });
  }

  async remove(vaultId: string, memoId: MemoId): Promise<void> {
    await this.db.vaultExportLedger.delete(exportLedgerKey(vaultId, memoId));
  }

  async clear(): Promise<void> {
    await this.db.exportLedger.clear();
    await this.db.vaultExportLedger.clear();
  }
}
