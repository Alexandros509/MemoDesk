import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  AppearanceSettings,
  ConflictRecord,
  Memo,
  OutboxOperation,
  RemoteChangeEvent,
  SavedLayoutPreset,
  SyncStatus,
  Workspace,
} from '@/domain/models/types';
import { DEFAULT_APPEARANCE } from '@/domain/models/types';
import type {
  LayoutPresetRepository,
  MemoRepository,
  OutboxPort,
  SettingsRepository,
  SyncMetaPort,
  SyncPort,
  SyncStartOptions,
  TriggerSyncOptions,
  WorkspaceRepository,
} from '@/domain/ports';
import { mergeInitialSnapshots, reconcileRemoteMemo } from '@/domain/services/syncMerge';
import type { LayoutPresetId, MemoId, Revision, WorkspaceId } from '@/domain/value-objects/ids';
import { ensureFirebaseInstances } from './firebaseRuntime';

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const cleaned: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        cleaned[k] = stripUndefined(v);
      }
    }
    return cleaned as T;
  }
  return value;
}

function formatSyncError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err && typeof err.code === 'string'
      ? err.code
      : '';
  if (code === 'permission-denied') {
    return 'Firestore 보안 규칙 권한이 거부되었습니다. firestore.rules가 적용되어 있는지 확인해 주세요.';
  }
  if (code === 'unauthenticated') {
    return '로그인 세션이 만료되었습니다. Google 계정에 다시 로그인해 주세요.';
  }
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return '네트워크 연결이 불안정합니다. 오프라인 변경사항은 기기에 보관되며 연결 시 자동 재시도합니다.';
  }
  return err instanceof Error ? err.message : '클라우드 동기화 중 오류가 발생했습니다.';
}

interface RemoteSettingsDoc {
  settings: AppearanceSettings;
  updatedAt: number;
}

interface RemoteDocChange {
  type: 'added' | 'modified' | 'removed';
  doc: { id: string; data: () => unknown };
}

export interface FirebaseSyncAdapterDeps {
  memoRepo: MemoRepository;
  workspaceRepo: WorkspaceRepository;
  presetRepo: LayoutPresetRepository;
  settingsRepo: SettingsRepository;
  outbox: OutboxPort;
  syncMeta: SyncMetaPort;
}

export class FirebaseSyncAdapter implements SyncPort {
  readonly mode = 'firebase' as const;

  private activeUserId: string | null = null;
  private status: SyncStatus = 'local';
  private lastSyncedAt: number | null = null;
  private lastError: string | null = null;
  private isFlushing = false;
  private pendingResync = false;

  private unsubscribers: Unsubscribe[] = [];
  private networkCleanup: (() => void) | null = null;
  private statusListeners = new Set<(status: SyncStatus, error: string | null) => void>();
  private remoteListeners = new Set<(event: RemoteChangeEvent) => void>();
  private conflictListeners = new Set<(conflict: ConflictRecord) => void>();

  constructor(private readonly deps: FirebaseSyncAdapterDeps) {}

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
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  onRemoteChange(listener: (event: RemoteChangeEvent) => void): () => void {
    this.remoteListeners.add(listener);
    return () => {
      this.remoteListeners.delete(listener);
    };
  }

  onConflictDetected(listener: (conflict: ConflictRecord) => void): () => void {
    this.conflictListeners.add(listener);
    return () => {
      this.conflictListeners.delete(listener);
    };
  }

  async acknowledgeRemoteRevision(memoId: MemoId, revision: Revision): Promise<void> {
    await this.deps.syncMeta.set({
      entityType: 'memo',
      entityId: memoId,
      lastSyncedRevision: revision as number,
      lastSyncedAt: Date.now(),
    });
  }

  stopRealtime(): void {
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers = [];
    if (this.networkCleanup) {
      this.networkCleanup();
      this.networkCleanup = null;
    }
    this.activeUserId = null;
    this.setStatus('local', null);
  }

