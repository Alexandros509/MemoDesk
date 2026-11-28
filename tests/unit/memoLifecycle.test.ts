import { describe, expect, it } from 'vitest';
import {
  archiveMemoEntity,
  createNewMemo,
  extractPlainText,
  filterAndSortMemos,
  isPristineEmptyMemo,
  isStrictlyEmptyMemo,
  restoreMemoEntity,
  trashMemoEntity,
  updateMemoEntity,
} from '@/domain/services/memoLifecycle';
import { asDeviceId, asWorkspaceId } from '@/domain/value-objects/ids';

describe('memoLifecycle domain service', () => {
  const device = asDeviceId('pc-1');
  const ws = asWorkspaceId('ws-work');

  it('strips markdown syntax cleanly for search plainText', () => {
    const md = '### 회의록\n- [x] **핵심** 기능 `SPEC` 확인\n- [링크](https://example.com)';
    expect(extractPlainText(md)).toBe('회의록\n핵심 기능 SPEC 확인\n링크');
  });

  it('transitions active -> archived -> trashed -> restored while preserving color and incrementing revision', () => {
    const m0 = createNewMemo({
      title: '아이디어',
      contentMd: '- [ ] 테스트',
      color: 'butter',
      tags: ['기획'],
      originWorkspaceId: ws,
      deviceId: device,
      now: 1000,
    });
    expect(m0.status).toBe('active');
    expect(m0.revision).toBe(1);

    const m1 = updateMemoEntity(m0, { contentMd: '- [x] 완료됨' }, device, 2000);
    expect(m1.revision).toBe(2);
    expect(m1.plainText).toBe('완료됨');

    const m2 = archiveMemoEntity(m1, device, 3000);
    expect(m2.status).toBe('archived');
    expect(m2.color).toBe('butter');

    const m3 = trashMemoEntity(m2, device, 4000);
    expect(m3.status).toBe('trashed');
    expect(m3.deletedAt).toBe(4000);

    const m4 = restoreMemoEntity(m3, device, 5000);
    expect(m4.status).toBe('active');
    expect(m4.deletedAt).toBeNull();
    expect(m4.color).toBe('butter');
    expect(m4.originWorkspaceId).toBe(ws);
  });

  it('filters by tab, title/body/tag query, and sorts by updated or title', () => {
    const a = createNewMemo({ title: '나 메모', contentMd: '본문 alpha', tags: ['긴급'], originWorkspaceId: ws, deviceId: device, now: 100 });
    const b = createNewMemo({ title: '가 메모', contentMd: '본문 beta', tags: ['일반'], originWorkspaceId: ws, deviceId: device, now: 200 });
    const c = archiveMemoEntity(
      createNewMemo({ title: '보관 메모', contentMd: 'archive', originWorkspaceId: ws, deviceId: device, now: 300 }),
      device,
      300,
    );

    expect(filterAndSortMemos([a, b, c], { tab: 'all', query: '', sortBy: 'updated' }).map((m) => m.id)).toEqual([b.id, a.id]);
    expect(filterAndSortMemos([a, b, c], { tab: 'all', query: '', sortBy: 'title' }).map((m) => m.id)).toEqual([b.id, a.id]);
    expect(filterAndSortMemos([a, b, c], { tab: 'all', query: '긴급', sortBy: 'updated' }).map((m) => m.id)).toEqual([a.id]);
    expect(filterAndSortMemos([a, b, c], { tab: 'archived', query: '', sortBy: 'updated' }).map((m) => m.id)).toEqual([c.id]);
  });

  it('strictly guards pristine empty memo detection to avoid accidental loss', () => {
    const pristine = createNewMemo({ originWorkspaceId: ws, deviceId: device, now: 100 });
    expect(isStrictlyEmptyMemo(pristine)).toBe(true);
    expect(isPristineEmptyMemo(pristine)).toBe(true);

    const tagged = createNewMemo({ tags: ['보관'], originWorkspaceId: ws, deviceId: device, now: 100 });
    expect(isStrictlyEmptyMemo(tagged)).toBe(false);
    expect(isPristineEmptyMemo(tagged)).toBe(false);

    const checklistOnly = createNewMemo({ contentMd: '- [ ] ', originWorkspaceId: ws, deviceId: device, now: 100 });
    expect(isStrictlyEmptyMemo(checklistOnly)).toBe(false);
    expect(isPristineEmptyMemo(checklistOnly)).toBe(false);

    // Memo that previously held text and was cleared has revision > 1 -> protected via Trash
    const written = updateMemoEntity(pristine, { title: '중요', contentMd: '비밀 메모' }, device, 200);
    const cleared = updateMemoEntity(written, { title: '', contentMd: '' }, device, 300);
    expect(isStrictlyEmptyMemo(cleared)).toBe(true);
    expect(isPristineEmptyMemo(cleared)).toBe(false);
  });
});
