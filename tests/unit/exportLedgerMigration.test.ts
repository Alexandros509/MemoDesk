import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { expect, it } from 'vitest';
import { createNewMemo } from '@/domain/services/memoLifecycle';
import { asDeviceId, asMemoId, asWorkspaceId } from '@/domain/value-objects/ids';
import { MemoDeskDexieDb } from '@/infrastructure/persistence/dexieDb';
import { DexieExportLedgerAdapter } from '@/infrastructure/persistence/dexieRepositories';

it('upgrades a real v3 database without changing notes and isolates migrated ownership by vault', async () => {
  const name = `MemoDeskV3Migration_${Date.now()}`;
  const old = new Dexie(name);
  old.version(3).stores({ memos: 'id, status, updatedAt, deletedAt, originWorkspaceId',
    workspaces: 'id, updatedAt', presets: 'id, createdAt', settings: 'key',
    outbox: 'id, entityType, entityId, createdAt', syncMeta: 'key, entityType, entityId', exportLedger: 'memoId, exportedAt' });
  const memo = createNewMemo({ title: 'Migration fixture', contentMd: '- [ ] A\n- [x] B\n- [ ] C',
    color: 'butter', tags: [], originWorkspaceId: asWorkspaceId('ws-work'), deviceId: asDeviceId('test'), now: 1 });
  await old.table('memos').put(memo);
  await old.table('exportLedger').bulkPut([
    { memoId: memo.id, relativePath: 'draft.md', contentHash: 'successful-hash', exportedAt: 1 },
    { memoId: 'foreign', relativePath: 'human.md', contentHash: 'foreign-observed-hash', exportedAt: 1, conflictState: 'modified_in_obsidian' },
  ]);
  old.close();
  const upgraded = new MemoDeskDexieDb(name);
  try {
    const ledger = new DexieExportLedgerAdapter(upgraded);
    await ledger.migrateLegacy('');
    expect(await upgraded.exportLedger.count()).toBe(2);
    await ledger.migrateLegacy('d:/original');
    expect(await upgraded.memos.get(memo.id)).toEqual(memo);
    expect((await ledger.get('D:\\Original', memo.id))?.ownership).toBe('unverified');
    const foreign = await ledger.get('d:/original', asMemoId('foreign'));
    expect(foreign?.ownership).toBe('unverified');
    expect(foreign?.contentHash).toBe('');
    await ledger.migrateLegacy('d:/other');
    expect(await ledger.get('d:/other', memo.id)).toBeNull();
    upgraded.close();
    await upgraded.open();
    expect(await upgraded.memos.get(memo.id)).toEqual(memo);
    expect(await ledger.getAll()).toHaveLength(2);
  } finally { upgraded.close(); await upgraded.delete(); }
});
