import { describe, expect, it } from 'vitest';
import type { Memo } from '@/domain/models/types';
import {
  bringCanvasItemToFront,
  ensureCanvasItemsForMemos,
  estimateNaturalMemoHeight,
  MIN_CARD_HEIGHT,
  MIN_CARD_WIDTH,
  packCanvasPreservingSizes,
  packMasonryCanvasItems,
  resolveCanvasOverlaps,
  moveCanvasWithResistance,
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
  const movingId = asMemoId('moving'), neighborId = asMemoId('neighbor');
  const contactLayout = () => [
    { memoId: movingId, x: 20, y: 20, width: 240, height: 200, zIndex: 1 },
    { memoId: neighborId, x: 280, y: 20, width: 240, height: 200, zIndex: 2 },
    { memoId: asMemoId('distant'), x: 20, y: 400, width: 240, height: 180, zIndex: 3 },
  ];

  it('resists shallow contact while preserving every neighbor and card size', () => {
    const base = contactLayout();
    const result = moveCanvasWithResistance(base, movingId, 40, 20);
    expect(result.pushActivated).toBe(false);
    expect(result.items[0]).toEqual({ ...base[0], x: 28 });
    expect(result.items.slice(1)).toEqual(base.slice(1));
    expect(base[0]!.x).toBe(20);
  });

  it('requires deeper contact to push and keeps the push phase latched until the gesture ends', () => {
    const base = contactLayout();
    const deep = moveCanvasWithResistance(base, movingId, 88, 20);
    expect(deep.pushActivated).toBe(true);
    expect(deep.items[0]!.x).toBe(88);
    expect(deep.items[1]!.x).toBe(340);
    expect(deep.items[2]).toEqual(base[2]);
    const back = moveCanvasWithResistance(base, movingId, 40, 20, 12, deep.pushActivated);
    expect(back.pushActivated).toBe(true);
    expect(back.items[1]!.x).toBe(292);
    const nextGesture = moveCanvasWithResistance(base, movingId, 40, 20);
    expect(nextGesture.items[1]).toEqual(base[1]);
  });

  it('resists vertical edge and corner contact without moving neighboring cards', () => {
    const [a, b] = contactLayout();
    const base = [a!, { ...b!, x: 20, y: 240 }];
    const vertical = moveCanvasWithResistance(base, movingId, 20, 40);
    expect(vertical.pushActivated).toBe(false);
    expect(vertical.items[0]!.y).toBe(28);
    expect(vertical.items[1]).toEqual(base[1]);
    const corner = moveCanvasWithResistance(contactLayout(), movingId, 40, 200);
    expect(corner.pushActivated).toBe(false);
    expect(corner.items[1]).toEqual(contactLayout()[1]);
  });

  it('does not start pushing unseen canonical neighbors when the visible pass has not activated pushing', () => {
    const base = [
      { memoId: movingId, x: 20, y: 20, width: 900, height: 200, zIndex: 1 },
      { memoId: neighborId, x: 932, y: 20, width: 280, height: 200, zIndex: 2 },
    ];
    const result = moveCanvasWithResistance(base, movingId, 56, 20, 12, false, false);
    expect(result.pushActivated).toBe(false);
    expect(result.items[1]).toEqual(base[1]);
    expect(result.items[0]!.x).toBe(20);
  });

  it('estimates hardbreak-separated notes at the same height as newline-separated notes', () => {
    const lines = Array.from({ length: 20 }, () => 'x');
    expect(estimateNaturalMemoHeight(makeMemo('html', lines.join('<br>')), 280))
      .toBe(estimateNaturalMemoHeight(makeMemo('plain', lines.join('\n')), 280));
    expect(estimateNaturalMemoHeight(makeMemo('literal', '`<br>`'), 280))
      .toBe(estimateNaturalMemoHeight(makeMemo('short', 'short'), 280));
  });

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

  it('never spawns or drops new memos overlapping wide cards and packs sizes cleanly on auto-arrange', () => {
    const m1 = makeMemo('wide', '넓은 카드');
    const m2 = makeMemo('new1', '새 카드 1');
    const m3 = makeMemo('drop1', '드롭 카드');
    const wide = { memoId: m1.id, x: 14, y: 14, width: 620, height: 220, zIndex: 1 };

    // Creating a new card beside a wide multi-column card must not overlap it
    const afterCreate = ensureCanvasItemsForMemos([wide], [m1.id, m2.id], { [m1.id]: m1, [m2.id]: m2 }, 960, 12);
    const created = afterCreate.find((i) => i.memoId === m2.id)!;
    expect(afterCreate.find((i) => i.memoId === m1.id)).toEqual(wide);
    const createOverlap =
      wide.x < created.x + created.width &&
      wide.x + wide.width > created.x &&
      wide.y < created.y + created.height &&
      wide.y + wide.height > created.y;
    expect(createOverlap).toBe(false);

    // Dropping directly onto an existing card keeps the dropped card anchored and pushes neighbors without overlap
    const afterDrop = ensureCanvasItemsForMemos(
      afterCreate,
      [m1.id, m2.id, m3.id],
      { [m1.id]: m1, [m2.id]: m2, [m3.id]: m3 },
      960,
      12,
      { memoId: m3.id, x: 20, y: 20 },
    );
    const dropped = afterDrop.find((i) => i.memoId === m3.id)!;
    expect(dropped.x).toBe(20);
    expect(dropped.y).toBe(20);
    for (let i = 0; i < afterDrop.length; i += 1) {
      for (let j = i + 1; j < afterDrop.length; j += 1) {
        const a = afterDrop[i]!;
        const b = afterDrop[j]!;
        expect(a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y).toBe(false);
      }
    }

    // Priority anchor keeps moved card in place while moving only collided card
    const moved = resolveCanvasOverlaps(
      [
        { ...wide, x: 40, y: 40 },
        { memoId: m2.id, x: 60, y: 60, width: 280, height: 180, zIndex: 2 },
      ],
      undefined,
      12,
      m2.id,
    );
    expect(moved[1]!.x).toBe(60);
    expect(moved[1]!.y).toBe(60);
    expect(
      moved[0]!.x < moved[1]!.x + moved[1]!.width &&
        moved[0]!.x + moved[0]!.width > moved[1]!.x &&
        moved[0]!.y < moved[1]!.y + moved[1]!.height &&
        moved[0]!.y + moved[0]!.height > moved[1]!.y,
    ).toBe(false);

    // Size-preserving auto-arrange packs gaps cleanly without resetting custom widths/heights
    const scattered = [
      { memoId: m1.id, x: 500, y: 400, width: 420, height: 260, zIndex: 1 },
      { memoId: m2.id, x: 20, y: 600, width: 280, height: 190, zIndex: 2 },
    ];
    const packed = packCanvasPreservingSizes(scattered, 1000, 12);
    expect(packed.map((i) => [i.width, i.height])).toEqual([
      [420, 260],
      [280, 190],
    ]);
    expect(packed.every((i) => i.y < 300)).toBe(true);
    expect(
      packed[0]!.x < packed[1]!.x + packed[1]!.width &&
        packed[0]!.x + packed[0]!.width > packed[1]!.x &&
        packed[0]!.y < packed[1]!.y + packed[1]!.height &&
        packed[0]!.y + packed[0]!.height > packed[1]!.y,
    ).toBe(false);
  });
});
