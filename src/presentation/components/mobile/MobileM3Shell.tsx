import { useState } from 'react';
import {
  getActiveWorkspace,
  MEMO_COLOR_OPTIONS,
  useMemoDeskStore,
} from '@/application/store/useMemoDeskStore';
import { collectLeafMemoIds } from '@/domain/services/splitTree';
import { formatRelativeTime } from '../board/MemoTileCard';
import { MemoMarkdownEditor } from '../editor/MemoMarkdownEditor';
import { Icon } from '../icons/UntitledIcons';
import { SidebarForge } from '../sidebar/SidebarForge';
import { Button } from '../ui/primitives';

export function MobileM3Shell() {
  const workspaces = useMemoDeskStore((s) => s.workspaces);
  const activeWorkspaceId = useMemoDeskStore((s) => s.activeWorkspaceId);
  const memos = useMemoDeskStore((s) => s.memos);
  const syncStatus = useMemoDeskStore((s) => s.syncStatus);
  const focusedMemoId = useMemoDeskStore((s) => s.focusedMemoId);
  const availableUpdate = useMemoDeskStore((s) => s.availableUpdate);

  const setActiveWorkspace = useMemoDeskStore((s) => s.setActiveWorkspace);
  const setFocusedMemoId = useMemoDeskStore((s) => s.setFocusedMemoId);
  const sidebarOpen = useMemoDeskStore((s) => s.sidebarOpen);
  const setSidebarOpen = useMemoDeskStore((s) => s.setSidebarOpen);
  const createMemo = useMemoDeskStore((s) => s.createMemo);
  const updateMemo = useMemoDeskStore((s) => s.updateMemo);
  const closeMemoFromActiveWorkspace = useMemoDeskStore((s) => s.closeMemoFromActiveWorkspace);
  const trashMemo = useMemoDeskStore((s) => s.trashMemo);
  const setSyncModalOpen = useMemoDeskStore((s) => s.setSyncModalOpen);

  const [mobileSearch, setMobileSearch] = useState('');
  const [fabOpen, setFabOpen] = useState(false);

  const activeWs = getActiveWorkspace({ workspaces, activeWorkspaceId });
  const q = mobileSearch.trim().toLowerCase();
  const openMemos = (activeWs ? collectLeafMemoIds(activeWs.layout) : [])
    .map((id) => memos[id])
    .filter((m): m is NonNullable<typeof m> => Boolean(m && m.status === 'active'))
    .filter(
      (m) =>
        !q ||
        m.title.toLowerCase().includes(q) ||
        m.plainText.toLowerCase().includes(q) ||
        m.tags.some((t) => t.toLowerCase().includes(q)),
    );

  const focusedMemo = focusedMemoId ? memos[focusedMemoId] : undefined;
  const ringClass =
    syncStatus === 'synced'
      ? 'presence-synced'
      : syncStatus === 'syncing'
        ? 'presence-syncing'
        : syncStatus === 'retry'
          ? 'presence-retry'
          : 'presence-local';

  return (
    <div
      data-testid="mobile-m3-shell"
      className="relative flex h-full w-full flex-col overflow-hidden bg-[var(--m3-bg)] text-[var(--fg)]"
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      <div className="paper-grain" />

      {/* Material 3 Docked Search Pill */}
      <div className="relative z-10 shrink-0 px-3 pt-2.5 pb-2">
        <div className="flex h-11 items-center gap-1.5 rounded-full bg-[var(--m3-surface-high)] px-1.5">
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
            className="flex-1 border-none bg-transparent text-[13.5px] text-[var(--fg)] outline-none placeholder:text-[var(--fg-muted)]"
          />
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
      <div className="relative z-10 flex shrink-0 gap-1.5 overflow-x-auto px-3 pb-2">
        {workspaces.map((ws) => {
          const isActive = activeWs?.id === ws.id;
          return (
            <button
              key={ws.id}
              type="button"
              onClick={() => setActiveWorkspace(ws.id)}
              className={`inline-flex h-7.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${isActive
                ? 'bg-[var(--m3-primary-container)] font-semibold text-[var(--m3-on-primary-container)]'
                : 'border border-[var(--m3-outline)] bg-transparent text-[var(--fg-muted)]'
                }`}
            >
              <Icon name={isActive ? 'check' : ws.icon} size={13} />
              <span>{ws.name}</span>
            </button>
          );
        })}
      </div>

      {/* 1-Column Vertical Card Stack (Tap to edit inline immediately) */}
      <main className="relative z-5 flex flex-1 flex-col gap-2.5 overflow-y-auto scroll-pb-28 px-3 pt-1 pb-36">
        {openMemos.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-[var(--m3-outline)] py-12 text-xs text-[var(--fg-muted)]">
            <span>이 작업공간에 열린 메모가 없습니다.</span>
            <Button variant="primary" onClick={() => void createMemo()}>
              <Icon name="plus" size={13} /> 새 메모 바로 쓰기
            </Button>
          </div>
        ) : (
          openMemos.map((memo) => {
            const colorObj =
              MEMO_COLOR_OPTIONS.find((c) => c.id === memo.color) ?? MEMO_COLOR_OPTIONS[0];
            return (
              <article
                key={memo.id}
                data-color={memo.color}
                className="memo-surface flex shrink-0 flex-col overflow-hidden rounded-2xl border border-[var(--m3-outline)] transition-shadow focus-within:border-[var(--m3-primary)] focus-within:shadow-[0_0_0_2px_var(--m3-primary-container)]"
              >
                <div className="flex items-center justify-between px-3 pt-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--fg-muted)]">
                    <span
                      className="h-2 w-2 rounded-full border border-black/15"
                      style={{ backgroundColor: colorObj?.dot ?? '#e2e8f0' }}
                    />
                    {formatRelativeTime(memo.updatedAt)} · 탭해 바로 수정
                  </span>
                  <div className="flex items-center gap-0.5">
                    <Button
                      size="xsIcon"
                      aria-label="전체화면 확대"
                      onClick={() => setFocusedMemoId(memo.id)}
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
                  type="text"
                  value={memo.title}
                  placeholder="제목 (선택)"
                  onChange={(e) => void updateMemo(memo.id, { title: e.target.value })}
                  className="w-full border-none bg-transparent px-3 pt-1 pb-0.5 text-[15px] font-semibold text-[var(--fg)] outline-none placeholder:text-[var(--fg-muted)]"
                />
                <MemoMarkdownEditor
                  memoId={`mobile-${memo.id}`}
                  contentMd={memo.contentMd}
                  onChangeMd={(nextMd) => void updateMemo(memo.id, { contentMd: nextMd })}
                  placeholder="여기를 탭해 바로 작성하세요... (- [ ] 체크박스)"
                  autoGrow
                  className="px-3 pt-1 pb-3.5"
                />
              </article>
            );
          })
        )}
      </main>

      {/* Material 3 Expressive FAB Menu */}
      <div className="absolute right-4 bottom-5 z-20 flex flex-col items-end gap-2">
        {fabOpen && (
          <>
            <button
              type="button"
              onClick={() => {
                setFabOpen(false);
                void createMemo({ template: 'blank' });
              }}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[var(--m3-primary-container)] px-4 text-[13px] font-semibold text-[var(--m3-on-primary-container)] shadow-md"
            >
              <Icon name="plus" size={15} /> 새 메모 바로 쓰기
            </button>
            <button
              type="button"
              onClick={() => {
                setFabOpen(false);
                void createMemo({ template: 'checklist' });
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
          className={`flex cursor-pointer items-center justify-center bg-[var(--m3-primary)] text-white shadow-lg transition-all ${fabOpen ? 'h-12 w-12 rounded-full' : 'h-13.5 w-13.5 rounded-2xl'
            }`}
        >
          <Icon name={fabOpen ? 'close' : 'plus'} size={20} />
        </button>
      </div>

      {/* Mobile Focused Single-Card View */}
      {focusedMemo && (
        <div
          className="absolute inset-0 z-30 flex flex-col gap-2 bg-[var(--m3-bg)] px-3"
          style={{
            paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
            paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
          }}
        >
          <div className="flex shrink-0 items-center justify-between">
            <Button variant="outline" onClick={() => setFocusedMemoId(null)}>
              <Icon name="minimize" size={13} /> 카드 목록
            </Button>
            <span className="text-xs text-[var(--fg-muted)]">집중 편집</span>
          </div>
          <div
            data-color={focusedMemo.color}
            className="memo-surface flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[var(--m3-outline)]"
          >
            <input
              type="text"
              value={focusedMemo.title}
              placeholder="제목"
              onChange={(e) => void updateMemo(focusedMemo.id, { title: e.target.value })}
              className="w-full shrink-0 border-none bg-transparent px-4 pt-3 pb-1 text-lg font-semibold text-[var(--fg)] outline-none"
            />
            <MemoMarkdownEditor
              memoId={`mobile-focus-${focusedMemo.id}`}
              contentMd={focusedMemo.contentMd}
              onChangeMd={(nextMd) => void updateMemo(focusedMemo.id, { contentMd: nextMd })}
              placeholder="여기를 탭해 바로 작성하세요... (- [ ] 체크박스)"
              className="px-4 pb-8"
              autoFocus
            />
          </div>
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
