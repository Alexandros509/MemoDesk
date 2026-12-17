import type { CanvasMemoItem, Memo } from '../models/types';
import type { MemoId } from '../value-objects/ids';
import { isMemoOpenable } from './memoLifecycle';
import { expandMarkdownLineBreaks } from './markdownSpacing';

export const MIN_CARD_WIDTH = 200;
export const MAX_CARD_WIDTH = 960;
export const MIN_CARD_HEIGHT = 124;
export const MAX_CARD_HEIGHT = 900;
export const DEFAULT_CARD_WIDTH = 280;
export const CANVAS_PADDING = 14;
export const CANVAS_PUSH_RESISTANCE = 24;

export function clampCardGeometry(
  geom: Pick<CanvasMemoItem, 'x' | 'y' | 'width' | 'height'>,
): Pick<CanvasMemoItem, 'x' | 'y' | 'width' | 'height'> {
  return {
    x: Math.max(0, Math.round(geom.x)),
    y: Math.max(0, Math.round(geom.y)),
    width: Math.max(MIN_CARD_WIDTH, Math.min(MAX_CARD_WIDTH, Math.round(geom.width))),
    height: Math.max(MIN_CARD_HEIGHT, Math.min(MAX_CARD_HEIGHT, Math.round(geom.height))),
  };
}

/**
 * Estimates a natural sticky-note card height that fits the memo's content without excess whitespace,
 * producing variable-height cards (compact for short notes, taller for checklists & specs).
 */
export function estimateNaturalMemoHeight(memo: Memo, cardWidth: number = DEFAULT_CARD_WIDTH): number {
  const effectiveCharsPerLine = Math.max(16, Math.floor((cardWidth - 36) / 11));
  const rawLines = expandMarkdownLineBreaks((memo.contentMd || '').replace(/\r\n/g, '\n')).split('\n');
  let visualLines = 0;
  for (const line of rawLines) {
    visualLines += Math.max(1, Math.ceil(line.length / effectiveCharsPerLine));
  }
  const chromeHeight = 96; // top handle (30) + title (30) + tag footer (28) + padding
  const bodyHeight = Math.max(2, visualLines) * 23 + 18;
  return Math.max(148, Math.min(480, Math.round(chromeHeight + bodyHeight)));
}

/**
 * Packs memos into non-overlapping variable-height Masonry columns fitting the viewport width.
 */
export function packMasonryCanvasItems(
  memos: Memo[],
  boardWidth: number,
  gap: number = 12,
  existingItems?: CanvasMemoItem[],
  fitContentHeight: boolean = true,
): CanvasMemoItem[] {
  if (memos.length === 0) return [];

  const safeGap = Math.max(8, gap);
  const usableWidth = Math.max(520, boardWidth - CANVAS_PADDING * 2);
  const cols = Math.max(
    1,
    Math.min(6, Math.floor((usableWidth + safeGap) / (DEFAULT_CARD_WIDTH + safeGap))),
  );
  const colWidth = Math.max(
    MIN_CARD_WIDTH,
    Math.floor((usableWidth - safeGap * (cols - 1)) / cols),
  );

  const existingMap = new Map((existingItems ?? []).map((item) => [item.memoId, item]));
  const colBottoms = new Array<number>(cols).fill(CANVAS_PADDING);

  return memos.map((memo, index) => {
    // Pick the shortest column for clean Masonry balance
    let shortestCol = 0;
    for (let c = 1; c < cols; c += 1) {
      if ((colBottoms[c] ?? 0) < (colBottoms[shortestCol] ?? 0)) {
        shortestCol = c;
      }
    }

    const prev = existingMap.get(memo.id);
    const width = colWidth;
    const height = fitContentHeight
      ? estimateNaturalMemoHeight(memo, width)
      : (prev?.height ?? estimateNaturalMemoHeight(memo, width));

    const x = CANVAS_PADDING + shortestCol * (colWidth + safeGap);
    const y = colBottoms[shortestCol] ?? CANVAS_PADDING;
    colBottoms[shortestCol] = y + height + safeGap;

    return {
      memoId: memo.id,
      ...clampCardGeometry({ x, y, width, height }),
      zIndex: index + 1,
    };
  });
}

