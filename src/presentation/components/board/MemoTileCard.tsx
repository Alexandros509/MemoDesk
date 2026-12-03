import { exportLedgerKey } from '@/domain/services/obsidianExport';
import type { Editor } from '@tiptap/react';
import { useState, type DragEvent } from 'react';
import {
  MEMO_COLOR_OPTIONS,
  useMemoDeskStore,
} from '@/application/store/useMemoDeskStore';
import type { Memo } from '@/domain/models/types';
import { asLeafId, asMemoId, type LeafId } from '@/domain/value-objects/ids';
import { MemoChecklistBody } from './MemoChecklistBody';
import { MemoActions } from './MemoActions';
import { MemoTagSuggestions } from './MemoTagSuggestions';
import { Icon } from '../icons/UntitledIcons';
import { Button, Popover, PopoverContent, PopoverTrigger } from '../ui/primitives';

export function formatRelativeTime(ts: number): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
  if (diffMin < 1) return '방금 전';
  if (diffMin < 60) return `${diffMin}분 전`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
}

export interface MemoTileCardProps {
  leafId: LeafId;
  memo: Memo;
}

export function MemoTileCard({ leafId, memo }: MemoTileCardProps) {
  const updateMemo = useMemoDeskStore((s) => s.updateMemo);
  const togglePinMemo = useMemoDeskStore((s) => s.togglePinMemo);
  const splitPane = useMemoDeskStore((s) => s.splitPane);
  const archiveMemo = useMemoDeskStore((s) => s.archiveMemo);
  const unarchiveMemo = useMemoDeskStore((s) => s.unarchiveMemo);
  const closeMemoFromBoard = useMemoDeskStore((s) => s.closeMemoFromBoard);
  const trashMemo = useMemoDeskStore((s) => s.trashMemo);
  const setFocusedMemoId = useMemoDeskStore((s) => s.setFocusedMemoId);
  const openMemoInBoard = useMemoDeskStore((s) => s.openMemoInBoard);
  const swapLeaves = useMemoDeskStore((s) => s.swapLeaves);
  const notifyEditorBlur = useMemoDeskStore((s) => s.notifyEditorBlur);
  const exportRecord = useMemoDeskStore((s) => s.exportLedger[exportLedgerKey(s.obsidianConfig.vaultPath, memo.id)]);
  const exportMemoToObsidian = useMemoDeskStore((s) => s.exportMemoToObsidian);

  const [dragOver, setDragOver] = useState(false);
  const [editorRef, setEditorRef] = useState<Editor | null>(null);
  const [tagDraft, setTagDraft] = useState('');
  const [addingTag, setAddingTag] = useState(false);

  const colorObj =
    MEMO_COLOR_OPTIONS.find((c) => c.id === memo.color) ?? MEMO_COLOR_OPTIONS[0];

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const droppedMemoId = e.dataTransfer.getData('text/memo-id');
    const sourceLeafId = e.dataTransfer.getData('text/source-leaf-id');
    if (sourceLeafId && sourceLeafId !== leafId) {
      void swapLeaves(asLeafId(sourceLeafId), leafId);
    } else if (droppedMemoId) {
      void openMemoInBoard(asMemoId(droppedMemoId), leafId);
    }
  };

  const commitTag = () => {
    const clean = tagDraft.trim().replace(/^#/, '');
    if (clean && !memo.tags.includes(clean)) {
      void updateMemo(memo.id, { tags: [...memo.tags, clean] });
    }
    setTagDraft('');
    setAddingTag(false);
  };

  return (
    <div
      data-testid={`memo-tile-${memo.id}`}
      data-leaf-id={leafId}
      data-color={memo.color}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      className={`group memo-surface relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[10px] border transition-shadow ${
        dragOver
          ? 'border-2 border-dashed border-[var(--primary)]'
          : 'border-[var(--border)] shadow-2xs focus-within:border-[var(--border-strong)] focus-within:shadow-[0_0_0_2px_var(--ring)]'
      }`}
    >
      {/* Thin hover handle: keeps actions & drag cleanly separated from 1-click body editing */}
      <div className="memo-header-bar relative flex h-[30px] shrink-0 items-center justify-between border-b border-transparent px-2 pl-3 transition-colors group-hover:border-slate-500/10 group-focus-within:border-slate-500/10">
        <div
          draggable
          title={`드래그해 다른 메모 칸과 위치 맞바꾸기 · 마지막 수정: ${new Date(memo.updatedAt).toLocaleString('ko-KR')}`}
          onDragStart={(e) => { e.dataTransfer.setData('text/source-leaf-id', leafId); e.dataTransfer.setData('text/memo-id', memo.id); e.dataTransfer.setData('text/source-workspace-id', useMemoDeskStore.getState().activeWorkspaceId ?? ''); }}
          className="inline-flex min-w-0 cursor-grab items-center gap-1.5 whitespace-nowrap text-[11px] text-[var(--fg-muted)] opacity-55 select-none group-hover:opacity-95 group-focus-within:opacity-95"
        >
          <span
            className="h-2 w-2 shrink-0 rounded-full border border-black/15"
            style={{ backgroundColor: colorObj?.dot ?? '#e2e8f0' }}
          />
          {memo.pinned && (
            <Icon name="pin" size={11} className="shrink-0 text-[var(--primary)]" />
          )}
          <Icon name="dots" size={13} className="shrink-0" />
          <span className="memo-header-time truncate">{formatRelativeTime(memo.updatedAt)}</span>
          {memo.status === 'archived' && (
            <span
              data-testid={`archived-badge-${memo.id}`}
              title="보관됨 상태 유지 중 · 닫아도 보관됨 탭에 남습니다"
              className="shrink-0 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)]/85 px-1.5 py-0.2 text-[9.5px] font-semibold text-[var(--fg-muted)]"
            >
              보관됨
            </span>
          )}
          {exportRecord?.conflictState && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void exportMemoToObsidian(memo.id, { mode: 'manual' });
              }}
              className="cursor-pointer rounded-full bg-amber-500/15 px-1.5 py-0.2 text-[9.5px] font-semibold text-amber-700 hover:bg-amber-500/25 dark:text-amber-300"
              title={exportRecord.conflictState === 'missing_in_obsidian' ? '외부 이동·삭제 확인 필요 · 클릭해 처리 선택' : 'Obsidian에서 수정되어 덮어쓰기가 보류됨 · 클릭해 처리 선택'}
            >
              {exportRecord.conflictState === 'missing_in_obsidian' ? '외부 이동·삭제 확인' : 'Obsidian 수정됨'}
            </button>
          )}
        </div>

        <div
          data-color={memo.color}
          className="memo-surface pointer-events-none absolute top-1/2 right-1.5 z-10 inline-flex -translate-y-1/2 items-center gap-0.5 rounded-md py-0.5 pr-0.5 pl-2 opacity-0 shadow-[-10px_0_12px_-4px_rgba(15,23,42,0.08)] transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
        >
          <Button
            size="xsIcon"
            variant={memo.pinned ? 'active' : 'ghost'}
            title={memo.pinned ? '상단 고정 해제' : '상단에 고정'}
            aria-label={memo.pinned ? '상단 고정 해제' : '상단에 고정'}
            data-testid={`pin-tile-${memo.id}`}
            onClick={() => void togglePinMemo(memo.id)}
          >
            <Icon name="pin" size={13} />
          </Button>
          <Button
            size="xsIcon"
            title="오른쪽으로 세로 분할"
            aria-label="오른쪽으로 세로 분할"
            onClick={() => void splitPane(leafId, 'row')}
          >
            <Icon name="columns" size={13} />
          </Button>
          <Button
            size="xsIcon"
            title="아래로 가로 분할"
            aria-label="아래로 가로 분할"
            onClick={() => void splitPane(leafId, 'col')}
          >
            <Icon name="rows" size={13} />
          </Button>

          <Popover>
            <PopoverTrigger asChild>
              <Button size="xsIcon" title="메모 배경색 변경" aria-label="메모 배경색 변경">
                <Icon name="palette" size={13} />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto rounded-xl p-2" align="end">
              <div className="grid grid-cols-5 gap-1.5">
                {MEMO_COLOR_OPTIONS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    title={c.name}
                    aria-label={`메모 색상 ${c.name}`}
                    onClick={() => void updateMemo(memo.id, { color: c.id })}
                    className={`h-4.5 w-4.5 cursor-pointer rounded-full border border-[var(--border-strong)] transition-transform hover:scale-115 ${
                      memo.color === c.id ? 'ring-2 ring-[var(--primary)] ring-offset-1' : ''
                    }`}
                    style={{ backgroundColor: c.dot }}
                  />
                ))}
              </div>
            </PopoverContent>
          </Popover>

          <Button
            size="xsIcon"
            title="같은 창 안에서 집중 확대"
            aria-label="집중 확대"
            onClick={() => setFocusedMemoId(memo.id)}
          >
            <Icon name="expand" size={13} />
          </Button>
          <Button
            size="xsIcon"
            variant={memo.status === 'archived' ? 'active' : 'ghost'}
            title={
              memo.status === 'archived'
                ? '보관 해제 (전체 탭으로 이동)'
                : '보관처리 (화면에서 닫고 보관됨으로 이동)'
            }
            aria-label={memo.status === 'archived' ? '보관 해제' : '보관처리'}
            data-testid={`archive-tile-${memo.id}`}
            onClick={() =>
              void (memo.status === 'archived' ? unarchiveMemo(memo.id) : archiveMemo(memo.id))
            }
          >
            <Icon name="archive" size={13} />
          </Button>
          <Button
            size="xsIcon"
            title={memo.status === 'archived' ? '화면에서 닫기 (보관됨 유지)' : '화면에서 닫기 (보관함 유지)'}
            aria-label="화면에서 닫기"
            data-testid={`close-tile-${memo.id}`}
            onClick={() => void closeMemoFromBoard(leafId, true)}
          >
            <Icon name="close" size={13} />
          </Button>
          <Button
            size="xsIcon"
            variant="dangerGhost"
            title="휴지통으로 이동"
            aria-label="휴지통으로 이동"
            data-testid={`trash-tile-${memo.id}`}
            onClick={() => void trashMemo(memo.id)}
          >
            <Icon name="trash" size={13} />
          </Button>
        </div>
      </div>

      {/* Inline borderless title */}
      <div className="memo-context-actions"><MemoActions memoId={memo.id}/></div>
      <input
        data-memo-title
        type="text"
        value={memo.title}
        placeholder="제목 (선택)"
        aria-label="메모 제목"
        data-testid={`memo-title-${memo.id}`}
        onChange={(e) => void updateMemo(memo.id, { title: e.target.value })}
        onBlur={notifyEditorBlur}
        className="w-full shrink-0 border-none bg-transparent px-3.5 pt-1.5 pb-0.5 font-semibold tracking-tight text-[var(--fg)] outline-none placeholder:text-[var(--fg-muted)] placeholder:opacity-55"
        style={{ fontSize: 'calc(var(--md-font-size) + 2px)' }}
      />

      {/* Always-editable TipTap Markdown Body with optional collapsible completed checklist */}
      <MemoChecklistBody
        logicalMemoId={memo.id}
        memoId={memo.id}
        contentMd={memo.contentMd}
        onChangeMd={(nextMd) => void updateMemo(memo.id, { contentMd: nextMd })}
        onEditorReady={setEditorRef}
        onBlurEditor={notifyEditorBlur}
      />

      {/* Compact Tag + Formatting Footer */}
      <MemoTagSuggestions memo={memo}/>
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-500/10 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-1">
          {memo.tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--fg-muted)]"
            >
              #{tag}
              <button
                type="button"
                aria-label={`${tag} 태그 삭제`}
                onClick={() =>
                  void updateMemo(memo.id, { tags: memo.tags.filter((t) => t !== tag) })
                }
                className="cursor-pointer opacity-60 hover:text-[var(--danger)] hover:opacity-100"
              >
                ×
              </button>
            </span>
          ))}
          {addingTag ? (
            <input
              type="text"
              autoFocus
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value)}
              onBlur={commitTag}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTag();
                if (e.key === 'Escape') {
                  setTagDraft('');
                  setAddingTag(false);
                }
              }}
              placeholder="태그..."
              className="h-5 w-20 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 text-[11px] text-[var(--fg)] outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={() => setAddingTag(true)}
              className="cursor-pointer rounded px-1 text-[10.5px] text-[var(--fg-muted)] opacity-0 transition-opacity group-hover:opacity-80 group-focus-within:opacity-80 hover:bg-[var(--bg-muted)]"
            >
              + 태그
            </button>
          )}
        </div>

        <div className="inline-flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
          <Button
            size="xsIcon"
            title="굵게 (Ctrl+B)"
            onMouseDown={(e) => {
              e.preventDefault();
              editorRef?.chain().focus().toggleBold().run();
            }}
          >
            <Icon name="bold" size={12} />
          </Button>
          <Button
            size="xsIcon"
            title="체크리스트 토글"
            onMouseDown={(e) => {
              e.preventDefault();
              editorRef?.chain().focus().toggleTaskList().run();
            }}
          >
            <Icon name="checkSquare" size={12} />
          </Button>
          <Button
            size="xsIcon"
            title="글머리 목록"
            onMouseDown={(e) => {
              e.preventDefault();
              editorRef?.chain().focus().toggleBulletList().run();
            }}
          >
            <Icon name="list" size={12} />
          </Button>
        </div>
      </div>
    </div>
  );
}
