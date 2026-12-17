import { MemoFormattingControls } from '../editor/MemoFormattingControls';
import type { Editor } from '@tiptap/react';
import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from 'react';
import {
  MEMO_COLOR_OPTIONS,
  useMemoDeskStore,
} from '@/application/store/useMemoDeskStore';
import type { CanvasMemoItem, Memo, Workspace } from '@/domain/models/types';
import { asMemoId, asWorkspaceId } from '@/domain/value-objects/ids';
import { moveCanvasWithResistance, projectCanvasToViewport } from '@/domain/services/canvasLayout';
import { isMemoOpenable } from '@/domain/services/memoLifecycle';
import { MemoActions } from './MemoActions';
import { MemoTagSuggestions } from './MemoTagSuggestions';
import { MemoChecklistBody } from './MemoChecklistBody';
import { Icon } from '../icons/UntitledIcons';
import { Button, Popover, PopoverContent, PopoverTrigger } from '../ui/primitives';
import { formatRelativeTime } from './MemoTileCard';

const SNAP_GRID = 8;

function snapValue(val: number, disableSnap: boolean): number {
  if (disableSnap) return Math.max(0, Math.round(val));
  return Math.max(0, Math.round(val / SNAP_GRID) * SNAP_GRID);
}

interface CanvasMemoCardProps {
  item: CanvasMemoItem;
  memo: Memo;
  visibleItems: CanvasMemoItem[];
}

