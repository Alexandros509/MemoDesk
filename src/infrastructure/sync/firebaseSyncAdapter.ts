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
  RemoteApplyPort,
  SettingsRepository,
  SyncedEntity,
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

/** Thrown to abandon work that belongs to a sync session that has since been stopped. */
class SyncSessionEnded extends Error {}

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
  remoteApply: RemoteApplyPort;
}

export class FirebaseSyncAdapter implements SyncPort {
  readonly mode = 'firebase' as const;

  private activeUserId: string | null = null;
  /** Advances whenever sync stops, so work started earlier can tell it must not touch local data. */
  private session = 0;
  private status: SyncStatus = 'local';
  private lastSyncedAt: number | null = null;
  private lastError: string | null = null;
  private isFlushing = false;
  private pendingResync = false;

  private unsubscribers: Unsubscribe[] = [];
  private networkCleanup: (() => void) | null = null;
  private statusListeners = new Set<(status: SyncStatus, error: string | null) => void>();
  private remoteListeners = new Set<(event: RemoteChangeEvent) => boolean | void>();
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

  onRemoteChange(listener: (event: RemoteChangeEvent) => boolean | void): () => void {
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
    this.session += 1;
    this.isFlushing = false;
    this.pendingResync = false;
    this.setStatus('local', null);
  }

  private assertSession(session: number): void {
    if (session !== this.session) throw new SyncSessionEnded();
  }

  private runInBackground(work: Promise<void>): void {
    work.catch((err: unknown) => {
      if (!(err instanceof SyncSessionEnded)) this.setStatus('retry', formatSyncError(err));
    });
  }

  /** Applies one remote change unless the user edited that entity after `change.expected` was read. */
  private async applyRemote(
    change: SyncedEntity,
    expectedOpCreatedAt: number | undefined,
    previousRevision: number | undefined,
    session: number,
  ): Promise<void> {
    this.assertSession(session);
    // Skipped changes are not lost: the edit is in the outbox, and its upload re-checks the remote copy.
    if (!(await this.deps.remoteApply.apply(change, expectedOpCreatedAt))) return;
    this.assertSession(session);

    if (change.entityType === 'memo') {
      const { entityId: memoId, expected: replaces, remote: memo } = change;
      const accepted = this.emitRemoteChange(
        memo
          ? { entityType: 'memo', op: 'upsert', memo, replaces }
          : { entityType: 'memo', op: 'delete', memoId, replaces },
      );
      // An edit still being saved will overwrite the row; keep its base revision so upload reports a conflict.
      if (!accepted && memo) {
        await this.deps.syncMeta.set({
          entityType: 'memo',
          entityId: memoId,
          lastSyncedRevision: previousRevision ?? 0,
          lastSyncedAt: Date.now(),
        });
      }
    } else if (change.entityType === 'workspace') {
      this.emitRemoteChange(
        change.remote
          ? { entityType: 'workspace', op: 'upsert', workspace: change.remote }
          : { entityType: 'workspace', op: 'delete', workspaceId: change.entityId },
      );
    } else {
      this.emitRemoteChange(
        change.remote
          ? { entityType: 'preset', op: 'upsert', preset: change.remote }
          : { entityType: 'preset', op: 'delete', presetId: change.entityId },
      );
    }
  }

