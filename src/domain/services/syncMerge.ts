import type {
  AppearanceSettings,
  ConflictRecord,
  FirebaseConfigInput,
  Memo,
  SavedLayoutPreset,
  Workspace,
} from '../models/types';
import type { LayoutPresetId, MemoId, WorkspaceId } from '../value-objects/ids';
import { detectMemoConflict } from './conflictDetector';

const REQUIRED_FIREBASE_KEYS: Array<keyof FirebaseConfigInput> = [
  'apiKey',
  'authDomain',
  'projectId',
  'appId',
];

const OPTIONAL_FIREBASE_KEYS: Array<keyof FirebaseConfigInput> = [
  'storageBucket',
  'messagingSenderId',
  'googleWebClientId',
];

/**
 * Parses either a JSON object or a raw Firebase Console JavaScript snippet
 * (`const firebaseConfig = { apiKey: "...", ... };`) without eval.
 */
export function parseFirebaseConfigInput(rawText: string): FirebaseConfigInput {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Firebase 설정 JSON 또는 코드 스니펫을 입력해 주세요.');
  }

  const extracted: Partial<Record<keyof FirebaseConfigInput, string>> = {};

  // Attempt 1: strict JSON parse
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const obj = parsed as Record<string, unknown>;
      for (const key of [...REQUIRED_FIREBASE_KEYS, ...OPTIONAL_FIREBASE_KEYS]) {
        const val = obj[key];
        if (typeof val === 'string' && val.trim().length > 0) {
          extracted[key] = val.trim();
        }
      }
    }
  } catch {
    // Fallback: extract key: "value" or "key": 'value' pairs from JS snippet safely
    const withoutComments = trimmed
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    const allKeys = [...REQUIRED_FIREBASE_KEYS, ...OPTIONAL_FIREBASE_KEYS];
    for (const key of allKeys) {
      const pattern = new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`);
      const match = withoutComments.match(pattern);
      if (match?.[1]) {
        extracted[key] = match[1].trim();
      }
    }
  }

  const missing = REQUIRED_FIREBASE_KEYS.filter((k) => {
    const val = extracted[k];
    return !val || val.toUpperCase().startsWith('YOUR_');
  });

  if (missing.length > 0) {
    throw new Error(`필수 Firebase 설정 항목이 누락되었거나 올바르지 않습니다: ${missing.join(', ')}`);
  }

  const result: FirebaseConfigInput = {
    apiKey: extracted.apiKey as string,
    authDomain: extracted.authDomain as string,
    projectId: extracted.projectId as string,
    appId: extracted.appId as string,
  };
  if (extracted.storageBucket) result.storageBucket = extracted.storageBucket;
  if (extracted.messagingSenderId) result.messagingSenderId = extracted.messagingSenderId;
  if (extracted.googleWebClientId) result.googleWebClientId = extracted.googleWebClientId;
  return result;
}

export function isSameMemoContent(a: Memo, b: Memo): boolean {
  if (a.title !== b.title) return false;
  if (a.contentMd !== b.contentMd) return false;
  if (a.color !== b.color) return false;
  if (Boolean(a.pinned) !== Boolean(b.pinned)) return false;
  if (a.status !== b.status) return false;
  if (a.deletedAt !== b.deletedAt) return false;
  if (a.originWorkspaceId !== b.originWorkspaceId) return false;
  if (a.tags.length !== b.tags.length) return false;
  for (let i = 0; i < a.tags.length; i += 1) {
    if (a.tags[i] !== b.tags[i]) return false;
  }
  return true;
}

/**
 * Returns true when a fresh installation only contains unmodified seed data,
 * so signing into an existing cloud account cleanly replaces seed items instead of duplicating them.
 */
export function isUntouchedSeedWorkspace(memos: Memo[], workspaces: Workspace[]): boolean {
  const seedWsIds = new Set(['ws-work', 'ws-idea', 'ws-personal']);
  if (workspaces.length > 3) return false;
  if (!workspaces.every((w) => seedWsIds.has(w.id))) return false;
  if (memos.length === 0) return true;
  return memos.every(
    (m) => m.id.startsWith('memo-seed-') && (m.revision as number) <= 1,
  );
}

export type MemoReconcileDecision =
  | { action: 'apply-remote'; memo: Memo }
  | { action: 'keep-local' }
  | { action: 'noop' }
  | { action: 'conflict'; conflict: ConflictRecord };

/**
 * Deterministically decides how to reconcile a remote memo against local state.
 * Never silently overwrites diverging edits from two devices.
 */
export function reconcileRemoteMemo(
  local: Memo | undefined,
  remote: Memo,
  hasLocalPending: boolean,
  lastSyncedRevision: number,
  now: number = Date.now(),
): MemoReconcileDecision {
  if (!local) {
    return { action: 'apply-remote', memo: remote };
  }

  if (isSameMemoContent(local, remote)) {
    if ((remote.revision as number) > (local.revision as number)) {
      return { action: 'apply-remote', memo: remote };
    }
    return { action: 'noop' };
  }

  if (!hasLocalPending) {
    if (
      (remote.revision as number) > (local.revision as number) ||
      ((remote.revision as number) === (local.revision as number) &&
        remote.updatedAt >= local.updatedAt)
    ) {
      return { action: 'apply-remote', memo: remote };
    }
    return { action: 'keep-local' };
  }

  // Local has unsynced edits: ignore stale echo from the same device
  if (
    local.updatedByDevice === remote.updatedByDevice &&
    (remote.revision as number) <= (local.revision as number)
  ) {
    return { action: 'keep-local' };
  }

  // Remote hasn't moved past the revision we last synced -> safe fast-forward push
  if ((remote.revision as number) <= lastSyncedRevision) {
    return { action: 'keep-local' };
  }

  // Diverged concurrent edit on another device -> preserve both versions for user choice
  const conflict = detectMemoConflict(local, remote, true, now);
  if (conflict) {
    return { action: 'conflict', conflict };
  }

  return { action: 'keep-local' };
}

export interface LocalSyncSnapshot {
  memos: Memo[];
  workspaces: Workspace[];
  presets: SavedLayoutPreset[];
  settings: AppearanceSettings;
  pendingMemoIds: Set<string>;
  pendingDeleteMemoIds?: Set<string>;
  pendingWorkspaceIds?: Set<string>;
  pendingDeleteWorkspaceIds?: Set<string>;
  pendingPresetIds?: Set<string>;
  pendingDeletePresetIds?: Set<string>;
  lastSyncedRevisions: Record<string, number>;
  knownSyncedWorkspaceIds?: Set<string>;
  knownSyncedPresetIds?: Set<string>;
}

export interface RemoteSyncSnapshot {
  memos: Memo[];
  workspaces: Workspace[];
  presets: SavedLayoutPreset[];
  settings: AppearanceSettings | null;
}

export interface InitialMergePlan {
  replaceLocalWithRemoteSeed: boolean;
  memosToApplyLocally: Memo[];
  memosToPushRemotely: Memo[];
  memosToDeleteLocally: MemoId[];
  workspacesToApplyLocally: Workspace[];
  workspacesToPushRemotely: Workspace[];
  workspacesToDeleteLocally: WorkspaceId[];
  presetsToApplyLocally: SavedLayoutPreset[];
  presetsToPushRemotely: SavedLayoutPreset[];
  presetsToDeleteLocally: LayoutPresetId[];
  settingsToApplyLocally: AppearanceSettings | null;
  pushLocalSettings: boolean;
  conflicts: ConflictRecord[];
}

/**
 * Pure snapshot reconciliation between local Dexie data and cloud Firestore data.
 * Propagates remote hard-deletes cleanly without resurrecting deleted memos,
 * protects offline edits against concurrent remote deletion, and avoids false conflicts
 * when only one device modified or deleted a memo.
 */
export function mergeInitialSnapshots(
  local: LocalSyncSnapshot,
  remote: RemoteSyncSnapshot,
  now: number = Date.now(),
): InitialMergePlan {
  const remoteHasData =
    remote.memos.length > 0 || remote.workspaces.length > 0 || remote.presets.length > 0;

  // Case 1: Brand new cloud account -> upload entire local workspace
  if (!remoteHasData) {
    return {
      replaceLocalWithRemoteSeed: false,
      memosToApplyLocally: [],
      memosToPushRemotely: local.memos,
      memosToDeleteLocally: [],
      workspacesToApplyLocally: [],
      workspacesToPushRemotely: local.workspaces,
      workspacesToDeleteLocally: [],
      presetsToApplyLocally: [],
      presetsToPushRemotely: local.presets,
      presetsToDeleteLocally: [],
      settingsToApplyLocally: null,
      pushLocalSettings: true,
      conflicts: [],
    };
  }

  // Case 2: Second computer/phone with untouched default seed data (and zero sync/pending history) -> cleanly adopt cloud
  const hasAnySyncOrPendingHistory =
    local.pendingMemoIds.size > 0 ||
    (local.pendingDeleteMemoIds?.size ?? 0) > 0 ||
    (local.pendingWorkspaceIds?.size ?? 0) > 0 ||
    (local.pendingDeleteWorkspaceIds?.size ?? 0) > 0 ||
    Object.keys(local.lastSyncedRevisions).length > 0 ||
    (local.knownSyncedWorkspaceIds?.size ?? 0) > 0;
  if (!hasAnySyncOrPendingHistory && isUntouchedSeedWorkspace(local.memos, local.workspaces)) {
    return {
      replaceLocalWithRemoteSeed: true,
      memosToApplyLocally: remote.memos,
      memosToPushRemotely: [],
      memosToDeleteLocally: [],
      workspacesToApplyLocally: [...remote.workspaces].sort(
        (a, b) => (a.order ?? 0) - (b.order ?? 0),
      ),
      workspacesToPushRemotely: [],
      workspacesToDeleteLocally: [],
      presetsToApplyLocally: remote.presets,
      presetsToPushRemotely: [],
      presetsToDeleteLocally: [],
      settingsToApplyLocally: remote.settings,
      pushLocalSettings: remote.settings === null,
      conflicts: [],
    };
  }

  // Case 3: Both local and remote contain real user data -> deterministic sync reconciliation
  const localMemoMap = new Map(local.memos.map((m) => [m.id, m]));
  const remoteMemoMap = new Map(remote.memos.map((m) => [m.id, m]));
  const pendingDeleteMemoIds = local.pendingDeleteMemoIds ?? new Set<string>();
  const pendingWsIds = local.pendingWorkspaceIds ?? new Set<string>();
  const pendingDeleteWsIds = local.pendingDeleteWorkspaceIds ?? new Set<string>();
  const pendingPresetIds = local.pendingPresetIds ?? new Set<string>();
  const pendingDeletePresetIds = local.pendingDeletePresetIds ?? new Set<string>();
  const knownSyncedWsIds = local.knownSyncedWorkspaceIds ?? new Set<string>();
  const knownSyncedPresetIds = local.knownSyncedPresetIds ?? new Set<string>();

  const memosToApplyLocally: Memo[] = [];
  const memosToPushRemotely: Memo[] = [];
  const memosToDeleteLocally: MemoId[] = [];
  const conflicts: ConflictRecord[] = [];

  for (const remoteMemo of remote.memos) {
    // Respect pending local hard-delete; do not pull the memo back before outbox deletes it
    if (pendingDeleteMemoIds.has(remoteMemo.id)) {
      continue;
    }

    const localMemo = localMemoMap.get(remoteMemo.id);
    if (!localMemo) {
      memosToApplyLocally.push(remoteMemo);
      continue;
    }

    const baseRev = local.lastSyncedRevisions[remoteMemo.id] ?? 0;
    const hasExplicitPending = local.pendingMemoIds.has(remoteMemo.id);
    // Only treat differing content without an outbox op as a conflict on a first-time merge
    // (baseRev === 0) where two devices independently created/edited the same ID.
    // Once synced (baseRev > 0), absence of an outbox op means this device did NOT edit it.
    const isFirstMergeDivergence =
      baseRev === 0 &&
      !isSameMemoContent(localMemo, remoteMemo) &&
      localMemo.updatedByDevice !== remoteMemo.updatedByDevice;
    const hasPending = hasExplicitPending || isFirstMergeDivergence;

    const decision = reconcileRemoteMemo(localMemo, remoteMemo, hasPending, baseRev, now);
    if (decision.action === 'apply-remote') {
      memosToApplyLocally.push(decision.memo);
    } else if (decision.action === 'keep-local') {
      if (hasExplicitPending || (localMemo.revision as number) > (remoteMemo.revision as number)) {
        memosToPushRemotely.push(localMemo);
      }
    } else if (decision.action === 'conflict') {
      conflicts.push(decision.conflict);
    }
  }

  for (const localMemo of local.memos) {
    if (remoteMemoMap.has(localMemo.id)) continue;

    const baseRev = local.lastSyncedRevisions[localMemo.id] ?? 0;
    const hasExplicitPending = local.pendingMemoIds.has(localMemo.id);

    if (baseRev > 0) {
      // Previously synced memo no longer exists in cloud -> another device permanently deleted it.
      // Preserve offline local edit if pending (zero data loss); otherwise propagate deletion locally.
      if (hasExplicitPending) {
        memosToPushRemotely.push(localMemo);
      } else {
        memosToDeleteLocally.push(localMemo.id);
      }
    } else {
      // Brand new offline memo never synced yet -> push to cloud
      memosToPushRemotely.push(localMemo);
    }
  }

  // Merge workspaces by id (newer updatedAt wins + remote delete propagation)
  const localWsMap = new Map(local.workspaces.map((w) => [w.id, w]));
  const remoteWsMap = new Map(remote.workspaces.map((w) => [w.id, w]));
  const workspacesToApplyLocally: Workspace[] = [];
  const workspacesToPushRemotely: Workspace[] = [];
  const workspacesToDeleteLocally: WorkspaceId[] = [];

  for (const rWs of remote.workspaces) {
    if (pendingDeleteWsIds.has(rWs.id)) continue;
    const lWs = localWsMap.get(rWs.id);
    if (!lWs || (!pendingWsIds.has(rWs.id) && rWs.updatedAt >= lWs.updatedAt) || rWs.updatedAt > lWs.updatedAt) {
      workspacesToApplyLocally.push(rWs);
    } else if (pendingWsIds.has(rWs.id) || lWs.updatedAt > rWs.updatedAt) {
      workspacesToPushRemotely.push(lWs);
    }
  }
  for (const lWs of local.workspaces) {
    if (remoteWsMap.has(lWs.id)) continue;
    if (knownSyncedWsIds.has(lWs.id) && !pendingWsIds.has(lWs.id) && remote.workspaces.length > 0) {
      workspacesToDeleteLocally.push(lWs.id);
    } else {
      workspacesToPushRemotely.push(lWs);
    }
  }

  // Merge presets by id (with remote delete propagation)
  const localPresetMap = new Map(local.presets.map((p) => [p.id, p]));
  const remotePresetMap = new Map(remote.presets.map((p) => [p.id, p]));
  const presetsToApplyLocally: SavedLayoutPreset[] = [];
  const presetsToPushRemotely: SavedLayoutPreset[] = [];
  const presetsToDeleteLocally: LayoutPresetId[] = [];

  for (const rPreset of remote.presets) {
    if (pendingDeletePresetIds.has(rPreset.id)) continue;
    const lPreset = localPresetMap.get(rPreset.id);
    if (!lPreset || rPreset.createdAt >= lPreset.createdAt) {
      presetsToApplyLocally.push(rPreset);
    } else if (pendingPresetIds.has(rPreset.id) || lPreset.createdAt > rPreset.createdAt) {
      presetsToPushRemotely.push(lPreset);
    }
  }
  for (const lPreset of local.presets) {
    if (remotePresetMap.has(lPreset.id)) continue;
    if (knownSyncedPresetIds.has(lPreset.id) && !pendingPresetIds.has(lPreset.id)) {
      presetsToDeleteLocally.push(lPreset.id);
    } else {
      presetsToPushRemotely.push(lPreset);
    }
  }

  return {
    replaceLocalWithRemoteSeed: false,
    memosToApplyLocally,
    memosToPushRemotely,
    memosToDeleteLocally,
    workspacesToApplyLocally,
    workspacesToPushRemotely,
    workspacesToDeleteLocally,
    presetsToApplyLocally,
    presetsToPushRemotely,
    presetsToDeleteLocally,
    settingsToApplyLocally: remote.settings,
    pushLocalSettings: remote.settings === null,
    conflicts,
  };
}
