import { describe, expect, it } from 'vitest';
import { DEFAULT_APPEARANCE, type Memo, type Workspace } from '@/domain/models/types';
import {
  isUntouchedSeedWorkspace,
  mergeInitialSnapshots,
  parseFirebaseConfigInput,
  reconcileRemoteMemo,
} from '@/domain/services/syncMerge';
import {
  asDeviceId,
  asLayoutPresetId,
  asLeafId,
  asMemoId,
  asRevision,
  asWorkspaceId,
} from '@/domain/value-objects/ids';

function makeMemo(overrides: Partial<Memo> = {}): Memo {
  return {
    id: asMemoId('memo-1'),
    title: '제목',
    contentMd: '초기 내용',
    plainText: '초기 내용',
    color: 'default',
    tags: ['업무'],
    status: 'active',
    revision: asRevision(2),
    createdAt: 1000,
    updatedAt: 2000,
    deletedAt: null,
    originWorkspaceId: asWorkspaceId('ws-work'),
    updatedByDevice: asDeviceId('pc-a'),
    ...overrides,
  };
}

function makeWorkspace(overrides: Partial<Workspace> = {}): Workspace {
  return {
    id: asWorkspaceId('ws-work'),
    name: '업무',
    icon: 'briefcase',
    order: 0,
    layout: { type: 'leaf', id: asLeafId('leaf-1'), memoId: asMemoId('memo-1') },
    updatedAt: 2000,
    ...overrides,
  };
}

describe('parseFirebaseConfigInput', () => {
  it('parses a raw JavaScript snippet pasted directly from Firebase Console', () => {
    const snippet = `
      // Your web app's Firebase configuration
      const firebaseConfig = {
        apiKey: "AIzaSyTestKey12345",
        authDomain: "memodesk-test.firebaseapp.com",
        projectId: "memodesk-test",
        storageBucket: "memodesk-test.firebasestorage.app",
        messagingSenderId: "1234567890",
        appId: "1:1234567890:web:abcdef123456"
      };
    `;

    const parsed = parseFirebaseConfigInput(snippet);
    expect(parsed).toEqual({
      apiKey: 'AIzaSyTestKey12345',
      authDomain: 'memodesk-test.firebaseapp.com',
      projectId: 'memodesk-test',
      storageBucket: 'memodesk-test.firebasestorage.app',
      messagingSenderId: '1234567890',
      appId: '1:1234567890:web:abcdef123456',
    });
  });

  it('parses valid JSON format', () => {
    const json = JSON.stringify({
      apiKey: 'AIzaJsonKey',
      authDomain: 'json.firebaseapp.com',
      projectId: 'json-proj',
      appId: '1:99:web:xyz',
    });
    expect(parseFirebaseConfigInput(json).projectId).toBe('json-proj');
  });

  it('throws descriptive error when required fields are missing or placeholders', () => {
    expect(() =>
      parseFirebaseConfigInput('{ "apiKey": "YOUR_API_KEY", "projectId": "demo" }'),
    ).toThrow(/누락|올바르지/);
  });
});

describe('reconcileRemoteMemo', () => {
  it('applies remote memo when local has no pending edits and remote is newer', () => {
    const local = makeMemo({ revision: asRevision(2), contentMd: 'v2' });
    const remote = makeMemo({
      revision: asRevision(3),
      contentMd: 'v3 from phone',
      updatedByDevice: asDeviceId('android-1'),
      updatedAt: 3000,
    });

    const decision = reconcileRemoteMemo(local, remote, false, 2);
    expect(decision.action).toBe('apply-remote');
  });

  it('keeps local for fast-forward push when remote has not moved past lastSyncedRevision', () => {
    const local = makeMemo({ revision: asRevision(4), contentMd: 'local offline edit' });
    const remote = makeMemo({
      revision: asRevision(3),
      contentMd: 'base synced v3',
      updatedByDevice: asDeviceId('android-1'),
    });

    const decision = reconcileRemoteMemo(local, remote, true, 3);
    expect(decision.action).toBe('keep-local');
  });

  it('detects conflict without overwriting when remote also advanced on another device', () => {
    const local = makeMemo({
      revision: asRevision(4),
      contentMd: 'PC에서 수정한 버전',
      updatedByDevice: asDeviceId('pc-a'),
    });
    const remote = makeMemo({
      revision: asRevision(4),
      contentMd: '폰에서 동시 수정한 버전',
      updatedByDevice: asDeviceId('android-1'),
    });

    const decision = reconcileRemoteMemo(local, remote, true, 3, 5000);
    expect(decision.action).toBe('conflict');
    if (decision.action === 'conflict') {
      expect(decision.conflict.localMemo.contentMd).toBe('PC에서 수정한 버전');
      expect(decision.conflict.remoteMemo.contentMd).toBe('폰에서 동시 수정한 버전');
    }
  });

  it('returns noop when content and revision are identical', () => {
    const local = makeMemo();
    const remote = makeMemo();
    expect(reconcileRemoteMemo(local, remote, true, 2).action).toBe('noop');
  });
});

