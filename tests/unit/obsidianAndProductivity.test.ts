import { describe, expect, it } from 'vitest';
import { DEFAULT_OBSIDIAN_EXPORT_CONFIG, type Memo, type Workspace } from '@/domain/models/types';
import {
  partitionCompletedChecklist,
  recombinePartitionedMarkdown,
  removeCompletedChecklistItem,
  uncheckCompletedChecklistItem,
} from '@/domain/services/checklistUtils';
import { createNewMemo, filterAndSortMemos } from '@/domain/services/memoLifecycle';
import {
  buildDailyRelativePath,
  buildObsidianRelativePath,
  buildStoredZipArchive,
  insertDailySeedLink,
  renderObsidianSeedMarkdown,
  sanitizeObsidianFilename,
  shouldAutoExportMemo,
  toReadableMarkdown,
} from '@/domain/services/obsidianExport';
import { asDeviceId, asLeafId, asWorkspaceId } from '@/domain/value-objects/ids';

const wsWork = asWorkspaceId('ws-work');
const wsIdea = asWorkspaceId('ws-idea');
const dev = asDeviceId('pc-test');

function makeMemo(overrides: Partial<Memo> & { title?: string; contentMd?: string } = {}): Memo {
  const base = createNewMemo({
    title: overrides.title ?? '테스트 메모',
    contentMd: overrides.contentMd ?? '본문 내용',
    color: overrides.color ?? 'default',
    tags: overrides.tags ?? [],
    pinned: overrides.pinned,
    originWorkspaceId: overrides.originWorkspaceId ?? wsWork,
    deviceId: dev,
    now: overrides.createdAt ?? new Date(2026, 11, 1, 9, 30).getTime(),
  });
  return { ...base, ...overrides };
}

describe('Keep/TickTick productivity features (pin, filters, checklist collapse)', () => {
  it('sorts pinned memos first and intersects color + tag + search filters', () => {
    const olderPinned = makeMemo({
      title: '고정 버터',
      color: 'butter',
      tags: ['회의', '씨앗'],
      pinned: true,
      updatedAt: 1000,
    });
    const newerNormal = makeMemo({
      title: '최신 버터',
      color: 'butter',
      tags: ['회의'],
      updatedAt: 9000,
    });
    const otherColor = makeMemo({
      title: '스카이 메모',
      color: 'sky',
      tags: ['회의', '씨앗'],
      updatedAt: 9500,
    });

    const sortedAll = filterAndSortMemos([newerNormal, olderPinned, otherColor], {
      tab: 'all',
      query: '',
      sortBy: 'updated',
    });
    expect(sortedAll[0]!.id).toBe(olderPinned.id);
    expect(sortedAll[1]!.id).toBe(otherColor.id);

    const composite = filterAndSortMemos([newerNormal, olderPinned, otherColor], {
      tab: 'all',
      query: '',
      sortBy: 'updated',
      colors: ['butter'],
      tags: ['회의', '씨앗'],
    });
    expect(composite.map((m) => m.id)).toEqual([olderPinned.id]);
  });

  it('partitions standalone completed checklist items losslessly and ignores fenced code / parent tasks', () => {
    const md = [
      '- [ ] 남은 할 일',
      '- [x] 완료된 항목 1',
      '- [x] 하위 항목이 있는 부모',
      '  - [ ] 아직 남은 자식',
      '```markdown',
      '- [x] 코드 블록 안은 분리 금지',
      '```',
      '- [x] 완료된 항목 2',
    ].join('\n');

    const part = partitionCompletedChecklist(md);
    expect(part.completedItems.map((i) => i.text)).toEqual(['완료된 항목 1', '완료된 항목 2']);
    expect(part.activeMd).toContain('- [ ] 남은 할 일');
    expect(part.activeMd).toContain('- [x] 하위 항목이 있는 부모');
    expect(part.activeMd).toContain('- [x] 코드 블록 안은 분리 금지');

    // Editing active area preserves collapsed completed lines losslessly
    const recombined = recombinePartitionedMarkdown(
      `${part.activeMd}\n- [ ] 새 할 일`,
      part,
    );
    expect(recombined).toContain('- [ ] 새 할 일');
    expect(recombined).toContain('- [x] 완료된 항목 1');
    expect(recombined).toContain('- [x] 완료된 항목 2');

    // Unchecking restores item cleanly
    const unchecked = uncheckCompletedChecklistItem(md, part.completedItems[0]!.lineIndex);
    expect(unchecked).toContain('- [ ] 완료된 항목 1');

    // Removing deletes only the targeted completed line
    const removed = removeCompletedChecklistItem(md, part.completedItems[1]!.lineIndex);
    expect(removed).not.toContain('완료된 항목 2');
    expect(removed).toContain('완료된 항목 1');
  });
});

