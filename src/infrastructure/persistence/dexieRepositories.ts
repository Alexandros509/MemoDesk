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
  AccountDataPort,
  ExportLedgerPort,
  LayoutPresetRepository,
  MemoRepository,
  OutboxPort,
  RemoteApplyPort,
  SettingsRepository,
  SyncedEntity,
  SyncMetaPort,
  WorkspaceRepository,
} from '@/domain/ports';
import type { LayoutPresetId, MemoId, WorkspaceId } from '@/domain/value-objects/ids';
import type { Table } from 'dexie';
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

function isSameVersion(change: SyncedEntity, current: Memo | Workspace | SavedLayoutPreset | undefined): boolean {
  const { expected } = change;
  if (!expected || !current) return !expected && !current;
  // Revision and timestamps alone can collide when two edits land in the same millisecond.
  return JSON.stringify(expected) === JSON.stringify(current);
}

export class DexieRemoteApplyAdapter implements RemoteApplyPort {
  constructor(private readonly db: MemoDeskDexieDb) {}

  async apply(change: SyncedEntity, expectedOpCreatedAt: number | undefined): Promise<boolean> {
    const { db } = this;
    const table = { memo: db.memos, workspace: db.workspaces, preset: db.presets }[
      change.entityType
    ] as Table<Memo | Workspace | SavedLayoutPreset, string>;
    return db.transaction('rw', table, db.outbox, db.syncMeta, async () => {
      const op = await db.outbox
        .where('entityId')
        .equals(change.entityId)
        .filter((item) => item.entityType === change.entityType)
        .first();
      if (op?.createdAt !== expectedOpCreatedAt) return false;
      if (!isSameVersion(change, await table.get(change.entityId))) return false;

      const meta = new DexieSyncMetaAdapter(db);
      if (!change.remote) {
        await table.delete(change.entityId);
        await meta.remove(change.entityType, change.entityId);
        return true;
      }
      await table.put(change.remote);
      await meta.set({
        entityType: change.entityType,
        entityId: change.entityId,
        lastSyncedRevision: change.entityType === 'memo' ? (change.remote as Memo).revision : 1,
        lastSyncedAt: Date.now(),
      });
      return true;
    });
  }

  async replaceSeed(
    expectedMemos: Memo[],
    remote: Parameters<RemoteApplyPort['replaceSeed']>[1],
  ): Promise<boolean> {
    const { db } = this;
    return db.transaction(
      'rw',
      [db.memos, db.workspaces, db.presets, db.settings, db.outbox, db.syncMeta],
      async () => {
        const pending = await db.outbox.toArray();
        if (pending.some((op) => op.entityType === 'memo' || op.entityType === 'workspace')) return false;
        if (JSON.stringify(await db.memos.toArray()) !== JSON.stringify(expectedMemos)) return false;

        // A theme or preset changed before the first sign-in stays, and is uploaded by the next flush.
        const pendingPresets = new Set(pending.filter((op) => op.entityType === 'preset').map((op) => op.entityId));
        const settingsPending = pending.some((op) => op.entityType === 'settings');
        const keptPresets = (await db.presets.toArray()).filter((p) => pendingPresets.has(p.id));

        await Promise.all([db.memos.clear(), db.workspaces.clear(), db.presets.clear(), db.syncMeta.clear()]);
        await db.memos.bulkPut(remote.memos);
        await db.workspaces.bulkPut(remote.workspaces);
        await db.presets.bulkPut([...remote.presets.filter((p) => !pendingPresets.has(p.id)), ...keptPresets]);
        if (remote.settings && !settingsPending) await db.settings.put({ key: 'appearance', value: remote.settings });

        const meta = new DexieSyncMetaAdapter(db);
        const lastSyncedAt = Date.now();
        for (const memo of remote.memos) {
          await meta.set({ entityType: 'memo', entityId: memo.id, lastSyncedRevision: memo.revision, lastSyncedAt });
        }
        for (const ws of remote.workspaces) {
          await meta.set({ entityType: 'workspace', entityId: ws.id, lastSyncedRevision: 1, lastSyncedAt });
        }
        for (const preset of remote.presets) {
          await meta.set({ entityType: 'preset', entityId: preset.id, lastSyncedRevision: 1, lastSyncedAt });
        }
        return true;
      },
    );
  }
}

export class DexieAccountDataAdapter implements AccountDataPort {
  private readonly channel: BroadcastChannel | null = null;

  /**
   * `onReplaced` runs when another tab replaced this database's data with another account's. The memos
   * on this tab's screen are then the previous account's, so its database is closed to block writes.
   */
  constructor(private readonly db: MemoDeskDexieDb, onReplaced?: () => void) {
    if (!onReplaced || typeof BroadcastChannel === 'undefined') return;
    this.channel = new BroadcastChannel(`${db.name}-account`);
    this.channel.onmessage = () => {
      db.close();
      onReplaced();
    };
  }

  async claim(uid: string): Promise<boolean> {
    const { accountState, accountArchives, syncMeta } = this.db;
    return this.db.transaction('rw', accountState, accountArchives, syncMeta, async () => {
      const owner = await accountState.get('owner');
      if (owner && owner.uid !== uid) {
        if (!owner.released || (await accountArchives.get(uid))) return false;
        // The sync history describes another cloud; keeping it would read as "deleted remotely".
        await syncMeta.clear();
      }
      await accountState.put({ key: 'owner', uid });
      return true;
    });
  }

  async switchTo(uid: string, seed: Parameters<AccountDataPort['switchTo']>[1]): Promise<void> {
    const { db } = this;
    const data = [db.memos, db.workspaces, db.presets, db.settings, db.outbox, db.syncMeta, db.vaultExportLedger];
    const replaced = await db.transaction('rw', [...data, db.accountState, db.accountArchives], async () => {
      const owner = await db.accountState.get('owner');
      if (!owner || owner.uid === uid) return false;
      const next = await db.accountArchives.get(uid);
      await db.accountArchives.put({
        uid: owner.uid,
        savedAt: Date.now(),
        memos: await db.memos.toArray(),
        workspaces: await db.workspaces.toArray(),
        presets: await db.presets.toArray(),
        settings: await db.settings.toArray(),
        outbox: await db.outbox.toArray(),
        syncMeta: await db.syncMeta.toArray(),
        exportLedger: await db.vaultExportLedger.toArray(),
      });
      await Promise.all([
        db.memos.clear(),
        db.workspaces.clear(),
        db.presets.clear(),
        db.outbox.clear(),
        db.syncMeta.clear(),
        // Seed memos share ids across accounts; a kept record would let one overwrite the other's note.
        db.vaultExportLedger.clear(),
      ]);
      await db.memos.bulkPut(next?.memos ?? seed.memos);
      await db.workspaces.bulkPut(next?.workspaces ?? seed.workspaces);
      await db.presets.bulkPut(next?.presets ?? seed.savedLayouts);
      if (next) {
        await db.settings.bulkPut(next.settings);
        await db.outbox.bulkPut(next.outbox);
        await db.syncMeta.bulkPut(next.syncMeta);
        await db.vaultExportLedger.bulkPut(next.exportLedger);
        await db.accountArchives.delete(uid);
      }
      await db.accountState.put({ key: 'owner', uid });
      return true;
    });
    if (replaced) this.channel?.postMessage(uid);
  }

  async release(): Promise<void> {
    await this.db.accountState.where('key').equals('owner').modify({ released: true });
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