describe('mergeInitialSnapshots', () => {
  it('replaces untouched default seed workspace cleanly when signing into an existing cloud account', () => {
    const seedMemo = makeMemo({
      id: asMemoId('memo-seed-1'),
      revision: asRevision(1),
    });
    const seedWs = makeWorkspace({ id: asWorkspaceId('ws-work') });

    const cloudMemo = makeMemo({
      id: asMemoId('memo-user-cloud'),
      title: '클라우드 실제 메모',
      revision: asRevision(5),
    });
    const cloudWs = makeWorkspace({ id: asWorkspaceId('ws-work'), name: '내 업무' });

    expect(isUntouchedSeedWorkspace([seedMemo], [seedWs])).toBe(true);

    const plan = mergeInitialSnapshots(
      {
        memos: [seedMemo],
        workspaces: [seedWs],
        presets: [],
        settings: DEFAULT_APPEARANCE,
        pendingMemoIds: new Set(),
        lastSyncedRevisions: {},
      },
      {
        memos: [cloudMemo],
        workspaces: [cloudWs],
        presets: [],
        settings: { ...DEFAULT_APPEARANCE, theme: 'paper' },
      },
    );

    expect(plan.replaceLocalWithRemoteSeed).toBe(true);
    expect(plan.memosToApplyLocally).toHaveLength(1);
    expect(plan.memosToApplyLocally[0]?.id).toBe('memo-user-cloud');
    expect(plan.memosToPushRemotely).toHaveLength(0);
    expect(plan.settingsToApplyLocally?.theme).toBe('paper');
  });

  it('uploads entire local workspace when cloud account is brand new', () => {
    const localMemo = makeMemo({ id: asMemoId('memo-local-1') });
    const localWs = makeWorkspace();

    const plan = mergeInitialSnapshots(
      {
        memos: [localMemo],
        workspaces: [localWs],
        presets: [],
        settings: DEFAULT_APPEARANCE,
        pendingMemoIds: new Set(),
        lastSyncedRevisions: {},
      },
      {
        memos: [],
        workspaces: [],
        presets: [],
        settings: null,
      },
    );

    expect(plan.replaceLocalWithRemoteSeed).toBe(false);
    expect(plan.memosToPushRemotely).toHaveLength(1);
    expect(plan.workspacesToPushRemotely).toHaveLength(1);
    expect(plan.pushLocalSettings).toBe(true);
  });

  it('surfaces conflict instead of silently overwriting when both local and remote edited the same memo', () => {
    const localMemo = makeMemo({
      id: asMemoId('memo-shared'),
      contentMd: '로컬 PC 버전',
      revision: asRevision(3),
      updatedByDevice: asDeviceId('pc-a'),
    });
    const remoteMemo = makeMemo({
      id: asMemoId('memo-shared'),
      contentMd: '다른 PC 버전',
      revision: asRevision(3),
      updatedByDevice: asDeviceId('pc-b'),
    });
    const localOnlyMemo = makeMemo({
      id: asMemoId('memo-local-extra'),
      title: '오프라인 새 메모',
    });

    const plan = mergeInitialSnapshots(
      {
        memos: [localMemo, localOnlyMemo],
        workspaces: [makeWorkspace()],
        presets: [],
        settings: DEFAULT_APPEARANCE,
        pendingMemoIds: new Set(['memo-shared']),
        lastSyncedRevisions: { 'memo-shared': 2 },
      },
      {
        memos: [remoteMemo],
        workspaces: [makeWorkspace()],
        presets: [],
        settings: DEFAULT_APPEARANCE,
      },
    );

    expect(plan.conflicts).toHaveLength(1);
    expect(plan.conflicts[0]?.memoId).toBe('memo-shared');
    expect(plan.memosToPushRemotely.map((m) => m.id)).toContain('memo-local-extra');
  });

  it('propagates remote hard-deletes locally instead of resurrecting deleted memos', () => {
    const deletedRemotely = makeMemo({
      id: asMemoId('memo-deleted-on-phone'),
      revision: asRevision(4),
    });
    const stillAlive = makeMemo({
      id: asMemoId('memo-alive'),
      revision: asRevision(2),
    });

    const plan = mergeInitialSnapshots(
      {
        memos: [deletedRemotely, stillAlive],
        workspaces: [makeWorkspace()],
        presets: [],
        settings: DEFAULT_APPEARANCE,
        pendingMemoIds: new Set(),
        lastSyncedRevisions: {
          'memo-deleted-on-phone': 4,
          'memo-alive': 2,
        },
      },
      {
        memos: [stillAlive],
        workspaces: [makeWorkspace()],
        presets: [],
        settings: DEFAULT_APPEARANCE,
      },
    );

    expect(plan.memosToDeleteLocally).toEqual([asMemoId('memo-deleted-on-phone')]);
    expect(plan.memosToPushRemotely).toHaveLength(0);
    expect(plan.conflicts).toHaveLength(0);
  });

  it('preserves offline local edits when another device concurrently hard-deleted the same memo', () => {
    const editedOffline = makeMemo({
      id: asMemoId('memo-race'),
      contentMd: '오프라인에서 중요한 내용 추가',
      revision: asRevision(5),
    });

    const plan = mergeInitialSnapshots(
      {
        memos: [editedOffline],
        workspaces: [makeWorkspace()],
        presets: [],
        settings: DEFAULT_APPEARANCE,
        pendingMemoIds: new Set(['memo-race']),
        lastSyncedRevisions: { 'memo-race': 4 },
      },
      {
        memos: [],
        workspaces: [makeWorkspace()],
        presets: [],
        settings: DEFAULT_APPEARANCE,
      },
    );

    expect(plan.memosToDeleteLocally).toHaveLength(0);
    expect(plan.memosToPushRemotely.map((m) => m.id)).toEqual([asMemoId('memo-race')]);
  });

  it('does not raise false conflicts when only the remote device edited or trashed a synced memo', () => {
    const localMemo = makeMemo({
      id: asMemoId('memo-one-sided'),
      status: 'active',
      contentMd: '기존 내용',
      revision: asRevision(2),
      updatedByDevice: asDeviceId('pc-a'),
    });
    const remoteTrashed = makeMemo({
      id: asMemoId('memo-one-sided'),
      status: 'trashed',
      deletedAt: 9000,
      contentMd: '기존 내용',
      revision: asRevision(3),
      updatedByDevice: asDeviceId('android-phone'),
      updatedAt: 9000,
    });

    const plan = mergeInitialSnapshots(
      {
        memos: [localMemo],
        workspaces: [makeWorkspace()],
        presets: [],
        settings: DEFAULT_APPEARANCE,
        pendingMemoIds: new Set(),
        lastSyncedRevisions: { 'memo-one-sided': 2 },
      },
      {
        memos: [remoteTrashed],
        workspaces: [makeWorkspace()],
        presets: [],
        settings: DEFAULT_APPEARANCE,
      },
    );

    expect(plan.conflicts).toHaveLength(0);
    expect(plan.memosToApplyLocally).toHaveLength(1);
    expect(plan.memosToApplyLocally[0]?.status).toBe('trashed');
  });

  it('skips re-applying a remote memo when a local hard-delete is pending in outbox', () => {
    const remoteStillThere = makeMemo({ id: asMemoId('memo-just-deleted') });

    const plan = mergeInitialSnapshots(
      {
        memos: [],
        workspaces: [makeWorkspace()],
        presets: [],
        settings: DEFAULT_APPEARANCE,
        pendingMemoIds: new Set(),
        pendingDeleteMemoIds: new Set(['memo-just-deleted']),
        lastSyncedRevisions: {},
      },
      {
        memos: [remoteStillThere],
        workspaces: [makeWorkspace()],
        presets: [],
        settings: DEFAULT_APPEARANCE,
      },
    );

    expect(plan.memosToApplyLocally).toHaveLength(0);
  });

  it('propagates remote deletion of previously synced workspaces and layout presets without resurrecting them', () => {
    const wsKeep = makeWorkspace({ id: asWorkspaceId('ws-work'), name: '업무' });
    const wsDeletedRemotely = makeWorkspace({ id: asWorkspaceId('ws-temp'), name: '임시' });
    const presetDeletedRemotely = {
      id: asLayoutPresetId('preset-old'),
      name: '삭제된 배치',
      skeleton: { type: 'leaf' as const, id: asLeafId('lf-p'), memoId: null },
      createdAt: 1000,
    };

    const plan = mergeInitialSnapshots(
      {
        memos: [],
        workspaces: [wsKeep, wsDeletedRemotely],
        presets: [presetDeletedRemotely],
        settings: DEFAULT_APPEARANCE,
        pendingMemoIds: new Set(),
        lastSyncedRevisions: {},
        knownSyncedWorkspaceIds: new Set(['ws-work', 'ws-temp']),
        knownSyncedPresetIds: new Set(['preset-old']),
      },
      {
        memos: [],
        workspaces: [wsKeep],
        presets: [],
        settings: DEFAULT_APPEARANCE,
      },
    );

    expect(plan.workspacesToDeleteLocally).toEqual([asWorkspaceId('ws-temp')]);
    expect(plan.workspacesToPushRemotely).toHaveLength(0);
    expect(plan.presetsToDeleteLocally).toEqual([asLayoutPresetId('preset-old')]);
    expect(plan.presetsToPushRemotely).toHaveLength(0);
  });
});
