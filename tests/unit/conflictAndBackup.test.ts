import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { parseAndValidateBackup, serializeBackup } from '@/domain/services/backupCodec';
import { computeLineDiff, detectMemoConflict, resolveConflict } from '@/domain/services/conflictDetector';
import { createNewMemo } from '@/domain/services/memoLifecycle';
import { applyBuiltInPreset } from '@/domain/services/splitTree';
import { DEFAULT_APPEARANCE, type Workspace } from '@/domain/models/types';
import { asDeviceId, asWorkspaceId } from '@/domain/value-objects/ids';
import { MemoDeskDexieDb } from '@/infrastructure/persistence/dexieDb';
import { DexieMemoRepository, DexieOutboxAdapter } from '@/infrastructure/persistence/dexieRepositories';

describe('conflict detection, backup codec & Dexie persistence', () => {
  it('detects concurrent edits from two devices and preserves both copies when requested', () => {
    const ws = asWorkspaceId('ws-1');
    const local = createNewMemo({
      title: '공유 메모',
      contentMd: '라인1\nPC 수정',
      originWorkspaceId: ws,
      deviceId: asDeviceId('pc-1'),
      now: 1000,
    });
    const remote = {
      ...local,
      contentMd: '라인1\nAndroid 수정',
      updatedByDevice: asDeviceId('android-1'),
      updatedAt: 1500,
    };

    const conflict = detectMemoConflict(local, remote, true, 2000);
    expect(conflict).not.toBeNull();
    if (!conflict) return;

    const diff = computeLineDiff(local.contentMd, remote.contentMd);
    expect(diff.some((d) => d.type === 'removed' && d.text === 'PC 수정')).toBe(true);
    expect(diff.some((d) => d.type === 'added' && d.text === 'Android 수정')).toBe(true);

    const resolvedBoth = resolveConflict(conflict, 'both', asDeviceId('pc-1'), 3000);
    expect(resolvedBoth.primaryMemo.contentMd).toBe('라인1\nPC 수정');
    expect(resolvedBoth.needsCloudPush).toBe(true);
    expect(resolvedBoth.duplicateCopy).toBeDefined();
    expect(resolvedBoth.duplicateCopy?.contentMd).toBe('라인1\nAndroid 수정');
    expect(resolvedBoth.duplicateCopy?.id).not.toBe(local.id);

    // Adopting 'remote' keeps remote revision/device untouched and avoids ping-pong re-uploads
    const resolvedRemote = resolveConflict(conflict, 'remote', asDeviceId('pc-1'), 3000);
    expect(resolvedRemote.needsCloudPush).toBe(false);
    expect(resolvedRemote.primaryMemo.revision).toBe(remote.revision);
    expect(resolvedRemote.primaryMemo.updatedByDevice).toBe(remote.updatedByDevice);
  });

  it('round-trips full backup JSON and rejects invalid schema', () => {
    const wsId = asWorkspaceId('ws-1');
    const memo = createNewMemo({
      title: '백업 대상',
      contentMd: '- [x] 백업 확인',
      color: 'mint',
      originWorkspaceId: wsId,
      deviceId: asDeviceId('pc-1'),
    });
    const ws: Workspace = {
      id: wsId,
      name: '업무',
      icon: 'briefcase',
      order: 0,
      layout: applyBuiltInPreset('2col', [memo.id]),
      updatedAt: Date.now(),
    };

    const json = serializeBackup({
      memos: [memo],
      workspaces: [ws],
      savedLayouts: [],
      settings: { ...DEFAULT_APPEARANCE, theme: 'paper' },
    });

    const parsed = parseAndValidateBackup(json);
    expect(parsed.memos).toHaveLength(1);
    expect(parsed.memos[0]?.color).toBe('mint');
    expect(parsed.settings.theme).toBe('paper');

    expect(() => parseAndValidateBackup('{"invalid":true}')).toThrow();
  });

  it('persists memos and coalesces outbox operations in Dexie IndexedDB', async () => {
    const db = new MemoDeskDexieDb(`MemoDeskTest-${Date.now()}`);
    const memoRepo = new DexieMemoRepository(db);
    const outbox = new DexieOutboxAdapter(db);

    const memo = createNewMemo({
      title: '영속성 테스트',
      contentMd: '재시작 후 복구',
      originWorkspaceId: asWorkspaceId('ws-1'),
      deviceId: asDeviceId('pc-1'),
    });

    await memoRepo.upsert(memo);
    await outbox.enqueue({ entityType: 'memo', entityId: memo.id, op: 'upsert' });
    await outbox.enqueue({ entityType: 'memo', entityId: memo.id, op: 'upsert' });

    const all = await memoRepo.getAll();
    const pending = await outbox.listPending();
    expect(all).toHaveLength(1);
    expect(all[0]?.title).toBe('영속성 테스트');
    // Outbox coalesces duplicate updates for the same memoId into a single pending entry
    expect(pending).toHaveLength(1);

    // Compare-and-delete protects edits typed while an earlier upload is in flight
    const snapshotBeforeEdit = pending[0]!;
    await outbox.enqueue({ entityType: 'memo', entityId: memo.id, op: 'upsert' });
    const removedStale = await outbox.remove(snapshotBeforeEdit.id, snapshotBeforeEdit.createdAt);
    expect(removedStale).toBe(false);
    const stillPending = await outbox.listPending();
    expect(stillPending).toHaveLength(1);
    expect(stillPending[0]!.createdAt).toBeGreaterThan(snapshotBeforeEdit.createdAt);

    const removedCurrent = await outbox.remove(stillPending[0]!.id, stillPending[0]!.createdAt);
    expect(removedCurrent).toBe(true);
    expect(await outbox.listPending()).toHaveLength(0);

    await db.delete();
  });
});
