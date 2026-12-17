import type { Memo, TagRule } from '../models/types';
import { expandMarkdownLineBreaks } from './markdownSpacing';

export const DEFAULT_TAG_RULES: TagRule[] = [
  { tag: '회의', keywords: ['회의', '미팅', 'meeting', '안건'] },
  { tag: '아이디어', keywords: ['아이디어', 'idea', '구상'] },
  { tag: '개발', keywords: ['개발', '버그', '코드', '디버깅'] },
  { tag: '할일', keywords: ['해야 할', '할 일', 'todo', '마감'] },
];

const normalize = (s: string) => s.normalize('NFKC').toLocaleLowerCase().trim();
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ASCII_WORD_RE = /^[a-z0-9]+$/;

function keywordMatches(text: string, rawKeyword: string): boolean {
  const kw = normalize(rawKeyword);
  if (!kw) return false;
  // Require ASCII alphanumeric word boundaries for pure Latin/digit keywords so "ai" does not match "email"
  if (ASCII_WORD_RE.test(kw)) {
    return new RegExp(`(?<![a-z0-9])${escapeRegex(kw)}(?![a-z0-9])`).test(text);
  }
  return text.includes(kw);
}

/** Deterministic suggestions only; callers choose whether to persist an accepted tag. */
export function suggestMemoTags(
  memo: Pick<Memo, 'title' | 'contentMd' | 'tags'>,
  knownTags: string[],
  rules = DEFAULT_TAG_RULES,
): string[] {
  const body = expandMarkdownLineBreaks(memo.contentMd)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ');
  const text = normalize(`${memo.title}\n${body}`);
  const attached = new Set(memo.tags.map(normalize));
  const suggestions = new Map<string, string>();

  // Skip single-character auto-derived known tags (e.g. "일", "시") to avoid false-positive spam
  const autoKnownRules: TagRule[] = knownTags
    .map((tag) => tag.trim().replace(/^#/, ''))
    .filter((tag) => normalize(tag).length >= 2)
    .map((tag) => ({ tag, keywords: [tag] }));

  for (const rule of [...autoKnownRules, ...rules]) {
    const tag = rule.tag.trim().replace(/^#/, '');
    const key = normalize(tag);
    if (!key || attached.has(key) || suggestions.has(key)) continue;
    if (rule.keywords.some((k) => keywordMatches(text, k))) suggestions.set(key, tag);
  }
  return [...suggestions.values()].slice(0, 3);
}
