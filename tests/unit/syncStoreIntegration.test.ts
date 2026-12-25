import { createHash } from 'node:crypto';
import { exportLedgerKey, normalizeVaultIdentity, buildObsidianRelativePath } from '@/domain/services/obsidianExport';
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  configureMemoDeskPorts,
  useMemoDeskStore,
} from '@/application/store/useMemoDeskStore';
import type {
  AuthUser,
  ConflictRecord,
  FirebaseConfigInput,
  Memo,
  RemoteChangeEvent,
  SyncStatus,
} from '@/domain/models/types';
import type { AppUpdaterPort, AuthPort, BackupPort, PlatformWindowPort, SyncPort, VaultExportPort } from '@/domain/ports';
import {
  asDeviceId,
  asMemoId,
  asRevision,
  asWorkspaceId,
  type MemoId,
  type Revision,
} from '@/domain/value-objects/ids';
import { MemoDeskDexieDb } from '@/infrastructure/persistence/dexieDb';
import {
  DexieExportLedgerAdapter,
  DexieLayoutPresetRepository,
  DexieMemoRepository,
  DexieOutboxAdapter,
  DexieSettingsRepository,
  DexieSyncMetaAdapter,
  DexieWorkspaceRepository,
} from '@/infrastructure/persistence/dexieRepositories';

class FakeAuthAdapter implements AuthPort {
  private config: FirebaseConfigInput | null = null;
  private user: AuthUser | null = null;
  private listeners = new Set<(user: AuthUser | null) => void>();

  isConfigured(): boolean {
    return this.config !== null;
  }
  getConfig(): FirebaseConfigInput | null {
    return this.config;
  }
  async saveConfig(config: FirebaseConfigInput): Promise<void> {
    this.config = config;
  }
  async clearConfig(): Promise<void> {
    this.config = null;
    this.user = null;
    this.notify();
  }
  getCurrentUser(): AuthUser | null {
    return this.user;
  }
  onAuthStateChanged(listener: (user: AuthUser | null) => void): () => void {
    this.listeners.add(listener);
    listener(this.user);
    return () => this.listeners.delete(listener);
  }
  async signInWithGoogle(): Promise<AuthUser> {
    if (!this.config) throw new Error('Firebase 설정이 필요합니다.');
    this.user = {
      uid: 'uid-test-1',
      email: 'owner@example.com',
      displayName: '테스터',
      photoURL: null,
    };
    this.notify();
    return this.user;
  }
  async signOut(): Promise<void> {
    this.user = null;
    this.notify();
  }
  private notify(): void {
    for (const cb of this.listeners) cb(this.user);
  }
}

class FakeCloudSyncAdapter implements SyncPort {
  readonly mode = 'firebase' as const;
  status: SyncStatus = 'local';
  lastSyncedAt: number | null = null;
  lastError: string | null = null;
  startedForUser: string | null = null;
  failNextSync = false;
  syncCallCount = 0;
  acknowledgedRevisions = new Map<string, number>();

  private statusListeners = new Set<(status: SyncStatus, error: string | null) => void>();
  private remoteListeners = new Set<(event: RemoteChangeEvent) => void>();
  private conflictListeners = new Set<(conflict: ConflictRecord) => void>();

  getStatus(): SyncStatus {
    return this.status;
  }
  getLastSyncedAt(): number | null {
    return this.lastSyncedAt;
  }
  getLastError(): string | null {
    return this.lastError;
  }
  onStatusChange(listener: (status: SyncStatus, error: string | null) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }
  onRemoteChange(listener: (event: RemoteChangeEvent) => void): () => void {
    this.remoteListeners.add(listener);
    return () => this.remoteListeners.delete(listener);
  }
  onConflictDetected(listener: (conflict: ConflictRecord) => void): () => void {
    this.conflictListeners.add(listener);
    return () => this.conflictListeners.delete(listener);
  }
  async startRealtime(userId: string): Promise<void> {
    this.startedForUser = userId;
    await this.triggerSync();
  }
  stopRealtime(): void {
    this.startedForUser = null;
    this.emitStatus('local', null);
  }
  async triggerSync(): Promise<SyncStatus> {
    this.syncCallCount += 1;
    if (!this.startedForUser) {
      this.emitStatus('local', null);
      return 'local';
    }
    if (this.failNextSync) {
      this.failNextSync = false;
      this.emitStatus('retry', '네트워크 시간 초과');
      return 'retry';
    }
    this.lastSyncedAt = Date.now();
    this.emitStatus('synced', null);
    return 'synced';
  }
  async acknowledgeRemoteRevision(memoId: MemoId, revision: Revision): Promise<void> {
    this.acknowledgedRevisions.set(memoId, revision as number);
  }

  pushRemoteEvent(event: RemoteChangeEvent): void {
    for (const cb of this.remoteListeners) cb(event);
  }
  pushConflict(conflict: ConflictRecord): void {
    for (const cb of this.conflictListeners) cb(conflict);
  }
  private emitStatus(status: SyncStatus, error: string | null): void {
    this.status = status;
    this.lastError = error;
    for (const cb of this.statusListeners) cb(status, error);
  }
}

const noopPlatform: PlatformWindowPort = {
  isDesktopNative: false,
  isMobileNative: false,
  startDrag: async () => undefined,
  minimize: async () => undefined,
  toggleMaximize: async () => false,
  isMaximized: async () => false,
  toggleFullscreen: async () => false,
  onWindowStateChange: () => () => undefined,
  onHardwareBackButton: () => () => undefined,
  hideToTray: async () => undefined,
  setAlwaysOnTop: async () => undefined,
};

const noopBackup: BackupPort = {
  downloadJson: async () => undefined,
};

const noopUpdater: AppUpdaterPort = {
  currentVersion: '0.1.0',
  platform: 'web',
  checkForUpdate: async () => null,
  downloadAndInstall: async () => undefined,
};

