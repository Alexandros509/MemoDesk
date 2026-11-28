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
import type { AppUpdaterPort, AuthPort, BackupPort, PlatformWindowPort, SyncPort } from '@/domain/ports';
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
});
