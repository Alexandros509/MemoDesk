import { useEditorState, type Editor } from '@tiptap/react';
import { useEffect, useRef, useState, type TouchEvent } from 'react';
import {
  getActiveWorkspace,
  MEMO_COLOR_OPTIONS,
  useMemoDeskStore,
} from '@/application/store/useMemoDeskStore';
import type { MemoId } from '@/domain/value-objects/ids';
import { collectLeafMemoIds } from '@/domain/services/splitTree';
import { isMemoOpenable } from '@/domain/services/memoLifecycle';
import { formatRelativeTime } from '../board/MemoTileCard';
import { MemoChecklistBody } from '../board/MemoChecklistBody';
import { Icon } from '../icons/UntitledIcons';
import { SidebarForge } from '../sidebar/SidebarForge';
import { MemoActions } from '../board/MemoActions';
import { MemoTagSuggestions } from '../board/MemoTagSuggestions';
import { WorkspaceTab } from '../desktop/WorkspaceTab';
import { CompositionPendingError, readEditorSource, settleEditorComposition } from '../editor/editorCommit';
import { Button, Popover, PopoverContent, PopoverTrigger } from '../ui/primitives';

const MOBILE_PLACEHOLDER = '여기를 탭해 바로 작성하세요... (- [ ] 체크박스)';
const PULL_TRIGGER_PX = 64;

interface MobileEditorToolbarProps {
  editor: Editor | null;
  onExpand?: () => void;
  onDone: () => void;
  saving?: boolean;
  error?: string;
}

function MobileEditorToolbar({ editor, onExpand, onDone, saving = false, error = '' }: MobileEditorToolbarProps) {
  const strikeActive = useEditorState({
    editor,
    selector: ({ editor: current }) => current?.isActive('strike') ?? false,
  }) ?? false;
  const preventFocusLoss = (e: { preventDefault: () => void }) => {
    e.preventDefault();
  };

  return (
    <div
      data-testid="mobile-editor-toolbar"
      className="relative z-25 flex shrink-0 flex-wrap items-center justify-between gap-1 border-t border-[var(--border)] bg-[var(--bg-chrome)] px-2.5 py-1.5 backdrop-blur-md"
    >
      {error && <p role="alert" className="w-full text-xs text-[var(--danger)]">{error}</p>}
      <div className="flex items-center gap-1">
        <Button
          size="icon"
          variant="ghost"
          title="실행 취소"
          aria-label="실행 취소"
          onMouseDown={preventFocusLoss}
          onPointerDown={preventFocusLoss}
          onClick={() => editor?.chain().focus().undo().run()}
        >
          <Icon name="undo" size={16} />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          title="굵게"
          aria-label="굵게"
          onMouseDown={preventFocusLoss}
          onPointerDown={preventFocusLoss}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <Icon name="bold" size={15} />
        </Button>
        <Button
          size="icon"
          variant={strikeActive ? 'active' : 'ghost'}
          title="취소선"
          aria-label="취소선"
          aria-pressed={strikeActive}
          disabled={!editor || saving}
          onMouseDown={preventFocusLoss}
          onPointerDown={preventFocusLoss}
          onClick={() => editor?.chain().focus().toggleStrike().run()}
        >
          <span aria-hidden="true" className="text-sm font-semibold line-through">S</span>
        </Button>
        <Button
          size="icon"
          variant="ghost"
          title="체크박스 토글"
          aria-label="체크박스 토글"
          onMouseDown={preventFocusLoss}
          onPointerDown={preventFocusLoss}
          onClick={() => editor?.chain().focus().toggleTaskList().run()}
        >
          <Icon name="checkSquare" size={16} />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          title="글머리 목록"
          aria-label="글머리 목록"
          onMouseDown={preventFocusLoss}
          onPointerDown={preventFocusLoss}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          <Icon name="list" size={16} />
        </Button>
      </div>

      <div className="flex items-center gap-1.5">
        {onExpand && (
          <Button
            size="sm"
            variant="outline"
            aria-label="전체화면 확대"
            onMouseDown={preventFocusLoss}
            onPointerDown={preventFocusLoss}
            onClick={onExpand}
          >
            <Icon name="expand" size={13} />
            <span>확대</span>
          </Button>
        )}
        <Button
          size="sm"
          variant="primary"
          data-testid="mobile-edit-done-btn"
          disabled={saving}
          onMouseDown={preventFocusLoss}
          onPointerDown={preventFocusLoss}
          onClick={onDone}
        >
          <Icon name="check" size={13} />
          <span>{saving ? '저장 중…' : '완료'}</span>
        </Button>
      </div>
    </div>
  );
}