  async startRealtime(userId: string, options?: SyncStartOptions): Promise<void> {
    this.stopRealtime();
    const instances = ensureFirebaseInstances();
    if (!instances) {
      this.setStatus('local', null);
      return;
    }

    const subscribeRealtime = options?.subscribeRealtime ?? true;
    const initialSync = options?.initialSync ?? true;

    this.activeUserId = userId;

    try {
      const db = instances.db;
      const memosCol = collection(db, 'users', userId, 'memos');
      const workspacesCol = collection(db, 'users', userId, 'workspaces');
      const presetsCol = collection(db, 'users', userId, 'presets');
      const settingsDocRef = doc(db, 'users', userId, 'settings', 'appearance');

      // 1. Optional initial sync: flush local deletes first, pull & reconcile, then flush remaining upserts
      if (initialSync) {
        await this.triggerSync({ pullRemote: true });
      }

      // 2. Optional real-time Firestore snapshot streams
      if (subscribeRealtime) {
        this.unsubscribers.push(
          onSnapshot(
            memosCol,
            (snap) => {
              if (snap.metadata.hasPendingWrites) return;
              void this.handleRemoteMemoChanges(snap.docChanges());
            },
            (err) => {
              this.setStatus('retry', formatSyncError(err));
            },
          ),
          onSnapshot(
            workspacesCol,
            (snap) => {
              if (snap.metadata.hasPendingWrites) return;
              void this.handleRemoteEntityChanges<Workspace, WorkspaceId>(
                'workspace',
                snap.docChanges(),
                {
                  getAll: () => this.deps.workspaceRepo.getAll(),
                  upsert: (w) => this.deps.workspaceRepo.upsert(w),
                  remove: (id) => this.deps.workspaceRepo.delete(id),
                  getTimestamp: (w) => w.updatedAt,
                  emitUpsert: (workspace) =>
                    this.emitRemoteChange({ entityType: 'workspace', op: 'upsert', workspace }),
                  emitDelete: (workspaceId) =>
                    this.emitRemoteChange({ entityType: 'workspace', op: 'delete', workspaceId }),
                },
              );
            },
            (err) => {
              this.setStatus('retry', formatSyncError(err));
            },
          ),
          onSnapshot(
            presetsCol,
            (snap) => {
              if (snap.metadata.hasPendingWrites) return;
              void this.handleRemoteEntityChanges<SavedLayoutPreset, LayoutPresetId>(
                'preset',
                snap.docChanges(),
                {
                  getAll: () => this.deps.presetRepo.getAll(),
                  upsert: (p) => this.deps.presetRepo.upsert(p),
                  remove: (id) => this.deps.presetRepo.delete(id),
                  getTimestamp: (p) => p.createdAt,
                  emitUpsert: (preset) =>
                    this.emitRemoteChange({ entityType: 'preset', op: 'upsert', preset }),
                  emitDelete: (presetId) =>
                    this.emitRemoteChange({ entityType: 'preset', op: 'delete', presetId }),
                },
              );
            },
            (err) => {
              this.setStatus('retry', formatSyncError(err));
            },
          ),
          onSnapshot(
            settingsDocRef,
            (snap) => {
              if (snap.metadata.hasPendingWrites || !snap.exists()) return;
              void this.handleRemoteSettingsChange(snap.data() as RemoteSettingsDoc);
            },
            (err) => {
              this.setStatus('retry', formatSyncError(err));
            },
          ),
        );
      }

      // 3. Track offline indicator without forcing unrequested auto-syncs
      if (typeof window !== 'undefined') {
        const onOffline = () => {
          this.setStatus('local', null);
        };
        window.addEventListener('offline', onOffline);
        this.networkCleanup = () => {
          window.removeEventListener('offline', onOffline);
        };
      }
    } catch (err) {
      this.setStatus('retry', formatSyncError(err));
    }
  }