describe('Phase 2 Auth & Cloud Sync Store Integration', () => {
  let db: MemoDeskDexieDb;
  let fakeAuth: FakeAuthAdapter;
  let fakeSync: FakeCloudSyncAdapter;
  let outbox: DexieOutboxAdapter;

  beforeEach(async () => {
    db = new MemoDeskDexieDb(`MemoDeskTest_${Date.now()}_${Math.random().toString(36).slice(2)}`);
    fakeAuth = new FakeAuthAdapter();
    fakeSync = new FakeCloudSyncAdapter();
    outbox = new DexieOutboxAdapter(db);

    configureMemoDeskPorts({
      memoRepo: new DexieMemoRepository(db),
      workspaceRepo: new DexieWorkspaceRepository(db),
      presetRepo: new DexieLayoutPresetRepository(db),
      settingsRepo: new DexieSettingsRepository(db),
      outbox,
      syncMeta: new DexieSyncMetaAdapter(db),
      auth: fakeAuth,
      sync: fakeSync,
      platform: noopPlatform,
      backup: noopBackup,
      updater: noopUpdater,
    });

    await useMemoDeskStore.getState().bootstrap();
  });

  it('moves a shared original and commits both workspaces with its outbox', async () => {
    const s=useMemoDeskStore.getState(), id=asMemoId('memo-seed-1');
    await s.transferMemo(id,asWorkspaceId('ws-idea'),true);
    expect((await db.workspaces.get('ws-work'))!.layout).not.toBeNull();
    expect(useMemoDeskStore.getState().memos[id]!.id).toBe(id);
    await useMemoDeskStore.getState().transferMemo(id,asWorkspaceId('ws-idea'),false,asWorkspaceId('ws-work'));
    const current=useMemoDeskStore.getState();
    const work=current.workspaces.find(w=>w.id==='ws-work')!;
    expect(JSON.stringify(work.layout)).not.toContain(id);
    expect(current.activeWorkspaceId).toBe('ws-idea');
    expect(current.memos[id]!.originWorkspaceId).toBe('ws-idea');
    expect((await outbox.listPending()).some(op=>op.entityId==='ws-work')).toBe(true);
    expect((await outbox.listPending()).some(op=>op.entityId==='ws-idea')).toBe(true);
  });

  it('preserves notes when deleting spaces, including shared notes and last-space protection', async () => {
    const s=useMemoDeskStore.getState(), id=asMemoId('memo-seed-1');
    await s.transferMemo(id,asWorkspaceId('ws-idea'),true);
    await s.deleteWorkspace(asWorkspaceId('ws-work'));
    expect(await db.workspaces.get('ws-work')).toBeUndefined();
    expect((await db.memos.get(id))!.status).toBe('active');
    expect((await db.memos.get('memo-seed-2'))!.status).toBe('archived');
    await useMemoDeskStore.getState().deleteWorkspace(asWorkspaceId('ws-personal'));
    await useMemoDeskStore.getState().deleteWorkspace(asWorkspaceId('ws-idea'));
    expect(useMemoDeskStore.getState().workspaces).toHaveLength(1);
  });

  it('infers the actual source from the global library and requires a choice for ambiguous moves', async () => {
    const id = asMemoId('memo-seed-1');
    const work = asWorkspaceId('ws-work'), idea = asWorkspaceId('ws-idea'), personal = asWorkspaceId('ws-personal');
    const s = useMemoDeskStore.getState();
    s.setActiveWorkspace(idea);
    await s.transferMemo(id, idea);
    expect(JSON.stringify((await db.workspaces.get(work))!.layout)).not.toContain(id);
    expect(JSON.stringify((await db.workspaces.get(idea))!.layout)).toContain(id);

    await s.transferMemo(id, personal, true);
    s.setActiveWorkspace(work);
    await expect(s.transferMemo(id, work)).rejects.toThrow('출발 공간');
    await s.transferMemo(id, work, false, idea);
    expect(JSON.stringify((await db.workspaces.get(idea))!.layout)).not.toContain(id);
    expect(JSON.stringify((await db.workspaces.get(personal))!.layout)).toContain(id);
    expect(JSON.stringify((await db.workspaces.get(work))!.layout)).toContain(id);
  });

  it('closes only the current shared display, protects shared blank notes, and trashes the original everywhere', async () => {
    const s = useMemoDeskStore.getState(), idea = asWorkspaceId('ws-idea');
    const blank = await s.createMemo();
    await s.transferMemo(blank, idea, true);
    await s.closeMemoFromActiveWorkspace(blank);
    expect(await db.memos.get(blank)).toBeDefined();
    expect(JSON.stringify((await db.workspaces.get(idea))!.layout)).toContain(blank);

    const id = asMemoId('memo-seed-1');
    await s.transferMemo(id, idea, true);
    await s.closeMemoFromActiveWorkspace(id);
    expect((await db.memos.get(id))!.status).toBe('active');
    expect(JSON.stringify((await db.workspaces.get(idea))!.layout)).toContain(id);
    await s.trashMemo(id);
    expect((await db.memos.get(id))!.status).toBe('trashed');
    expect((await db.workspaces.toArray()).every(ws => !JSON.stringify(ws.layout).includes(id) && !ws.canvasItems?.some(item => item.memoId === id))).toBe(true);
  });

  it('opens, edits, moves, and closes archived memos without unarchiving, and supports direct archive with Undo + explicit unarchive', async () => {
    const s = useMemoDeskStore.getState();
    const archivedId = asMemoId('memo-seed-7');
    const activeId = asMemoId('memo-seed-1');
    const work = asWorkspaceId('ws-work');
    const idea = asWorkspaceId('ws-idea');

    // 1. Opening an archived memo keeps status === 'archived'
    await s.openMemoInBoard(archivedId);
    expect(useMemoDeskStore.getState().memos[archivedId]!.status).toBe('archived');
    expect((await db.memos.get(archivedId))!.status).toBe('archived');
    expect(JSON.stringify((await db.workspaces.get(work))!.layout)).toContain(archivedId);

    // 2. Editing an open archived memo keeps status === 'archived'
    await useMemoDeskStore.getState().updateMemo(archivedId, { contentMd: '수정된 보관 참고 메모' });
    await useMemoDeskStore.getState().flushMemoSave(archivedId);
    expect(useMemoDeskStore.getState().memos[archivedId]!.status).toBe('archived');
    expect((await db.memos.get(archivedId))!.contentMd).toBe('수정된 보관 참고 메모');

    // 3. Moving an archived memo to another workspace keeps status === 'archived'
    await useMemoDeskStore.getState().transferMemo(archivedId, idea, false, work);
    expect(useMemoDeskStore.getState().memos[archivedId]!.status).toBe('archived');
    expect(JSON.stringify((await db.workspaces.get(idea))!.layout)).toContain(archivedId);

    // 4. Closing an open archived memo removes it from workspace and keeps it archived
    await useMemoDeskStore.getState().closeMemoFromActiveWorkspace(archivedId);
    expect((await db.memos.get(archivedId))!.status).toBe('archived');
    expect(JSON.stringify((await db.workspaces.get(idea))!.layout)).not.toContain(archivedId);
    expect(useMemoDeskStore.getState().toast?.message).toContain('보관됨 탭에 유지됩니다');

    // 5. Explicit unarchiveMemo switches archived -> active while preserving open display
    useMemoDeskStore.getState().setActiveWorkspace(work);
    await useMemoDeskStore.getState().openMemoInBoard(archivedId);
    await useMemoDeskStore.getState().unarchiveMemo(archivedId);
    expect(useMemoDeskStore.getState().memos[archivedId]!.status).toBe('active');
    expect((await db.memos.get(archivedId))!.status).toBe('active');
    expect(JSON.stringify((await db.workspaces.get(work))!.layout)).toContain(archivedId);

    // 6. Direct archiveMemo closes from board + offers Undo; undoLastArchive restores active status and layout
    const layoutBeforeArchive = JSON.stringify((await db.workspaces.get(work))!.layout);
    const revBeforeArchive = useMemoDeskStore.getState().memos[activeId]!.revision as number;
    await useMemoDeskStore.getState().archiveMemo(activeId);
    expect((await db.memos.get(activeId))!.status).toBe('archived');
    expect(JSON.stringify((await db.workspaces.get(work))!.layout)).not.toContain(activeId);
    expect(useMemoDeskStore.getState().toast?.canUndoArchive).toBe(true);

    await useMemoDeskStore.getState().undoLastArchive();
    expect((await db.memos.get(activeId))!.status).toBe('active');
    expect((await db.memos.get(activeId))!.revision as number).toBeGreaterThan(revBeforeArchive + 1);
    expect(JSON.stringify((await db.workspaces.get(work))!.layout)).toBe(layoutBeforeArchive);

    // 7. Archiving a pristine blank memo auto-purges it cleanly instead of archiving an empty shell
    const blank = await useMemoDeskStore.getState().createMemo();
    await useMemoDeskStore.getState().archiveMemo(blank);
    expect(await db.memos.get(blank)).toBeUndefined();
  });

  it('does not publish half a move if the local transaction fails', async () => {
    const before=await db.workspaces.toArray();const pending=await outbox.listPending();
    const fail=()=>{throw new Error('simulated disk failure');};
    db.workspaces.hook('updating',fail);
    await expect(useMemoDeskStore.getState().transferMemo(asMemoId('memo-seed-1'),asWorkspaceId('ws-idea'))).rejects.toThrow('simulated disk failure');
    db.workspaces.hook('updating').unsubscribe(fail);
    expect(await db.workspaces.toArray()).toEqual(before);
    expect(await outbox.listPending()).toEqual(pending);
    expect(useMemoDeskStore.getState().activeWorkspaceId).toBe('ws-work');
  });

  it('retains an arrangement snapshot across reload and restores only geometry', async () => {
    const s=useMemoDeskStore.getState();await s.setWorkspaceViewMode('canvas',1200);
    const id=asMemoId('memo-seed-1');s.moveCanvasMemo(id,176,96);s.resizeCanvasMemo(id,410,310);await s.commitActiveWorkspaceLayout();
    const before=useMemoDeskStore.getState().workspaces.find(w=>w.id==='ws-work')!.canvasItems;
    await s.repackCanvas(900);
    useMemoDeskStore.setState({workspaces:await db.workspaces.toArray()});
    await s.updateMemo(id,{title:'내용은 되돌리지 않음'});
    await s.undoCanvasArrange();
    expect(useMemoDeskStore.getState().workspaces.find(w=>w.id==='ws-work')!.canvasItems).toEqual(before);
    expect(useMemoDeskStore.getState().memos[id]!.title).toBe('내용은 되돌리지 않음');
  });

  it('preserves the layout, snapshot and outbox when an explicit arrangement cannot be saved', async () => {
    const s = useMemoDeskStore.getState();await s.setWorkspaceViewMode('canvas', 1200);
    const before = await db.workspaces.get('ws-work'), pending = await outbox.listPending();
    const fail = () => { throw new Error('disk full'); };
    db.workspaces.hook('updating', fail);
    await s.autoArrangeCanvas(900);
    db.workspaces.hook('updating').unsubscribe(fail);
    expect(await db.workspaces.get('ws-work')).toEqual(before);
    expect(useMemoDeskStore.getState().workspaces.find(ws => ws.id === 'ws-work')).toEqual(before);
    expect(await outbox.listPending()).toEqual(pending);
    expect(useMemoDeskStore.getState().toast?.message).toContain('기존 배치를 유지');
  });

  it('waits for queued memo persistence before switching boards', async () => {
    const id = asMemoId('memo-seed-1');
    const original = DexieWorkspaceRepository.prototype.commitChanges;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const pending = vi.spyOn(DexieWorkspaceRepository.prototype, 'commitChanges').mockImplementation(async function (this: DexieWorkspaceRepository, change) {
      if (change.memos?.length) await gate;
      await original.call(this, change);
    });
    try {
      const writing = useMemoDeskStore.getState().updateMemo(id, { contentMd: 'latest complete text' });
      const switching = useMemoDeskStore.getState().setWorkspaceViewMode('canvas', 1200);
      expect(useMemoDeskStore.getState().workspaces.find(ws => ws.id === 'ws-work')!.viewMode ?? 'split').toBe('split');
      release();
      await Promise.all([writing, switching]);
      expect((await db.memos.get(id))!.contentMd).toBe('latest complete text');
      expect((await db.workspaces.get('ws-work'))!.viewMode).toBe('canvas');
      expect(useMemoDeskStore.getState().workspaces.find(ws => ws.id === 'ws-work')!.viewMode).toBe('canvas');
    } finally {
      release();
      pending.mockRestore();
    }
  });

  it('preserves edits and the current mode when memo saving fails while switching boards', async () => {
    const id = asMemoId('memo-seed-1');
    const before = await db.workspaces.get('ws-work');
    const fail = () => { throw new Error('disk full'); };
    db.memos.hook('updating', fail);
    try {
      await useMemoDeskStore.getState().updateMemo(id, { contentMd: 'unsaved text stays visible' });
      await useMemoDeskStore.getState().setWorkspaceViewMode('canvas', 1200);
      expect(await db.workspaces.get('ws-work')).toEqual(before);
      expect(useMemoDeskStore.getState().workspaces.find(ws => ws.id === 'ws-work')).toEqual(before);
      expect(useMemoDeskStore.getState().memos[id]!.contentMd).toBe('unsaved text stays visible');
      expect(useMemoDeskStore.getState().toast?.message).toContain('보드를 전환하지 못했습니다');
    } finally {
      db.memos.hook('updating').unsubscribe(fail);
    }
  });

  it('preserves the persisted mode and outbox when workspace saving fails while switching boards', async () => {
    const before = await db.workspaces.get('ws-work');
    const operations = await outbox.listPending();
    const fail = () => { throw new Error('workspace storage unavailable'); };
    db.workspaces.hook('updating', fail);
    try {
      await useMemoDeskStore.getState().setWorkspaceViewMode('canvas', 1200);
      expect(await db.workspaces.get('ws-work')).toEqual(before);
      expect(useMemoDeskStore.getState().workspaces.find(ws => ws.id === 'ws-work')).toEqual(before);
      expect(await outbox.listPending()).toEqual(operations);
      expect(useMemoDeskStore.getState().toast?.message).toContain('보드를 전환하지 못했습니다');
    } finally {
      db.workspaces.hook('updating').unsubscribe(fail);
    }
  });

  it('surfaces failed local saves to Done and clears the error after a successful retry', async () => {
    const id=asMemoId('memo-seed-1');const fail=()=>{throw new Error('disk full');};
    db.memos.hook('updating',fail);
    await useMemoDeskStore.getState().updateMemo(id,{title:'실패해도 편집 내용 유지'});
    await expect(useMemoDeskStore.getState().flushMemoSave(id)).rejects.toThrow('disk full');
    expect(useMemoDeskStore.getState().memos[id]!.title).toBe('실패해도 편집 내용 유지');
    db.memos.hook('updating').unsubscribe(fail);
    await useMemoDeskStore.getState().updateMemo(id,{title:'다시 저장'});
    await expect(useMemoDeskStore.getState().flushMemoSave(id)).resolves.toBeUndefined();
    expect((await db.memos.get(id))!.title).toBe('다시 저장');
  });

  it('isolates failed memo writes from unrelated workspace deletion, preserves split canvasItems, and avoids mutating settings on failed save', async () => {
    // 1. Failed save on ws-work memo must NOT block deleting unrelated ws-personal
    const workMemoId = asMemoId('memo-seed-1');
    const failMemo = () => { throw new Error('quota exceeded'); };
    db.memos.hook('updating', failMemo);
    await useMemoDeskStore.getState().updateMemo(workMemoId, { title: '실패 메모' });
    db.memos.hook('updating').unsubscribe(failMemo);
    await expect(useMemoDeskStore.getState().deleteWorkspace(asWorkspaceId('ws-personal'))).resolves.toBeUndefined();
    expect(useMemoDeskStore.getState().workspaces.some(w => w.id === 'ws-personal')).toBe(false);
    // Clear error on workMemoId via successful retry
    await useMemoDeskStore.getState().updateMemo(workMemoId, { title: '복구 메모' });

    // 2. Moving a memo out of a split-only workspace keeps canvasItems undefined (not [])
    const splitSourceBefore = useMemoDeskStore.getState().workspaces.find(w => w.id === 'ws-work')!;
    expect(splitSourceBefore.canvasItems).toBeUndefined();
    await useMemoDeskStore.getState().transferMemo(workMemoId, asWorkspaceId('ws-idea'));
    const splitSourceAfter = useMemoDeskStore.getState().workspaces.find(w => w.id === 'ws-work')!;
    expect(splitSourceAfter.canvasItems).toBeUndefined();

    // 3. Failed updateSettings must NOT mutate in-memory settings
    const rulesBefore = useMemoDeskStore.getState().settings.tagRules;
    const failSettings = () => { throw new Error('settings write failed'); };
    db.settings.hook('updating', failSettings);
    await expect(useMemoDeskStore.getState().updateSettings({ tagRules: [{ tag: '실패', keywords: ['x'] }] })).rejects.toThrow('settings write failed');
    db.settings.hook('updating').unsubscribe(failSettings);
    expect(useMemoDeskStore.getState().settings.tagRules).toEqual(rulesBefore);

    // 4. repackCanvas initializes viewMode=canvas and previousCanvasItems even from split mode
    useMemoDeskStore.getState().setActiveWorkspace(asWorkspaceId('ws-idea'));
    await useMemoDeskStore.getState().repackCanvas(1000);
    const repacked = useMemoDeskStore.getState().workspaces.find(w => w.id === 'ws-idea')!;
    expect(repacked.viewMode).toBe('canvas');
    expect(repacked.previousCanvasItems?.length).toBeGreaterThan(0);
  });

  it('saves Firebase config, signs into Google, starts realtime sync, and applies remote memos', async () => {
    const store = useMemoDeskStore.getState();
    const ok = await store.saveFirebaseConfig(`
      const firebaseConfig = {
        apiKey: "AIzaIntegrationTest",
        authDomain: "test.firebaseapp.com",
        projectId: "test-proj",
        appId: "1:1:web:1"
      };
    `);
    expect(ok).toBe(true);
    expect(useMemoDeskStore.getState().firebaseConfigured).toBe(true);
    expect(useMemoDeskStore.getState().firebaseProjectId).toBe('test-proj');

    await useMemoDeskStore.getState().signInWithGoogle();
    // Wait a microtask for onAuthStateChanged -> startRealtime
    await new Promise((r) => setTimeout(r, 10));

    expect(useMemoDeskStore.getState().authUser?.email).toBe('owner@example.com');
    expect(fakeSync.startedForUser).toBe('uid-test-1');
    expect(useMemoDeskStore.getState().syncStatus).toBe('synced');

    // Simulate incoming remote memo from Android device
    const remoteMemo: Memo = {
      id: asMemoId('memo-from-android'),
      title: '폰에서 작성한 메모',
      contentMd: '- [ ] 장보기',
      plainText: '장보기',
      color: 'mint',
      tags: ['모바일'],
      status: 'active',
      revision: asRevision(1),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      deletedAt: null,
      originWorkspaceId: asWorkspaceId('ws-work'),
      updatedByDevice: asDeviceId('android-phone'),
    };
    fakeSync.pushRemoteEvent({ entityType: 'memo', op: 'upsert', memo: remoteMemo });
    expect(useMemoDeskStore.getState().memos['memo-from-android']?.title).toBe('폰에서 작성한 메모');
  });

  it('queues remote conflicts, preserves both versions on resolution, and acknowledges remote revision', async () => {
    await useMemoDeskStore.getState().saveFirebaseConfig(
      JSON.stringify({
        apiKey: 'AIzaTest',
        authDomain: 'a.firebaseapp.com',
        projectId: 'proj-a',
        appId: '1:2:web:3',
      }),
    );
    await useMemoDeskStore.getState().signInWithGoogle();

    const baseMemo = Object.values(useMemoDeskStore.getState().memos)[0]!;
    const remoteMemo: Memo = {
      ...baseMemo,
      contentMd: '원격 기기에서 수정됨',
      revision: asRevision(5),
      updatedByDevice: asDeviceId('android-phone'),
    };

    fakeSync.pushConflict({
      id: 'conflict-test-1',
      memoId: baseMemo.id,
      localMemo: baseMemo,
      remoteMemo,
      detectedAt: Date.now(),
    });

    expect(useMemoDeskStore.getState().activeConflict?.memoId).toBe(baseMemo.id);

    await useMemoDeskStore.getState().resolveActiveConflict('both');

    expect(useMemoDeskStore.getState().activeConflict).toBeNull();
    expect(fakeSync.acknowledgedRevisions.get(baseMemo.id)).toBe(5);
    const copies = Object.values(useMemoDeskStore.getState().memos).filter((m) =>
      m.title.includes('(충돌 사본)'),
    );
    expect(copies).toHaveLength(1);
    const pendingOps = await outbox.listPending();
    expect(pendingOps.some((o) => o.entityId === baseMemo.id)).toBe(true);
  });

  it('transitions to retry on sync error and recovers cleanly when retried', async () => {
    await useMemoDeskStore.getState().saveFirebaseConfig(
      JSON.stringify({
        apiKey: 'AIzaTest',
        authDomain: 'a.firebaseapp.com',
        projectId: 'proj-a',
        appId: '1:2:web:3',
      }),
    );
    await useMemoDeskStore.getState().signInWithGoogle();
    await new Promise((r) => setTimeout(r, 10));

    fakeSync.failNextSync = true;
    await useMemoDeskStore.getState().triggerSync();
    expect(useMemoDeskStore.getState().syncStatus).toBe('retry');
    expect(useMemoDeskStore.getState().syncError).toContain('시간 초과');

    await useMemoDeskStore.getState().triggerSync();
    expect(useMemoDeskStore.getState().syncStatus).toBe('synced');
    expect(useMemoDeskStore.getState().syncError).toBeNull();
  });

  it('respects manual-only SyncPolicy and purges untouched blank checklists while protecting erased ones', async () => {
    const store = useMemoDeskStore.getState();
    store.applySyncPolicyPreset('manual');
    expect(useMemoDeskStore.getState().syncPolicy.onBlur).toBe(false);
    expect(useMemoDeskStore.getState().syncPolicy.onLifecycle).toBe(false);
    expect(useMemoDeskStore.getState().syncPolicy.intervalSec).toBe(0);
    expect(useMemoDeskStore.getState().syncPolicy.realtimePull).toBe(false);

    // 1. Pristine blank checklist template -> trashMemo purges immediately without cluttering Trash
    const blankChecklistId = await useMemoDeskStore.getState().createMemo({ template: 'checklist' });
    expect(useMemoDeskStore.getState().memos[blankChecklistId]?.contentMd).toBe('- [ ] ');
    await useMemoDeskStore.getState().trashMemo(blankChecklistId);
    expect(useMemoDeskStore.getState().memos[blankChecklistId]).toBeUndefined();

    // 2. Checklist that held content and was then emptied -> protected via Trash
    const writtenChecklistId = await useMemoDeskStore.getState().createMemo({ template: 'checklist' });
    await useMemoDeskStore.getState().updateMemo(writtenChecklistId, { contentMd: '- [ ] 우유' });
    await useMemoDeskStore.getState().updateMemo(writtenChecklistId, { contentMd: '- [ ] ' });
    await useMemoDeskStore.getState().trashMemo(writtenChecklistId);
    expect(useMemoDeskStore.getState().memos[writtenChecklistId]?.status).toBe('trashed');
  });

  it('pushes conflict resolutions immediately even in manual mode and adopts remote cleanly without re-pushing', async () => {
    await useMemoDeskStore.getState().saveFirebaseConfig(
      JSON.stringify({
        apiKey: 'AIzaTest',
        authDomain: 'a.firebaseapp.com',
        projectId: 'proj-a',
        appId: '1:2:web:3',
      }),
    );
    await useMemoDeskStore.getState().signInWithGoogle();
    await new Promise((r) => setTimeout(r, 10));
    useMemoDeskStore.getState().applySyncPolicyPreset('manual');

    const baseMemo = Object.values(useMemoDeskStore.getState().memos)[0]!;
    const remoteMemo: Memo = {
      ...baseMemo,
      contentMd: '휴대폰 최신본',
      revision: asRevision(7),
      updatedByDevice: asDeviceId('android-phone'),
    };

    // 1. Choosing 'remote' adopts remote as-is, removes stale pending op, and does not push back
    await outbox.enqueue({ entityType: 'memo', entityId: baseMemo.id, op: 'upsert' });
    const countBeforeRemote = fakeSync.syncCallCount;
    fakeSync.pushConflict({
      id: 'conflict-remote-1',
      memoId: baseMemo.id,
      localMemo: baseMemo,
      remoteMemo,
      detectedAt: Date.now(),
    });
    await useMemoDeskStore.getState().resolveActiveConflict('remote');
    expect(useMemoDeskStore.getState().memos[baseMemo.id]?.contentMd).toBe('휴대폰 최신본');
    expect(useMemoDeskStore.getState().memos[baseMemo.id]?.revision).toBe(7);
    expect(fakeSync.syncCallCount).toBe(countBeforeRemote);
    expect((await outbox.listPending()).some((o) => o.entityId === baseMemo.id)).toBe(false);

    // 2. Choosing 'local' immediately triggers cloud push even in manual mode
    const countBeforeLocal = fakeSync.syncCallCount;
    fakeSync.pushConflict({
      id: 'conflict-local-2',
      memoId: baseMemo.id,
      localMemo: { ...baseMemo, contentMd: 'PC 유지본', revision: asRevision(8) },
      remoteMemo: { ...remoteMemo, revision: asRevision(8) },
      detectedAt: Date.now(),
    });
    await useMemoDeskStore.getState().resolveActiveConflict('local');
    expect(fakeSync.syncCallCount).toBeGreaterThan(countBeforeLocal);
    expect(useMemoDeskStore.getState().memos[baseMemo.id]?.revision).toBe(9);
  });

  it('prunes all empty split slots and supports Trash blank purge, bulk restore, and empty all', async () => {
    const store = useMemoDeskStore.getState();
    await store.applyPreset('2x2');
    const wsBefore = useMemoDeskStore
      .getState()
      .workspaces.find((w) => w.id === useMemoDeskStore.getState().activeWorkspaceId)!;
    expect(wsBefore.layout.type).toBe('split');

    // Trash 2 memos so empty slots appear, plus create a cleared-back blank trashed memo
    const blankId = await useMemoDeskStore.getState().createMemo({ template: 'checklist' });
    await useMemoDeskStore.getState().updateMemo(blankId, { contentMd: '- [ ] 임시' });
    await useMemoDeskStore.getState().updateMemo(blankId, { contentMd: '- [ ] ' });
    await useMemoDeskStore.getState().trashMemo(blankId);

    const contentId = await useMemoDeskStore.getState().createMemo();
    await useMemoDeskStore.getState().updateMemo(contentId, {
      title: '중요 메모',
      contentMd: '복원할 내용',
    });
    await useMemoDeskStore.getState().trashMemo(contentId);

    await useMemoDeskStore.getState().pruneEmptySlotsInActiveWorkspace();
    const trashedBeforePurge = Object.values(useMemoDeskStore.getState().memos).filter(
      (m) => m.status === 'trashed',
    );
    expect(trashedBeforePurge.map((m) => m.id)).toContain(blankId);
    expect(trashedBeforePurge.map((m) => m.id)).toContain(contentId);

    // 1. Purge only blank trashed memos -> blankId gone, contentId preserved
    const purged = await useMemoDeskStore.getState().purgeEmptyTrashedMemos();
    expect(purged).toBe(1);
    expect(useMemoDeskStore.getState().memos[blankId]).toBeUndefined();
    expect(useMemoDeskStore.getState().memos[contentId]?.status).toBe('trashed');

    // 2. Bulk restore contentId -> active again
    await useMemoDeskStore.getState().bulkRestoreMemos([contentId]);
    expect(useMemoDeskStore.getState().memos[contentId]?.status).toBe('active');

    // 3. Re-trash and empty all Trash
    await useMemoDeskStore.getState().trashMemo(contentId);
    await useMemoDeskStore.getState().emptyAllTrash();
    expect(useMemoDeskStore.getState().memos[contentId]).toBeUndefined();
    const pendingDeletes = (await outbox.listPending()).filter(
      (o) => o.entityType === 'memo' && o.op === 'delete',
    );
    expect(pendingDeletes.map((o) => o.entityId)).toContain(blankId);
    expect(pendingDeletes.map((o) => o.entityId)).toContain(contentId);
  });

  it('keeps PC low-memory mode strictly device-local without touching AppearanceSettings or cloud Outbox', async () => {
    let savedFlag = false;
    let relaunchCalls = 0;
    const settingsRepo = new DexieSettingsRepository(db);
    const desktopPlatform: PlatformWindowPort = {
      ...noopPlatform,
      isDesktopNative: true,
      getPcRuntimePrefs: async () => ({
        lowMemoryMode: savedFlag,
        activeLowMemoryMode: false,
      }),
      setLowMemoryMode: async (enabled: boolean) => {
        savedFlag = enabled;
        return {
          lowMemoryMode: savedFlag,
          activeLowMemoryMode: false,
        };
      },
      relaunchApp: async () => {
        relaunchCalls += 1;
      },
    };

    configureMemoDeskPorts({
      memoRepo: new DexieMemoRepository(db),
      workspaceRepo: new DexieWorkspaceRepository(db),
      presetRepo: new DexieLayoutPresetRepository(db),
      settingsRepo,
      outbox,
      syncMeta: new DexieSyncMetaAdapter(db),
      auth: fakeAuth,
      sync: fakeSync,
      platform: desktopPlatform,
      backup: noopBackup,
      updater: noopUpdater,
    });

    await useMemoDeskStore.getState().bootstrap();
    await outbox.clear();

    const settingsBefore = { ...useMemoDeskStore.getState().settings };
    expect(useMemoDeskStore.getState().isDesktopNative).toBe(true);
    expect(useMemoDeskStore.getState().lowMemoryMode).toBe(false);
    expect(useMemoDeskStore.getState().activeLowMemoryMode).toBe(false);

    await useMemoDeskStore.getState().setLowMemoryMode(true);

    expect(savedFlag).toBe(true);
    expect(useMemoDeskStore.getState().lowMemoryMode).toBe(true);
    expect(useMemoDeskStore.getState().activeLowMemoryMode).toBe(false);
    // Must NEVER leak into cloud-synced AppearanceSettings or Outbox
    expect(useMemoDeskStore.getState().settings).toEqual(settingsBefore);
    expect('lowMemoryMode' in (useMemoDeskStore.getState().settings as unknown as Record<string, unknown>)).toBe(false);
    const storedSettings = await settingsRepo.get();
    expect(storedSettings).toEqual(settingsBefore);
    expect(await outbox.listPending()).toHaveLength(0);

    await useMemoDeskStore.getState().relaunchDesktopApp();
    expect(relaunchCalls).toBe(1);
  });

  it('keeps Windows WebView2 low-memory mode unavailable on macOS without writing runtime preferences', async () => {
    const setLowMemoryMode = vi.fn();
    configureMemoDeskPorts({
      memoRepo: new DexieMemoRepository(db),
      workspaceRepo: new DexieWorkspaceRepository(db),
      presetRepo: new DexieLayoutPresetRepository(db),
      settingsRepo: new DexieSettingsRepository(db),
      outbox,
      syncMeta: new DexieSyncMetaAdapter(db),
      auth: fakeAuth, sync: fakeSync,
      platform: { ...noopPlatform, isDesktopNative: true, desktopOS: 'macos', setLowMemoryMode },
      backup: noopBackup, updater: noopUpdater,
    });
    await useMemoDeskStore.getState().bootstrap();
    await outbox.clear();
    expect(useMemoDeskStore.getState().desktopOS).toBe('macos');
    expect(useMemoDeskStore.getState().lowMemorySupported).toBe(false);
    await useMemoDeskStore.getState().setLowMemoryMode(true);
    expect(setLowMemoryMode).not.toHaveBeenCalled();
    expect(await outbox.listPending()).toHaveLength(0);
  });

  it('keeps Obsidian vault config device-local, protects externally edited files, and supports copy/force export + pin sync', async () => {
    const db = new MemoDeskDexieDb(`test-obsidian-${Date.now()}-${Math.random()}`);
    const outbox = new DexieOutboxAdapter(db);
    const settingsRepo = new DexieSettingsRepository(db);
    const exportLedger = new DexieExportLedgerAdapter(db);
    const vaultFiles = new Map<string, { content: string; hash: string }>();
    const dailyLinks: string[] = [];

    const hashOf = (text: string) => `h-${text.length}-${text.slice(-12)}`;
    const mockVault: VaultExportPort = {
      supportsDirectVault: true,
      pickVaultFolder: async () => 'D:/MockVault',
      writeVaultNote: async ({ relativePath, content, expectedHash, forceOverwrite }) => {
        const existing = vaultFiles.get(relativePath);
        const newHash = hashOf(content);
        if (existing) {
          if (existing.hash === newHash) {
            return { status: 'unchanged', relativePath, contentHash: newHash };
          }
          if (!forceOverwrite && expectedHash !== existing.hash) {
            return { status: 'modified_in_obsidian', relativePath, contentHash: existing.hash };
          }
          vaultFiles.set(relativePath, { content, hash: newHash });
          return { status: 'updated', relativePath, contentHash: newHash };
        }
        vaultFiles.set(relativePath, { content, hash: newHash });
        return { status: 'created', relativePath, contentHash: newHash };
      },
      appendDailySeedLink: async ({ wikilinkTarget }) => {
        if (dailyLinks.includes(wikilinkTarget)) return 'already_linked';
        dailyLinks.push(wikilinkTarget);
        return 'linked';
      },
      openInObsidian: async () => {},
      exportSingleMarkdown: async () => 'downloaded',
      exportZipArchive: async () => {},
    };

    const fakeAuth: AuthPort = {
      isConfigured: () => false,
      getConfig: () => null,
      saveConfig: async () => {},
      clearConfig: async () => {},
      getCurrentUser: () => null,
      onAuthStateChanged: () => () => {},
      signInWithGoogle: async () => { throw new Error('unused'); },
      signOut: async () => {},
    };
    const fakeSync: SyncPort = {
      mode: 'local-only',
      getStatus: () => 'local',
      getLastSyncedAt: () => null,
      getLastError: () => null,
      onStatusChange: () => () => {},
      onRemoteChange: () => () => {},
      onConflictDetected: () => () => {},
      startRealtime: async () => {},
      stopRealtime: () => {},
      triggerSync: async () => 'local',
      acknowledgeRemoteRevision: async () => {},
    };

    configureMemoDeskPorts({
      memoRepo: new DexieMemoRepository(db),
      workspaceRepo: new DexieWorkspaceRepository(db),
      presetRepo: new DexieLayoutPresetRepository(db),
      settingsRepo,
      outbox,
      syncMeta: new DexieSyncMetaAdapter(db),
      exportLedger,
      auth: fakeAuth,
      sync: fakeSync,
      platform: {
        isDesktopNative: true,
        isMobileNative: false,
        startDrag: async () => {},
        minimize: async () => {},
        toggleMaximize: async () => false,
        isMaximized: async () => false,
        toggleFullscreen: async () => false,
        onWindowStateChange: () => () => {},
        onHardwareBackButton: () => () => {},
        hideToTray: async () => {},
        setAlwaysOnTop: async () => {},
      },
      backup: noopBackup,
      vaultExport: mockVault,
      updater: noopUpdater,
    });

    await useMemoDeskStore.getState().bootstrap();
    await outbox.clear();

    // 1. Updating Obsidian config MUST NOT leak into cloud Outbox or AppearanceSettings
    const settingsBefore = { ...useMemoDeskStore.getState().settings };
    useMemoDeskStore.getState().updateObsidianConfig({
      enabled: true,
      vaultPath: 'D:/MockVault',
      targetSubfolder: '01.Fleeting',
      fileNameTemplate: '{YYYY-MM-DD} {title}',
      linkDailyNote: true,
    });
    expect(useMemoDeskStore.getState().settings).toEqual(settingsBefore);
    expect(await outbox.listPending()).toHaveLength(0);

    // 2. Pinning a memo persists locally and enqueues sync
    const memoId = asMemoId('memo-seed-1');
    await useMemoDeskStore.getState().togglePinMemo(memoId);
    expect(useMemoDeskStore.getState().memos[memoId]?.pinned).toBe(true);
    expect((await db.memos.get(memoId))?.pinned).toBe(true);
    expect((await outbox.listPending()).some((op) => op.entityId === memoId)).toBe(true);

    // 3. Initial export creates note and links daily note once
    const first = await useMemoDeskStore.getState().exportMemoToObsidian(memoId, { mode: 'manual' });
    expect(first).toBe('created');
    expect(dailyLinks).toHaveLength(1);
    const ledger1 = Object.values(useMemoDeskStore.getState().exportLedger).find(r => r.memoId === memoId)!;
    expect(ledger1.conflictState).toBeNull();

    // 4. Subsequent MemoDesk edit updates in-place without duplicating daily link
    await useMemoDeskStore.getState().updateMemo(memoId, { contentMd: '수정된 본문 내용' });
    const second = await useMemoDeskStore.getState().exportMemoToObsidian(memoId, { mode: 'manual' });
    expect(second).toBe('updated');
    expect(dailyLinks).toHaveLength(1);

    // 5. Simulate external edit inside Obsidian -> auto/manual export refuses overwrite and opens conflict prompt
    vaultFiles.set(ledger1.relativePath, {
      content: '---\ntype: note\n---\n# 승격된 노트\n',
      hash: 'external-obsidian-edit',
    });
    await useMemoDeskStore.getState().updateMemo(memoId, { contentMd: '새 편집본' });
    const blocked = await useMemoDeskStore.getState().exportMemoToObsidian(memoId, { mode: 'manual' });
    expect(blocked).toBe('modified_in_obsidian');
    expect(useMemoDeskStore.getState().pendingObsidianConflict?.memoId).toBe(memoId);
    expect(vaultFiles.get(ledger1.relativePath)?.hash).toBe('external-obsidian-edit');

    // 6. Choosing copy export preserves Obsidian file and writes sibling (2) copy
    const copied = await useMemoDeskStore.getState().exportMemoToObsidian(memoId, { mode: 'copy' });
    expect(copied).toBe('created');
    expect(vaultFiles.size).toBe(2);
    expect(vaultFiles.get(ledger1.relativePath)?.hash).toBe('external-obsidian-edit');
    expect(useMemoDeskStore.getState().pendingObsidianConflict).toBeNull();
  });
});


