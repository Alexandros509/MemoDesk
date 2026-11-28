import type { BuiltInPresetKey, LeafNode, SplitDirection, SplitNode } from '../models/types';
import { createLeafId, createSplitId, type LeafId, type MemoId, type SplitId } from '../value-objects/ids';

const MIN_RATIO = 0.18;
const MAX_RATIO = 0.82;

export function clampRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return 0.5;
  return Math.max(MIN_RATIO, Math.min(MAX_RATIO, Math.round(ratio * 1000) / 1000));
}

export function collectLeafMemoIds(root: SplitNode, acc: MemoId[] = []): MemoId[] {
  if (root.type === 'leaf') {
    if (root.memoId) acc.push(root.memoId);
    return acc;
  }
  collectLeafMemoIds(root.a, acc);
  collectLeafMemoIds(root.b, acc);
  return acc;
}

export function countLeaves(root: SplitNode): number {
  if (root.type === 'leaf') return 1;
  return countLeaves(root.a) + countLeaves(root.b);
}

export function findNodeById(root: SplitNode, id: LeafId | SplitId): SplitNode | null {
  if (root.id === id) return root;
  if (root.type === 'split') {
    return findNodeById(root.a, id) ?? findNodeById(root.b, id);
  }
  return null;
}

export function findLeafById(root: SplitNode, leafId: LeafId): LeafNode | null {
  const found = findNodeById(root, leafId);
  return found && found.type === 'leaf' ? found : null;
}

export function findFirstEmptyLeaf(root: SplitNode): LeafNode | null {
  if (root.type === 'leaf') {
    return root.memoId === null ? root : null;
  }
  return findFirstEmptyLeaf(root.a) ?? findFirstEmptyLeaf(root.b);
}

export function updateSplitRatio(root: SplitNode, splitId: SplitId, ratio: number): SplitNode {
  if (root.type === 'leaf') return root;
  if (root.id === splitId) {
    return { ...root, ratio: clampRatio(ratio) };
  }
  const nextA = updateSplitRatio(root.a, splitId, ratio);
  const nextB = updateSplitRatio(root.b, splitId, ratio);
  if (nextA === root.a && nextB === root.b) return root;
  return { ...root, a: nextA, b: nextB };
}

export function assignMemoToLeaf(root: SplitNode, leafId: LeafId, memoId: MemoId | null): SplitNode {
  if (root.type === 'leaf') {
    if (root.id === leafId) return { ...root, memoId };
    return root;
  }
  const nextA = assignMemoToLeaf(root.a, leafId, memoId);
  const nextB = assignMemoToLeaf(root.b, leafId, memoId);
  if (nextA === root.a && nextB === root.b) return root;
  return { ...root, a: nextA, b: nextB };
}

export function splitLeafWithMemo(
  root: SplitNode,
  leafId: LeafId,
  dir: SplitDirection,
  newMemoId: MemoId | null,
): SplitNode {
  if (root.type === 'leaf') {
    if (root.id !== leafId) return root;
    return {
      type: 'split',
      id: createSplitId(),
      dir,
      ratio: 0.5,
      a: root,
      b: { type: 'leaf', id: createLeafId(), memoId: newMemoId },
    };
  }
  const nextA = splitLeafWithMemo(root.a, leafId, dir, newMemoId);
  const nextB = splitLeafWithMemo(root.b, leafId, dir, newMemoId);
  if (nextA === root.a && nextB === root.b) return root;
  return { ...root, a: nextA, b: nextB };
}

export function appendMemoToTree(root: SplitNode, memoId: MemoId): SplitNode {
  const existing = collectLeafMemoIds(root);
  if (existing.includes(memoId)) return root;

  const empty = findFirstEmptyLeaf(root);
  if (empty) {
    return assignMemoToLeaf(root, empty.id, memoId);
  }
  return {
    type: 'split',
    id: createSplitId(),
    dir: 'row',
    ratio: 0.62,
    a: root,
    b: { type: 'leaf', id: createLeafId(), memoId },
  };
}

export function swapLeafMemos(root: SplitNode, leafIdA: LeafId, leafIdB: LeafId): SplitNode {
  if (leafIdA === leafIdB) return root;
  const nodeA = findNodeById(root, leafIdA);
  const nodeB = findNodeById(root, leafIdB);
  if (!nodeA || !nodeB || nodeA.type !== 'leaf' || nodeB.type !== 'leaf') return root;
  const memoA = nodeA.memoId;
  const memoB = nodeB.memoId;
  const step1 = assignMemoToLeaf(root, leafIdA, memoB);
  return assignMemoToLeaf(step1, leafIdB, memoA);
}

export function closeLeaf(root: SplitNode, leafId: LeafId, collapseSlot: boolean): SplitNode {
  if (root.type === 'leaf') {
    if (root.id === leafId) return { ...root, memoId: null };
    return root;
  }
  if (collapseSlot) {
    if (root.a.type === 'leaf' && root.a.id === leafId) return root.b;
    if (root.b.type === 'leaf' && root.b.id === leafId) return root.a;
  }
  const nextA = closeLeaf(root.a, leafId, collapseSlot);
  const nextB = closeLeaf(root.b, leafId, collapseSlot);
  if (nextA === root.a && nextB === root.b) return root;
  return { ...root, a: nextA, b: nextB };
}