  private async pullAndReconcile(userId: string): Promise<void> {
    const instances = ensureFirebaseInstances();
    if (!instances) return;

    const db = instances.db;
    const memosCol = collection(db, 'users', userId, 'memos');
    const workspacesCol = collection(db, 'users', userId, 'workspaces');
    const presetsCol = collection(db, 'users', userId, 'presets');
    const settingsDocRef = doc(db, 'users', userId, 'settings', 'appearance');

    const [
      remoteMemosSnap,
      remoteWsSnap,
      remotePresetsSnap,
      remoteSettingsSnap,
      localMemos,
      localWorkspaces,
      localPresets,
      localSettings,
      pendingOps,
      metaList,
    ] = await Promise.all([
      getDocs(memosCol),
      getDocs(workspacesCol),
      getDocs(presetsCol),
      getDoc(settingsDocRef),
      this.deps.memoRepo.getAll(),
      this.deps.workspaceRepo.getAll(),
      this.deps.presetRepo.getAll(),
      this.deps.settingsRepo.get(),
      this.deps.outbox.listPending(),
      this.deps.syncMeta.getAll(),
    ]);

    const remoteMemos = remoteMemosSnap.docs.map((d) => d.data() as Memo);
    const remoteWorkspaces = remoteWsSnap.docs.map((d) => d.data() as Workspace);
    const remotePresets = remotePresetsSnap.docs.map((d) => d.data() as SavedLayoutPreset);
    const remoteSettings = remoteSettingsSnap.exists()
      ? ((remoteSettingsSnap.data() as RemoteSettingsDoc).settings ?? null)
      : null;

    const lastSyncedRevisions: Record<string, number> = {};
    const knownSyncedWorkspaceIds = new Set<string>();
    const knownSyncedPresetIds = new Set<string>();
    for (const m of metaList) {
      if (m.entityType === 'memo') {
        lastSyncedRevisions[m.entityId] = m.lastSyncedRevision;
      } else if (m.entityType === 'workspace') {
        knownSyncedWorkspaceIds.add(m.entityId);
      } else if (m.entityType === 'preset') {
        knownSyncedPresetIds.add(m.entityId);
      }
    }

    const pendingMemoIds = new Set<string>();
    const pendingDeleteMemoIds = new Set<string>();
    const pendingWorkspaceIds = new Set<string>();
    const pendingDeleteWorkspaceIds = new Set<string>();
    const pendingPresetIds = new Set<string>();
    const pendingDeletePresetIds = new Set<string>();
    const pendingOpSnapshot = new Map<string, OutboxOperation>();

    for (const op of pendingOps) {
      pendingOpSnapshot.set(`${op.entityType}:${op.entityId}`, op);
      if (op.entityType === 'memo') {
        if (op.op === 'delete') pendingDeleteMemoIds.add(op.entityId);
        else pendingMemoIds.add(op.entityId);
      } else if (op.entityType === 'workspace') {
        if (op.op === 'delete') pendingDeleteWorkspaceIds.add(op.entityId);
        else pendingWorkspaceIds.add(op.entityId);
      } else if (op.entityType === 'preset') {
        if (op.op === 'delete') pendingDeletePresetIds.add(op.entityId);
        else pendingPresetIds.add(op.entityId);
      }
    }

    const plan = mergeInitialSnapshots(
      {
        memos: localMemos,
        workspaces: localWorkspaces,
        presets: localPresets,
        settings: localSettings ?? { ...DEFAULT_APPEARANCE },
        pendingMemoIds,
        pendingDeleteMemoIds,
        pendingWorkspaceIds,
        pendingDeleteWorkspaceIds,
        pendingPresetIds,
        pendingDeletePresetIds,
        lastSyncedRevisions,
        knownSyncedWorkspaceIds,
        knownSyncedPresetIds,
      },
      {
        memos: remoteMemos,
        workspaces: remoteWorkspaces,
        presets: remotePresets,
        settings: remoteSettings,
      },
    );

    const now = Date.now();

    if (plan.replaceLocalWithRemoteSeed) {
      await Promise.all([
        this.deps.memoRepo.bulkReplace(plan.memosToApplyLocally),
        this.deps.workspaceRepo.bulkReplace(plan.workspacesToApplyLocally),
        this.deps.presetRepo.bulkReplace(plan.presetsToApplyLocally),
        plan.settingsToApplyLocally
          ? this.deps.settingsRepo.save(plan.settingsToApplyLocally)
          : Promise.resolve(),
        this.deps.outbox.clear(),
        this.deps.syncMeta.clear(),
      ]);

      for (const memo of plan.memosToApplyLocally) {
        await this.deps.syncMeta.set({
          entityType: 'memo',
          entityId: memo.id,
          lastSyncedRevision: memo.revision as number,
          lastSyncedAt: now,
        });
      }
      for (const ws of plan.workspacesToApplyLocally) {
        await this.deps.syncMeta.set({
          entityType: 'workspace',
          entityId: ws.id,
          lastSyncedRevision: 1,
          lastSyncedAt: now,
        });
      }
      for (const preset of plan.presetsToApplyLocally) {
        await this.deps.syncMeta.set({
          entityType: 'preset',
          entityId: preset.id,
          lastSyncedRevision: 1,
          lastSyncedAt: now,
        });
      }

      this.emitRemoteChange({
        entityType: 'snapshot',
        memos: plan.memosToApplyLocally,
        workspaces: plan.workspacesToApplyLocally,
        presets: plan.presetsToApplyLocally,
        settings: plan.settingsToApplyLocally,
      });
    } else {
      // Apply remote hard-deletes locally (never resurrect permanently deleted records)
      for (const memoId of plan.memosToDeleteLocally) {
        await this.deps.memoRepo.hardDelete(memoId);
        await this.deps.syncMeta.remove('memo', memoId);
        this.emitRemoteChange({ entityType: 'memo', op: 'delete', memoId });
      }
      for (const wsId of plan.workspacesToDeleteLocally) {
        await this.deps.workspaceRepo.delete(wsId);
        await this.deps.syncMeta.remove('workspace', wsId);
        this.emitRemoteChange({ entityType: 'workspace', op: 'delete', workspaceId: wsId });
      }
      for (const presetId of plan.presetsToDeleteLocally) {
        await this.deps.presetRepo.delete(presetId);
        await this.deps.syncMeta.remove('preset', presetId);
        this.emitRemoteChange({ entityType: 'preset', op: 'delete', presetId });
      }

      for (const memo of plan.memosToApplyLocally) {
        await this.deps.memoRepo.upsert(memo);
        await this.deps.syncMeta.set({
          entityType: 'memo',
          entityId: memo.id,
          lastSyncedRevision: memo.revision as number,
          lastSyncedAt: now,
        });
        this.emitRemoteChange({ entityType: 'memo', op: 'upsert', memo });
      }
      for (const ws of plan.workspacesToApplyLocally) {
        await this.deps.workspaceRepo.upsert(ws);
        await this.deps.syncMeta.set({
          entityType: 'workspace',
          entityId: ws.id,
          lastSyncedRevision: 1,
          lastSyncedAt: now,
        });
        this.emitRemoteChange({ entityType: 'workspace', op: 'upsert', workspace: ws });
      }
      for (const preset of plan.presetsToApplyLocally) {
        await this.deps.presetRepo.upsert(preset);
        await this.deps.syncMeta.set({
          entityType: 'preset',
          entityId: preset.id,
          lastSyncedRevision: 1,
          lastSyncedAt: now,
        });
        this.emitRemoteChange({ entityType: 'preset', op: 'upsert', preset });
      }
      if (plan.settingsToApplyLocally) {
        await this.deps.settingsRepo.save(plan.settingsToApplyLocally);
        this.emitRemoteChange({
          entityType: 'settings',
          op: 'upsert',
          settings: plan.settingsToApplyLocally,
          updatedAt: now,
        });
      }

      for (const conflict of plan.conflicts) {
        this.emitConflict(conflict);
      }

      for (const memo of plan.memosToPushRemotely) {
        const snapOp = pendingOpSnapshot.get(`memo:${memo.id}`);
        await setDoc(doc(memosCol, memo.id), stripUndefined(memo));
        await this.deps.syncMeta.set({
          entityType: 'memo',
          entityId: memo.id,
          lastSyncedRevision: memo.revision as number,
          lastSyncedAt: now,
        });
        if (snapOp) {
          await this.deps.outbox.remove(snapOp.id, snapOp.createdAt);
        }
      }
      for (const ws of plan.workspacesToPushRemotely) {
        const snapOp = pendingOpSnapshot.get(`workspace:${ws.id}`);
        await setDoc(doc(workspacesCol, ws.id), stripUndefined(ws));
        await this.deps.syncMeta.set({
          entityType: 'workspace',
          entityId: ws.id,
          lastSyncedRevision: 1,
          lastSyncedAt: now,
        });
        if (snapOp) {
          await this.deps.outbox.remove(snapOp.id, snapOp.createdAt);
        }
      }
      for (const preset of plan.presetsToPushRemotely) {
        const snapOp = pendingOpSnapshot.get(`preset:${preset.id}`);
        await setDoc(doc(presetsCol, preset.id), stripUndefined(preset));
        await this.deps.syncMeta.set({
          entityType: 'preset',
          entityId: preset.id,
          lastSyncedRevision: 1,
          lastSyncedAt: now,
        });
        if (snapOp) {
          await this.deps.outbox.remove(snapOp.id, snapOp.createdAt);
        }
      }
      if (plan.pushLocalSettings) {
        const snapOp = pendingOpSnapshot.get('settings:appearance');
        const settingsToPush = localSettings ?? { ...DEFAULT_APPEARANCE };
        await setDoc(
          settingsDocRef,
          stripUndefined({ settings: settingsToPush, updatedAt: now }),
        );
        if (snapOp) {
          await this.deps.outbox.remove(snapOp.id, snapOp.createdAt);
        }
      }
    }
  }