/**
 * Ensures every active open memo in a workspace has a valid CanvasMemoItem,
 * preserving customized positions/sizes while placing newly opened memos without overlap.
 */
export function ensureCanvasItemsForMemos(
  existing: CanvasMemoItem[] | undefined,
  openMemoIds: MemoId[],
  memos: Record<string, Memo>,
  boardWidth: number = 1200,
  gap: number = 12,
  preferredPosition?: { memoId: MemoId; x: number; y: number },
): CanvasMemoItem[] {
  const activeOrderedMemos: Memo[] = [];
  const seen = new Set<MemoId>();
  for (const id of openMemoIds) {
    const memo = memos[id];
    if (memo && isMemoOpenable(memo) && !seen.has(id)) {
      seen.add(id);
      activeOrderedMemos.push(memo);
    }
  }

  if (!existing || existing.length === 0) {
    return packMasonryCanvasItems(activeOrderedMemos, boardWidth, gap, undefined, true);
  }

  // Keep existing items that are still openable (active or archived)
  const kept = existing.filter((item) => isMemoOpenable(memos[item.memoId]));

  const keptIds = new Set(kept.map((item) => item.memoId));
  let maxZ = kept.reduce((max, item) => Math.max(max, item.zIndex), 0);
  let result = [...kept];
  const safeGap = Math.max(8, gap);

  for (const memo of activeOrderedMemos) {
    if (keptIds.has(memo.id)) continue;
    maxZ += 1;
    const width = DEFAULT_CARD_WIDTH;
    const height = estimateNaturalMemoHeight(memo, width);

    if (preferredPosition && preferredPosition.memoId === memo.id) {
      const placed: CanvasMemoItem = {
        memoId: memo.id,
        ...clampCardGeometry({ x: preferredPosition.x, y: preferredPosition.y, width, height }),
        zIndex: maxZ,
      };
      result.push(placed);
      if (result.length > 1 && result.some((item) => item.memoId !== memo.id && rectsOverlap(placed, item, safeGap))) {
        result = resolveCanvasOverlaps(result, undefined, safeGap, memo.id);
      }
      continue;
    }

    // Place new card in the first genuinely non-overlapping open spot without moving existing cards
    const pos = findNonOverlappingSpot(result, width, height, boardWidth, safeGap);
    result.push({
      memoId: memo.id,
      ...clampCardGeometry({ x: pos.x, y: pos.y, width, height }),
      zIndex: maxZ,
    });
  }

  return result;
}

function rectsOverlap(
  a: Pick<CanvasMemoItem, 'x' | 'y' | 'width' | 'height'>,
  b: Pick<CanvasMemoItem, 'x' | 'y' | 'width' | 'height'>,
  gap: number,
): boolean {
  return (
    a.x < b.x + b.width + gap &&
    a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap &&
    a.y + a.height + gap > b.y
  );
}

function findNonOverlappingSpot(
  items: CanvasMemoItem[],
  width: number,
  height: number,
  boardWidth: number,
  gap: number,
): { x: number; y: number } {
  if (items.length === 0) {
    return { x: CANVAS_PADDING, y: CANVAS_PADDING };
  }
  const right = boardWidth > 0 ? Math.max(CANVAS_PADDING + width, boardWidth - CANVAS_PADDING) : Infinity;
  const xs = Array.from(new Set([CANVAS_PADDING, ...items.map((item) => item.x + item.width + gap)])).sort(
    (a, b) => a - b,
  );
  const ys = Array.from(new Set([CANVAS_PADDING, ...items.map((item) => item.y + item.height + gap)])).sort(
    (a, b) => a - b,
  );

  for (const y of ys) {
    for (const x of xs) {
      if (x > CANVAS_PADDING && x + width > right) continue;
      const candidate = { x, y, width, height };
      if (!items.some((item) => rectsOverlap(candidate, item, gap))) {
        return { x, y };
      }
    }
  }

  return {
    x: CANVAS_PADDING,
    y: Math.max(CANVAS_PADDING, ...items.map((item) => item.y + item.height + gap)),
  };
}

