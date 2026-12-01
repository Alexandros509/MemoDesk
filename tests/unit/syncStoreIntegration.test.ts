import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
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
    const ledger1 = useMemoDeskStore.getState().exportLedger[memoId]!;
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
