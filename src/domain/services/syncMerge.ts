import type {
  AppearanceSettings,
  ConflictRecord,
  FirebaseConfigInput,
  Memo,
  SavedLayoutPreset,
  Workspace,
} from '../models/types';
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
  lastSyncedRevisions: Record<string, number>;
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
  workspacesToApplyLocally: Workspace[];
  workspacesToPushRemotely: Workspace[];
  presetsToApplyLocally: SavedLayoutPreset[];
  presetsToPushRemotely: SavedLayoutPreset[];
  settingsToApplyLocally: AppearanceSettings | null;
  pushLocalSettings: boolean;
  conflicts: ConflictRecord[];
}

/**
 * Pure first-sign-in merge plan between local Dexie data and cloud Firestore data.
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
      workspacesToApplyLocally: [],
      workspacesToPushRemotely: local.workspaces,
      presetsToApplyLocally: [],
      presetsToPushRemotely: local.presets,
      settingsToApplyLocally: null,
      pushLocalSettings: true,
      conflicts: [],
    };
  }

  // Case 2: Second computer/phone with untouched default seed data -> cleanly adopt cloud
  if (isUntouchedSeedWorkspace(local.memos, local.workspaces)) {
    return {
      replaceLocalWithRemoteSeed: true,
      memosToApplyLocally: remote.memos,
      memosToPushRemotely: [],
      workspacesToApplyLocally: [...remote.workspaces].sort(
        (a, b) => (a.order ?? 0) - (b.order ?? 0),
      ),
      workspacesToPushRemotely: [],
      presetsToApplyLocally: remote.presets,
      presetsToPushRemotely: [],
      settingsToApplyLocally: remote.settings,
      pushLocalSettings: remote.settings === null,
      conflicts: [],
    };
  }

  // Case 3: Both local and remote contain real user data -> non-destructive ID merge
  const localMemoMap = new Map(local.memos.map((m) => [m.id, m]));
  const remoteMemoMap = new Map(remote.memos.map((m) => [m.id, m]));

  const memosToApplyLocally: Memo[] = [];
  const memosToPushRemotely: Memo[] = [];
  const conflicts: ConflictRecord[] = [];

  for (const remoteMemo of remote.memos) {
    const localMemo = localMemoMap.get(remoteMemo.id);
    if (!localMemo) {
      memosToApplyLocally.push(remoteMemo);
      continue;
    }

    const hasPending =
      local.pendingMemoIds.has(remoteMemo.id) ||
      !isSameMemoContent(localMemo, remoteMemo);
    const baseRev = local.lastSyncedRevisions[remoteMemo.id] ?? 0;

    // If first-time merge without prior sync history and both differ with distinct devices, treat as conflict
    const decision = reconcileRemoteMemo(localMemo, remoteMemo, hasPending, baseRev, now);
    if (decision.action === 'apply-remote') {
      memosToApplyLocally.push(decision.memo);
    } else if (decision.action === 'keep-local') {
      memosToPushRemotely.push(localMemo);
    } else if (decision.action === 'conflict') {
      conflicts.push(decision.conflict);
    }
  }

  for (const localMemo of local.memos) {
    if (!remoteMemoMap.has(localMemo.id)) {
      memosToPushRemotely.push(localMemo);
    }
  }

  // Merge workspaces by id (newer updatedAt wins)
  const localWsMap = new Map(local.workspaces.map((w) => [w.id, w]));
  const remoteWsMap = new Map(remote.workspaces.map((w) => [w.id, w]));
  const workspacesToApplyLocally: Workspace[] = [];
  const workspacesToPushRemotely: Workspace[] = [];

  for (const rWs of remote.workspaces) {
    const lWs = localWsMap.get(rWs.id);
    if (!lWs || rWs.updatedAt >= lWs.updatedAt) {
      workspacesToApplyLocally.push(rWs);
    } else {
      workspacesToPushRemotely.push(lWs);
    }
  }
  for (const lWs of local.workspaces) {
    if (!remoteWsMap.has(lWs.id)) {
      workspacesToPushRemotely.push(lWs);
    }
  }

  // Merge presets by id
  const localPresetMap = new Map(local.presets.map((p) => [p.id, p]));
  const remotePresetMap = new Map(remote.presets.map((p) => [p.id, p]));
  const presetsToApplyLocally: SavedLayoutPreset[] = [];
  const presetsToPushRemotely: SavedLayoutPreset[] = [];

  for (const rPreset of remote.presets) {
    const lPreset = localPresetMap.get(rPreset.id);
    if (!lPreset || rPreset.createdAt >= lPreset.createdAt) {
      presetsToApplyLocally.push(rPreset);
    } else {
      presetsToPushRemotely.push(lPreset);
    }
  }
  for (const lPreset of local.presets) {
    if (!remotePresetMap.has(lPreset.id)) {
      presetsToPushRemotely.push(lPreset);
    }
  }

  return {
    replaceLocalWithRemoteSeed: false,
    memosToApplyLocally,
    memosToPushRemotely,
    workspacesToApplyLocally,
    workspacesToPushRemotely,
    presetsToApplyLocally,
    presetsToPushRemotely,
    settingsToApplyLocally: remote.settings,
    pushLocalSettings: remote.settings === null,
    conflicts,
  };
}
