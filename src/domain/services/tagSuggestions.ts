import type { Memo, TagRule } from '../models/types';

export const DEFAULT_TAG_RULES: TagRule[] = [
  { tag: '회의', keywords: ['회의', '미팅', 'meeting', '안건'] },
  { tag: '아이디어', keywords: ['아이디어', 'idea', '구상'] },
  { tag: '개발', keywords: ['개발', '버그', '코드', '디버깅'] },
  { tag: '할일', keywords: ['해야 할', '할 일', 'todo', '마감'] },
];

const normalize = (s: string) => s.normalize('NFKC').toLocaleLowerCase().trim();

/** Deterministic suggestions only; callers choose whether to persist an accepted tag. */
export function suggestMemoTags(memo: Pick<Memo, 'title' | 'contentMd' | 'tags'>, knownTags: string[], rules = DEFAULT_TAG_RULES): string[] {
  const body = memo.contentMd.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ').replace(/https?:\/\/\S+/g, ' ');
  const text = normalize(`${memo.title}\n${body}`);
  const attached = new Set(memo.tags.map(normalize));
  const suggestions = new Map<string, string>();
  for (const rule of [...knownTags.map(tag => ({ tag, keywords: [tag] })), ...rules]) {
    const tag = rule.tag.trim().replace(/^#/, '');
    const key = normalize(tag);
    if (!key || attached.has(key) || suggestions.has(key)) continue;
    if (rule.keywords.some(k => normalize(k) && text.includes(normalize(k)))) suggestions.set(key, tag);
  }
  return [...suggestions.values()].slice(0, 3);
}