  private async flushPendingOps(
    uid: string,
    db: Firestore,
    mode: 'deletes-only' | 'all',
  ): Promise<{ hadUnresolvedConflict: boolean }> {
    const pending = (await this.deps.outbox.listPending()).filter((op) =>
      mode === 'deletes-only' ? op.op === 'delete' : true,
    );
    let hadUnresolvedConflict = false;
    if (pending.length === 0) return { hadUnresolvedConflict };

    const [allMemos, allWorkspaces, allPresets, settings] =
      mode === 'deletes-only'
        ? [[], [], [], null]
        : await Promise.all([
            this.deps.memoRepo.getAll(),
            this.deps.workspaceRepo.getAll(),
            this.deps.presetRepo.getAll(),
            this.deps.settingsRepo.get(),
          ]);

    const memoMap = new Map(allMemos.map((m) => [m.id, m]));
    const wsMap = new Map(allWorkspaces.map((w) => [w.id, w]));
    const presetMap = new Map(allPresets.map((p) => [p.id, p]));

    for (const op of pending) {
      if (op.entityType === 'memo') {
        const ref = doc(db, 'users', uid, 'memos', op.entityId);
        if (op.op === 'delete') {
          await deleteDoc(ref);
          await this.deps.syncMeta.remove('memo', op.entityId);
          await this.deps.outbox.remove(op.id, op.createdAt);
          continue;
        }

        const localMemo = memoMap.get(op.entityId as MemoId);
        if (!localMemo) {
          await this.deps.outbox.remove(op.id, op.createdAt);
          continue;
        }

        // Conflict guard before writing: check remote revision vs lastSyncedRevision
        const remoteSnap = await getDoc(ref);
        if (remoteSnap.exists()) {
          const remoteMemo = remoteSnap.data() as Memo;
          const meta = await this.deps.syncMeta.get('memo', localMemo.id);
          const decision = reconcileRemoteMemo(
            localMemo,
            remoteMemo,
            true,
            meta?.lastSyncedRevision ?? 0,
          );
          if (decision.action === 'conflict') {
            hadUnresolvedConflict = true;
            this.emitConflict(decision.conflict);
            continue;
          }
        }

        await setDoc(ref, stripUndefined(localMemo));
        await this.deps.syncMeta.set({
          entityType: 'memo',
          entityId: localMemo.id,
          lastSyncedRevision: localMemo.revision as number,
          lastSyncedAt: Date.now(),
        });
        // Atomic compare-and-delete: if the user typed a newer edit while setDoc was in flight,
        // `createdAt` will have advanced and the newer outbox entry stays queued safely.
        await this.deps.outbox.remove(op.id, op.createdAt);
      } else if (op.entityType === 'workspace') {
        const ref = doc(db, 'users', uid, 'workspaces', op.entityId);
        if (op.op === 'delete') {
          await deleteDoc(ref);
          await this.deps.syncMeta.remove('workspace', op.entityId);
        } else {
          const ws = wsMap.get(op.entityId as WorkspaceId);
          if (ws) {
            await setDoc(ref, stripUndefined(ws));
            await this.deps.syncMeta.set({
              entityType: 'workspace',
              entityId: ws.id,
              lastSyncedRevision: 1,
              lastSyncedAt: Date.now(),
            });
          }
        }
        await this.deps.outbox.remove(op.id, op.createdAt);
      } else if (op.entityType === 'preset') {
        const ref = doc(db, 'users', uid, 'presets', op.entityId);
        if (op.op === 'delete') {
          await deleteDoc(ref);
          await this.deps.syncMeta.remove('preset', op.entityId);
        } else {
          const preset = presetMap.get(op.entityId as LayoutPresetId);
          if (preset) {
            await setDoc(ref, stripUndefined(preset));
            await this.deps.syncMeta.set({
              entityType: 'preset',
              entityId: preset.id,
              lastSyncedRevision: 1,
              lastSyncedAt: Date.now(),
            });
          }
        }
        await this.deps.outbox.remove(op.id, op.createdAt);
      } else if (op.entityType === 'settings') {
        const ref = doc(db, 'users', uid, 'settings', 'appearance');
        await setDoc(
          ref,
          stripUndefined({
            settings: settings ?? { ...DEFAULT_APPEARANCE },
            updatedAt: Date.now(),
          }),
        );
        await this.deps.outbox.remove(op.id, op.createdAt);
      }
    }

    return { hadUnresolvedConflict };
  }