export function updateCanvasItemGeometry(
  items: CanvasMemoItem[],
  memoId: MemoId,
  patch: Partial<Pick<CanvasMemoItem, 'x' | 'y' | 'width' | 'height'>>,
): CanvasMemoItem[] {
  return items.map((item) => {
    if (item.memoId !== memoId) return item;
    return {
      ...item,
      ...clampCardGeometry({
        x: patch.x ?? item.x,
        y: patch.y ?? item.y,
        width: patch.width ?? item.width,
        height: patch.height ?? item.height,
      }),
    };
  });
}

export function bringCanvasItemToFront(items: CanvasMemoItem[], memoId: MemoId): CanvasMemoItem[] {
  const target = items.find((i) => i.memoId === memoId);
  if (!target) return items;
  const maxZ = items.reduce((m, i) => Math.max(m, i.zIndex), 0);
  if (target.zIndex === maxZ && items.filter((i) => i.zIndex === maxZ).length === 1) {
    return items;
  }
  const bumped = items.map((item) =>
    item.memoId === memoId ? { ...item, zIndex: maxZ + 1 } : item,
  );
  // Keep zIndex compact so it never collides with modal overlays (z-50)
  if (maxZ + 1 > 20) {
    const sorted = [...bumped].sort((a, b) => a.zIndex - b.zIndex);
    const rankMap = new Map(sorted.map((item, idx) => [item.memoId, idx + 1]));
    return bumped.map((item) => ({ ...item, zIndex: rankMap.get(item.memoId) ?? 1 }));
  }
  return bumped;
}

export function removeCanvasItem(items: CanvasMemoItem[] | undefined, memoId: MemoId): CanvasMemoItem[] {
  if (!items) return [];
  return items.filter((item) => item.memoId !== memoId);
}

function closestFreeCanvasPosition(
  item: CanvasMemoItem,
  obstacles: CanvasMemoItem[],
  gap: number,
  right = Infinity,
  preferred = item,
): CanvasMemoItem {
  if (!obstacles.some(other => rectsOverlap(item, other, gap))) return item;
  const xs = new Set([item.x, CANVAS_PADDING, ...obstacles.flatMap(other => [other.x + other.width + gap, other.x - item.width - gap])]);
  const ys = new Set([item.y, CANVAS_PADDING, ...obstacles.flatMap(other => [other.y + other.height + gap, other.y - item.height - gap])]);
  const candidates: CanvasMemoItem[] = [];
  for (const x of xs) for (const y of ys) {
    const candidate = { ...item, x, y };
    if (x < 0 || y < 0 || x + item.width > right || obstacles.some(other => rectsOverlap(candidate, other, gap))) continue;
    candidates.push(candidate);
  }
  candidates.sort((a, b) =>
    (Math.abs(a.x - preferred.x) + Math.abs(a.y - preferred.y)) - (Math.abs(b.x - preferred.x) + Math.abs(b.y - preferred.y)) || a.y - b.y || a.x - b.x);
  return candidates[0] ?? { ...item, x: CANVAS_PADDING, y: Math.max(CANVAS_PADDING, ...obstacles.map(other => other.y + other.height + gap)) };
}