export function clearMemoFromTree(root: SplitNode, memoId: MemoId): SplitNode {
  if (root.type === 'leaf') {
    return root.memoId === memoId ? { ...root, memoId: null } : root;
  }
  const nextA = clearMemoFromTree(root.a, memoId);
  const nextB = clearMemoFromTree(root.b, memoId);
  if (nextA === root.a && nextB === root.b) return root;
  return { ...root, a: nextA, b: nextB };
}

/**
 * Counts how many leaves are empty (`memoId === null` or pointing to an inactive/missing memo).
 */
export function countEmptyLeaves(
  root: SplitNode,
  isActiveMemo?: (memoId: MemoId) => boolean,
): number {
  if (root.type === 'leaf') {
    if (!root.memoId) return 1;
    if (isActiveMemo && !isActiveMemo(root.memoId)) return 1;
    return 0;
  }
  return countEmptyLeaves(root.a, isActiveMemo) + countEmptyLeaves(root.b, isActiveMemo);
}

/**
 * Collapses all empty leaves (`memoId === null` or inactive memo) in a single pass
 * so remaining active memos expand to fill the workspace cleanly.
 * If every leaf in the tree is empty, collapses down to a single clean empty leaf.
 */
export function pruneEmptyLeaves(
  root: SplitNode,
  isActiveMemo?: (memoId: MemoId) => boolean,
): SplitNode {
  function walk(node: SplitNode): SplitNode | null {
    if (node.type === 'leaf') {
      if (!node.memoId) return null;
      if (isActiveMemo && !isActiveMemo(node.memoId)) return null;
      return node;
    }
    const nextA = walk(node.a);
    const nextB = walk(node.b);
    if (!nextA && !nextB) return null;
    if (!nextA) return nextB;
    if (!nextB) return nextA;
    if (nextA === node.a && nextB === node.b) return node;
    return { ...node, a: nextA, b: nextB };
  }

  const pruned = walk(root);
  if (pruned) return pruned;
  if (root.type === 'leaf') {
    return root.memoId === null ? root : { ...root, memoId: null };
  }
  return { type: 'leaf', id: createLeafId(), memoId: null };
}

export function applyBuiltInPreset(preset: BuiltInPresetKey, memoIds: MemoId[]): SplitNode {
  const m = (idx: number): MemoId | null => memoIds[idx] ?? null;

  switch (preset) {
    case '2col':
      return {
        type: 'split',
        id: createSplitId(),
        dir: 'row',
        ratio: 0.5,
        a: { type: 'leaf', id: createLeafId(), memoId: m(0) },
        b: { type: 'leaf', id: createLeafId(), memoId: m(1) },
      };
    case '3col':
      return {
        type: 'split',
        id: createSplitId(),
        dir: 'row',
        ratio: 0.333,
        a: { type: 'leaf', id: createLeafId(), memoId: m(0) },
        b: {
          type: 'split',
          id: createSplitId(),
          dir: 'row',
          ratio: 0.5,
          a: { type: 'leaf', id: createLeafId(), memoId: m(1) },
          b: { type: 'leaf', id: createLeafId(), memoId: m(2) },
        },
      };
    case '2x2':
      return {
        type: 'split',
        id: createSplitId(),
        dir: 'col',
        ratio: 0.5,
        a: {
          type: 'split',
          id: createSplitId(),
          dir: 'row',
          ratio: 0.5,
          a: { type: 'leaf', id: createLeafId(), memoId: m(0) },
          b: { type: 'leaf', id: createLeafId(), memoId: m(1) },
        },
        b: {
          type: 'split',
          id: createSplitId(),
          dir: 'row',
          ratio: 0.5,
          a: { type: 'leaf', id: createLeafId(), memoId: m(2) },
          b: { type: 'leaf', id: createLeafId(), memoId: m(3) },
        },
      };
    case '1+2':
    default:
      return {
        type: 'split',
        id: createSplitId(),
        dir: 'row',
        ratio: 0.54,
        a: { type: 'leaf', id: createLeafId(), memoId: m(0) },
        b: {
          type: 'split',
          id: createSplitId(),
          dir: 'col',
          ratio: 0.52,
          a: { type: 'leaf', id: createLeafId(), memoId: m(1) },
          b: { type: 'leaf', id: createLeafId(), memoId: m(2) },
        },
      };
  }
}

export function extractSkeleton(root: SplitNode): SplitNode {
  if (root.type === 'leaf') {
    return { type: 'leaf', id: createLeafId(), memoId: null };
  }
  return {
    type: 'split',
    id: createSplitId(),
    dir: root.dir,
    ratio: clampRatio(root.ratio),
    a: extractSkeleton(root.a),
    b: extractSkeleton(root.b),
  };
}

export function hydrateSkeletonWithMemos(skeleton: SplitNode, memoIds: MemoId[]): SplitNode {
  let cursor = 0;
  function walk(node: SplitNode): SplitNode {
    if (node.type === 'leaf') {
      const memoId = memoIds[cursor] ?? null;
      cursor += 1;
      return { type: 'leaf', id: createLeafId(), memoId };
    }
    return {
      type: 'split',
      id: createSplitId(),
      dir: node.dir,
      ratio: clampRatio(node.ratio),
      a: walk(node.a),
      b: walk(node.b),
    };
  }
  return walk(skeleton);
}
