import type { Memo, MemoColor, SidebarTab, SortMode } from '../models/types';
import {
  asRevision,
  createMemoId,
  nextRevision,
  type DeviceId,
  type WorkspaceId,
} from '../value-objects/ids';

export function extractPlainText(contentMd: string): string {
  return contentMd
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface CreateMemoInput {
  title?: string;
  contentMd?: string;
  color?: MemoColor;
  tags?: string[];
  originWorkspaceId: WorkspaceId;
  deviceId: DeviceId;
  now?: number;
}

export function createNewMemo(input: CreateMemoInput): Memo {
  const now = input.now ?? Date.now();
  const contentMd = input.contentMd ?? '';
  return {
    id: createMemoId(),
    title: input.title ?? '',
    contentMd,
    plainText: extractPlainText(contentMd),
    color: input.color ?? 'default',
    tags: input.tags ? [...input.tags] : [],
    status: 'active',
    revision: asRevision(1),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    originWorkspaceId: input.originWorkspaceId,
    updatedByDevice: input.deviceId,
  };
}

export interface UpdateMemoPatch {
  title?: string;
  contentMd?: string;
  color?: MemoColor;
  tags?: string[];
}

export function updateMemoEntity(
  memo: Memo,
  patch: UpdateMemoPatch,
  deviceId: DeviceId,
  now: number = Date.now(),
): Memo {
  const contentMd = patch.contentMd !== undefined ? patch.contentMd : memo.contentMd;
  return {
    ...memo,
    title: patch.title !== undefined ? patch.title : memo.title,
    contentMd,
    plainText: patch.contentMd !== undefined ? extractPlainText(contentMd) : memo.plainText,
    color: patch.color !== undefined ? patch.color : memo.color,
    tags: patch.tags !== undefined ? [...patch.tags] : memo.tags,
    revision: nextRevision(memo.revision),
    updatedAt: now,
    updatedByDevice: deviceId,
  };
}

export function archiveMemoEntity(memo: Memo, deviceId: DeviceId, now: number = Date.now()): Memo {
  return {
    ...memo,
    status: 'archived',
    revision: nextRevision(memo.revision),
    updatedAt: now,
    updatedByDevice: deviceId,
  };
}

export function unarchiveMemoEntity(memo: Memo, deviceId: DeviceId, now: number = Date.now()): Memo {
  return {
    ...memo,
    status: 'active',
    revision: nextRevision(memo.revision),
    updatedAt: now,
    updatedByDevice: deviceId,
  };
}

export function trashMemoEntity(memo: Memo, deviceId: DeviceId, now: number = Date.now()): Memo {
  return {
    ...memo,
    status: 'trashed',
    deletedAt: now,
    revision: nextRevision(memo.revision),
    updatedAt: now,
    updatedByDevice: deviceId,
  };
}

export function restoreMemoEntity(memo: Memo, deviceId: DeviceId, now: number = Date.now()): Memo {
  return {
    ...memo,
    status: 'active',
    deletedAt: null,
    revision: nextRevision(memo.revision),
    updatedAt: now,
    updatedByDevice: deviceId,
  };
}

export function getDisplayTitle(memo: Memo): string {
  const trimmed = memo.title.trim();
  if (trimmed.length > 0) return trimmed;
  const firstLine = memo.plainText.split('\n').find((line) => line.trim().length > 0);
  if (firstLine) return firstLine.trim().slice(0, 28);
  return '제목 없음';
}

export function isStrictlyEmptyMemo(memo: Memo): boolean {
  return (
    memo.title.trim().length === 0 &&
    memo.contentMd.trim().length === 0 &&
    memo.plainText.trim().length === 0 &&
    memo.tags.length === 0
  );
}

/**
 * Strict 2-tier safety guard:
 * Returns true ONLY when title, markdown, plainText, and tags are all empty
 * AND the memo has never been edited (`revision <= 1`).
 * Memos that previously had content (`revision > 1`) still route through Trash/Archive to prevent accidental loss.
 */
export function isPristineEmptyMemo(memo: Memo): boolean {
  return isStrictlyEmptyMemo(memo) && (memo.revision as number) <= 1;
}

export function filterAndSortMemos(
  memos: Memo[],
  opts: { tab: SidebarTab; query: string; sortBy: SortMode },
): Memo[] {
  const q = opts.query.trim().toLowerCase();
  const filtered = memos.filter((m) => {
    if (opts.tab === 'all' && m.status !== 'active') return false;
    if (opts.tab === 'archived' && m.status !== 'archived') return false;
    if (opts.tab === 'trash' && m.status !== 'trashed') return false;
    if (!q) return true;
    return (
      m.title.toLowerCase().includes(q) ||
      m.plainText.toLowerCase().includes(q) ||
      m.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  return [...filtered].sort((a, b) => {
    if (opts.sortBy === 'title') {
      return getDisplayTitle(a).localeCompare(getDisplayTitle(b), 'ko');
    }
    if (opts.tab === 'trash') {
      return (b.deletedAt ?? 0) - (a.deletedAt ?? 0);
    }
    return b.updatedAt - a.updatedAt;
  });
}