describe('v0.4.1 vault ownership, queue cancellation, and staged recovery', () => {
  let db: MemoDeskDexieDb;
  let ledger: DexieExportLedgerAdapter;
  let files: Map<string, string>;
  let writes: number;
  let dailyCalls: string[];
  let failWrite: boolean;
  let failDaily: boolean;
  let blockWrite: (() => Promise<void>) | undefined;
  const id = asMemoId('memo-seed-1');
  const state = () => useMemoDeskStore.getState();
  const hash = (text: string) => createHash('sha256').update(text).digest('hex');
  const fileKey = (vault: string, path: string) => `${normalizeVaultIdentity(vault)}|${path}`;
  const record = () => state().exportLedger[exportLedgerKey(state().obsidianConfig.vaultPath, id)]!;

  beforeEach(async () => {
    db = new MemoDeskDexieDb(`MemoDeskVaultRegression_${Date.now()}_${Math.random()}`);
    ledger = new DexieExportLedgerAdapter(db);
    files = new Map(); writes = 0; dailyCalls = []; failWrite = false; failDaily = false; blockWrite = undefined;
    const vault: VaultExportPort = {
      supportsDirectVault: true, pickVaultFolder: async () => 'D:/VaultA',
      writeVaultNote: async ({ vaultPath, relativePath, content, expectedHash, forceOverwrite }) => {
        writes += 1;
        if (blockWrite) await blockWrite();
        if (failWrite) throw new Error('read-only vault');
        const key = fileKey(vaultPath, relativePath), existing = files.get(key);
        if (existing !== undefined && !forceOverwrite && (!expectedHash || expectedHash !== hash(existing))) {
          return { status: 'modified_in_obsidian', relativePath, contentHash: hash(existing) };
        }
        if (existing === undefined && expectedHash) return { status: 'missing_in_obsidian', relativePath, contentHash: '' };
        files.set(key, content);
        return { status: existing === undefined ? 'created' : existing === content ? 'unchanged' : 'updated', relativePath, contentHash: hash(content) };
      },
      appendDailySeedLink: async ({ vaultPath, wikilinkTarget }) => {
        dailyCalls.push(`${vaultPath}|${wikilinkTarget}`);
        if (failDaily) throw new Error('daily access denied');
        return 'linked';
      },
      openInObsidian: async () => {}, exportSingleMarkdown: async () => 'downloaded', exportZipArchive: async () => {},
    };
    configureMemoDeskPorts({ memoRepo: new DexieMemoRepository(db), workspaceRepo: new DexieWorkspaceRepository(db),
      presetRepo: new DexieLayoutPresetRepository(db), settingsRepo: new DexieSettingsRepository(db), outbox: new DexieOutboxAdapter(db),
      syncMeta: new DexieSyncMetaAdapter(db), exportLedger: ledger, auth: new FakeAuthAdapter(), sync: new FakeCloudSyncAdapter(),
      platform: noopPlatform, backup: noopBackup, updater: noopUpdater, vaultExport: vault });
    await state().bootstrap();
    state().updateObsidianConfig({ enabled: true, autoMode: 'all', vaultPath: 'D:/VaultA', targetSubfolder: 'Seeds', fileNameTemplate: '{title}', linkDailyNote: true });
  });
  afterEach(async () => {
    state().updateObsidianConfig({ enabled: false });
    vi.useRealTimers(); db.close(); await db.delete();
  });

  it('protects an unknown original on every retry and connects only an explicit fresh copy', async () => {
    const path = buildObsidianRelativePath(state().memos[id]!, state().obsidianConfig);
    files.set(fileKey('D:/VaultA', path), '---\ntype: note\n---\nHuman original');
    for (let n = 0; n < 3; n += 1) expect(await state().exportMemoToObsidian(id, { mode: 'auto' })).toBe('modified_in_obsidian');
    expect(writes).toBe(1);
    expect(record().contentHash).toBe('');
    expect(record().ownership).toBe('unverified');
    expect(files.get(fileKey('D:/VaultA', path))).toContain('Human original');
    const config = state().obsidianConfig;
    await state().bootstrap(); state().updateObsidianConfig(config);
    expect(await state().exportMemoToObsidian(id, { mode: 'auto' })).toBe('modified_in_obsidian');
    expect(writes).toBe(1);
    expect(await state().exportMemoToObsidian(id, { mode: 'copy' })).toBe('created');
    const copyPath = record().relativePath;
    expect(copyPath).not.toBe(path);
    await state().updateMemo(id, { contentMd: 'Copy updated' });
    expect(await state().exportMemoToObsidian(id)).toBe('updated');
    expect(record().relativePath).toBe(copyPath);
    expect(files.get(fileKey('D:/VaultA', path))).toContain('Human original');
    files.set(fileKey('D:/VaultA', copyPath), 'Promoted copy');
    expect(await state().exportMemoToObsidian(id, { mode: 'auto' })).toBe('modified_in_obsidian');
    expect(await state().exportMemoToObsidian(id, { mode: 'force' })).toBe('updated');
  });

  it('isolates vault history and daily links while retaining previously exported paths', async () => {
    await state().exportMemoToObsidian(id);
    const first = record().relativePath;
    state().updateObsidianConfig({ targetSubfolder: 'Changed', fileNameTemplate: 'new {title}' });
    await state().exportMemoToObsidian(id);
    expect(record().relativePath).toBe(first);
    state().updateObsidianConfig({ vaultPath: 'D:/VaultB' });
    expect(await state().exportMemoToObsidian(id)).toBe('created');
    expect(record().relativePath).toContain('Changed/');
    expect(dailyCalls).toHaveLength(2);
    state().updateObsidianConfig({ vaultPath: 'd:\\VAULTA\\' });
    expect(await state().exportMemoToObsidian(id)).toBe('unchanged');
    expect(record().relativePath).toBe(first);
    expect(dailyCalls).toHaveLength(2);
    expect(await ledger.getAll()).toHaveLength(2);
  });

  it('holds externally removed files and creates a new copy only by explicit choice', async () => {
    await state().exportMemoToObsidian(id);
    const path = record().relativePath;
    files.delete(fileKey('D:/VaultA', path));
    expect(await state().exportMemoToObsidian(id, { mode: 'auto' })).toBe('missing_in_obsidian');
    expect(await state().exportMemoToObsidian(id, { mode: 'auto' })).toBe('missing_in_obsidian');
    expect(files.has(fileKey('D:/VaultA', path))).toBe(false);
    expect(await state().exportMemoToObsidian(id, { mode: 'copy' })).toBe('created');
    expect(record().relativePath).not.toBe(path);
  });

  it('cancels scheduled exports when auto mode is switched off', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await state().updateMemo(id, { tags: ['씨앗'] });
    state().updateObsidianConfig({ autoMode: 'off' });
    await vi.advanceTimersByTimeAsync(3000);
    expect(writes).toBe(0);
    expect(await state().exportMemoToObsidian(id, { mode: 'auto' })).toBe('cancelled');
  });

  it('names a new note only after typing has stopped for a minute, then updates it promptly', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const settle = () => state().exportMemoToObsidian(asMemoId('missing-memo'));
    await state().updateMemo(id, { title: '쓰다 만' });
    await vi.advanceTimersByTimeAsync(59_000);
    await state().updateMemo(id, { title: '다 쓴 제목' });
    await vi.advanceTimersByTimeAsync(59_000);
    expect(writes).toBe(0);
    await vi.advanceTimersByTimeAsync(1_000);
    await settle();
    expect(writes).toBe(1);
    expect(record().relativePath).toBe('Seeds/다 쓴 제목.md');
    await state().updateMemo(id, { contentMd: '이어 쓴 내용' });
    await vi.advanceTimersByTimeAsync(2_200);
    await settle();
    expect(writes).toBe(2);
  });

  it('keeps a waiting first export across a settings change and a relaunch', async () => {
    const saved = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) },
      addEventListener: () => {}, removeEventListener: () => {},
    });
    try {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const settle = () => state().exportMemoToObsidian(asMemoId('missing-memo'));
      state().updateObsidianConfig({});
      await state().updateMemo(id, { title: '첫 메모' });
      state().updateObsidianConfig({ linkDailyNote: false });
      await state().bootstrap();
      expect(writes).toBe(0);
      await vi.advanceTimersByTimeAsync(60_000);
      await settle();
      expect(writes).toBe(1);
      expect(record().relativePath).toBe('Seeds/첫 메모.md');
      await state().bootstrap();
      await vi.advanceTimersByTimeAsync(60_000);
      await settle();
      expect(writes).toBe(1);

      await state().updateMemo(asMemoId('memo-seed-2'), { title: '끈 뒤' });
      state().updateObsidianConfig({ autoMode: 'off' });
      state().updateObsidianConfig({ autoMode: 'all' });
      await vi.advanceTimersByTimeAsync(60_000);
      await settle();
      expect(writes).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  describe('waiting first exports', () => {
    const settle = () => state().exportMemoToObsidian(asMemoId('missing-memo'));
    const waitForFirstExport = async () => { await vi.advanceTimersByTimeAsync(60_000); await settle(); };

    beforeEach(() => {
      const saved = new Map<string, string>();
      vi.stubGlobal('window', {
        localStorage: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) },
        addEventListener: () => {}, removeEventListener: () => {},
      });
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      state().updateObsidianConfig({});
    });
    afterEach(() => { vi.unstubAllGlobals(); });

    it('survives settings that exclude the memo for a moment', async () => {
      await state().updateMemo(id, { title: '첫 메모' });
      state().updateObsidianConfig({ autoMode: 'filtered', autoWorkspaceIds: [], autoTags: [] });
      state().updateObsidianConfig({ autoWorkspaceIds: [state().memos[id]!.originWorkspaceId] });
      state().updateObsidianConfig({ vaultPath: '' });
      state().updateObsidianConfig({ vaultPath: 'D:/VaultA' });
      await waitForFirstExport();
      expect(writes).toBe(1);
      expect(record().relativePath).toBe('Seeds/첫 메모.md');
    });

    it('forgets a memo that is still excluded at the next launch', async () => {
      await state().updateMemo(id, { title: '첫 메모' });
      state().updateObsidianConfig({ autoMode: 'filtered', autoWorkspaceIds: [], autoTags: [] });
      const config = state().obsidianConfig;
      await state().bootstrap();
      state().updateObsidianConfig({ ...config, autoMode: 'all' });
      await waitForFirstExport();
      expect(writes).toBe(0);
    });

    it('tries again at the next launch when the write failed', async () => {
      failWrite = true;
      await state().updateMemo(id, { title: '첫 메모' });
      await waitForFirstExport();
      expect(record().status).toBe('failed');
      failWrite = false;
      await state().bootstrap();
      await waitForFirstExport();
      expect(record().status).toBe('created');
      const before = writes;
      await state().bootstrap();
      await waitForFirstExport();
      expect(writes).toBe(before);
    });

    it('tries again at the next launch when the export ledger could not be read', async () => {
      const getAll = ledger.getAll.bind(ledger);
      ledger.getAll = async () => { throw new Error('ledger unavailable'); };
      await state().bootstrap();
      await state().updateMemo(id, { title: '첫 메모' });
      await waitForFirstExport();
      expect(writes).toBe(0);
      ledger.getAll = getAll;
      await state().bootstrap();
      await waitForFirstExport();
      expect(writes).toBe(1);
    });
  });

  it('finishes an in-flight write but cancels queued writes and leaves the daily stage retryable', async () => {
    let release!: () => void;
    let signalStarted!: () => void;
    const started = new Promise<void>((resolve) => { signalStarted = resolve; });
    blockWrite = () => { signalStarted(); return new Promise<void>((resolve) => { release = resolve; }); };
    const first = state().exportMemoToObsidian(id, { mode: 'auto' });
    await started;
    const queued = state().exportMemoToObsidian(asMemoId('memo-seed-2'), { mode: 'auto' });
    state().updateObsidianConfig({ autoMode: 'off' });
    blockWrite = undefined; release();
    expect(await first).toBe('partial');
    expect(await queued).toBe('cancelled');
    expect(writes).toBe(1); expect(dailyCalls).toHaveLength(0);
    expect(record().ownership).toBe('managed');
    expect(record().failureStage).toBe('daily');
  });

  it('records failures and partial success across restart and retries only the failed daily step', async () => {
    failWrite = true;
    expect(await state().exportMemoToObsidian(id, { mode: 'auto' })).toBe('failed');
    expect(record().error).toContain('read-only');
    const summary = await state().exportTodayToObsidian();
    expect(summary.created + summary.updated + summary.unchanged).toBe(0);
    // Seed dates may precede today: make one target explicitly today.
    useMemoDeskStore.setState({ memos: { ...state().memos, [id]: { ...state().memos[id]!, createdAt: Date.now() } } });
    const failed = await state().exportTodayToObsidian();
    expect(failed.failed).toBeGreaterThan(0);
    expect(state().toast?.message).toContain('실패');
    failWrite = false; failDaily = true;
    expect(await state().exportMemoToObsidian(id)).toBe('partial');
    const before = writes;
    expect(record().failureStage).toBe('daily');
    const config = state().obsidianConfig;
    await state().bootstrap(); state().updateObsidianConfig(config);
    failDaily = false;
    expect(await state().exportMemoToObsidian(id, { mode: 'retry' })).toBe('unchanged');
    expect(writes).toBe(before);
    expect(record().failureStage).toBeUndefined();
    expect(record().dailyLinkedDate).toBeDefined();
  });

  it('retries a failed ledger commit without another file write', async () => {
    const original = ledger.upsert.bind(ledger);
    let fail = true;
    ledger.upsert = async row => { if (fail) throw new Error('ledger disk full'); await original(row); };
    expect(await state().exportMemoToObsidian(id)).toBe('partial');
    expect(record().failureStage).toBe('ledger');
    const before = writes;
    fail = false;
    expect(await state().exportMemoToObsidian(id, { mode: 'retry' })).toBe('unchanged');
    expect(writes).toBe(before);
    expect(record().failureStage).toBeUndefined();
  });

  it('keeps notes readable and blocks exports if the ownership ledger cannot be loaded', async () => {
    ledger.getAll = async () => { throw new Error('ledger unavailable'); };
    await state().bootstrap();
    expect(state().initialized).toBe(true);
    expect(state().memos[id]).toBeDefined();
    state().updateObsidianConfig({ vaultPath: 'D:/VaultA' });
    expect(state().exportLedgerLoadError).toContain('ledger unavailable');
    expect(await state().exportMemoToObsidian(id)).toBe('failed');
    expect(writes).toBe(0);
  });

  it('migrates legacy ownership conservatively and consumes legacy rows once', async () => {
    const other = asMemoId('legacy-conflict');
    await db.exportLedger.bulkPut([
      { memoId: id, relativePath: 'old.md', contentHash: 'written-hash', exportedAt: 1 },
      { memoId: other, relativePath: 'human.md', contentHash: 'observed-foreign-hash', exportedAt: 1, conflictState: 'modified_in_obsidian' },
    ]);
    await ledger.migrateLegacy(normalizeVaultIdentity('D:/VaultA'));
    expect((await ledger.get('D:/VaultA', id))?.ownership).toBe('unverified');
    expect((await ledger.get('D:/VaultA', other))?.contentHash).toBe('');
    await ledger.migrateLegacy(normalizeVaultIdentity('D:/VaultB'));
    expect(await ledger.get('D:/VaultB', id)).toBeNull();
    expect(await db.exportLedger.count()).toBe(0);
  });
});
