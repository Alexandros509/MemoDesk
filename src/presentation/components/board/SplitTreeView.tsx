import { useRef, useState, type DragEvent, type PointerEvent } from 'react';
import { useMemoDeskStore } from '@/application/store/useMemoDeskStore';
import type { SplitDirection, SplitNode } from '@/domain/models/types';
import { countEmptyLeaves, countLeaves } from '@/domain/services/splitTree';
import { isMemoOpenable } from '@/domain/services/memoLifecycle';
import { asMemoId, type LeafId, type SplitId } from '@/domain/value-objects/ids';
import { MemoMarkdownEditor } from '../editor/MemoMarkdownEditor';
import type { Editor } from '@tiptap/react';
import { MemoFormattingControls } from '../editor/MemoFormattingControls';
import { Icon } from '../icons/UntitledIcons';
import { Button } from '../ui/primitives';
import { MemoTileCard } from './MemoTileCard';

function EmptySlot({
  leafId,
  canCollapse,
  collapsibleEmptyCount,
}: {
  leafId: LeafId;
  canCollapse: boolean;
  collapsibleEmptyCount: number;
}) {
  const createMemo = useMemoDeskStore((s) => s.createMemo);
  const setSidebarOpen = useMemoDeskStore((s) => s.setSidebarOpen);
  const openMemoInBoard = useMemoDeskStore((s) => s.openMemoInBoard);
  const closeMemoFromBoard = useMemoDeskStore((s) => s.closeMemoFromBoard);
  const pruneEmptySlotsInActiveWorkspace = useMemoDeskStore(
    (s) => s.pruneEmptySlotsInActiveWorkspace,
  );
  const [dragOver, setDragOver] = useState(false);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const memoId = e.dataTransfer.getData('text/memo-id');
    if (memoId) {
      void openMemoInBoard(asMemoId(memoId), leafId);
    }
  };

  return (
    <div
      data-testid={`empty-slot-${leafId}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      className={`relative flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-2.5 rounded-[10px] border border-dashed p-3 text-xs transition-colors ${
        dragOver
          ? 'border-[var(--primary)] bg-[var(--ring)] text-[var(--fg)]'
          : 'border-[var(--border-strong)] bg-slate-500/[0.03] text-[var(--fg-muted)]'
      }`}
    >
      {canCollapse && (
        <Button
          size="xsIcon"
          title="이 빈 칸 없애기"
          aria-label="이 빈 칸 없애기"
          data-testid={`collapse-empty-slot-${leafId}`}
          onClick={() => void closeMemoFromBoard(leafId, true)}
          className="absolute top-2 right-2 opacity-70 hover:opacity-100"
        >
          <Icon name="close" size={13} />
        </Button>
      )}
      <div>비어 있는 메모 칸</div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button variant="primary" onClick={() => void createMemo({ targetLeafId: leafId })}>
          <Icon name="plus" size={13} /> 새 메모 쓰기
        </Button>
        <Button variant="outline" onClick={() => setSidebarOpen(true)}>
          <Icon name="archive" size={13} /> 보관함 열기
        </Button>
        {canCollapse && (
          <Button variant="ghost" onClick={() => void closeMemoFromBoard(leafId, true)}>
            <Icon name="close" size={13} /> 이 칸 없애기
          </Button>
        )}
        {collapsibleEmptyCount >= 2 && (
          <Button
            variant="ghost"
            data-testid={`empty-slot-prune-all-${leafId}`}
            onClick={() => void pruneEmptySlotsInActiveWorkspace()}
          >
            <Icon name="minimize" size={13} /> 빈 칸 {collapsibleEmptyCount}개 모두 정리
          </Button>
        )}
      </div>
      <div className="text-center text-[11px] opacity-75">또는 보관함에서 메모를 끌어놓으세요</div>
    </div>
  );
}

interface SplitBranchProps {
  splitId: SplitId;
  dir: SplitDirection;
  ratio: number;
  a: SplitNode;
  b: SplitNode;
  canCollapse: boolean;
  collapsibleEmptyCount: number;
}

function SplitBranch({
  splitId,
  dir,
  ratio,
  a,
  b,
  canCollapse,
  collapsibleEmptyCount,
}: SplitBranchProps) {
  const resizeSplit = useMemoDeskStore((s) => s.resizeSplit);
  const commitLayout = useMemoDeskStore((s) => s.commitActiveWorkspaceLayout);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const container = containerRef.current;
    if (!container) return;
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);

    const rect = container.getBoundingClientRect();
    const onMove = (ev: globalThis.PointerEvent) => {
      const nextRatio =
        dir === 'row'
          ? (ev.clientX - rect.left) / rect.width
          : (ev.clientY - rect.top) / rect.height;
      resizeSplit(splitId, nextRatio);
    };
    const onUp = () => {
      setDragging(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      void commitLayout();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const pctA = `${(ratio * 100).toFixed(2)}%`;
  const pctB = `${((1 - ratio) * 100).toFixed(2)}%`;

  return (
    <div
      ref={containerRef}
      data-testid={`split-branch-${splitId}`}
      className={`flex h-full w-full min-h-0 min-w-0 flex-1 ${
        dir === 'row' ? 'flex-row' : 'flex-col'
      }`}
    >
      <div
        className="flex min-h-0 min-w-0 overflow-hidden"
        style={{ flex: `0 0 calc(${pctA} - (var(--md-gap) / 2))` }}
      >
        <SplitTreeNode
          node={a}
          canCollapse={canCollapse}
          collapsibleEmptyCount={collapsibleEmptyCount}
        />
      </div>

      <div
        role="separator"
        aria-orientation={dir === 'row' ? 'vertical' : 'horizontal'}
        data-testid={`split-gutter-${splitId}`}
        data-dragging={dragging ? 'true' : 'false'}
        onPointerDown={handlePointerDown}
        className={`split-gutter ${dir === 'row' ? 'split-gutter-row' : 'split-gutter-col'}`}
      />

      <div
        className="flex min-h-0 min-w-0 overflow-hidden"
        style={{ flex: `1 1 calc(${pctB} - (var(--md-gap) / 2))` }}
      >
        <SplitTreeNode
          node={b}
          canCollapse={canCollapse}
          collapsibleEmptyCount={collapsibleEmptyCount}
        />
      </div>
    </div>
  );
}

function SplitTreeNode({
  node,
  canCollapse,
  collapsibleEmptyCount,
}: {
  node: SplitNode;
  canCollapse: boolean;
  collapsibleEmptyCount: number;
}) {
  const memos = useMemoDeskStore((s) => s.memos);

  if (node.type === 'leaf') {
    const memo = node.memoId ? memos[node.memoId] : undefined;
    if (!memo || !isMemoOpenable(memo)) {
      return (
        <EmptySlot
          leafId={node.id}
          canCollapse={canCollapse}
          collapsibleEmptyCount={collapsibleEmptyCount}
        />
      );
    }
    return <MemoTileCard leafId={node.id} memo={memo} />;
  }

  return (
    <SplitBranch
      splitId={node.id}
      dir={node.dir}
      ratio={node.ratio}
      a={node.a}
      b={node.b}
      canCollapse={canCollapse}
      collapsibleEmptyCount={collapsibleEmptyCount}
    />
  );
}

export function SplitTreeBoard({ layout }: { layout: SplitNode }) {
  const [focusedEditor, setFocusedEditor] = useState<Editor | null>(null);
  const focusedMemoId = useMemoDeskStore((s) => s.focusedMemoId);
  const memos = useMemoDeskStore((s) => s.memos);
  const setFocusedMemoId = useMemoDeskStore((s) => s.setFocusedMemoId);
  const updateMemo = useMemoDeskStore((s) => s.updateMemo);
  const notifyEditorBlur = useMemoDeskStore((s) => s.notifyEditorBlur);

  const focusedMemo = focusedMemoId ? memos[focusedMemoId] : undefined;
  const totalLeaves = countLeaves(layout);
  const canCollapse = totalLeaves > 1;
  const emptyLeaves = countEmptyLeaves(layout, (id) => isMemoOpenable(memos[id]));
  const collapsibleEmptyCount =
    emptyLeaves === totalLeaves ? Math.max(0, totalLeaves - 1) : emptyLeaves;

  return (
    <main
      className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden"
      style={{ padding: 'var(--md-gap)' }}
    >
      <SplitTreeNode
        node={layout}
        canCollapse={canCollapse}
        collapsibleEmptyCount={collapsibleEmptyCount}
      />

      {focusedMemo && (
        <div
          data-testid="focus-overlay"
          className="absolute inset-0 z-25 flex flex-col gap-2.5 bg-[var(--bg-canvas)] px-5 py-3.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs text-[var(--fg-muted)]">
              집중 확대 모드 · Alt+Tab 창은 1개 그대로 유지됩니다
            </span>
            <Button variant="outline" onClick={() => setFocusedMemoId(null)}>
              <Icon name="minimize" size={13} /> 기존 배치로 복원 (Esc)
            </Button>
          </div>
          <div
            data-color={focusedMemo.color}
            className="memo-surface mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col overflow-hidden rounded-xl border border-[var(--border)] shadow-sm"
          >
            <input
              data-memo-title
              type="text"
              value={focusedMemo.title}
              placeholder="제목"
              onChange={(e) => void updateMemo(focusedMemo.id, { title: e.target.value })}
              onBlur={notifyEditorBlur}
              className="w-full shrink-0 border-none bg-transparent px-6 pt-4 pb-1 text-xl font-semibold text-[var(--fg)] outline-none placeholder:text-[var(--fg-muted)]"
            />
            <MemoMarkdownEditor
              memoId={`${focusedMemo.id}-focus`}
              contentMd={focusedMemo.contentMd}
              onChangeMd={(nextMd) => void updateMemo(focusedMemo.id, { contentMd: nextMd })}
              onBlurEditor={notifyEditorBlur}
              onEditorReady={setFocusedEditor}
              className="px-6 pb-6"
              autoFocus
            />
            <div className="flex shrink-0 justify-end border-t border-[var(--border)] px-6 py-2">
              <MemoFormattingControls editor={focusedEditor} />
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
