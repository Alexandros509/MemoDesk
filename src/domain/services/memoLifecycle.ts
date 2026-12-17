import type { Memo, MemoColor, SidebarTab, SortMode } from '../models/types';
import { expandMarkdownLineBreaks } from './markdownSpacing';
import {
  asRevision,
  createMemoId,
  nextRevision,
  type DeviceId,
  type WorkspaceId,
} from '../value-objects/ids';

export function extractPlainText(contentMd: string): string {
  return expandMarkdownLineBreaks(contentMd)
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^\s*[-*_]{3,}\s*$/gm, '')
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s*/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/(?<!\\)~~(.*?)(?<!\\)~~/g, '$1')
    .replace(/(?<!\\)\*\*(.*?)(?<!\\)\*\*/g, '$1')
    .replace(/(?<!\\)\*(.*?)(?<!\\)\*/g, '$1')
    .replace(/(?<!\\)`([^`]+)(?<!\\)`/g, '$1')
    .replace(/(?<!\\)\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\\([\\*_~`[\]#>+.<()-])/g, '$1')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface CreateMemoInput {
  title?: string;
  contentMd?: string;
  color?: MemoColor;
  tags?: string[];
  pinned?: boolean;
  originWorkspaceId: WorkspaceId;
  deviceId: DeviceId;
  now?: number;
}

export function isEmptyOrBlankChecklistMd(contentMd: string): boolean {
  const trimmed = expandMarkdownLineBreaks(contentMd).trim();
  if (trimmed.length === 0) return true;
  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) return true;
  // Only unchecked empty checklist items (`- [ ]`, `* [ ]`, `+ [ ]`) with zero text
  return lines.every((line) => /^[-*+]\s+\[\s\]$/.test(line));
}

export function memoHasMeaningfulContent(
  memo: Pick<Memo, 'title' | 'contentMd' | 'plainText' | 'tags'>,
): boolean {
  if (memo.title.trim().length > 0) return true;
  if (memo.plainText.trim().length > 0) return true;
  if (memo.tags.length > 0) return true;
  return !isEmptyOrBlankChecklistMd(memo.contentMd);
}

export function createNewMemo(input: CreateMemoInput): Memo {
  const now = input.now ?? Date.now();
  const contentMd = input.contentMd ?? '';
  const title = input.title ?? '';
  const plainText = extractPlainText(contentMd);
  const tags = input.tags ? [...input.tags] : [];
  return {
    id: createMemoId(),
    title,
    contentMd,
    plainText,
    color: input.color ?? 'default',
    tags,
    status: 'active',
    revision: asRevision(1),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    originWorkspaceId: input.originWorkspaceId,
    updatedByDevice: input.deviceId,
    pinned: input.pinned ? true : undefined,
    hasEverHadContent: memoHasMeaningfulContent({ title, contentMd, plainText, tags }),
  };
}

export interface UpdateMemoPatch {
  title?: string;
  contentMd?: string;
  color?: MemoColor;
  tags?: string[];
  pinned?: boolean;
}

export function updateMemoEntity(
  memo: Memo,
  patch: UpdateMemoPatch,
  deviceId: DeviceId,
  now: number = Date.now(),
): Memo {
  const contentMd = patch.contentMd !== undefined ? patch.contentMd : memo.contentMd;
  const title = patch.title !== undefined ? patch.title : memo.title;
  const plainText = patch.contentMd !== undefined ? extractPlainText(contentMd) : memo.plainText;
  const tags = patch.tags !== undefined ? [...patch.tags] : memo.tags;
  const pinned = patch.pinned !== undefined ? patch.pinned : memo.pinned;
  const prevHadContent =
    memo.hasEverHadContent ?? ((memo.revision as number) > 1 || memoHasMeaningfulContent(memo));
  return {
    ...memo,
    title,
    contentMd,
    plainText,
    color: patch.color !== undefined ? patch.color : memo.color,
    tags,
    pinned: pinned ? true : undefined,
    revision: nextRevision(memo.revision),
    updatedAt: now,
    updatedByDevice: deviceId,
    hasEverHadContent: prevHadContent || memoHasMeaningfulContent({ title, contentMd, plainText, tags }),
  };
}

export function isMemoOpenable(memo?: Pick<Memo, 'status'> | null): boolean {
  return Boolean(memo && memo.status !== 'trashed');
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
    memo.plainText.trim().length === 0 &&
    memo.tags.length === 0 &&
    isEmptyOrBlankChecklistMd(memo.contentMd)
  );
}

/**
 * Identifies blank memos and empty checklists inside Trash (regardless of past edit history,
 * and including empty checked checkboxes `- [x]` with zero text) for 1-click Trash cleanup.
 */
export function isTrashBlankMemo(memo: Memo): boolean {
  if (memo.status !== 'trashed') return false;
  if (memo.title.trim().length > 0) return false;
  if (memo.plainText.trim().length > 0) return false;
  if (memo.tags.length > 0) return false;
  const trimmed = memo.contentMd.trim();
  if (trimmed.length === 0) return true;
  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) return true;
  return lines.every((line) => /^[-*+]\s+\[[ xX]\]$/.test(line));
}

/**
 * Strict 2-tier safety guard:
 * Returns true ONLY when title, text, tags are empty (allowing untouched blank checkboxes `- [ ] `)
 * AND the memo has NEVER held meaningful text, tags, or a checked box (`hasEverHadContent === false`).
 * Legacy memos without the flag fall back to `revision <= 1`.
 * Memos that previously had content and were later erased still route through Trash to prevent accidental loss.
 */
export function isPristineEmptyMemo(memo: Memo): boolean {
  if (!isStrictlyEmptyMemo(memo)) return false;
  const everHadContent = memo.hasEverHadContent ?? (memo.revision as number) > 1;
  return !everHadContent;
}

export function filterAndSortMemos(
  memos: Memo[],
  opts: {
    tab: SidebarTab;
    query: string;
    sortBy: SortMode;
    colors?: MemoColor[];
    tags?: string[];
  },
): Memo[] {
  const q = opts.query.trim().toLowerCase();
  const colorSet = opts.colors && opts.colors.length > 0 ? new Set(opts.colors) : null;
  const requiredTags =
    opts.tags && opts.tags.length > 0
      ? opts.tags.map((t) => t.trim().toLowerCase()).filter((t) => t.length > 0)
      : [];

  const filtered = memos.filter((m) => {
    if (opts.tab === 'all' && m.status !== 'active') return false;
    if (opts.tab === 'archived' && m.status !== 'archived') return false;
    if (opts.tab === 'trash' && m.status !== 'trashed') return false;
    if (colorSet && !colorSet.has(m.color)) return false;
    if (requiredTags.length > 0) {
      const memoTagsLower = m.tags.map((t) => t.toLowerCase());
      if (!requiredTags.every((rt) => memoTagsLower.includes(rt))) return false;
    }
    if (!q) return true;
    return (
      m.title.toLowerCase().includes(q) ||
      m.plainText.toLowerCase().includes(q) ||
      m.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  return [...filtered].sort((a, b) => {
    if (opts.tab !== 'trash') {
      const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
      if (pinDiff !== 0) return pinDiff;
    }
    if (opts.sortBy === 'title') {
      return getDisplayTitle(a).localeCompare(getDisplayTitle(b), 'ko');
    }
    if (opts.tab === 'trash') {
      return (b.deletedAt ?? 0) - (a.deletedAt ?? 0);
    }
    return b.updatedAt - a.updatedAt;
  });
}