  async startRealtime(userId: string, options?: SyncStartOptions): Promise<void> {
    // Changing only the subscription must not drop an upload that is under way.
    const resumeSync = this.isFlushing && this.activeUserId === userId;
    this.stopRealtime();
    const session = this.session;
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
      if (initialSync || resumeSync) {
        await this.triggerSync({ pullRemote: true });
        if (session !== this.session) return;
      }

      // 2. Optional real-time Firestore snapshot streams
      if (subscribeRealtime) {
        this.unsubscribers.push(
          onSnapshot(
            memosCol,
            (snap) => {
              if (snap.metadata.hasPendingWrites) return;
              this.runInBackground(this.handleRemoteMemoChanges(snap.docChanges()));
            },
            (err) => {
              this.setStatus('retry', formatSyncError(err));
            },
          ),
          onSnapshot(
            workspacesCol,
            (snap) => {
              if (snap.metadata.hasPendingWrites) return;
              this.runInBackground(
                this.handleRemoteEntityChanges<Workspace>(
                  'workspace',
                  snap.docChanges(),
                  () => this.deps.workspaceRepo.getAll(),
                  (w) => w.updatedAt,
                ),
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
              this.runInBackground(
                this.handleRemoteEntityChanges<SavedLayoutPreset>(
                  'preset',
                  snap.docChanges(),
                  () => this.deps.presetRepo.getAll(),
                  (p) => p.createdAt,
                ),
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
              this.runInBackground(this.handleRemoteSettingsChange(snap.data() as RemoteSettingsDoc));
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

  private async pullAndReconcile(userId: string, session: number, attempt = 1): Promise<void> {
    const instances = ensureFirebaseInstances();
    if (!instances) return;

    const db = instances.db;
    const memosCol = collection(db, 'users', userId, 'memos');
    const workspacesCol = collection(db, 'users', userId, 'workspaces');
    const presetsCol = collection(db, 'users', userId, 'presets');
    const settingsDocRef = doc(db, 'users', userId, 'settings', 'appearance');

    const [remoteMemosSnap, remoteWsSnap, remotePresetsSnap, remoteSettingsSnap] = await Promise.all([
      getDocs(memosCol),
      getDocs(workspacesCol),
      getDocs(presetsCol),
      getDoc(settingsDocRef),
    ]);
    this.assertSession(session);

    // Read local state only after the network wait, so edits made meanwhile take part in the merge.
    const [localMemos, localWorkspaces, localPresets, localSettings, pendingOps, metaList] =
      await Promise.all([
        this.deps.memoRepo.getAll(),
        this.deps.workspaceRepo.getAll(),
        this.deps.presetRepo.getAll(),
        this.deps.settingsRepo.get(),
        this.deps.outbox.listPending(),
        this.deps.syncMeta.getAll(),
      ]);
    this.assertSession(session);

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
      const replaced = await this.deps.remoteApply.replaceSeed(localMemos, {
        memos: plan.memosToApplyLocally,
        workspaces: plan.workspacesToApplyLocally,
        presets: plan.presetsToApplyLocally,
        settings: plan.settingsToApplyLocally,
      });
      this.assertSession(session);
      // Edited since the seed check: merge again, now with that edit counted as local history.
      if (!replaced) {
        if (attempt >= 3) throw new Error('동기화하는 동안 메모가 계속 바뀌었습니다. 잠시 후 다시 시도해 주세요.');
        return this.pullAndReconcile(userId, session, attempt + 1);
      }
      const [presets, settings] = await Promise.all([
        this.deps.presetRepo.getAll(),
        this.deps.settingsRepo.get(),
      ]);
      this.assertSession(session);

      this.emitRemoteChange({
        entityType: 'snapshot',
        memos: plan.memosToApplyLocally,
        workspaces: plan.workspacesToApplyLocally,
        presets,
        settings,
      });
    } else {
      const memoById = new Map(localMemos.map((m) => [m.id, m]));
      const workspaceById = new Map(localWorkspaces.map((w) => [w.id, w]));
      const presetById = new Map(localPresets.map((p) => [p.id, p]));
      const apply = (change: SyncedEntity) =>
        this.applyRemote(
          change,
          pendingOpSnapshot.get(`${change.entityType}:${change.entityId}`)?.createdAt,
          lastSyncedRevisions[change.entityId],
          session,
        );

      // Apply remote hard-deletes locally (never resurrect permanently deleted records)
      for (const id of plan.memosToDeleteLocally) {
        await apply({ entityType: 'memo', entityId: id, expected: memoById.get(id), remote: null });
      }
      for (const id of plan.workspacesToDeleteLocally) {
        await apply({ entityType: 'workspace', entityId: id, expected: workspaceById.get(id), remote: null });
      }
      for (const id of plan.presetsToDeleteLocally) {
        await apply({ entityType: 'preset', entityId: id, expected: presetById.get(id), remote: null });
      }

      for (const memo of plan.memosToApplyLocally) {
        await apply({ entityType: 'memo', entityId: memo.id, expected: memoById.get(memo.id), remote: memo });
      }
      for (const ws of plan.workspacesToApplyLocally) {
        await apply({ entityType: 'workspace', entityId: ws.id, expected: workspaceById.get(ws.id), remote: ws });
      }
      for (const preset of plan.presetsToApplyLocally) {
        await apply({ entityType: 'preset', entityId: preset.id, expected: presetById.get(preset.id), remote: preset });
      }
      const settingsPending = (await this.deps.outbox.listPending()).some((op) => op.entityType === 'settings');
      this.assertSession(session);
      if (plan.settingsToApplyLocally && !settingsPending) {
        await this.deps.settingsRepo.save(plan.settingsToApplyLocally);
        this.assertSession(session);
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
        this.assertSession(session);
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
        this.assertSession(session);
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
        this.assertSession(session);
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
        this.assertSession(session);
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
    session: number,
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

    // From here on, stop as soon as the session ends: local data may belong to another account by then.
    this.assertSession(session);
    const memoMap = new Map(allMemos.map((m) => [m.id, m]));
    const wsMap = new Map(allWorkspaces.map((w) => [w.id, w]));
    const presetMap = new Map(allPresets.map((p) => [p.id, p]));

    for (const op of pending) {
      this.assertSession(session);
      if (op.entityType === 'memo') {
        const ref = doc(db, 'users', uid, 'memos', op.entityId);
        if (op.op === 'delete') {
          await deleteDoc(ref);
          this.assertSession(session);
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
        this.assertSession(session);
        if (remoteSnap.exists()) {
          const remoteMemo = remoteSnap.data() as Memo;
          const meta = await this.deps.syncMeta.get('memo', localMemo.id);
          const decision = reconcileRemoteMemo(
            localMemo,
            remoteMemo,
            true,
            meta?.lastSyncedRevision ?? 0,
          );
          this.assertSession(session);
          if (decision.action === 'conflict') {
            hadUnresolvedConflict = true;
            this.emitConflict(decision.conflict);
            continue;
          }
        }

        await setDoc(ref, stripUndefined(localMemo));
        this.assertSession(session);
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
          this.assertSession(session);
          await this.deps.syncMeta.remove('workspace', op.entityId);
        } else {
          const ws = wsMap.get(op.entityId as WorkspaceId);
          if (ws) {
            await setDoc(ref, stripUndefined(ws));
            this.assertSession(session);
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
          this.assertSession(session);
          await this.deps.syncMeta.remove('preset', op.entityId);
        } else {
          const preset = presetMap.get(op.entityId as LayoutPresetId);
          if (preset) {
            await setDoc(ref, stripUndefined(preset));
            this.assertSession(session);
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
        this.assertSession(session);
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

    const uid = this.activeUserId;
    const session = this.session;
    this.isFlushing = true;
    this.setStatus('syncing', null);

    try {
      const db = instances.db;

      // 1. Always push local hard-deletes BEFORE pulling remote state so just-deleted memos never reappear
      await this.flushPendingOps(uid, db, 'deletes-only', session);

      // 2. Pull fresh remote state on explicit pullRemote or whenever live snapshot streams are turned off
      if (
        options?.pullRemote === true ||
        (options?.pullRemote !== false && this.unsubscribers.length === 0)
      ) {
        await this.pullAndReconcile(uid, session);
      }

      // 3. Flush remaining local upserts/deletes
      const { hadUnresolvedConflict } = await this.flushPendingOps(uid, db, 'all', session);

      this.assertSession(session);
      if (hadUnresolvedConflict) {
        this.setStatus('local', '동시 수정 충돌을 해결해 주세요.');
        return 'local';
      }

      // 4. Verify no new edits arrived mid-upload before claiming "synced"
      const remaining = await this.deps.outbox.listPending();
      this.assertSession(session);
      if (remaining.length > 0) {
        this.setStatus('local', null);
        return 'local';
      }

      this.lastSyncedAt = Date.now();
      this.setStatus('synced', null);
      return 'synced';
    } catch (err) {
      if (session !== this.session) return this.status;
      this.setStatus('retry', formatSyncError(err));
      return 'retry';
    } finally {
      if (session === this.session) {
        this.isFlushing = false;
        if (this.pendingResync) {
          this.pendingResync = false;
          void this.triggerSync();
        }
      }
    }
  }

  private async handleRemoteMemoChanges(changes: RemoteDocChange[]): Promise<void> {
    if (!this.activeUserId) return;
    const session = this.session;
    const [localMemos, pendingOps] = await Promise.all([
      this.deps.memoRepo.getAll(),
      this.deps.outbox.listPending(),
    ]);
    const localMap = new Map(localMemos.map((m) => [m.id, m]));
    const pendingMemoOps = new Map<string, number>(
      pendingOps.filter((o) => o.entityType === 'memo').map((o) => [o.entityId, o.createdAt]),
    );

    for (const change of changes) {
      const memoId = change.doc.id as MemoId;
      const opCreatedAt = pendingMemoOps.get(memoId);
      const hasPending = opCreatedAt !== undefined;
      const meta = await this.deps.syncMeta.get('memo', memoId);
      this.assertSession(session);

      if (change.type === 'removed') {
        if (!hasPending && localMap.has(memoId)) {
          await this.applyRemote(
            { entityType: 'memo', entityId: memoId, expected: localMap.get(memoId), remote: null },
            opCreatedAt,
            meta?.lastSyncedRevision,
            session,
          );
        }
        continue;
      }

      const remoteMemo = change.doc.data() as Memo;
      const localMemo = localMap.get(remoteMemo.id);
      const decision = reconcileRemoteMemo(
        localMemo,
        remoteMemo,
        hasPending,
        meta?.lastSyncedRevision ?? 0,
      );

      if (decision.action === 'apply-remote') {
        await this.applyRemote(
          { entityType: 'memo', entityId: memoId, expected: localMemo, remote: decision.memo },
          opCreatedAt,
          meta?.lastSyncedRevision,
          session,
        );
      } else if (decision.action === 'conflict') {
        this.emitConflict(decision.conflict);
      }
    }
  }

  private async handleRemoteEntityChanges<T extends Workspace | SavedLayoutPreset>(
    entityType: 'workspace' | 'preset',
    changes: RemoteDocChange[],
    getAll: () => Promise<T[]>,
    getTimestamp: (item: T) => number,
  ): Promise<void> {
    if (!this.activeUserId) return;
    const session = this.session;
    const [localItems, pendingOps] = await Promise.all([getAll(), this.deps.outbox.listPending()]);
    const localMap = new Map<string, T>(localItems.map((item) => [item.id, item]));
    const pendingIds = new Set(
      pendingOps.filter((o) => o.entityType === entityType).map((o) => o.entityId),
    );

    for (const change of changes) {
      const entityId = change.doc.id;
      if (pendingIds.has(entityId)) continue;

      const existing = localMap.get(entityId);
      const remote = change.type === 'removed' ? null : (change.doc.data() as T);
      if (remote ? existing && getTimestamp(remote) <= getTimestamp(existing) : !existing) continue;
      await this.applyRemote(
        { entityType, entityId, expected: existing, remote } as SyncedEntity,
        undefined,
        undefined,
        session,
      );
    }
  }

  private async handleRemoteSettingsChange(data: RemoteSettingsDoc): Promise<void> {
    if (!this.activeUserId || !data?.settings) return;
    const session = this.session;
    const pendingOps = await this.deps.outbox.listPending();
    this.assertSession(session);
    if (pendingOps.some((o) => o.entityType === 'settings')) return;

    await this.deps.settingsRepo.save(data.settings);
    this.assertSession(session);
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

  private emitRemoteChange(event: RemoteChangeEvent): boolean {
    let accepted = true;
    for (const cb of this.remoteListeners) {
      if (cb(event) === false) accepted = false;
    }
    return accepted;
  }

  private emitConflict(conflict: ConflictRecord): void {
    for (const cb of this.conflictListeners) {
      cb(conflict);
    }
  }
}
