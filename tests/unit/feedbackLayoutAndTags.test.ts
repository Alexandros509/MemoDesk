import { describe, expect, it } from 'vitest';
import { asMemoId } from '@/domain/value-objects/ids';
import { projectCanvasToViewport, resolveCanvasOverlaps } from '@/domain/services/canvasLayout';
import { suggestMemoTags } from '@/domain/services/tagSuggestions';

const items = [
  { memoId: asMemoId('a'), x: 20, y: 20, width: 250, height: 200, zIndex: 1 },
  { memoId: asMemoId('b'), x: 240, y: 80, width: 270, height: 180, zIndex: 2 },
  { memoId: asMemoId('c'), x: 800, y: 20, width: 300, height: 170, zIndex: 3 },
];
describe('feedback layout contracts', () => {
  it('resolves collisions without resizing or moving unaffected anchors', () => {
    const result = resolveCanvasOverlaps(items);
    expect(result[0]).toEqual(items[0]); expect(result[2]).toEqual(items[2]);
    expect(result.map(i => [i.width, i.height])).toEqual(items.map(i => [i.width, i.height]));
    for (let a=0;a<result.length;a++) for (let b=a+1;b<result.length;b++) {
      const x=result[a]!,y=result[b]!;
      expect(x.x < y.x+y.width && x.x+x.width > y.x && x.y < y.y+y.height && x.y+x.height > y.y).toBe(false);
    }
  });
  it('projects narrow viewports without mutating canonical geometry and restores on expansion', () => {
    const before=JSON.stringify(items);
    const narrow=projectCanvasToViewport(items,500);
    expect(narrow.every(i => i.x>=0 && i.x+i.width<=486)).toBe(true);
    expect(JSON.stringify(items)).toBe(before);
    expect(projectCanvasToViewport(items,1200)).toBe(items);
  });
  it('does not resize an oversized canonical card when fitting a tiny viewport', () => {
    const source=[{...items[0]!,width:900}];
    expect(projectCanvasToViewport(source,180)[0]!.width).toBeLessThanOrEqual(152);
    expect(source[0]!.width).toBe(900);
  });
});
describe('local tag recommendations', () => {
  it('never recommends HTML spacing tag names introduced by editor hard breaks', () => {
    expect(suggestMemoTags({ title: '', contentMd: 'first<br><br>last\n\n<p></p>', tags: [] }, ['br'], [])).toEqual([]);
  });
  it('uses registered aliases and existing tags without changing memo tags', () => {
    const memo={title:'오후 미팅',contentMd:'개발 일정 논의',tags:['개발']};
    expect(suggestMemoTags(memo,['회의','개발'])).toEqual(['회의']);
    expect(memo.tags).toEqual(['개발']);
  });
  it('ignores code and URL tokens, deduplicates and honors empty rule settings', () => {
    expect(suggestMemoTags({title:'',contentMd:'```\nmeeting\n```\nhttps://example.com/meeting',tags:[]},[])).toEqual([]);
    expect(suggestMemoTags({title:'회의 미팅',contentMd:'',tags:[]},['회의','회의'],[{tag:'회의',keywords:['미팅']}])).toEqual(['회의']);
    expect(suggestMemoTags({title:'미팅',contentMd:'',tags:[]},[],[])).toEqual([]);
  });
  it('enforces ASCII word boundaries and ignores 1-char known tags to prevent false positives', () => {
    expect(suggestMemoTags({title:'email 확인',contentMd:'google docs 일정 시간',tags:[]},['AI','go','일','시'],[])).toEqual([]);
    expect(suggestMemoTags({title:'오후 meeting',contentMd:'AI 도구 정리',tags:[]},['AI'])).toEqual(['AI','회의']);
  });
});