  async triggerSync(options?: TriggerSyncOptions): Promise<SyncStatus> {
    const instances = ensureFirebaseInstances();
    if (!this.activeUserId || !instances) {
      this.setStatus('local', null);
      return 'local';
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.setStatus('local', null);
      return 'local';
    }

    if (this.isFlushing) {
      this.pendingResync = true;
      return this.status;
    }

    this.isFlushing = true;
    this.setStatus('syncing', null);

    try {
      const uid = this.activeUserId;
      const db = instances.db;

      // 1. Always push local hard-deletes BEFORE pulling remote state so just-deleted memos never reappear
      await this.flushPendingOps(uid, db, 'deletes-only');

      // 2. Pull fresh remote state on explicit pullRemote or whenever live snapshot streams are turned off
      if (
        options?.pullRemote === true ||
        (options?.pullRemote !== false && this.unsubscribers.length === 0)
      ) {
        await this.pullAndReconcile(uid);
      }

      // 3. Flush remaining local upserts/deletes
      const { hadUnresolvedConflict } = await this.flushPendingOps(uid, db, 'all');

      if (hadUnresolvedConflict) {
        this.setStatus('local', '동시 수정 충돌을 해결해 주세요.');
        return 'local';
      }

      // 4. Verify no new edits arrived mid-upload before claiming "synced"
      const remaining = await this.deps.outbox.listPending();
      if (remaining.length > 0) {
        this.setStatus('local', null);
        return 'local';
      }

      this.lastSyncedAt = Date.now();
      this.setStatus('synced', null);
      return 'synced';
    } catch (err) {
      this.setStatus('retry', formatSyncError(err));
      return 'retry';
    } finally {
      this.isFlushing = false;
      if (this.pendingResync) {
        this.pendingResync = false;
        void this.triggerSync();
      }
    }
  }