function CanvasMemoCard({ item, memo, visibleItems }: CanvasMemoCardProps) {
  const updateMemo = useMemoDeskStore((s) => s.updateMemo);
  const togglePinMemo = useMemoDeskStore((s) => s.togglePinMemo);
  const archiveMemo = useMemoDeskStore((s) => s.archiveMemo);
  const unarchiveMemo = useMemoDeskStore((s) => s.unarchiveMemo);
  const closeMemoFromActiveWorkspace = useMemoDeskStore((s) => s.closeMemoFromActiveWorkspace);
  const trashMemo = useMemoDeskStore((s) => s.trashMemo);
  const setFocusedMemoId = useMemoDeskStore((s) => s.setFocusedMemoId);
  const moveCanvasMemo = useMemoDeskStore((s) => s.moveCanvasMemo);
  const resizeCanvasMemo = useMemoDeskStore((s) => s.resizeCanvasMemo);
  const restoreCanvasItems = useMemoDeskStore((s) => s.restoreCanvasItems);
  const bringCanvasMemoToFront = useMemoDeskStore((s) => s.bringCanvasMemoToFront);
  const fitCanvasMemoHeight = useMemoDeskStore((s) => s.fitCanvasMemoHeight);
  const commitLayout = useMemoDeskStore((s) => s.commitActiveWorkspaceLayout);
  const notifyEditorBlur = useMemoDeskStore((s) => s.notifyEditorBlur);

  const [editorRef, setEditorRef] = useState<Editor | null>(null);
  const [dragging, setDragging] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [addingTag, setAddingTag] = useState(false);

  const colorObj =
    MEMO_COLOR_OPTIONS.find((c) => c.id === memo.color) ?? MEMO_COLOR_OPTIONS[0];
  const accentColor = memo.color === 'default' ? 'var(--border-strong)' : (colorObj?.dot ?? '#facc15');

  const startMove = (e: PointerEvent<HTMLDivElement>) => {
    // Ignore clicks on action buttons inside header
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    bringCanvasMemoToFront(memo.id);
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const originX = item.x;
    const originY = item.y;
    const stateBefore = useMemoDeskStore.getState();
    const snapshot = (
      stateBefore.workspaces.find((ws) => ws.id === stateBefore.activeWorkspaceId)?.canvasItems ?? []
    ).map((i) => ({ ...i }));
    const visibleSnapshot = visibleItems.map(i => ({ ...i }));
    const canonicalById = new Map(snapshot.map(i => [i.memoId, i]));
    const viewportAdjusted = visibleSnapshot.some(i => {
      const canonical = canonicalById.get(i.memoId);
      return !canonical || canonical.x !== i.x || canonical.y !== i.y || canonical.width !== i.width;
    });
    const gap = stateBefore.settings.tileGap + 4;
    let highlightedDrop: HTMLElement | null = null;
    let pushActivated = false;

    const clearDropHighlight = () => {
      if (highlightedDrop) {
        highlightedDrop.classList.remove('workspace-drop-active');
        highlightedDrop = null;
      }
    };

    const onMove = (ev: globalThis.PointerEvent) => {
      const dx = ev.clientX - startClientX;
      const dy = ev.clientY - startClientY;
      // Resist the on-screen arrangement too, without saving viewport-only
      // positions of untouched cards back over their preferred wide layout.
      const x = snapValue(originX + dx, ev.altKey), y = snapValue(originY + dy, ev.altKey);
      const visibleMove = viewportAdjusted
        ? moveCanvasWithResistance(visibleSnapshot, memo.id, x, y, gap, pushActivated) : null;
      const position = visibleMove?.items.find(i => i.memoId === memo.id);
      pushActivated = moveCanvasMemo(
        memo.id,
        position?.x ?? x,
        position?.y ?? y,
        snapshot,
        visibleMove?.pushActivated ?? pushActivated,
        !viewportAdjusted, // Only visible contact may activate pushing in a fitted view.
      );
      const hoveredDrop = document
        .elementFromPoint(ev.clientX, ev.clientY)
        ?.closest<HTMLElement>('[data-workspace-drop]');
      const activeId = useMemoDeskStore.getState().activeWorkspaceId;
      const validDrop = hoveredDrop && hoveredDrop.dataset.workspaceDrop !== activeId ? hoveredDrop : null;
      if (validDrop !== highlightedDrop) {
        clearDropHighlight();
        if (validDrop) {
          validDrop.classList.add('workspace-drop-active');
          highlightedDrop = validDrop;
        }
      }
    };

    const cleanup = () => {
      setDragging(false);
      clearDropHighlight();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };

    const onCancel = () => {
      cleanup();
      restoreCanvasItems(snapshot);
    };

    const onUp = (event: globalThis.PointerEvent) => {
      cleanup();
      const targetId = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>('[data-workspace-drop]')?.dataset.workspaceDrop;
      if (targetId && targetId !== useMemoDeskStore.getState().activeWorkspaceId) {
        restoreCanvasItems(snapshot);
        void useMemoDeskStore
          .getState()
          .transferMemo(memo.id, asWorkspaceId(targetId))
          .catch(() => {
            restoreCanvasItems(snapshot);
            useMemoDeskStore.setState({
              toast: { id: Date.now(), message: '메모를 이동하지 못했습니다. 다시 시도해주세요.' },
            });
          });
        return;
      }
      void commitLayout();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  const startResize = (
    e: PointerEvent<HTMLDivElement>,
    axes: 'x' | 'y' | 'both',
  ) => {
    e.preventDefault();
    e.stopPropagation();
    bringCanvasMemoToFront(memo.id);
    setResizing(true);
    e.currentTarget.setPointerCapture(e.pointerId);

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const current = useMemoDeskStore.getState();
    const snapshot = (
      current.workspaces.find((ws) => ws.id === current.activeWorkspaceId)?.canvasItems ?? []
    ).map((i) => ({ ...i }));
    const canonical = snapshot.find((i) => i.memoId === memo.id);
    const originW = axes === 'y' ? canonical?.width ?? item.width : item.width;
    const originH = axes === 'x' ? canonical?.height ?? item.height : item.height;

    const onMove = (ev: globalThis.PointerEvent) => {
      const nextW =
        axes === 'x' || axes === 'both'
          ? snapValue(originW + (ev.clientX - startClientX), ev.altKey)
          : originW;
      const nextH =
        axes === 'y' || axes === 'both'
          ? snapValue(originH + (ev.clientY - startClientY), ev.altKey)
          : originH;
      resizeCanvasMemo(memo.id, nextW, nextH, snapshot);
    };

    const onCancel = () => {
      setResizing(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      restoreCanvasItems(snapshot);
    };

    const onUp = () => {
      setResizing(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      void commitLayout();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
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
    <article
      data-testid={`canvas-card-${memo.id}`}
      data-color={memo.color}
      onPointerDown={() => bringCanvasMemoToFront(memo.id)}
      style={{
        left: `${item.x}px`,
        top: `${item.y}px`,
        width: `${item.width}px`,
        height: `${item.height}px`,
        zIndex: item.zIndex,
      }}
      className={`group memo-surface absolute flex flex-col overflow-hidden rounded-[10px] border transition-shadow ${
        dragging || resizing
          ? 'border-[var(--primary)] shadow-xl ring-2 ring-[var(--ring)]'
          : 'border-[var(--border)] shadow-sm hover:border-[var(--border-strong)] focus-within:border-[var(--border-strong)] focus-within:shadow-[0_0_0_2px_var(--ring)]'
      }`}
    >
      {/* Crisp sticky-note top accent strip */}
      <div
        className="h-[3px] w-full shrink-0 opacity-90"
        style={{ backgroundColor: accentColor }}
      />

      {/* Draggable header bar */}
      <div
        data-testid={`canvas-drag-${memo.id}`}
        onPointerDown={startMove}
        title={`드래그해 자유롭게 이동 (Alt 누르면 픽셀 단위) · 마지막 수정: ${new Date(memo.updatedAt).toLocaleString('ko-KR')}`}
        className={`memo-header-bar relative flex h-[28px] shrink-0 items-center justify-between border-b border-transparent px-2 pl-2.5 select-none transition-colors group-hover:border-slate-500/10 group-focus-within:border-slate-500/10 ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <div className="inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[11px] text-[var(--fg-muted)] opacity-60 group-hover:opacity-95 group-focus-within:opacity-95">
          {memo.pinned && <Icon name="pin" size={11} className="shrink-0 text-[var(--primary)]" />}
          <Icon name="dots" size={12} className="shrink-0" />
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
        </div>

        <div
          data-color={memo.color}
          className="memo-surface pointer-events-none absolute top-1/2 right-1.5 z-10 inline-flex -translate-y-1/2 items-center gap-0.5 rounded-md py-0.5 pr-0.5 pl-2 opacity-0 shadow-sm transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
        >
          <Button
            size="xsIcon"
            variant={memo.pinned ? 'active' : 'ghost'}
            title={memo.pinned ? '상단 고정 해제' : '상단에 고정'}
            aria-label={memo.pinned ? '상단 고정 해제' : '상단에 고정'}
            onClick={() => void togglePinMemo(memo.id)}
          >
            <Icon name="pin" size={12} />
          </Button>
          <Button
            size="xsIcon"
            title="내용 길이에 맞춰 세로 크기 자동 맞춤"
            aria-label="내용 높이 맞춤"
            onClick={() => void fitCanvasMemoHeight(memo.id)}
          >
            <Icon name="fitHeight" size={12} />
          </Button>

          <Popover>
            <PopoverTrigger asChild>
              <Button size="xsIcon" title="메모 배경색 변경" aria-label="메모 배경색 변경">
                <Icon name="palette" size={12} />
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
            <Icon name="expand" size={12} />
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
            data-testid={`archive-canvas-${memo.id}`}
            onClick={() =>
              void (memo.status === 'archived' ? unarchiveMemo(memo.id) : archiveMemo(memo.id))
            }
          >
            <Icon name="archive" size={12} />
          </Button>
          <Button
            size="xsIcon"
            title={memo.status === 'archived' ? '화면에서 닫기 (보관됨 유지)' : '화면에서 닫기 (보관함 유지)'}
            aria-label="화면에서 닫기"
            data-testid={`close-canvas-${memo.id}`}
            onClick={() => void closeMemoFromActiveWorkspace(memo.id)}
          >
            <Icon name="close" size={12} />
          </Button>
          <Button
            size="xsIcon"
            variant="dangerGhost"
            title="휴지통으로 이동"
            aria-label="휴지통으로 이동"
            onClick={() => void trashMemo(memo.id)}
          >
            <Icon name="trash" size={12} />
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
        onChange={(e) => void updateMemo(memo.id, { title: e.target.value })}
        onBlur={notifyEditorBlur}
        className="w-full shrink-0 border-none bg-transparent px-3 pt-1 pb-0.5 font-semibold tracking-tight text-[var(--fg)] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)] placeholder:text-[var(--fg-muted)] placeholder:opacity-55"
        style={{ fontSize: 'calc(var(--md-font-size) + 1.5px)' }}
      />

      {/* 1-click direct TipTap Markdown body */}
      <MemoChecklistBody
        logicalMemoId={`canvas-${memo.id}`}
        memoId={`canvas-${memo.id}`}
        contentMd={memo.contentMd}
        onChangeMd={(nextMd) => void updateMemo(memo.id, { contentMd: nextMd })}
        onEditorReady={setEditorRef}
        onBlurEditor={notifyEditorBlur}
        className="px-3 pt-1 pb-2.5"
      />

      {/* Compact Tag + Quick Formatting Footer */}
      <MemoTagSuggestions memo={memo}/>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-500/10 px-2.5 py-1 pr-5">
        <div className="flex flex-wrap items-center gap-1">
          {memo.tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--fg-muted)]"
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
              className="h-4.5 w-18 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1 text-[10.5px] text-[var(--fg)] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)]"
            />
          ) : (
            <button
              type="button"
              onClick={() => setAddingTag(true)}
              className="cursor-pointer rounded px-1 text-[10px] text-[var(--fg-muted)] opacity-0 transition-opacity group-hover:opacity-80 group-focus-within:opacity-80 hover:bg-[var(--bg-muted)]"
            >
              + 태그
            </button>
          )}
        </div>

        <MemoFormattingControls editor={editorRef} />
      </div>

      {/* Independent Edge & Corner Resize Handles */}
      <div
        role="separator"
        aria-label="가로 크기 조절"
        onPointerDown={(e) => startResize(e, 'x')}
        className="absolute top-2 right-0 bottom-3 w-1.5 cursor-ew-resize"
      />
      <div
        role="separator"
        aria-label="세로 크기 조절"
        title="드래그해 세로 크기 조절 (더블클릭 시 내용에 맞춤)"
        onPointerDown={(e) => startResize(e, 'y')}
        onDoubleClick={() => void fitCanvasMemoHeight(memo.id)}
        className="absolute right-3 bottom-0 left-2 h-1.5 cursor-ns-resize"
      />
      <div
        data-testid={`canvas-resize-${memo.id}`}
        role="separator"
        aria-label="가로·세로 동시 크기 조절"
        title="드래그해 가로·세로 크기 자유 조절"
        onPointerDown={(e) => startResize(e, 'both')}
        className="absolute right-0 bottom-0 flex h-4 w-4 cursor-nwse-resize items-end justify-end p-1 opacity-0 transition-opacity group-hover:opacity-70 group-focus-within:opacity-70"
      >
        <span className="block h-2 w-2 rounded-br-[2px] border-r-2 border-b-2 border-[var(--fg-muted)]" />
      </div>
    </article>
  );
}

export function FreeformCanvasBoard({ workspace }: { workspace: Workspace }) {
  const [focusedEditor, setFocusedEditor] = useState<Editor | null>(null);
  const memos = useMemoDeskStore((s) => s.memos);
  const focusedMemoId = useMemoDeskStore((s) => s.focusedMemoId);
  const setFocusedMemoId = useMemoDeskStore((s) => s.setFocusedMemoId);
  const updateMemo = useMemoDeskStore((s) => s.updateMemo);
  const createMemo = useMemoDeskStore((s) => s.createMemo);
  const openMemoInBoard = useMemoDeskStore((s) => s.openMemoInBoard);
  const autoArrangeCanvas = useMemoDeskStore((s) => s.autoArrangeCanvas);
  const undoArrange = useMemoDeskStore(s => s.undoCanvasArrange);
  const setSidebarOpen = useMemoDeskStore((s) => s.setSidebarOpen);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [dragOverCanvas, setDragOverCanvas] = useState(false);
  const [boardWidth, setBoardWidth] = useState(0);
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setBoardWidth(el.clientWidth));
    setBoardWidth(el.clientWidth); observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const canonicalItems = (workspace.canvasItems ?? []).filter((item) =>
    isMemoOpenable(memos[item.memoId]),
  );
  const items = projectCanvasToViewport(canonicalItems, boardWidth);

  const maxRight = items.reduce((m, i) => Math.max(m, i.x + i.width), 0);
  const maxBottom = items.reduce((m, i) => Math.max(m, i.y + i.height), 0);

  const focusedMemo = focusedMemoId ? memos[focusedMemoId] : undefined;

  const handleCanvasDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOverCanvas(false);
    const memoId = e.dataTransfer.getData('text/memo-id');
    const el = viewportRef.current;
    if (!memoId || !el) return;
    const rect = el.getBoundingClientRect();
    const x = Math.max(12, Math.round(e.clientX - rect.left + el.scrollLeft - 140));
    const y = Math.max(12, Math.round(e.clientY - rect.top + el.scrollTop - 20));
    void openMemoInBoard(asMemoId(memoId), undefined, { x, y }, el.clientWidth);
  };

  const getBoardWidth = () => viewportRef.current?.clientWidth ?? 1200;

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
      <div
        ref={viewportRef}
        data-testid="freeform-canvas-board"
        onDragOver={(e) => {
          e.preventDefault();
          setDragOverCanvas(true);
        }}
        onDragLeave={() => setDragOverCanvas(false)}
        onDrop={handleCanvasDrop}
        className={`freeform-canvas-grid relative h-full w-full flex-1 overflow-auto transition-colors ${
          dragOverCanvas ? 'ring-2 ring-inset ring-[var(--primary)]' : ''
        }`}
      >
        <div
          className="relative min-h-full min-w-full"
          style={{
            width: maxRight > 0 ? `max(100%, ${maxRight + 14}px)` : '100%',
            height: maxBottom > 0 ? `max(100%, ${maxBottom + 120}px)` : '100%',
          }}
        >
          {items.length === 0 ? (
            <div className="flex h-full min-h-[360px] flex-col items-center justify-center gap-3 p-6 text-xs text-[var(--fg-muted)]">
              <div>자유 크기 보드가 비어 있습니다</div>
              <div className="flex items-center gap-2">
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => void createMemo({ boardWidth: getBoardWidth() })}
                >
                  <Icon name="plus" size={13} /> 새 스티커 메모 추가
                </Button>
                <Button variant="outline" size="md" onClick={() => setSidebarOpen(true)}>
                  <Icon name="archive" size={13} /> 보관함에서 열기
                </Button>
              </div>
              <div className="text-[11px] opacity-75">
                보관함에서 메모를 끌어놓으면 원하는 위치에 바로 열립니다
              </div>
            </div>
          ) : (
            items.map((item) => {
              const memo = memos[item.memoId];
              if (!memo) return null;
              return <CanvasMemoCard key={item.memoId} item={item} memo={memo} visibleItems={items} />;
            })
          )}
        </div>
      </div>

      {/* Floating Compact Action Dock (bottom-right) */}
      <div className="pointer-events-none absolute right-4 bottom-4 z-20 flex items-center gap-1.5">
        <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-chrome)] p-1 shadow-lg backdrop-blur-md">
          <Button
            variant="primary"
            size="sm"
            data-testid="canvas-add-memo-btn"
            className="rounded-full px-3"
            onClick={() => void createMemo({ boardWidth: getBoardWidth() })}
          >
            <Icon name="plus" size={13} /> 새 메모
          </Button>
          <Button
            variant="ghost"
            size="sm"
            data-testid="canvas-auto-arrange-btn"
            className="rounded-full px-2.5"
            title="각 메모 크기를 유지한 채 빈틈없이 자동 정리"
            onClick={() => void autoArrangeCanvas(getBoardWidth(), false)}
          >
            <Icon name="stickyBoard" size={13} /> 자동 정리
          </Button>
          <Button
            variant="ghost"
            size="sm"
            data-testid="canvas-fit-arrange-btn"
            className="rounded-full px-2.5"
            title="각 메모 내용 길이에 맞춰 세로 높이를 조절하고 겹치지 않게 정리"
            onClick={() => void autoArrangeCanvas(getBoardWidth(), true)}
          >
            <Icon name="fitHeight" size={13} /> 내용 높이 맞춤
          </Button>
          <Button disabled={!workspace.previousCanvasItems} title="직전 정리 전 위치·크기로 복원" onClick={() => void undoArrange()}><Icon name="undo" size={13}/>되돌리기</Button>
        </div>
      </div>

      {/* Same Single-Window Focus Overlay */}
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
              <Icon name="minimize" size={13} /> 자유 크기 보드로 복원 (Esc)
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
              className="w-full shrink-0 border-none bg-transparent px-6 pt-4 pb-1 text-xl font-semibold text-[var(--fg)] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)] placeholder:text-[var(--fg-muted)]"
            />
            <MemoChecklistBody
              logicalMemoId={`focus-${focusedMemo.id}`}
              memoId={`${focusedMemo.id}-focus`}
              contentMd={focusedMemo.contentMd}
              onChangeMd={(nextMd) => void updateMemo(focusedMemo.id, { contentMd: nextMd })}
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
