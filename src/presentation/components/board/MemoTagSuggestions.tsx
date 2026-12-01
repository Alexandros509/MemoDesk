import { useEffect, useState } from 'react';
import { useMemoDeskStore } from '@/application/store/useMemoDeskStore';
import type { Memo } from '@/domain/models/types';
import { suggestMemoTags } from '@/domain/services/tagSuggestions';

export function MemoTagSuggestions({ memo }: { memo: Memo }) {
  const [tags, setTags] = useState<string[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const rules = useMemoDeskStore((s) => s.settings.tagRules);
  const { id, title, contentMd, tags: attachedTags } = memo;

  // Reset dismissed set only when switching to a different memo (not on every keystroke)
  useEffect(() => {
    setTags([]);
    setDismissed([]);
  }, [id]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const known = [...new Set(Object.values(useMemoDeskStore.getState().memos).flatMap((m) => m.tags))];
      setTags(suggestMemoTags({ title, contentMd, tags: attachedTags }, known, rules));
    }, 700);
    return () => window.clearTimeout(timer);
  }, [id, title, contentMd, attachedTags, rules]);

  const visible = tags.filter((t) => !dismissed.includes(t) && !memo.tags.includes(t));
  if (!visible.length) return null;

  return (
    <div
      className="memo-tag-suggestions flex shrink-0 flex-wrap items-center gap-1 px-3 py-1 text-xs text-[var(--fg-muted)]"
      aria-label="로컬 추천 태그"
    >
      <span>추천</span>
      {visible.map((tag) => (
        <button
          type="button"
          key={tag}
          className="min-h-6 min-w-6 cursor-pointer rounded border border-[var(--border)] px-1.5 py-0.5 hover:bg-[var(--bg-muted)] active:bg-[var(--bg-muted)] focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          onClick={() => void useMemoDeskStore.getState().updateMemo(memo.id, { tags: [...memo.tags, tag] })}
        >
          + #{tag}
        </button>
      ))}
      <button
        type="button"
        aria-label="이번 추천 숨기기"
        className="min-h-6 min-w-6 cursor-pointer rounded px-1 hover:bg-[var(--bg-muted)] active:bg-[var(--bg-muted)] focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        onClick={() => setDismissed((prev) => [...new Set([...prev, ...visible])])}
      >
        ×
      </button>
    </div>
  );
}