  private async handleRemoteMemoChanges(changes: RemoteDocChange[]): Promise<void> {
    if (!this.activeUserId) return;
    const [localMemos, pendingOps] = await Promise.all([
      this.deps.memoRepo.getAll(),
      this.deps.outbox.listPending(),
    ]);
    const localMap = new Map(localMemos.map((m) => [m.id, m]));
    const pendingMemoIds = new Set(
      pendingOps.filter((o) => o.entityType === 'memo').map((o) => o.entityId),
    );

    for (const change of changes) {
      const memoId = change.doc.id as MemoId;
      const hasPending = pendingMemoIds.has(memoId);

      if (change.type === 'removed') {
        if (!hasPending && localMap.has(memoId)) {
          await this.deps.memoRepo.hardDelete(memoId);
          await this.deps.syncMeta.remove('memo', memoId);
          this.emitRemoteChange({ entityType: 'memo', op: 'delete', memoId });
        }
        continue;
      }

      const remoteMemo = change.doc.data() as Memo;
      const localMemo = localMap.get(remoteMemo.id);
      const meta = await this.deps.syncMeta.get('memo', remoteMemo.id);
      const decision = reconcileRemoteMemo(
        localMemo,
        remoteMemo,
        hasPending,
        meta?.lastSyncedRevision ?? 0,
      );

      if (decision.action === 'apply-remote') {
        await this.deps.memoRepo.upsert(decision.memo);
        await this.deps.syncMeta.set({
          entityType: 'memo',
          entityId: decision.memo.id,
          lastSyncedRevision: decision.memo.revision as number,
          lastSyncedAt: Date.now(),
        });
        this.emitRemoteChange({ entityType: 'memo', op: 'upsert', memo: decision.memo });
      } else if (decision.action === 'conflict') {
        this.emitConflict(decision.conflict);
      }
    }
  }