export function MobileM3Shell() {
  const workspaces = useMemoDeskStore((s) => s.workspaces);
  const activeWorkspaceId = useMemoDeskStore((s) => s.activeWorkspaceId);
  const memos = useMemoDeskStore((s) => s.memos);
  const theme = useMemoDeskStore((s) => s.settings.theme);
  const authUser = useMemoDeskStore((s) => s.authUser);
  const syncStatus = useMemoDeskStore((s) => s.syncStatus);
  const pendingSyncCount = useMemoDeskStore((s) => s.pendingSyncCount);
  const mobilePrefs = useMemoDeskStore((s) => s.mobilePrefs);
  const focusedMemoId = useMemoDeskStore((s) => s.focusedMemoId);
  const availableUpdate = useMemoDeskStore((s) => s.availableUpdate);

  const setFocusedMemoId = useMemoDeskStore((s) => s.setFocusedMemoId);
  const sidebarOpen = useMemoDeskStore((s) => s.sidebarOpen);
  const setSidebarOpen = useMemoDeskStore((s) => s.setSidebarOpen);
  const createMemo = useMemoDeskStore((s) => s.createMemo);
  const updateMemo = useMemoDeskStore((s) => s.updateMemo);
  const togglePinMemo = useMemoDeskStore((s) => s.togglePinMemo);
  const filterColors = useMemoDeskStore((s) => s.filterColors);
  const filterTags = useMemoDeskStore((s) => s.filterTags);
  const toggleFilterColor = useMemoDeskStore((s) => s.toggleFilterColor);
  const toggleFilterTag = useMemoDeskStore((s) => s.toggleFilterTag);
  const clearMemoFilters = useMemoDeskStore((s) => s.clearMemoFilters);
  const closeMemoFromActiveWorkspace = useMemoDeskStore((s) => s.closeMemoFromActiveWorkspace);
  const trashMemo = useMemoDeskStore((s) => s.trashMemo);
  const setSyncModalOpen = useMemoDeskStore((s) => s.setSyncModalOpen);
  const triggerSync = useMemoDeskStore((s) => s.triggerSync);
  const notifyEditorBlur = useMemoDeskStore((s) => s.notifyEditorBlur);

  const [mobileSearch, setMobileSearch] = useState('');
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [fabOpen, setFabOpen] = useState(false);
  const [editingMemoId, setEditingMemoId] = useState<MemoId | null>(null);
  const [activeEditor, setActiveEditor] = useState<Editor | null>(null);
  const [focusedEditor, setFocusedEditor] = useState<Editor | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [pullDistance, setPullDistance] = useState(0);

  const mainScrollRef = useRef<HTMLElement | null>(null);
  const pullStartYRef = useRef<number | null>(null);
  const lastHeaderTapRef = useRef<{ id: string; time: number }>({ id: '', time: 0 });
  const blurGraceTimerRef = useRef<number | null>(null);
  const focusScrollRef = useRef(0);
  const inlineEditorsRef = useRef(new Map<MemoId, Editor>());
  useEffect(() => {
    setSaveError('');
    if (focusedMemoId) focusScrollRef.current = mainScrollRef.current?.scrollTop ?? 0;
  }, [focusedMemoId]);

  useEffect(() => {
    return () => {
      if (blurGraceTimerRef.current !== null) {
        window.clearTimeout(blurGraceTimerRef.current);
      }
    };
  }, []);

  const activeWs = getActiveWorkspace({ workspaces, activeWorkspaceId });
  const q = mobileSearch.trim().toLowerCase();
  const wsActiveMemos = (activeWs ? collectLeafMemoIds(activeWs.layout) : [])
    .map((id) => memos[id])
    .filter((m): m is NonNullable<typeof m> => Boolean(m && isMemoOpenable(m)));
  const mobileAvailableTags = Array.from(new Set(wsActiveMemos.flatMap((m) => m.tags))).sort((a, b) =>
    a.localeCompare(b, 'ko'),
  );
  const mobileFilterCount = filterColors.length + filterTags.length;
  const openMemos = wsActiveMemos
    .filter((m) => (filterColors.length === 0 ? true : filterColors.includes(m.color)))
    .filter((m) =>
      filterTags.length === 0
        ? true
        : filterTags.every((t) => m.tags.some((mt) => mt.toLowerCase() === t.toLowerCase())),
    )
    .filter(
      (m) =>
        !q ||
        m.title.toLowerCase().includes(q) ||
        m.plainText.toLowerCase().includes(q) ||
        m.tags.some((t) => t.toLowerCase().includes(q)),
    )
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  const pinnedMobileCount = openMemos.filter((m) => Boolean(m.pinned)).length;

  const focusedMemo = focusedMemoId ? memos[focusedMemoId] : undefined;
  const isTypingInline = Boolean(editingMemoId && !focusedMemo);

  const ringClass =
    syncStatus === 'synced'
      ? 'presence-synced'
      : syncStatus === 'syncing'
        ? 'presence-syncing'
        : syncStatus === 'retry'
          ? 'presence-retry'
          : 'presence-local';

  const markInlineFocus = (memoId: MemoId, editorInstance?: Editor) => {
    if (blurGraceTimerRef.current !== null) {
      window.clearTimeout(blurGraceTimerRef.current);
      blurGraceTimerRef.current = null;
    }
    if (mobilePrefs.autoFocusOnTap) {
      setEditingMemoId(null);
      setActiveEditor(null);
      setFocusedMemoId(memoId);
      return;
    }
    setFabOpen(false);
    if (editingMemoId !== memoId) setSaveError('');
    setEditingMemoId(memoId);
    setActiveEditor(editorInstance ?? inlineEditorsRef.current.get(memoId) ?? null);
  };

  const scheduleInlineBlurCheck = () => {
    notifyEditorBlur();
    if (blurGraceTimerRef.current !== null) {
      window.clearTimeout(blurGraceTimerRef.current);
    }
    // Grace delay lets focus move cleanly between title <-> body of the same or another card
    blurGraceTimerRef.current = window.setTimeout(() => {
      const activeEl = document.activeElement;
      const stillInCard = Boolean(activeEl?.closest('[data-mobile-card="true"]'));
      if (!stillInCard) {
        setEditingMemoId(null);
        setActiveEditor(null);
      }
    }, 180);
  };

  const finishMobileEditing = async () => {
    if (saving) return;
    const memoId = focusedMemoId ?? editingMemoId;
    if (!memoId) return;
    const editor = focusedMemoId ? focusedEditor : activeEditor;
    const retry = !!saveError;
    const scrollTop = focusedMemoId ? focusScrollRef.current : mainScrollRef.current?.scrollTop ?? 0;
    setSaving(true); setSaveError('');
    if (blurGraceTimerRef.current !== null) {
      window.clearTimeout(blurGraceTimerRef.current);
      blurGraceTimerRef.current = null;
    }
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    if (blurGraceTimerRef.current !== null) { window.clearTimeout(blurGraceTimerRef.current); blurGraceTimerRef.current = null; }
    try {
      await settleEditorComposition(editor);
      if (editor) {
        const contentMd = readEditorSource(editor);
        if (retry || contentMd !== useMemoDeskStore.getState().memos[memoId]?.contentMd) await updateMemo(memoId, { contentMd });
      } else if (retry) {
        await updateMemo(memoId, { title: useMemoDeskStore.getState().memos[memoId]?.title ?? '' });
      }
      await useMemoDeskStore.getState().flushMemoSave(memoId);
      setEditingMemoId(null); setActiveEditor(null); setFocusedEditor(null); setFocusedMemoId(null);
      notifyEditorBlur();
      window.requestAnimationFrame(() => { if (mainScrollRef.current) mainScrollRef.current.scrollTop = scrollTop; });
    } catch (error) {
      setSaveError(error instanceof CompositionPendingError ? error.message : '기기에 저장하지 못했습니다. 내용을 유지한 채 다시 시도해주세요.');
      editor?.commands.focus();
    } finally { setSaving(false); }
  };

  const handleHeaderTap = (targetId: string, onDoubleTap: () => void, eventTarget: EventTarget) => {
    if ((eventTarget as HTMLElement).closest('button')) return;
    const now = Date.now();
    const prev = lastHeaderTapRef.current;
    if (prev.id === targetId && now - prev.time < 340) {
      lastHeaderTapRef.current = { id: '', time: 0 };
      onDoubleTap();
    } else {
      lastHeaderTapRef.current = { id: targetId, time: now };
    }
  };

  const handlePullTouchStart = (e: TouchEvent<HTMLElement>) => {
    if (isTypingInline || !authUser) return;
    const el = mainScrollRef.current;
    if (el && el.scrollTop <= 0 && e.touches.length === 1) {
      pullStartYRef.current = e.touches[0]?.clientY ?? null;
    } else {
      pullStartYRef.current = null;
    }
  };

  const handlePullTouchMove = (e: TouchEvent<HTMLElement>) => {
    if (pullStartYRef.current === null || isTypingInline || !authUser) return;
    const el = mainScrollRef.current;
    if (!el || el.scrollTop > 0) {
      pullStartYRef.current = null;
      setPullDistance(0);
      return;
    }
    const currentY = e.touches[0]?.clientY ?? pullStartYRef.current;
    const delta = currentY - pullStartYRef.current;
    if (delta > 8) {
      setPullDistance(Math.min(88, Math.round(delta * 0.55)));
    } else {
      setPullDistance(0);
    }
  };

  const handlePullTouchEnd = () => {
    if (pullDistance >= PULL_TRIGGER_PX && authUser && syncStatus !== 'syncing') {
      void triggerSync({ pullRemote: true, showFeedback: true });
    }
    pullStartYRef.current = null;
    setPullDistance(0);
  };

  return (
    <div
      data-testid="mobile-m3-shell"
      className="relative flex h-full w-full flex-col overflow-hidden bg-[var(--m3-bg)] text-[var(--fg)]"
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      {theme === 'paper' && <div className="paper-grain" />}

      {/* Top Search Bar & Workspace Filter Chips: auto-hide while typing inline to reclaim ~100px for keyboard */}
      {!isTypingInline && (
        <>
          {/* Material 3 Docked Search Pill */}
          <div className="relative z-10 shrink-0 px-3 pt-2.5 pb-2">
            <div className="flex h-11 items-center gap-1 rounded-full bg-[var(--m3-surface-high)] px-1.5">
              <Button
                size="icon"
                aria-label="보관함 서랍 열기"
                onClick={() => setSidebarOpen(true)}
              >
                <Icon name="menu" size={18} />
              </Button>
              <input
                type="text"
                value={mobileSearch}
                onChange={(e) => setMobileSearch(e.target.value)}
                placeholder="현재 작업공간 메모 검색..."
                aria-label="모바일 메모 검색"
                className="min-w-0 flex-1 border-none bg-transparent text-[13.5px] text-[var(--fg)] outline-none placeholder:text-[var(--fg-muted)]"
              />
              {authUser && (
                <Button
                  size="icon"
                  disabled={syncStatus === 'syncing'}
                  aria-label="지금 클라우드 동기화"
                  data-testid="mobile-quick-sync-btn"
                  onClick={() => void triggerSync({ pullRemote: true, showFeedback: true })}
                  className="relative"
                >
                  <Icon
                    name="restore"
                    size={16}
                    className={syncStatus === 'syncing' ? 'animate-spin' : ''}
                  />
                  {pendingSyncCount > 0 && (
                    <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-amber-500" />
                  )}
                </Button>
              )}
              <Button
                size="icon"
                aria-label="Google 동기화 상태"
                data-testid="mobile-sync-btn"
                onClick={() => setSyncModalOpen(true)}
              >
                <span className={`presence-ring ${ringClass}`} />
              </Button>
            </div>
          </div>

          {/* Mobile In-App Update Available Banner */}
          {availableUpdate && (
            <div className="relative z-10 shrink-0 px-3 pb-1.5">
              <button
                type="button"
                data-testid="mobile-update-banner"
                onClick={() => setSyncModalOpen(true)}
                className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-blue-500/35 bg-blue-500/12 px-3 py-1.5 text-left text-[11.5px] font-semibold text-blue-700 dark:text-blue-300"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="download" size={13} /> 새 버전 v{availableUpdate.latestVersion} 업데이트 가능
                </span>
                <span className="text-[11px] underline">설치</span>
              </button>
            </div>
          )}

          {/* Material 3 Workspace Filter Chips */}
          <div className="relative z-10 flex shrink-0 items-center gap-1.5 overflow-x-auto px-3 pb-2">
            {workspaces.map(ws => <WorkspaceTab key={ws.id} workspace={ws} mobile/>)}
            <Button size="xsIcon" aria-label="새 작업공간 추가" onClick={() => void useMemoDeskStore.getState().addWorkspace()}><Icon name="plus" size={13}/></Button>
            <Button
              size="xsIcon"
              variant={mobileFilterOpen || mobileFilterCount > 0 ? 'active' : 'ghost'}
              aria-label="색상·태그 필터"
              onClick={() => setMobileFilterOpen((v) => !v)}
            >
              <Icon name="filter" size={13} />
            </Button>
            <Button size="xsIcon" aria-label="도움말·단축키·태그 설정" onClick={() => useMemoDeskStore.getState().setHelpOpen(true)}><Icon name="help" size={14}/></Button>
          </div>
          {(mobileFilterOpen || mobileFilterCount > 0) && (
            <div className="relative z-10 mx-3 mb-2 flex flex-col gap-1.5 rounded-xl border border-[var(--m3-outline)] bg-[var(--bg-surface)] p-2">
              <div className="flex items-center justify-between text-[11px] text-[var(--fg-muted)]">
                <span className="font-medium">색상 · 태그 필터</span>
                {mobileFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={clearMemoFilters}
                    className="cursor-pointer font-semibold text-[var(--m3-primary)]"
                  >
                    초기화
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {MEMO_COLOR_OPTIONS.map((c) => {
                  const active = filterColors.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={active}
                      aria-label={`색상 필터 ${c.name}`}
                      onClick={() => toggleFilterColor(c.id)}
                      className={`h-5 w-5 cursor-pointer rounded-full border border-[var(--border-strong)] ${
                        active ? 'ring-2 ring-[var(--m3-primary)] ring-offset-1' : 'opacity-75'
                      }`}
                      style={{ backgroundColor: c.dot }}
                    />
                  );
                })}
              </div>
              {mobileAvailableTags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {mobileAvailableTags.map((tag) => {
                    const active = filterTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleFilterTag(tag)}
                        className={`cursor-pointer rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                          active
                            ? 'border-[var(--m3-primary)] bg-[var(--m3-primary)] text-white'
                            : 'border-[var(--m3-outline)] bg-[var(--bg-muted)] text-[var(--fg-muted)]'
                        }`}
                      >
                        #{tag}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Pull-to-Refresh Indicator */}
      {pullDistance > 0 && (
        <div
          className="relative z-10 flex shrink-0 items-center justify-center overflow-hidden text-[11.5px] font-medium text-[var(--fg-muted)] transition-all"
          style={{ height: `${Math.min(40, pullDistance * 0.6)}px` }}
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-0.5 shadow-2xs">
            <Icon
              name="restore"
              size={12}
              className={pullDistance >= PULL_TRIGGER_PX ? 'text-[var(--m3-primary)]' : ''}
            />
            {pullDistance >= PULL_TRIGGER_PX ? '놓으면 지금 동기화' : '아래로 당겨 동기화'}
          </span>
        </div>
      )}

      {/* 1-Column Vertical Card Stack (Tap to edit inline immediately) */}
      <main
        ref={mainScrollRef}
        onTouchStart={handlePullTouchStart}
        onTouchMove={handlePullTouchMove}
        onTouchEnd={handlePullTouchEnd}
        className={`relative z-5 flex flex-1 flex-col gap-2.5 overflow-y-auto scroll-pb-24 px-3 pt-1.5 ${
          isTypingInline ? 'pb-8' : 'pb-36'
        }`}
      >
        {openMemos.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-[var(--m3-outline)] py-12 text-xs text-[var(--fg-muted)]">
            <span>이 작업공간에 열린 메모가 없습니다.</span>
            <Button variant="primary" onClick={() => void createMemo().then(setFocusedMemoId)}>
              <Icon name="plus" size={13} /> 새 메모 바로 쓰기
            </Button>
          </div>
        ) : (
          openMemos.map((memo, index) => {
            const colorObj =
              MEMO_COLOR_OPTIONS.find((c) => c.id === memo.color) ?? MEMO_COLOR_OPTIONS[0];
            const showPinnedDivider = pinnedMobileCount > 0 && index === 0;
            const showOthersDivider = pinnedMobileCount > 0 && index === pinnedMobileCount;
            return (
              <div key={memo.id} className="contents">
                {showPinnedDivider && (
                  <div className="flex items-center gap-1 px-1 text-[11px] font-semibold text-[var(--fg-muted)]">
                    <Icon name="pin" size={11} className="text-[var(--m3-primary)]" />
                    <span>고정됨 ({pinnedMobileCount})</span>
                  </div>
                )}
                {showOthersDivider && (
                  <div className="mt-1 px-1 text-[11px] font-semibold text-[var(--fg-muted)]">
                    기타 ({openMemos.length - pinnedMobileCount})
                  </div>
                )}
              <article
                data-color={memo.color}
                data-mobile-card="true"
                data-testid={`mobile-card-${memo.id}`}
                className="memo-surface flex shrink-0 flex-col overflow-hidden rounded-2xl border border-[var(--m3-outline)] transition-shadow focus-within:border-[var(--m3-primary)] focus-within:shadow-[0_0_0_2px_var(--m3-primary-container)]"
              >
                {/* Always-visible shrink-0 header: color dot picker + timestamp + double-tap to focus */}
                <div
                  data-testid={`mobile-card-header-${memo.id}`}
                  onClick={(e) =>
                    handleHeaderTap(
                      memo.id,
                      () => {
                        setEditingMemoId(null);
                        setFocusedMemoId(memo.id);
                      },
                      e.target,
                    )
                  }
                  onDoubleClick={(e) => {
                    if ((e.target as HTMLElement).closest('button')) return;
                    setEditingMemoId(null);
                    setFocusedMemoId(memo.id);
                  }}
                  className="flex shrink-0 items-center justify-between px-3 pt-2 select-none"
                >
                  <div className="inline-flex min-w-0 items-center gap-2 text-[11px] text-[var(--fg-muted)]">
                    <Popover>
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          aria-label="메모 색상 변경"
                          data-testid={`mobile-color-btn-${memo.id}`}
                          className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10"
                        >
                          <span
                            className="h-3 w-3 rounded-full border border-black/20"
                            style={{ backgroundColor: colorObj?.dot ?? '#e2e8f0' }}
                          />
                        </button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto rounded-xl p-2" align="start">
                        <div className="grid grid-cols-5 gap-2">
                          {MEMO_COLOR_OPTIONS.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              aria-label={`메모 색상 ${c.name}`}
                              onClick={() => void updateMemo(memo.id, { color: c.id })}
                              className={`h-5 w-5 cursor-pointer rounded-full border border-[var(--border-strong)] transition-transform active:scale-110 ${
                                memo.color === c.id ? 'ring-2 ring-[var(--primary)] ring-offset-1' : ''
                              }`}
                              style={{ backgroundColor: c.dot }}
                            />
                          ))}
                        </div>
                      </PopoverContent>
                    </Popover>
                    <span className="whitespace-nowrap">{formatRelativeTime(memo.updatedAt)}</span>
                    {memo.status === 'archived' && (
                      <span
                        data-testid={`archived-badge-${memo.id}`}
                        className="shrink-0 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)]/85 px-1.5 py-0.2 text-[9.5px] font-semibold text-[var(--fg-muted)]"
                      >
                        보관됨
                      </span>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button
                      size="xsIcon"
                      variant={memo.pinned ? 'active' : 'ghost'}
                      aria-label={memo.pinned ? '상단 고정 해제' : '상단에 고정'}
                      onClick={() => void togglePinMemo(memo.id)}
                    >
                      <Icon name="pin" size={13} />
                    </Button>
                    <MemoActions memoId={memo.id}/>
                    <Button
                      size="xsIcon"
                      aria-label="전체화면 확대"
                      onClick={() => {
                        setEditingMemoId(null);
                        setFocusedMemoId(memo.id);
                      }}
                    >
                      <Icon name="expand" size={13} />
                    </Button>
                    <Button
                      size="xsIcon"
                      aria-label="화면에서 닫기"
                      onClick={() => void closeMemoFromActiveWorkspace(memo.id)}
                    >
                      <Icon name="close" size={13} />
                    </Button>
                    <Button
                      size="xsIcon"
                      variant="dangerGhost"
                      aria-label="휴지통으로 이동"
                      onClick={() => void trashMemo(memo.id)}
                    >
                      <Icon name="trash" size={13} />
                    </Button>
                  </div>
                </div>

                <input
                  data-memo-title
                  type="text"
                  value={memo.title}
                  placeholder="제목 (선택)"
                  onFocus={() => markInlineFocus(memo.id)}
                  onBlur={scheduleInlineBlurCheck}
                  onChange={(e) => void updateMemo(memo.id, { title: e.target.value })}
                  className="w-full shrink-0 border-none bg-transparent px-3 pt-1 pb-0.5 text-[15px] font-semibold text-[var(--fg)] outline-none placeholder:text-[var(--fg-muted)]"
                />
                <MemoChecklistBody
                  logicalMemoId={`mobile-${memo.id}`}
                  memoId={`mobile-${memo.id}`}
                  onEditorReady={editor => { if (editor) inlineEditorsRef.current.set(memo.id, editor); else inlineEditorsRef.current.delete(memo.id); }}
                  contentMd={memo.contentMd}
                  onChangeMd={(nextMd) => void updateMemo(memo.id, { contentMd: nextMd })}
                  onFocusEditor={(ed) => markInlineFocus(memo.id, ed)}
                  onBlurEditor={scheduleInlineBlurCheck}
                  placeholder={MOBILE_PLACEHOLDER}
                  autoGrow
                  className="px-3 pt-1 pb-3.5"
                />
                <MemoTagSuggestions memo={memo}/>
              </article>
              </div>
            );
          })
        )}
      </main>

      {/* Slim Keyboard Formatting Toolbar (when editing inline) */}
      {isTypingInline && (
        <MobileEditorToolbar
          editor={activeEditor}
          saving={saving}
          error={saveError}
          onExpand={
            editingMemoId
              ? () => {
                  const targetId = editingMemoId;
                  setEditingMemoId(null);
                  setActiveEditor(null);
                  setFocusedMemoId(targetId);
                }
              : undefined
          }
          onDone={finishMobileEditing}
        />
      )}

      {/* Material 3 Expressive FAB Menu (hidden while typing to avoid covering text) */}
      {!isTypingInline && !focusedMemo && (
        <div className="absolute right-4 bottom-5 z-20 flex flex-col items-end gap-2">
          {fabOpen && (
            <>
              <button
                type="button"
                onClick={() => {
                  setFabOpen(false);
                  void createMemo({ template: 'blank' }).then(setFocusedMemoId);
                }}
                className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[var(--m3-primary-container)] px-4 text-[13px] font-semibold text-[var(--m3-on-primary-container)] shadow-md"
              >
                <Icon name="plus" size={15} /> 새 메모 바로 쓰기
              </button>
              <button
                type="button"
                onClick={() => {
                  setFabOpen(false);
                  void createMemo({ template: 'checklist' }).then(setFocusedMemoId);
                }}
                className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[var(--m3-primary-container)] px-4 text-[13px] font-semibold text-[var(--m3-on-primary-container)] shadow-md"
              >
                <Icon name="checkSquare" size={15} /> 체크리스트 메모
              </button>
              <button
                type="button"
                onClick={() => {
                  setFabOpen(false);
                  setSidebarOpen(true);
                }}
                className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[var(--m3-primary-container)] px-4 text-[13px] font-semibold text-[var(--m3-on-primary-container)] shadow-md"
              >
                <Icon name="archive" size={15} /> 보관함에서 열기
              </button>
            </>
          )}
          <button
            type="button"
            aria-label={fabOpen ? 'FAB 메뉴 닫기' : '새 메모 메뉴 열기'}
            onClick={() => setFabOpen((v) => !v)}
            className={`flex cursor-pointer items-center justify-center bg-[var(--m3-primary)] text-white shadow-lg transition-all ${
              fabOpen ? 'h-12 w-12 rounded-full' : 'h-13.5 w-13.5 rounded-2xl'
            }`}
          >
            <Icon name={fabOpen ? 'close' : 'plus'} size={20} />
          </button>
        </div>
      )}

      {/* Mobile Focused Single-Card View (double-tap header to return) */}
      {focusedMemo && (
        <div
          data-testid="mobile-focused-view"
          className="absolute inset-0 z-30 flex flex-col bg-[var(--m3-bg)]"
          style={{
            paddingTop: 'env(safe-area-inset-top)',
            paddingBottom: 'env(safe-area-inset-bottom)',
          }}
        >
          <div
            onClick={(e) =>
              handleHeaderTap(
                `focus-${focusedMemo.id}`,
                () => {
                  void finishMobileEditing();
                },
                e.target,
              )
            }
            onDoubleClick={(e) => {
              if ((e.target as HTMLElement).closest('button')) return;
              void finishMobileEditing();
            }}
            className="flex shrink-0 items-center justify-between px-3 py-2 select-none"
          >
            <Button
              variant="outline"
              disabled={saving}
              onClick={() => {
                void finishMobileEditing();
              }}
            >
              <Icon name="minimize" size={13} /> 카드 목록
            </Button>

            <div className="flex items-center gap-2">
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label="메모 색상 변경"
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-surface)]"
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-black/20"
                      style={{
                        backgroundColor:
                          (
                            MEMO_COLOR_OPTIONS.find((c) => c.id === focusedMemo.color) ??
                            MEMO_COLOR_OPTIONS[0]
                          )?.dot ?? '#e2e8f0',
                      }}
                    />
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-auto rounded-xl p-2" align="end">
                  <div className="grid grid-cols-5 gap-2">
                    {MEMO_COLOR_OPTIONS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        aria-label={`메모 색상 ${c.name}`}
                        onClick={() => void updateMemo(focusedMemo.id, { color: c.id })}
                        className={`h-5 w-5 cursor-pointer rounded-full border border-[var(--border-strong)] ${
                          focusedMemo.color === c.id ? 'ring-2 ring-[var(--primary)] ring-offset-1' : ''
                        }`}
                        style={{ backgroundColor: c.dot }}
                      />
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
              <span className="text-xs text-[var(--fg-muted)]">
                {formatRelativeTime(focusedMemo.updatedAt)}
              </span>
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col px-3 pb-2">
            <div
              data-color={focusedMemo.color}
              className="memo-surface flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[var(--m3-outline)]"
            >
              <input
                data-memo-title
                type="text"
                value={focusedMemo.title}
                placeholder="제목"
                onBlur={notifyEditorBlur}
                onChange={(e) => void updateMemo(focusedMemo.id, { title: e.target.value })}
                className="w-full shrink-0 border-none bg-transparent px-4 pt-3 pb-1 text-lg font-semibold text-[var(--fg)] outline-none placeholder:text-[var(--fg-muted)]"
              />
              <MemoChecklistBody
                logicalMemoId={`mobile-focus-${focusedMemo.id}`}
                memoId={`mobile-focus-${focusedMemo.id}`}
                contentMd={focusedMemo.contentMd}
                onChangeMd={(nextMd) => void updateMemo(focusedMemo.id, { contentMd: nextMd })}
                onEditorReady={setFocusedEditor}
                onBlurEditor={notifyEditorBlur}
                placeholder={MOBILE_PLACEHOLDER}
                className="px-4 pb-6"
                autoFocus
              />
              <MemoTagSuggestions memo={focusedMemo}/>
            </div>
          </div>

          <MobileEditorToolbar
            editor={focusedEditor}
            saving={saving}
            error={saveError}
            onDone={() => void finishMobileEditing()}
          />
        </div>
      )}

      {/* Slide-over Archive / Trash Drawer */}
      {sidebarOpen && (
        <div
          className="absolute inset-0 z-40 flex bg-black/45"
          style={{
            paddingTop: 'env(safe-area-inset-top)',
            paddingBottom: 'env(safe-area-inset-bottom)',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSidebarOpen(false);
          }}
        >
          <div className="h-full w-[296px] max-w-[85%] overflow-hidden rounded-r-2xl shadow-2xl">
            <SidebarForge isMobile onItemOpened={() => setSidebarOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