/** Keep unaffected geometry. Reposition only overflowing/overlapping cards, with optional priority anchor. */
export function resolveCanvasOverlaps(
  items: CanvasMemoItem[],
  boardWidth?: number,
  gap = 12,
  priorityMemoId?: MemoId,
): CanvasMemoItem[] {
  const bounded = boardWidth !== undefined;
  const right = Math.max(1, (boardWidth ?? Infinity) - CANVAS_PADDING);
  const fits = (a: CanvasMemoItem) => a.x >= 0 && a.x + a.width <= right;
  const settled: CanvasMemoItem[] = [];
  // Priority card (actively moved/resized/dropped) settles first; in-bounds cards anchor viewport projection.
  const ordered = [...items].sort((a, b) =>
    (priorityMemoId ? Number(a.memoId !== priorityMemoId) - Number(b.memoId !== priorityMemoId) : 0) ||
    (bounded ? Number(!fits(a)) - Number(!fits(b)) : 0) ||
    a.y - b.y ||
    a.x - b.x ||
    a.memoId.localeCompare(b.memoId));
  for (const original of ordered) {
    const width = bounded ? Math.min(original.width, Math.max(1, right - CANVAS_PADDING)) : original.width;
    const next = closestFreeCanvasPosition(
      { ...original, width, x: bounded ? Math.max(0, Math.min(original.x, right - width)) : original.x },
      settled, gap, right, original,
    );
    settled.push(next);
  }
  const byId = new Map(settled.map(item => [item.memoId, item]));
  return items.map(item => byId.get(item.memoId)!);
}

/** Shallow contact holds neighbors still. Deeper intent enables pushing for this gesture. */
export function moveCanvasWithResistance(
  items: CanvasMemoItem[],
  memoId: MemoId,
  x: number,
  y: number,
  gap = 12,
  pushActivated = false,
  canStartPush = true,
): { items: CanvasMemoItem[]; pushActivated: boolean } {
  const moved = updateCanvasItemGeometry(items, memoId, { x, y });
  const active = moved.find(item => item.memoId === memoId);
  if (!active) return { items, pushActivated };
  const neighbors = moved.filter(item => item.memoId !== memoId);
  const collisions = neighbors.filter(other => rectsOverlap(active, other, gap));
  if (collisions.length === 0) return { items: moved, pushActivated };
  const deepContact = collisions.some(other => Math.min(
    active.x + active.width + gap - other.x,
    other.x + other.width + gap - active.x,
    active.y + active.height + gap - other.y,
    other.y + other.height + gap - active.y,
  ) > CANVAS_PUSH_RESISTANCE);
  if (pushActivated || (canStartPush && deepContact)) {
    return { items: resolveCanvasOverlaps(moved, undefined, gap, memoId), pushActivated: true };
  }
  const held = closestFreeCanvasPosition(active, neighbors, gap);
  return { items: moved.map(item => item.memoId === memoId ? held : item), pushActivated: false };
}

/** Auto-arrange cards cleanly without gaps or overlaps while preserving every card's custom width and height. */
export function packCanvasPreservingSizes(
  items: CanvasMemoItem[],
  boardWidth: number,
  gap = 12,
): CanvasMemoItem[] {
  if (items.length === 0) return [];
  const safeGap = Math.max(8, gap);
  const settled: CanvasMemoItem[] = [];
  const ordered = [...items].sort(
    (a, b) => Math.round(a.y / 32) - Math.round(b.y / 32) || a.x - b.x || a.memoId.localeCompare(b.memoId),
  );
  for (const item of ordered) {
    const pos = findNonOverlappingSpot(settled, item.width, item.height, boardWidth, safeGap);
    settled.push({ ...item, x: pos.x, y: pos.y });
  }
  const byId = new Map(settled.map((item) => [item.memoId, item]));
  return items.map((item) => byId.get(item.memoId)!);
}

/** Viewport-only projection: fits overflowing cards on narrow screens without mutating canonical coordinates. */
export function projectCanvasToViewport(items: CanvasMemoItem[], boardWidth: number, gap = 12): CanvasMemoItem[] {
  if (boardWidth <= 0 || items.every(item => item.x + item.width <= boardWidth - CANVAS_PADDING)) return items;
  return resolveCanvasOverlaps(items, boardWidth, gap);
}
