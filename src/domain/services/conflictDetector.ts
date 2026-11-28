import type { ConflictRecord, Memo } from '../models/types';
import { createMemoId, nextRevision, type DeviceId } from '../value-objects/ids';

export type ConflictResolutionChoice = 'local' | 'remote' | 'both';

export interface DiffLine {
  type: 'same' | 'added' | 'removed';
  text: string;
}

/**
 * Detects conflicting edits between a locally modified memo and a remote memo.
 * Same device or identical content produces no conflict.
 */
export function detectMemoConflict(
  local: Memo,
  remote: Memo,
  hasLocalPendingChanges: boolean,
  now: number = Date.now(),
): ConflictRecord | null {
  if (local.id !== remote.id) return null;
  if (!hasLocalPendingChanges) return null;

  const sameContent =
    local.title === remote.title &&
    local.contentMd === remote.contentMd &&
    local.color === remote.color &&
    local.status === remote.status;

  if (sameContent) return null;
  if (local.updatedByDevice === remote.updatedByDevice && remote.revision <= local.revision) {
    return null;
  }

  return {
    id: `conflict-${local.id}-${now}`,
    memoId: local.id,
    localMemo: local,
    remoteMemo: remote,
    detectedAt: now,
  };
}

/**
 * Computes a clean, deterministic line-level diff between local and remote Markdown text.
 */
export function computeLineDiff(baseText: string, compareText: string): DiffLine[] {
  const a = baseText.replace(/\r\n/g, '\n').split('\n');
  const b = compareText.replace(/\r\n/g, '\n').split('\n');
  const bSet = new Set(b);
  const aSet = new Set(a);

  const lines: DiffLine[] = [];
  const maxLen = Math.max(a.length, b.length);
  for (let i = 0; i < maxLen; i += 1) {
    const la = a[i];
    const lb = b[i];
    if (la === lb && la !== undefined) {
      lines.push({ type: 'same', text: la });
    } else {
      if (la !== undefined) {
        lines.push({ type: bSet.has(la) ? 'same' : 'removed', text: la });
      }
      if (lb !== undefined && lb !== la) {
        lines.push({ type: aSet.has(lb) ? 'same' : 'added', text: lb });
      }
    }
  }
  return lines;
}

export interface ConflictResolutionResult {
  primaryMemo: Memo;
  duplicateCopy?: Memo;
  /** False when adopting the remote memo as-is so we don't bump revision and trigger ping-pong conflicts */
  needsCloudPush: boolean;
}

export function resolveConflict(
  conflict: ConflictRecord,
  choice: ConflictResolutionChoice,
  deviceId: DeviceId,
  now: number = Date.now(),
): ConflictResolutionResult {
  const maxRev =
    (conflict.localMemo.revision as number) >= (conflict.remoteMemo.revision as number)
      ? conflict.localMemo.revision
      : conflict.remoteMemo.revision;

  if (choice === 'local') {
    return {
      primaryMemo: {
        ...conflict.localMemo,
        revision: nextRevision(maxRev),
        updatedAt: now,
        updatedByDevice: deviceId,
      },
      needsCloudPush: true,
    };
  }

  if (choice === 'remote') {
    return {
      primaryMemo: {
        ...conflict.remoteMemo,
      },
      needsCloudPush: false,
    };
  }

  // 'both': keep local as primary and preserve remote as a distinct copy in archive/workspace
  const duplicateCopy: Memo = {
    ...conflict.remoteMemo,
    id: createMemoId(),
    title: `${conflict.remoteMemo.title || '제목 없음'} (충돌 사본)`,
    revision: nextRevision(maxRev),
    updatedAt: now,
    updatedByDevice: deviceId,
  };

  return {
    primaryMemo: {
      ...conflict.localMemo,
      revision: nextRevision(maxRev),
      updatedAt: now,
      updatedByDevice: deviceId,
    },
    duplicateCopy,
    needsCloudPush: true,
  };
}
