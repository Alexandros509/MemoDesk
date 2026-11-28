import { describe, expect, it } from 'vitest';
import {
  appendMemoToTree,
  applyBuiltInPreset,
  clampRatio,
  clearMemoFromTree,
  closeLeaf,
  collectLeafMemoIds,
  countEmptyLeaves,
  countLeaves,
  extractSkeleton,
  hydrateSkeletonWithMemos,
  pruneEmptyLeaves,
  splitLeafWithMemo,
  swapLeafMemos,
  updateSplitRatio,
} from '@/domain/services/splitTree';
import { asLeafId, asMemoId } from '@/domain/value-objects/ids';
import type { SplitNode } from '@/domain/models/types';

describe('splitTree domain service', () => {
  it('clamps split ratios safely within [0.18, 0.82]', () => {
    expect(clampRatio(0.01)).toBe(0.18);
    expect(clampRatio(0.99)).toBe(0.82);
    expect(clampRatio(0.5)).toBe(0.5);
    expect(clampRatio(Number.NaN)).toBe(0.5);
  });

  it('builds non-overlapping presets and preserves memo IDs', () => {
    const ids = [asMemoId('m1'), asMemoId('m2'), asMemoId('m3'), asMemoId('m4')];
    const grid = applyBuiltInPreset('2x2', ids);
    expect(countLeaves(grid)).toBe(4);
    expect(collectLeafMemoIds(grid)).toEqual(ids);

    const cols3 = applyBuiltInPreset('3col', ids.slice(0, 3));
    expect(countLeaves(cols3)).toBe(3);
    expect(collectLeafMemoIds(cols3)).toEqual(ids.slice(0, 3));
  });

  it('splits a leaf and collapses cleanly when closing', () => {
    const leaf1 = asLeafId('lf-1');
    const root: SplitNode = { type: 'leaf', id: leaf1, memoId: asMemoId('m1') };
    const split = splitLeafWithMemo(root, leaf1, 'row', asMemoId('m2'));

    expect(split.type).toBe('split');
    expect(countLeaves(split)).toBe(2);
    expect(collectLeafMemoIds(split)).toEqual([asMemoId('m1'), asMemoId('m2')]);

    // Closing leaf1 with collapseSlot=true collapses back to the sibling leaf
    const collapsed = closeLeaf(split, leaf1, true);
    expect(collapsed.type).toBe('leaf');
    expect(collectLeafMemoIds(collapsed)).toEqual([asMemoId('m2')]);
  });

  it('swaps two leaves and updates split ratios immutably', () => {
    const tree = applyBuiltInPreset('2col', [asMemoId('m1'), asMemoId('m2')]);
    if (tree.type !== 'split' || tree.a.type !== 'leaf' || tree.b.type !== 'leaf') {
      throw new Error('expected 2col split');
    }
    const swapped = swapLeafMemos(tree, tree.a.id, tree.b.id);
    expect(collectLeafMemoIds(swapped)).toEqual([asMemoId('m2'), asMemoId('m1')]);

    const resized = updateSplitRatio(swapped, tree.id, 0.72);
    expect(resized.type === 'split' ? resized.ratio : 0).toBe(0.72);
  });

  it('extracts pure layout skeleton and rehydrates with current memos', () => {
    const tree = applyBuiltInPreset('1+2', [asMemoId('m1'), asMemoId('m2'), asMemoId('m3')]);
    const skeleton = extractSkeleton(tree);
    expect(collectLeafMemoIds(skeleton)).toEqual([]);
    expect(countLeaves(skeleton)).toBe(3);

    const hydrated = hydrateSkeletonWithMemos(skeleton, [asMemoId('x1'), asMemoId('x2')]);
    expect(collectLeafMemoIds(hydrated)).toEqual([asMemoId('x1'), asMemoId('x2')]);
  });

  it('appends into an empty leaf before splitting and clears deleted memo references', () => {
    const tree = applyBuiltInPreset('2col', [asMemoId('m1')]);
    const appended = appendMemoToTree(tree, asMemoId('m2'));
    expect(countLeaves(appended)).toBe(2);
    expect(collectLeafMemoIds(appended)).toEqual([asMemoId('m1'), asMemoId('m2')]);

    const cleared = clearMemoFromTree(appended, asMemoId('m2'));
    expect(collectLeafMemoIds(cleared)).toEqual([asMemoId('m1')]);
  });

  it('prunes all empty and inactive leaves at once while preserving one clean slot when all are empty', () => {
    const grid = applyBuiltInPreset('2x2', [asMemoId('m1'), asMemoId('m2')]);
    expect(countLeaves(grid)).toBe(4);
    expect(countEmptyLeaves(grid)).toBe(2);

    const pruned = pruneEmptyLeaves(grid);
    expect(countLeaves(pruned)).toBe(2);
    expect(countEmptyLeaves(pruned)).toBe(0);
    expect(collectLeafMemoIds(pruned)).toEqual([asMemoId('m1'), asMemoId('m2')]);

    // Inactive/trashed memo reference is treated as empty too
    const activeSet = new Set([asMemoId('m1')]);
    const prunedInactive = pruneEmptyLeaves(grid, (id) => activeSet.has(id));
    expect(countLeaves(prunedInactive)).toBe(1);
    expect(collectLeafMemoIds(prunedInactive)).toEqual([asMemoId('m1')]);

    // All empty -> collapses down to a single clean empty leaf
    const allEmpty = applyBuiltInPreset('2x2', []);
    const collapsed = pruneEmptyLeaves(allEmpty);
    expect(collapsed.type).toBe('leaf');
    expect(countLeaves(collapsed)).toBe(1);
    expect(collectLeafMemoIds(collapsed)).toEqual([]);
  });
});
