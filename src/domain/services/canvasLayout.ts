import type { CanvasMemoItem, Memo } from '../models/types';
import type { MemoId } from '../value-objects/ids';

export const MIN_CARD_WIDTH = 200;
export const MAX_CARD_WIDTH = 960;
export const MIN_CARD_HEIGHT = 124;
export const MAX_CARD_HEIGHT = 900;
export const DEFAULT_CARD_WIDTH = 280;
export const CANVAS_PADDING = 14;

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
  const rawLines = (memo.contentMd || '').replace(/\r\n/g, '\n').split('\n');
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
    if (memo && memo.status === 'active' && !seen.has(id)) {
      seen.add(id);
      activeOrderedMemos.push(memo);
    }
  }

  if (!existing || existing.length === 0) {
    return packMasonryCanvasItems(activeOrderedMemos, boardWidth, gap, undefined, true);
  }

  // Keep existing items that are still active
  const kept = existing.filter((item) => {
    const memo = memos[item.memoId];
    return Boolean(memo && memo.status === 'active');
  });

  const keptIds = new Set(kept.map((item) => item.memoId));
  let maxZ = kept.reduce((max, item) => Math.max(max, item.zIndex), 0);
  const result = [...kept];

  for (const memo of activeOrderedMemos) {
    if (keptIds.has(memo.id)) continue;
    maxZ += 1;
    const width = DEFAULT_CARD_WIDTH;
    const height = estimateNaturalMemoHeight(memo, width);

    if (preferredPosition && preferredPosition.memoId === memo.id) {
      result.push({
        memoId: memo.id,
        ...clampCardGeometry({ x: preferredPosition.x, y: preferredPosition.y, width, height }),
        zIndex: maxZ,
      });
      continue;
    }

    // Place new card neatly in the next open spot without hiding behind existing cards
    const pos = findNextOpenCanvasSpot(result, width, boardWidth, Math.max(8, gap));
    result.push({
      memoId: memo.id,
      ...clampCardGeometry({ x: pos.x, y: pos.y, width, height }),
      zIndex: maxZ,
    });
  }

  return result;
}

function findNextOpenCanvasSpot(
  items: CanvasMemoItem[],
  cardWidth: number,
  boardWidth: number,
  gap: number,
): { x: number; y: number } {
  if (items.length === 0) {
    return { x: CANVAS_PADDING, y: CANVAS_PADDING };
  }
  const usableWidth = Math.max(cardWidth, boardWidth - CANVAS_PADDING * 2);
  const cols = Math.max(1, Math.min(6, Math.floor((usableWidth + gap) / (cardWidth + gap))));
  const slotWidth = Math.max(cardWidth, Math.floor((usableWidth - gap * (cols - 1)) / cols));
  const colBottoms = new Array<number>(cols).fill(CANVAS_PADDING);

  for (const item of items) {
    const colIdx = Math.max(
      0,
      Math.min(cols - 1, Math.floor((item.x + item.width / 2 - CANVAS_PADDING) / (slotWidth + gap))),
    );
    colBottoms[colIdx] = Math.max(colBottoms[colIdx] ?? CANVAS_PADDING, item.y + item.height + gap);
  }

  let bestCol = 0;
  for (let c = 1; c < cols; c += 1) {
    if ((colBottoms[c] ?? 0) < (colBottoms[bestCol] ?? 0)) {
      bestCol = c;
    }
  }

  return {
    x: CANVAS_PADDING + bestCol * (slotWidth + gap),
    y: colBottoms[bestCol] ?? CANVAS_PADDING,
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

/** Keep unaffected geometry. Reposition only overflowing/overlapping cards, with stable ordering. */
export function resolveCanvasOverlaps(items: CanvasMemoItem[], boardWidth?: number, gap = 12): CanvasMemoItem[] {
  const bounded = boardWidth !== undefined;
  const right = Math.max(1, (boardWidth ?? Infinity) - CANVAS_PADDING);
  const overlaps = (a: CanvasMemoItem, b: CanvasMemoItem) =>
    a.x < b.x + b.width + gap && a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;
  const fits = (a: CanvasMemoItem) => a.x >= 0 && a.x + a.width <= right;
  const settled: CanvasMemoItem[] = [];
  // In-bounds cards anchor the projection; overflowing cards move around them.
  const ordered = [...items].sort((a, b) =>
    (bounded ? Number(!fits(a)) - Number(!fits(b)) : 0) || a.y - b.y || a.x - b.x || a.memoId.localeCompare(b.memoId));
  for (const original of ordered) {
    const width = bounded ? Math.min(original.width, Math.max(1, right - CANVAS_PADDING)) : original.width;
    let next = { ...original, width, x: bounded ? Math.max(0, Math.min(original.x, right - width)) : original.x };
    if (settled.some(item => overlaps(next, item))) {
      const xs = [next.x, CANVAS_PADDING, ...settled.flatMap(item => [item.x + item.width + gap, item.x - width - gap])];
      const ys = [next.y, CANVAS_PADDING, ...settled.map(item => item.y + item.height + gap)];
      const candidates: CanvasMemoItem[] = [];
      for (const x of xs) for (const y of ys) {
        const candidate = { ...next, x, y };
        if (x < 0 || y < 0 || (bounded && !fits(candidate)) || settled.some(item => overlaps(candidate, item))) continue;
        candidates.push(candidate);
      }
      candidates.sort((a, b) =>
        (Math.abs(a.x - original.x) + Math.abs(a.y - original.y)) - (Math.abs(b.x - original.x) + Math.abs(b.y - original.y)) || a.y - b.y || a.x - b.x);
      next = candidates[0] ?? { ...next, x: CANVAS_PADDING, y: Math.max(CANVAS_PADDING, ...settled.map(item => item.y + item.height + gap)) };
    }
    settled.push(next);
  }
  const byId = new Map(settled.map(item => [item.memoId, item]));
  return items.map(item => byId.get(item.memoId)!);
}

/** Viewport-only projection: leaves valid manual overlaps/coordinates untouched until fitting is needed. */
export function projectCanvasToViewport(items: CanvasMemoItem[], boardWidth: number, gap = 12): CanvasMemoItem[] {
  if (boardWidth <= 0 || items.every(item => item.x + item.width <= boardWidth - CANVAS_PADDING)) return items;
  return resolveCanvasOverlaps(items, boardWidth, gap);
}