describe('Obsidian seed export, daily link insertion, auto-rules, and pure ZIP builder', () => {
  it('sanitizes Obsidian wikilink/OS forbidden characters and renders standard seed YAML', () => {
    expect(sanitizeObsidianFilename('회의: A/B [초안] #1 ^ref | test?')).toBe('회의 A B 초안 1 ref test');

    const memo = makeMemo({
      title: '아이디어: [테스트] #1',
      contentMd: '첫 번째 생각\n- [ ] 검증하기',
      tags: ['씨앗', '기획'],
      createdAt: new Date(2026, 11, 1, 10, 0).getTime(),
    });

    const relIso = buildObsidianRelativePath(memo, {
      targetSubfolder: '../01.Fleeting/',
      fileNameTemplate: '{YYYY-MM-DD} {title}',
    });
    expect(relIso).toBe('01.Fleeting/2026-12-01 아이디어 테스트 1.md');

    const relShort = buildObsidianRelativePath(memo, {
      targetSubfolder: '01.Fleeting',
      fileNameTemplate: '{YYMMDD} {title}',
    });
    expect(relShort).toBe('01.Fleeting/261201 아이디어 테스트 1.md');

    const dailyRel = buildDailyRelativePath(memo.createdAt, DEFAULT_OBSIDIAN_EXPORT_CONFIG);
    expect(dailyRel).toBe('02.Daily/2026-12-01.md');

    const md = renderObsidianSeedMarkdown(memo, DEFAULT_OBSIDIAN_EXPORT_CONFIG);
    expect(md).toContain('---\ntype: seed\ncreated: 2026-12-01\ndescription: ""\ntags:\n  - 씨앗\n  - 기획\norigin: ');
    expect(md).toContain(`\norigin: "memodesk:${memo.id}"\n---\n`);
    expect(md).toContain('# 아이디어: [테스트] #1\n\n첫 번째 생각');
    expect(md).not.toContain('memodesk_id');
  });

  it('writes real line breaks in exported notes without touching code, literals, tables, or headings', () => {
    const cases: Array<[string, string]> = [
      ['질문 하나? <br>둘?&#32;', '질문 하나?\n둘?'],
      ['&#32;&#32;앞 공백', '앞 공백'],
      ['가\n\n<p></p>\n\n나', '가\n\n\n\n나'],
      ['- 가<br>나\n- [ ] 다<br>라', '- 가\n  나\n- [ ] 다\n  라'],
      ['10. 가<br>나', '10. 가\n    나'],
      ['> 가<br>나', '> 가\n> 나'],
      ['가<br># 나<br>- 다<br>1. 라<br>---', '가\n\\# 나\n\\- 다\n1\\. 라\n\\---'],
      ['가<br><br>나<br>', '가\n\n나'],
      ['**가<br>나**', '**가\n나**'],
      ['**가<br><br>나**', '**가<br><br>나**'],
      ['글자 \\<br> 그대로', '글자 \\<br> 그대로'],
      ['코드 `<br>` 와 ``a`<br>`` 는<br>유지', '코드 `<br>` 와 ``a`<br>`` 는\n유지'],
      ['```html\n가<br>나\n<p></p>\n```\n다<br>라', '```html\n가<br>나\n<p></p>\n```\n다\n라'],
      ['- ```\n  가<br>나\n  ```', '- ```\n  가<br>나\n  ```'],
      ['| 가<br>나 | 다 |', '| 가<br>나 | 다 |'],
      ['## 가<br>나', '## 가<br>나'],
    ];
    for (const [input, expected] of cases) expect(toReadableMarkdown(input), input).toBe(expected);
  });

  it('inserts daily seed wikilink once without disturbing human sections', () => {
    const template = [
      '---',
      'type: daily',
      '---',
      '## 몸으로 쓴 글',
      '사람이 직접 쓴 문장',
      '',
      '## 오늘의 씨앗',
      '- [[]]',
      '',
      '## 읽은 것',
    ].join('\n');

    const first = insertDailySeedLink(template, '## 오늘의 씨앗', '2026-12-01 첫 씨앗');
    expect(first.status).toBe('linked');
    expect(first.content).toContain('사람이 직접 쓴 문장');
    expect(first.content).toContain('## 오늘의 씨앗\n- [[2026-12-01 첫 씨앗]]\n');
    expect(first.content).not.toContain('- [[]]');

    const dup = insertDailySeedLink(first.content, '## 오늘의 씨앗', '2026-12-01 첫 씨앗');
    expect(dup.status).toBe('already_linked');

    const second = insertDailySeedLink(first.content, '## 오늘의 씨앗', '2026-12-01 둘째 씨앗');
    expect(second.status).toBe('linked');
    expect(second.content).toContain('- [[2026-12-01 첫 씨앗]]\n- [[2026-12-01 둘째 씨앗]]\n');
  });

  it('evaluates conditional auto-export rules by workspace or tag', () => {
    const ideaMemo = makeMemo({ title: '아이디어', originWorkspaceId: wsIdea, tags: [] });
    const taggedMemo = makeMemo({ title: '태그 씨앗', originWorkspaceId: wsWork, tags: ['씨앗'] });
    const casualMemo = makeMemo({ title: '장보기', originWorkspaceId: wsWork, tags: ['생활'] });
    const workspaces: Workspace[] = [
      {
        id: wsIdea,
        name: '아이디어',
        icon: 'lightbulb',
        order: 1,
        layout: { type: 'leaf', id: asLeafId('l1'), memoId: ideaMemo.id },
        updatedAt: 1,
      },
    ];
    const cfg = {
      ...DEFAULT_OBSIDIAN_EXPORT_CONFIG,
      enabled: true,
      vaultPath: 'D:/SampleVault',
      autoMode: 'filtered' as const,
      autoWorkspaceIds: [wsIdea],
      autoTags: ['씨앗'],
    };

    expect(shouldAutoExportMemo(ideaMemo, workspaces, cfg)).toBe(true);
    expect(shouldAutoExportMemo(taggedMemo, workspaces, cfg)).toBe(true);
    expect(shouldAutoExportMemo(casualMemo, workspaces, cfg)).toBe(false);
    expect(shouldAutoExportMemo(casualMemo, workspaces, { ...cfg, autoMode: 'all' })).toBe(true);
    expect(shouldAutoExportMemo(ideaMemo, workspaces, { ...cfg, autoMode: 'off' })).toBe(false);
  });

  it('builds a valid UTF-8 PKZIP archive for Korean markdown filenames', () => {
    const zip = buildStoredZipArchive([
      { name: '01.Fleeting/2026-12-01 한글 메모.md', content: '# 한글 메모\n\n내용입니다.\n' },
      { name: '01.Fleeting/2026-12-01 second.md', content: '# Second\n' },
    ]);
    // Local file header magic PK\x03\x04
    expect(zip[0]).toBe(0x50);
    expect(zip[1]).toBe(0x4b);
    expect(zip[2]).toBe(0x03);
    expect(zip[3]).toBe(0x04);
    // UTF-8 filename flag (bit 11 = 0x0800)
    expect(zip[6]).toBe(0x00);
    expect(zip[7]).toBe(0x08);
    // End of Central Directory signature PK\x05\x06 at tail
    expect(zip[zip.length - 22]).toBe(0x50);
    expect(zip[zip.length - 21]).toBe(0x4b);
    expect(zip[zip.length - 20]).toBe(0x05);
    expect(zip[zip.length - 19]).toBe(0x06);
  });
});


