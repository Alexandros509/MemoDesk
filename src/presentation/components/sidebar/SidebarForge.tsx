import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  getAllOpenMemoIds,
  MEMO_COLOR_OPTIONS,
  useMemoDeskStore,
} from '@/application/store/useMemoDeskStore';
import {
  filterAndSortMemos,
  getDisplayTitle,
  isTrashBlankMemo,
} from '@/domain/services/memoLifecycle';
import type { MemoId } from '@/domain/value-objects/ids';
import { formatRelativeTime } from '../board/MemoTileCard';
import { Icon } from '../icons/UntitledIcons';
import { MemoActions } from '../board/MemoActions';
import { Button } from '../ui/primitives';

export interface SidebarForgeProps {
  isMobile?: boolean;
  onItemOpened?: () => void;
}

export function SidebarForge({ isMobile = false, onItemOpened }: SidebarForgeProps) {
  const memosMap = useMemoDeskStore((s) => s.memos);
  const workspaces = useMemoDeskStore((s) => s.workspaces);
  const sidebarTab = useMemoDeskStore((s) => s.sidebarTab);
  const searchQuery = useMemoDeskStore((s) => s.searchQuery);
  const filterColors = useMemoDeskStore((s) => s.filterColors);
  const filterTags = useMemoDeskStore((s) => s.filterTags);
  const sortBy = useMemoDeskStore((s) => s.sortBy);
  const settings = useMemoDeskStore((s) => s.settings);
  const supportsDirectVault = useMemoDeskStore((s) => s.supportsDirectVault);
  const obsidianEnabled = useMemoDeskStore((s) => Boolean(s.obsidianConfig.enabled && s.obsidianConfig.vaultPath));

  const setSidebarTab = useMemoDeskStore((s) => s.setSidebarTab);
  const setSearchQuery = useMemoDeskStore((s) => s.setSearchQuery);
  const toggleFilterColor = useMemoDeskStore((s) => s.toggleFilterColor);
  const toggleFilterTag = useMemoDeskStore((s) => s.toggleFilterTag);
  const clearMemoFilters = useMemoDeskStore((s) => s.clearMemoFilters);
  const setSortBy = useMemoDeskStore((s) => s.setSortBy);
  const createMemo = useMemoDeskStore((s) => s.createMemo);
  const openMemoInBoard = useMemoDeskStore((s) => s.openMemoInBoard);
  const togglePinMemo = useMemoDeskStore((s) => s.togglePinMemo);
  const archiveMemo = useMemoDeskStore((s) => s.archiveMemo);
  const unarchiveMemo = useMemoDeskStore((s) => s.unarchiveMemo);
  const trashMemo = useMemoDeskStore((s) => s.trashMemo);
  const restoreMemo = useMemoDeskStore((s) => s.restoreMemo);
  const setPendingPermanentDeleteId = useMemoDeskStore((s) => s.setPendingPermanentDeleteId);
  const setPendingBulkDelete = useMemoDeskStore((s) => s.setPendingBulkDelete);
  const purgeEmptyTrashedMemos = useMemoDeskStore((s) => s.purgeEmptyTrashedMemos);
  const bulkRestoreMemos = useMemoDeskStore((s) => s.bulkRestoreMemos);
  const exportBackupJson = useMemoDeskStore((s) => s.exportBackupJson);
  const importBackupJson = useMemoDeskStore((s) => s.importBackupJson);
  const exportAllAsMarkdownZip = useMemoDeskStore((s) => s.exportAllAsMarkdownZip);
  const setObsidianModalOpen = useMemoDeskStore((s) => s.setObsidianModalOpen);
  const updateSettings = useMemoDeskStore((s) => s.updateSettings);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [trashSelectMode, setTrashSelectMode] = useState(false);
  const [selectedTrashIds, setSelectedTrashIds] = useState<Set<MemoId>>(() => new Set());

  const allMemos = Object.values(memosMap);
  const trashedMemos = allMemos.filter((m) => m.status === 'trashed');
  const trashCount = trashedMemos.length;
  const blankTrashCount = trashedMemos.filter((m) => isTrashBlankMemo(m)).length;
  const openIds = getAllOpenMemoIds(workspaces);
  const allAvailableTags = Array.from(
    new Set(allMemos.filter((m) => m.status !== 'trashed').flatMap((m) => m.tags)),
  ).sort((a, b) => a.localeCompare(b, 'ko'));
  const activeFilterCount = filterColors.length + filterTags.length;
  const filtered = filterAndSortMemos(allMemos, {
    tab: sidebarTab,
    query: searchQuery,
    sortBy,
    colors: filterColors,
    tags: filterTags,
  });
  const pinnedCount = sidebarTab !== 'trash' ? filtered.filter((m) => Boolean(m.pinned)).length : 0;

  useEffect(() => {
    if (sidebarTab !== 'trash' || trashCount === 0) {
      setTrashSelectMode(false);
      setSelectedTrashIds(new Set());
    }
  }, [sidebarTab, trashCount]);

  // Prune any selected IDs that were deleted or restored
  const validSelectedIds = Array.from(selectedTrashIds).filter(
    (id) => memosMap[id]?.status === 'trashed',
  );
  const filteredTrashedIds = sidebarTab === 'trash' ? filtered.map((m) => m.id) : [];
  const allFilteredSelected =
    filteredTrashedIds.length > 0 &&
    filteredTrashedIds.every((id) => selectedTrashIds.has(id));

  const toggleTrashSelection = (memoId: MemoId) => {
    setSelectedTrashIds((prev) => {
      const next = new Set(prev);
      if (next.has(memoId)) next.delete(memoId);
      else next.add(memoId);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedTrashIds(new Set());
    } else {
      setSelectedTrashIds(new Set(filteredTrashedIds));
    }
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importBackupJson(text);
    } catch (err) {
      alert(err instanceof Error ? err.message : '백업 파일을 읽을 수 없습니다.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      data-testid="archive-sidebar"
      className="flex h-full w-full flex-col overflow-hidden bg-[var(--bg-surface)] text-[var(--fg)]"
    >
      <div className="flex flex-col gap-2.5 border-b border-[var(--border)] p-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold">
            <Icon name="archive" size={14} /> 메모 보관함
          </span>
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              className="h-6 px-2 text-[11px]"
              onClick={() => setSortBy(sortBy === 'updated' ? 'title' : 'updated')}
            >
              {sortBy === 'updated' ? '최근순' : '이름순'}
            </Button>
            <Button
              variant="primary"
              size="sm"
              className="h-6 px-2 text-[11px]"
              onClick={async () => {
                const memoId = await createMemo();
                if (isMobile) useMemoDeskStore.getState().setFocusedMemoId(memoId);
                onItemOpened?.();
              }}
            >
              <Icon name="plus" size={12} /> 새 메모
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative flex flex-1 items-center">
            <Icon
              name="search"
              size={13}
              className="pointer-events-none absolute left-2.5 text-[var(--fg-muted)]"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="제목 · 본문 · 태그 검색"
              aria-label="보관함 검색"
              data-testid="archive-search-input"
              className="h-8 w-full rounded-md border border-[var(--border)] bg-[var(--bg-surface)] pr-2.5 pl-7.5 text-xs text-[var(--fg)] outline-none placeholder:text-[var(--fg-muted)] focus:border-[var(--fg)] focus:ring-2 focus:ring-[var(--ring)]"
            />
          </div>
          <Button
            variant={filterPanelOpen || activeFilterCount > 0 ? 'active' : 'outline'}
            size="sm"
            data-testid="sidebar-filter-toggle"
            title="색상·태그 필터 열기/접기"
            aria-label="색상·태그 필터"
            className="h-8 shrink-0 px-2 text-[11px]"
            onClick={() => setFilterPanelOpen((prev) => !prev)}
          >
            <Icon name="filter" size={12} />
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-[var(--primary)] px-1 text-[9.5px] font-bold text-white">
                {activeFilterCount}
              </span>
            )}
          </Button>
        </div>

        {(filterPanelOpen || activeFilterCount > 0) && (
          <div
            data-testid="sidebar-filter-bar"
            className="flex flex-col gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-muted)]/55 p-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-semibold text-[var(--fg-muted)]">색상 · 태그 필터</span>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  data-testid="sidebar-filter-clear"
                  onClick={clearMemoFilters}
                  className="cursor-pointer text-[10.5px] font-medium text-[var(--primary)] hover:underline"
                >
                  초기화
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {MEMO_COLOR_OPTIONS.map((c) => {
                const active = filterColors.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={active}
                    aria-label={`색상 필터 ${c.name}`}
                    data-testid={`filter-color-${c.id}`}
                    title={c.name}
                    onClick={() => toggleFilterColor(c.id)}
                    className={`h-4.5 w-4.5 cursor-pointer rounded-full border border-[var(--border-strong)] transition-transform hover:scale-110 ${
                      active ? 'scale-110 ring-2 ring-[var(--primary)] ring-offset-1' : 'opacity-75'
                    }`}
                    style={{ backgroundColor: c.dot }}
                  />
                );
              })}
            </div>
            {allAvailableTags.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {allAvailableTags.map((tag) => {
                  const active = filterTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={active}
                      data-testid={`filter-tag-${tag}`}
                      onClick={() => toggleFilterTag(tag)}
                      className={`cursor-pointer rounded-full border px-1.5 py-0.5 text-[10.5px] font-medium transition-colors ${
                        active
                          ? 'border-[var(--primary)] bg-[var(--primary)] text-white'
                          : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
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

        <div className="grid grid-cols-3 gap-0.5 rounded-lg bg-[var(--bg-muted)] p-0.5">
          {(['all', 'archived', 'trash'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              data-testid={`sidebar-tab-${tab}`}
              onClick={() => setSidebarTab(tab)}
              className={`h-6 cursor-pointer rounded-md text-[11.5px] font-medium transition-all ${
                sidebarTab === tab
                  ? 'bg-[var(--bg-surface)] font-semibold text-[var(--fg)] shadow-2xs'
                  : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
              }`}
            >
              {tab === 'all'
                ? '전체'
                : tab === 'archived'
                  ? '보관됨'
                  : `휴지통${trashCount > 0 ? ` (${trashCount})` : ''}`}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-1 overflow-y-auto p-2">
        {sidebarTab === 'trash' && (
          <div className="mb-1 space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-muted)]/60 p-2">
            <div className="flex items-center justify-between text-[10.5px] text-[var(--fg-muted)]">
              <span>자동 비우기: 꺼짐</span>
              <span>복원 시 원래 배치 회복</span>
            </div>

            {trashCount > 0 && !trashSelectMode && (
              <div className="flex flex-wrap items-center gap-1">
                {blankTrashCount > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    data-testid="trash-purge-blank-btn"
                    title="제목·내용·태그가 없는 빈 메모와 빈 체크리스트만 한 번에 영구 삭제"
                    className="h-6 px-2 text-[11px]"
                    onClick={() => void purgeEmptyTrashedMemos()}
                  >
                    <Icon name="trash" size={11} /> 빈 메모 비우기 ({blankTrashCount})
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="trash-select-mode-btn"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => {
                    setTrashSelectMode(true);
                    setSelectedTrashIds(new Set());
                  }}
                >
                  <Icon name="checkSquare" size={11} /> 선택
                </Button>
                <Button
                  variant="dangerGhost"
                  size="sm"
                  data-testid="trash-empty-all-btn"
                  className="ml-auto h-6 px-2 text-[11px]"
                  onClick={() =>
                    setPendingBulkDelete({
                      mode: 'all',
                      memoIds: trashedMemos.map((m) => m.id),
                    })
                  }
                >
                  전체 비우기
                </Button>
              </div>
            )}

            {trashCount > 0 && trashSelectMode && (
              <div
                data-testid="trash-select-bar"
                className="flex flex-wrap items-center gap-1"
              >
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="trash-select-all-btn"
                  className="h-6 px-2 text-[11px]"
                  onClick={toggleSelectAllFiltered}
                >
                  {allFilteredSelected ? '선택 해제' : '전체 선택'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={validSelectedIds.length === 0}
                  data-testid="trash-bulk-restore-btn"
                  className="h-6 px-2 text-[11px]"
                  onClick={async () => {
                    await bulkRestoreMemos(validSelectedIds);
                    setSelectedTrashIds(new Set());
                    setTrashSelectMode(false);
                  }}
                >
                  <Icon name="restore" size={11} /> 복원 ({validSelectedIds.length})
                </Button>
                <Button
                  variant="dangerGhost"
                  size="sm"
                  disabled={validSelectedIds.length === 0}
                  data-testid="trash-bulk-delete-btn"
                  className="h-6 px-2 text-[11px]"
                  onClick={() =>
                    setPendingBulkDelete({
                      mode: 'selected',
                      memoIds: validSelectedIds,
                    })
                  }
                >
                  영구삭제 ({validSelectedIds.length})
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    setTrashSelectMode(false);
                    setSelectedTrashIds(new Set());
                  }}
                  className="ml-auto cursor-pointer px-1 text-[11px] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                >
                  취소
                </button>
              </div>
            )}
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--fg-muted)]">
            표시할 메모가 없습니다.
          </div>
        ) : (
          filtered.map((memo, index) => {
            const colorObj =
              MEMO_COLOR_OPTIONS.find((c) => c.id === memo.color) ?? MEMO_COLOR_OPTIONS[0];
            const isOpen = openIds.has(memo.id);
            const displayTitle = getDisplayTitle(memo);
            const snippet = memo.plainText || '(내용 없음)';
            const isSelected = memo.status === 'trashed' && selectedTrashIds.has(memo.id);
            const showPinnedHeader = sidebarTab !== 'trash' && pinnedCount > 0 && index === 0;
            const showOthersHeader =
              sidebarTab !== 'trash' && pinnedCount > 0 && index === pinnedCount;

            return (
              <div key={memo.id} className="contents">
                {showPinnedHeader && (
                  <div
                    data-testid="sidebar-pinned-section"
                    className="flex items-center gap-1 px-1.5 pt-1 pb-0.5 text-[10.5px] font-semibold tracking-wide text-[var(--fg-muted)]"
                  >
                    <Icon name="pin" size={11} className="text-[var(--primary)]" />
                    <span>고정됨 ({pinnedCount})</span>
                  </div>
                )}
                {showOthersHeader && (
                  <div className="mt-1 border-t border-[var(--border)] px-1.5 pt-2 pb-0.5 text-[10.5px] font-semibold tracking-wide text-[var(--fg-muted)]">
                    기타 ({filtered.length - pinnedCount})
                  </div>
                )}
                <div
                data-testid={`sidebar-item-${memo.id}`}
                draggable={memo.status !== 'trashed'}
                onDragStart={(e) => e.dataTransfer.setData('text/memo-id', memo.id)}
                onClick={() => {
                  if (memo.status === 'trashed') {
                    if (trashSelectMode) toggleTrashSelection(memo.id);
                    return;
                  }
                  void openMemoInBoard(memo.id);
                  onItemOpened?.();
                }}
                className={`rounded-lg border p-2.5 transition-colors ${
                  memo.status !== 'trashed'
                    ? 'cursor-grab'
                    : trashSelectMode
                      ? 'cursor-pointer'
                      : ''
                } ${
                  isSelected
                    ? 'border-[var(--primary)] bg-[var(--ring)]/35'
                    : isOpen && memo.status !== 'trashed'
                      ? 'border-[var(--border)] bg-[var(--bg-muted)]'
                      : 'border-transparent hover:border-[var(--border)] hover:bg-[var(--bg-muted)]'
                }`}
              >
                <div className="mb-1 flex items-center gap-1.5">
                  {memo.status === 'trashed' && trashSelectMode && (
                    <input
                      type="checkbox"
                      aria-label={`${displayTitle} 선택`}
                      data-testid={`trash-checkbox-${memo.id}`}
                      checked={isSelected}
                      onChange={() => toggleTrashSelection(memo.id)}
                      onClick={(e) => e.stopPropagation()}
                      className="h-3.5 w-3.5 shrink-0 accent-[var(--primary)]"
                    />
                  )}
                  <span
                    className="h-2 w-2 shrink-0 rounded-full border border-black/15"
                    style={{ backgroundColor: colorObj?.dot ?? '#e2e8f0' }}
                  />
                  {memo.pinned && memo.status !== 'trashed' && (
                    <Icon name="pin" size={11} className="shrink-0 text-[var(--primary)]" />
                  )}
                  <span className="flex-1 truncate text-xs font-semibold">{displayTitle}</span>
                  {memo.status === 'trashed' && isTrashBlankMemo(memo) && (
                    <span className="rounded-full border border-[var(--border)] bg-[var(--bg-muted)] px-1.5 text-[9.5px] text-[var(--fg-muted)]">
                      빈 메모
                    </span>
                  )}
                  {isOpen && memo.status !== 'trashed' && (
                    <span
                      data-testid={`sidebar-open-badge-${memo.id}`}
                      className="rounded-full border border-emerald-600/30 bg-emerald-600/10 px-1.5 py-0.2 text-[10px] font-medium text-emerald-600"
                    >
                      열림
                    </span>
                  )}
                </div>

                <div className="mb-1.5 line-clamp-2 text-[11.5px] leading-snug text-[var(--fg-muted)]">
                  {snippet}
                </div>

                <div className="flex items-center justify-between gap-1">
                  {memo.status !== 'trashed' && <MemoActions memoId={memo.id}/>}
                  <div className="flex flex-wrap items-center gap-1">
                    {memo.tags.map((t) => (
                      <span
                        key={t}
                        className="rounded-full border border-[var(--border)] bg-[var(--bg-surface)] px-1.5 text-[10px] text-[var(--fg-muted)]"
                      >
                        #{t}
                      </span>
                    ))}
                    <span className="text-[10.5px] text-[var(--fg-muted)]">
                      {memo.status === 'trashed' && memo.deletedAt
                        ? `삭제 ${formatRelativeTime(memo.deletedAt)}`
                        : formatRelativeTime(memo.updatedAt)}
                    </span>
                  </div>

                  {!(memo.status === 'trashed' && trashSelectMode) && (
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {memo.status === 'trashed' ? (
                        <>
                          <Button
                            variant="outline"
                            className="h-5.5 px-2 text-[11px]"
                            data-testid={`restore-memo-${memo.id}`}
                            onClick={() => void restoreMemo(memo.id)}
                          >
                            <Icon name="restore" size={11} /> 복원
                          </Button>
                          <Button
                            variant="dangerGhost"
                            className="h-5.5 px-1.5 text-[11px]"
                            data-testid={`perm-delete-${memo.id}`}
                            onClick={() => setPendingPermanentDeleteId(memo.id)}
                          >
                            영구삭제
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            size="xsIcon"
                            variant={memo.pinned ? 'active' : 'ghost'}
                            title={memo.pinned ? '상단 고정 해제' : '상단에 고정'}
                            aria-label={memo.pinned ? '상단 고정 해제' : '상단에 고정'}
                            data-testid={`sidebar-pin-${memo.id}`}
                            onClick={() => void togglePinMemo(memo.id)}
                          >
                            <Icon name="pin" size={12} />
                          </Button>
                          {memo.status === 'active' ? (
                            <Button
                              size="xsIcon"
                              title="보관처리"
                              aria-label="보관처리"
                              data-testid={`sidebar-archive-${memo.id}`}
                              onClick={() => void archiveMemo(memo.id)}
                            >
                              <Icon name="archive" size={12} />
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              className="h-5.5 px-2 text-[11px]"
                              title="보관 해제해 전체 탭으로 이동"
                              data-testid={`sidebar-unarchive-${memo.id}`}
                              onClick={() => void unarchiveMemo(memo.id)}
                            >
                              보관 해제
                            </Button>
                          )}
                          <Button
                            size="xsIcon"
                            variant="dangerGhost"
                            title="휴지통으로 이동"
                            onClick={() => void trashMemo(memo.id)}
                          >
                            <Icon name="trash" size={12} />
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer: Backup / Import / Markdown ZIP / Obsidian or Mobile Theme Switcher */}
      <div className="flex flex-col gap-1.5 border-t border-[var(--border)] px-3 py-2 text-[11px] text-[var(--fg-muted)]">
        {isMobile ? (
          <div className="flex items-center justify-between">
            <span>테마</span>
            <div className="inline-flex rounded-md bg-[var(--bg-muted)] p-0.5">
              {(['light', 'paper', 'dark'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => void updateSettings({ theme: t })}
                  className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium ${
                    settings.theme === t
                      ? 'bg-[var(--bg-surface)] text-[var(--fg)] shadow-2xs'
                      : 'text-[var(--fg-muted)]'
                  }`}
                >
                  {t === 'light' ? '밝음' : t === 'paper' ? '종이' : '어둠'}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => void handleImportFile(e)}
            />
            <div className="flex items-center justify-between gap-1">
              <Button className="h-6 px-1.5 text-[11px]" onClick={() => void exportBackupJson()}>
                <Icon name="download" size={12} /> JSON 백업
              </Button>
              <Button
                className="h-6 px-1.5 text-[11px]"
                onClick={() => fileInputRef.current?.click()}
              >
                <Icon name="upload" size={12} /> 복원
              </Button>
              <Button
                className="h-6 px-1.5 text-[11px]"
                data-testid="export-markdown-zip-btn"
                title="활성 메모 전체를 Obsidian 호환 .md 묶음(.zip)으로 내보내기"
                onClick={() => void exportAllAsMarkdownZip()}
              >
                <Icon name="fileText" size={12} /> MD ZIP
              </Button>
            </div>
            <Button
              variant={obsidianEnabled ? 'active' : 'outline'}
              className="h-6.5 w-full justify-center text-[11px]"
              data-testid="open-obsidian-settings-btn"
              onClick={() => setObsidianModalOpen(true)}
            >
              <Icon name="folder" size={12} />
              <span>
                {supportsDirectVault
                  ? obsidianEnabled
                    ? 'Obsidian 볼트 연동됨 · 설정'
                    : 'Obsidian 볼트 연결 · Export'
                  : 'Obsidian 형식 · Markdown Export'}
              </span>
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