  private async handleRemoteEntityChanges<T extends { id: TId }, TId extends string>(
    entityType: 'workspace' | 'preset',
    changes: RemoteDocChange[],
    ops: {
      getAll: () => Promise<T[]>;
      upsert: (item: T) => Promise<void>;
      remove: (id: TId) => Promise<void>;
      getTimestamp: (item: T) => number;
      emitUpsert: (item: T) => void;
      emitDelete: (id: TId) => void;
    },
  ): Promise<void> {
    if (!this.activeUserId) return;
    const [localItems, pendingOps] = await Promise.all([
      ops.getAll(),
      this.deps.outbox.listPending(),
    ]);
    const localMap = new Map(localItems.map((item) => [item.id, item]));
    const pendingIds = new Set(
      pendingOps.filter((o) => o.entityType === entityType).map((o) => o.entityId),
    );

    for (const change of changes) {
      const entityId = change.doc.id as TId;
      if (pendingIds.has(entityId)) continue;

      if (change.type === 'removed') {
        if (localMap.has(entityId)) {
          await ops.remove(entityId);
          await this.deps.syncMeta.remove(entityType, entityId);
          ops.emitDelete(entityId);
        }
        continue;
      }

      const remoteItem = change.doc.data() as T;
      const existing = localMap.get(remoteItem.id);
      if (!existing || ops.getTimestamp(remoteItem) > ops.getTimestamp(existing)) {
        await ops.upsert(remoteItem);
        await this.deps.syncMeta.set({
          entityType,
          entityId: remoteItem.id,
          lastSyncedRevision: 1,
          lastSyncedAt: Date.now(),
        });
        ops.emitUpsert(remoteItem);
      }
    }
  }

  private async handleRemoteSettingsChange(data: RemoteSettingsDoc): Promise<void> {
    if (!this.activeUserId || !data?.settings) return;
    const pendingOps = await this.deps.outbox.listPending();
    if (pendingOps.some((o) => o.entityType === 'settings')) return;

    await this.deps.settingsRepo.save(data.settings);
    this.emitRemoteChange({
      entityType: 'settings',
      op: 'upsert',
      settings: data.settings,
      updatedAt: data.updatedAt ?? Date.now(),
    });
  }

  private setStatus(status: SyncStatus, error: string | null): void {
    this.status = status;
    this.lastError = error;
    for (const cb of this.statusListeners) {
      cb(status, error);
    }
  }

  private emitRemoteChange(event: RemoteChangeEvent): void {
    for (const cb of this.remoteListeners) {
      cb(event);
    }
  }

  private emitConflict(conflict: ConflictRecord): void {
    for (const cb of this.conflictListeners) {
      cb(conflict);
    }
  }
}
