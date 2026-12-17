import { describe, expect, it } from 'vitest';
import {
  archiveMemoEntity,
  createNewMemo,
  extractPlainText,
  filterAndSortMemos,
  isMemoOpenable,
  isPristineEmptyMemo,
  isStrictlyEmptyMemo,
  isTrashBlankMemo,
  restoreMemoEntity,
  trashMemoEntity,
  updateMemoEntity,
} from '@/domain/services/memoLifecycle';
import { asDeviceId, asWorkspaceId } from '@/domain/value-objects/ids';

describe('memoLifecycle domain service', () => {
  const device = asDeviceId('pc-1');
  const ws = asWorkspaceId('ws-work');

  it('strips markdown syntax cleanly for search plainText', () => {
    const md = '### 회의록\n> 인용 문장\n---\n- [x] **핵심** ~~삭제됨~~ 기능 `SPEC` 확인\n- [링크](https://example.com)\n2\\*3\\*4 \\# 일반태그';
    expect(extractPlainText(md)).toBe('회의록\n인용 문장\n핵심 삭제됨 기능 SPEC 확인\n링크\n2*3*4 # 일반태그');
  });

  it('shows preserved spacing as line breaks in previews without stripping literal HTML in code or escaped text', () => {
    expect(extractPlainText('first<br><br>last\n\n<p></p>')).toBe('first\n\nlast');
    expect(extractPlainText('`<br>` and \\<p>\\</p>')).toBe('<br> and <p></p>');
    for (const code of ['```html\n<br>\n<p></p>\n```', '~~~html\n<br>\n<p></p>\n~~~', '```\n<br>\n<p></p>']) {
      expect(extractPlainText(code)).toContain('<br>');
      expect(extractPlainText(code)).toContain('<p></p>');
    }
  });

  it('still treats a note containing only preserved empty paragraphs as blank', () => {
    const memo = createNewMemo({ contentMd: '<p></p>\n\n<p></p>\n\n<br>', originWorkspaceId: ws, deviceId: device });
    expect(memo.plainText).toBe('');
    expect(isStrictlyEmptyMemo(memo)).toBe(true);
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

  it('strictly guards pristine empty & blank-checklist memo detection to avoid accidental loss', () => {
    const pristine = createNewMemo({ originWorkspaceId: ws, deviceId: device, now: 100 });
    expect(isStrictlyEmptyMemo(pristine)).toBe(true);
    expect(isPristineEmptyMemo(pristine)).toBe(true);
    expect(pristine.hasEverHadContent).toBe(false);

    // Untouched empty checklist template (`- [ ] `) -> also pristine empty
    const blankChecklist = createNewMemo({
      contentMd: '- [ ] ',
      originWorkspaceId: ws,
      deviceId: device,
      now: 100,
    });
    expect(isStrictlyEmptyMemo(blankChecklist)).toBe(true);
    expect(isPristineEmptyMemo(blankChecklist)).toBe(true);

    // Toggling checklist on an untouched blank memo still has never held real content
    const toggledBlank = updateMemoEntity(pristine, { contentMd: '- [ ] \n- [ ] ' }, device, 150);
    expect(toggledBlank.hasEverHadContent).toBe(false);
    expect(isPristineEmptyMemo(toggledBlank)).toBe(true);

    // Checking a box or adding a tag counts as meaningful content -> protected
    const checkedBox = updateMemoEntity(blankChecklist, { contentMd: '- [x] ' }, device, 160);
    expect(checkedBox.hasEverHadContent).toBe(true);
    expect(isPristineEmptyMemo(checkedBox)).toBe(false);

    const tagged = createNewMemo({ tags: ['보관'], originWorkspaceId: ws, deviceId: device, now: 100 });
    expect(isStrictlyEmptyMemo(tagged)).toBe(false);
    expect(isPristineEmptyMemo(tagged)).toBe(false);

    // Memo that previously held text and was cleared back to empty or `- [ ] ` -> protected via Trash
    const written = updateMemoEntity(blankChecklist, { contentMd: '- [ ] 장보기' }, device, 200);
    expect(written.hasEverHadContent).toBe(true);
    const clearedBack = updateMemoEntity(written, { title: '', contentMd: '- [ ] ' }, device, 300);
    expect(clearedBack.hasEverHadContent).toBe(true);
    expect(isStrictlyEmptyMemo(clearedBack)).toBe(true);
    expect(isPristineEmptyMemo(clearedBack)).toBe(false);

    // Inside Trash, cleared blank memos and empty checked checkboxes are eligible for 1-click blank cleanup
    const trashedBlank = trashMemoEntity(clearedBack, device, 350);
    expect(isTrashBlankMemo(trashedBlank)).toBe(true);
    const trashedCheckedBlank = trashMemoEntity(checkedBox, device, 360);
    expect(isTrashBlankMemo(trashedCheckedBlank)).toBe(true);
    const trashedWithText = trashMemoEntity(written, device, 370);
    expect(isTrashBlankMemo(trashedWithText)).toBe(false);
    // Active memos are never matched by isTrashBlankMemo
    expect(isTrashBlankMemo(pristine)).toBe(false);
  });

  it('treats both active and archived memos as board-openable while excluding trashed or missing memos', () => {
    const active = createNewMemo({ title: '활성', originWorkspaceId: ws, deviceId: device, now: 100 });
    const archived = archiveMemoEntity(active, device, 200);
    const trashed = trashMemoEntity(archived, device, 300);

    expect(isMemoOpenable(active)).toBe(true);
    expect(isMemoOpenable(archived)).toBe(true);
    expect(isMemoOpenable(trashed)).toBe(false);
    expect(isMemoOpenable(null)).toBe(false);
    expect(isMemoOpenable(undefined)).toBe(false);
  });
});
