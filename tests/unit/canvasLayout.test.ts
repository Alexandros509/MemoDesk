import { describe, expect, it } from 'vitest';
import type { Memo } from '@/domain/models/types';
import {
  bringCanvasItemToFront,
  ensureCanvasItemsForMemos,
  estimateNaturalMemoHeight,
  MIN_CARD_HEIGHT,
  MIN_CARD_WIDTH,
  packMasonryCanvasItems,
  updateCanvasItemGeometry,
} from '@/domain/services/canvasLayout';
import { asDeviceId, asMemoId, asRevision, asWorkspaceId } from '@/domain/value-objects/ids';

function makeMemo(id: string, contentMd: string): Memo {
  return {
    id: asMemoId(id),
    title: `메모 ${id}`,
    contentMd,
    plainText: contentMd,
    color: 'butter',
    tags: [],
    status: 'active',
    revision: asRevision(1),
    createdAt: 1000,
    updatedAt: 2000,
    deletedAt: null,
    originWorkspaceId: asWorkspaceId('ws-work'),
    updatedByDevice: asDeviceId('pc-1'),
  };
}

describe('canvasLayout pure domain service', () => {
  it('estimates taller natural heights for longer notes than compact short notes', () => {
    const shortMemo = makeMemo('m-short', '짧은 한 줄 메모');
    const longMemo = makeMemo(
      'm-long',
      Array.from({ length: 12 }, (_, i) => `- [ ] 항목 ${i + 1} 상세 내용 작성`).join('\n'),
    );

    const shortH = estimateNaturalMemoHeight(shortMemo, 280);
    const longH = estimateNaturalMemoHeight(longMemo, 280);
    expect(longH).toBeGreaterThan(shortH + 120);
  });

  it('packs memos into non-overlapping variable-height Masonry columns', () => {
    const memos = [
      makeMemo('m1', '짧음'),
      makeMemo('m2', '줄1\n줄2\n줄3\n줄4\n줄5\n줄6\n줄7\n줄8'),
      makeMemo('m3', '중간\n줄2\n줄3'),
      makeMemo('m4', '새로운 메모\n추가 항목'),
    ];

    const packed = packMasonryCanvasItems(memos, 1200, 12);
    expect(packed).toHaveLength(4);

    // Verify zero pairwise overlap across all placed cards
    for (let i = 0; i < packed.length; i += 1) {
      for (let j = i + 1; j < packed.length; j += 1) {
        const a = packed[i]!;
        const b = packed[j]!;
        const overlapsX = a.x < b.x + b.width && a.x + a.width > b.x;
        const overlapsY = a.y < b.y + b.height && a.y + a.height > b.y;
        expect(overlapsX && overlapsY).toBe(false);
      }
    }
  });

  it('preserves customized card positions/sizes while placing newly opened memos', () => {
    const m1 = makeMemo('m1', '첫 번째');
    const m2 = makeMemo('m2', '두 번째');
    const existing = [
      { memoId: m1.id, x: 48, y: 64, width: 420, height: 310, zIndex: 1 },
    ];

    const result = ensureCanvasItemsForMemos(
      existing,
      [m1.id, m2.id],
      { [m1.id]: m1, [m2.id]: m2 },
      1200,
      12,
    );

    expect(result).toHaveLength(2);
    expect(result[0]).toEqual(existing[0]);
    expect(result[1]?.memoId).toBe(m2.id);
  });

  it('clamps card geometry bounds and normalizes z-index cleanly', () => {
    const m1 = asMemoId('m1');
    const m2 = asMemoId('m2');
    const items = [
      { memoId: m1, x: 10, y: 10, width: 300, height: 200, zIndex: 1 },
      { memoId: m2, x: 340, y: 10, width: 300, height: 200, zIndex: 25 },
    ];

    const resized = updateCanvasItemGeometry(items, m1, { x: -50, y: -10, width: 80, height: 40 });
    expect(resized[0]?.x).toBe(0);
    expect(resized[0]?.y).toBe(0);
    expect(resized[0]?.width).toBe(MIN_CARD_WIDTH);
    expect(resized[0]?.height).toBe(MIN_CARD_HEIGHT);

    const fronted = bringCanvasItemToFront(resized, m1);
    const z1 = fronted.find((i) => i.memoId === m1)?.zIndex ?? 0;
    const z2 = fronted.find((i) => i.memoId === m2)?.zIndex ?? 0;
    expect(z1).toBeGreaterThan(z2);
    expect(z1).toBeLessThanOrEqual(20);
  });
});