describe('v0.4.1 source-preserving checklist projection', () => {
  it('shows stored hard breaks as readable completed labels without changing the source line', () => {
    const source = '- [x] first<br>last<br>';
    const part = partitionCompletedChecklist(source);
    expect(part.completedItems[0]!.text).toBe('first\nlast');
    expect(part.completedItems[0]!.rawLine).toBe(source);
    expect(recombinePartitionedMarkdown(part.activeMd, part)).toBe(source);
  });
  it('keeps completed tasks at original boundaries through edits, inserts, deletes, and unchecking', () => {
    const source = '- [ ] A\n- [x] B\n- [ ] C';
    const part = partitionCompletedChecklist(source);
    expect(recombinePartitionedMarkdown(part.activeMd, part)).toBe(source);
    const edited = recombinePartitionedMarkdown('- [ ] A edited\n- [ ] new\n- [ ] C', part);
    expect(edited.indexOf('B')).toBeLessThan(edited.indexOf('C'));
    expect(edited.indexOf('B')).toBeGreaterThan(edited.indexOf('A edited'));
    const restored = uncheckCompletedChecklistItem(source, 1);
    expect(restored).toBe('- [ ] A\n- [ ] B\n- [ ] C');
    expect(recombinePartitionedMarkdown('- [ ] C', part)).toBe('- [x] B\n- [ ] C');
    expect(recombinePartitionedMarkdown('', partitionCompletedChecklist('- [x] A\n- [x] B'))).toBe('- [x] A\n- [x] B');
  });

  it('respects fence kind and opening length and retains loose nested task parents', () => {
    const source = '````markdown\n```\n- [x] code sample\n~~~\n````\n- [x] parent\n\n  - [ ] child\n\n- [x] standalone';
    const part = partitionCompletedChecklist(source);
    expect(part.completedItems.map(i => i.text)).toEqual(['standalone']);
    expect(recombinePartitionedMarkdown(part.activeMd, part)).toBe(source);
    expect(part.activeMd).toContain('- [x] parent\n\n  - [ ] child');
    expect(part.activeMd).toContain('- [x] code sample');
  });

  it('preserves blank lines and repeated completed tasks without accidental deduplication', () => {
    const source = '\n- [x] repeat\n\n\n- [ ] active\n- [x] repeat\n';
    const part = partitionCompletedChecklist(source);
    expect(recombinePartitionedMarkdown(part.activeMd, part)).toBe(source);
    const edited = recombinePartitionedMarkdown(part.activeMd.replace('active','edited'), part);
    expect(edited.match(/repeat/g)).toHaveLength(2);
    expect(edited).toContain('\n\n\n');
  });
});
