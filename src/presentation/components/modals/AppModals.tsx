import { Command } from 'cmdk';
import { useEffect } from 'react';
import {
  getActiveWorkspace,
  MEMO_COLOR_OPTIONS,
  useMemoDeskStore,
} from '@/application/store/useMemoDeskStore';
import { computeLineDiff } from '@/domain/services/conflictDetector';
import { getDisplayTitle, isMemoOpenable } from '@/domain/services/memoLifecycle';
import { countEmptyLeaves, countLeaves } from '@/domain/services/splitTree';
import { Icon } from '../icons/UntitledIcons';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  Button,
} from '../ui/primitives';
import { SyncAccountModal } from './SyncAccountModal';
import { HelpSettingsModal } from './HelpSettingsModal';
import { ObsidianSettingsModal } from './ObsidianSettingsModal';

export function AppModals({ isMobile = false }: { isMobile?: boolean }) {
  const commandOpen = useMemoDeskStore((s) => s.commandOpen);
  const setCommandOpen = useMemoDeskStore((s) => s.setCommandOpen);
  const setSyncModalOpen = useMemoDeskStore((s) => s.setSyncModalOpen);
  const authUser = useMemoDeskStore((s) => s.authUser);
  const triggerSync = useMemoDeskStore((s) => s.triggerSync);
  const checkForAppUpdate = useMemoDeskStore((s) => s.checkForAppUpdate);
  const memos = useMemoDeskStore((s) => s.memos);
  const workspaces = useMemoDeskStore((s) => s.workspaces);
  const activeWorkspaceId = useMemoDeskStore((s) => s.activeWorkspaceId);
  const createMemo = useMemoDeskStore((s) => s.createMemo);
  const openMemoInBoard = useMemoDeskStore((s) => s.openMemoInBoard);
  const setActiveWorkspace = useMemoDeskStore((s) => s.setActiveWorkspace);
  const setWorkspaceViewMode = useMemoDeskStore((s) => s.setWorkspaceViewMode);
  const toggleFullscreen = useMemoDeskStore((s) => s.toggleFullscreen);
  const applyPreset = useMemoDeskStore((s) => s.applyPreset);
  const pruneEmptySlotsInActiveWorkspace = useMemoDeskStore(
    (s) => s.pruneEmptySlotsInActiveWorkspace,
  );
  const updateSettings = useMemoDeskStore((s) => s.updateSettings);
  const exportBackupJson = useMemoDeskStore((s) => s.exportBackupJson);
  const setObsidianModalOpen = useMemoDeskStore((s) => s.setObsidianModalOpen);
  const exportTodayToObsidian = useMemoDeskStore((s) => s.exportTodayToObsidian);
  const exportAllAsMarkdownZip = useMemoDeskStore((s) => s.exportAllAsMarkdownZip);
  const supportsDirectVault = useMemoDeskStore((s) => s.supportsDirectVault);

  const pendingDeleteId = useMemoDeskStore((s) => s.pendingPermanentDeleteId);
  const setPendingDeleteId = useMemoDeskStore((s) => s.setPendingPermanentDeleteId);
  const permanentDeleteMemo = useMemoDeskStore((s) => s.permanentDeleteMemo);
  const pendingBulkDelete = useMemoDeskStore((s) => s.pendingBulkDelete);
  const setPendingBulkDelete = useMemoDeskStore((s) => s.setPendingBulkDelete);
  const bulkPermanentDeleteMemos = useMemoDeskStore((s) => s.bulkPermanentDeleteMemos);
  const emptyAllTrash = useMemoDeskStore((s) => s.emptyAllTrash);

  const conflictQueue = useMemoDeskStore((s) => s.conflictQueue);
  const activeConflict = useMemoDeskStore((s) => s.activeConflict);
  const resolveActiveConflict = useMemoDeskStore((s) => s.resolveActiveConflict);
  const dismissConflict = useMemoDeskStore((s) => s.dismissConflict);

  const toast = useMemoDeskStore((s) => s.toast);
  const clearToast = useMemoDeskStore((s) => s.clearToast);
  const undoLastTrash = useMemoDeskStore((s) => s.undoLastTrash);
  const undoLastArchive = useMemoDeskStore((s) => s.undoLastArchive);

  useEffect(() => {
    if (!toast) return;
    const hasUndo = Boolean(toast.canUndoTrash || toast.canUndoArchive);
    const timer = window.setTimeout(clearToast, hasUndo ? 5500 : 3000);
    return () => window.clearTimeout(timer);
  }, [toast, clearToast]);

  const deleteTarget = pendingDeleteId ? memos[pendingDeleteId] : undefined;
  const bulkTargets = pendingBulkDelete
    ? pendingBulkDelete.memoIds
        .map((id) => memos[id])
        .filter((m): m is NonNullable<typeof m> => Boolean(m && m.status === 'trashed'))
    : [];
  const activeWs = getActiveWorkspace({ workspaces, activeWorkspaceId });
  const collapsibleEmptyCount = (() => {
    if (!activeWs || (activeWs.viewMode ?? 'split') !== 'split') return 0;
    const total = countLeaves(activeWs.layout);
    const empty = countEmptyLeaves(activeWs.layout, (id) => isMemoOpenable(memos[id]));
    return empty === total ? Math.max(0, total - 1) : empty;
  })();
  const diffLines = activeConflict
    ? computeLineDiff(activeConflict.localMemo.contentMd, activeConflict.remoteMemo.contentMd)
    : [];

  return (
    <>
      {/* 1. shadcn Command Palette (Ctrl+K) */}
      {commandOpen && (
        <div
          data-testid="command-palette"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCommandOpen(false);
          }}
        >
          <Command
            label="MemoDesk 커맨드 팔레트"
            className="w-full max-w-lg overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--fg)] shadow-2xl"
          >
            <div className="flex items-center gap-2 border-b border-[var(--border)] px-3.5 py-2.5 text-[var(--fg-muted)]">
              <Icon name="search" size={16} />
              <Command.Input
                autoFocus
                placeholder="명령어, 작업공간 또는 메모 검색..."
                className="flex-1 border-none bg-transparent text-[13.5px] text-[var(--fg)] outline-none placeholder:text-[var(--fg-muted)]"
              />
              <kbd className="rounded border border-[var(--border)] bg-[var(--bg-muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--fg-muted)]">
                ESC
              </kbd>
            </div>

            <Command.List className="max-h-88 overflow-y-auto p-1.5 text-[13px]">
              <Command.Empty className="py-6 text-center text-xs text-[var(--fg-muted)]">
                일치하는 항목이 없습니다.
              </Command.Empty>

              <Command.Group
                heading="빠른 실행"
                className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-[var(--fg-muted)]"
              >
                <Command.Item onSelect={() => { setCommandOpen(false); useMemoDeskStore.getState().setHelpOpen(true); }} className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"><Icon name="help" size={14}/>도움말·단축키·태그 설정</Command.Item>
                <Command.Item
                  onSelect={async () => {
                    setCommandOpen(false);
                    const memoId = await createMemo();
                    if (isMobile) useMemoDeskStore.getState().setFocusedMemoId(memoId);
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon name="plus" size={14} /> 새 메모 즉시 작성
                  </span>
                </Command.Item>
                <Command.Item
                  onSelect={() => {
                    setCommandOpen(false);
                    void setWorkspaceViewMode('canvas');
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon name="stickyBoard" size={14} /> 자유 크기 스티커 보드로 전환
                  </span>
                </Command.Item>
                <Command.Item
                  onSelect={() => {
                    setCommandOpen(false);
                    void setWorkspaceViewMode('split');
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon name="layout" size={14} /> 분할 타일링 보드로 전환
                  </span>
                </Command.Item>
                <Command.Item
                  onSelect={() => {
                    setCommandOpen(false);
                    void toggleFullscreen();
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon name="expand" size={14} /> 전체화면 전환 (F11)
                  </span>
                </Command.Item>
                <Command.Item
                  onSelect={() => {
                    setCommandOpen(false);
                    void applyPreset('2x2');
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon name="grid" size={14} /> 2×2 분할 레이아웃 적용
                  </span>
                </Command.Item>
                <Command.Item
                  onSelect={() => {
                    setCommandOpen(false);
                    void applyPreset('3col');
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon name="columns" size={14} /> 3열 분할 레이아웃 적용
                  </span>
                </Command.Item>
                <Command.Item
                  onSelect={() => {
                    setCommandOpen(false);
                    void updateSettings({ theme: 'paper' });
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon name="sun" size={14} /> 종이색 테마로 전환
                  </span>
                </Command.Item>
                <Command.Item
                  onSelect={() => {
                    setCommandOpen(false);
                    void updateSettings({ theme: 'dark' });
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon name="moon" size={14} /> 어두운 테마로 전환
                  </span>
                </Command.Item>
                <Command.Item
                  onSelect={() => {
                    setCommandOpen(false);
                    setObsidianModalOpen(true);
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon name="folder" size={14} /> Obsidian 볼트 연동 · Markdown Export 설정
                  </span>
                </Command.Item>
                {supportsDirectVault && (
                  <Command.Item
                    onSelect={() => {
                      setCommandOpen(false);
                      void exportTodayToObsidian();
                    }}
                    className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Icon name="upload" size={14} /> 오늘 작성분 Obsidian 볼트로 일괄 내보내기
                    </span>
                  </Command.Item>
                )}
                <Command.Item
                  onSelect={() => {
                    setCommandOpen(false);
                    void exportAllAsMarkdownZip();
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon name="fileText" size={14} /> 전체 활성 메모 Markdown (.md ZIP) 내보내기
                  </span>
                </Command.Item>
                <Command.Item
                  onSelect={() => {
                    setCommandOpen(false);
                    void exportBackupJson();
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon name="download" size={14} /> 전체 JSON 백업 내보내기
                  </span>
                </Command.Item>
                <Command.Item
                  onSelect={() => {
                    setCommandOpen(false);
                    setSyncModalOpen(true);
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon name="cloud" size={14} /> Google 계정 · 클라우드 동기화 설정
                  </span>
                </Command.Item>
                {authUser && (
                  <Command.Item
                    onSelect={() => {
                      setCommandOpen(false);
                      void triggerSync();
                    }}
                    className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Icon name="restore" size={14} /> 지금 클라우드 동기화
                    </span>
                  </Command.Item>
                )}
                <Command.Item
                  onSelect={() => {
                    setCommandOpen(false);
                    setSyncModalOpen(true);
                    void checkForAppUpdate(false);
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon name="download" size={14} /> 앱 업데이트 확인 (GitHub Releases)
                  </span>
                </Command.Item>
                {collapsibleEmptyCount > 0 && (
                  <Command.Item
                    onSelect={() => {
                      setCommandOpen(false);
                      void pruneEmptySlotsInActiveWorkspace();
                    }}
                    className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Icon name="minimize" size={14} /> 비어 있는 메모 칸 {collapsibleEmptyCount}개 한 번에 정리
                    </span>
                  </Command.Item>
                )}
              </Command.Group>

              <Command.Group
                heading="작업공간 전환"
                className="mt-1 border-t border-[var(--border)] pt-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-[var(--fg-muted)]"
              >
                {workspaces.map((ws) => (
                  <Command.Item
                    key={ws.id}
                    onSelect={() => {
                      setActiveWorkspace(ws.id);
                      setCommandOpen(false);
                    }}
                    className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Icon name={ws.icon} size={14} /> {ws.name}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>

              <Command.Group
                heading="메모 바로 열기"
                className="mt-1 border-t border-[var(--border)] pt-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-[var(--fg-muted)]"
              >
                {Object.values(memos)
                  .filter((m) => m.status !== 'trashed')
                  .map((m) => {
                    const colorObj =
                      MEMO_COLOR_OPTIONS.find((c) => c.id === m.color) ?? MEMO_COLOR_OPTIONS[0];
                    return (
                      <Command.Item
                        key={m.id}
                        value={`${m.title} ${m.plainText} ${m.tags.join(' ')}`}
                        onSelect={() => void openMemoInBoard(m.id)}
                        className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 aria-selected:bg-[var(--bg-muted)]"
                      >
                        <span className="inline-flex items-center gap-2 truncate">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full border border-black/15"
                            style={{ backgroundColor: colorObj?.dot ?? '#e2e8f0' }}
                          />
                          <span className="truncate">{getDisplayTitle(m)}</span>
                        </span>
                        <span className="text-[11px] text-[var(--fg-muted)]">
                          {m.status === 'archived' ? '보관됨' : '열기'}
                        </span>
                      </Command.Item>
                    );
                  })}
              </Command.Group>
            </Command.List>
          </Command>
        </div>
      )}

      {/* 2. Permanent Delete Confirmation Alert Dialog (only from Trash) */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteId(null);
        }}
      >
        <AlertDialogContent data-testid="perm-delete-dialog">
          <AlertDialogTitle>정말 영구 삭제하시겠습니까?</AlertDialogTitle>
          <AlertDialogDescription>
            이 작업은 되돌릴 수 없으며, 선택한 <strong>1개</strong>의 메모가 완전히 제거됩니다.
          </AlertDialogDescription>
          {deleteTarget && (
            <div className="mt-3 rounded-md border border-[var(--border)] bg-[var(--bg-muted)] px-3 py-2 text-xs font-medium text-[var(--fg)]">
              • {getDisplayTitle(deleteTarget)}
            </div>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <AlertDialogCancel asChild>
              <Button variant="outline" size="md">
                취소
              </Button>
            </AlertDialogCancel>
            <AlertDialogAction asChild>
              <Button
                variant="danger"
                size="md"
                data-testid="confirm-perm-delete"
                onClick={() => {
                  if (deleteTarget) void permanentDeleteMemo(deleteTarget.id);
                }}
              >
                영구 삭제
              </Button>
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      {/* 2b. Bulk Permanent Delete / Empty Trash Confirmation Alert Dialog */}
      <AlertDialog
        open={Boolean(pendingBulkDelete && bulkTargets.length > 0)}
        onOpenChange={(open) => {
          if (!open) setPendingBulkDelete(null);
        }}
      >
        <AlertDialogContent data-testid="bulk-delete-dialog">
          <AlertDialogTitle>
            {pendingBulkDelete?.mode === 'all'
              ? '휴지통을 모두 비우시겠습니까?'
              : `선택한 메모 ${bulkTargets.length}개를 영구 삭제하시겠습니까?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            이 작업은 되돌릴 수 없으며,{' '}
            <strong>{bulkTargets.length}개</strong>의 메모가 모든 기기에서 완전히 제거됩니다.
          </AlertDialogDescription>
          {bulkTargets.length > 0 && (
            <div className="mt-3 max-h-36 space-y-1 overflow-y-auto rounded-md border border-[var(--border)] bg-[var(--bg-muted)] px-3 py-2 text-xs text-[var(--fg)]">
              {bulkTargets.slice(0, 5).map((m) => (
                <div key={m.id} className="truncate font-medium">
                  • {getDisplayTitle(m)}
                </div>
              ))}
              {bulkTargets.length > 5 && (
                <div className="text-[11px] text-[var(--fg-muted)]">
                  외 {bulkTargets.length - 5}개 더 있음
                </div>
              )}
            </div>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <AlertDialogCancel asChild>
              <Button variant="outline" size="md">
                취소
              </Button>
            </AlertDialogCancel>
            <AlertDialogAction asChild>
              <Button
                variant="danger"
                size="md"
                data-testid="confirm-bulk-delete"
                onClick={() => {
                  if (!pendingBulkDelete) return;
                  if (pendingBulkDelete.mode === 'all') {
                    void emptyAllTrash();
                  } else {
                    void bulkPermanentDeleteMemos(bulkTargets.map((m) => m.id));
                  }
                }}
              >
                {pendingBulkDelete?.mode === 'all' ? '휴지통 비우기' : '영구 삭제'}
              </Button>
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      {/* 3. Conflict Resolution Alert Dialog */}
      <AlertDialog
        open={Boolean(activeConflict)}
        onOpenChange={(open) => {
          if (!open) dismissConflict();
        }}
      >
        <AlertDialogContent className="max-w-2xl" data-testid="conflict-dialog">
          <AlertDialogTitle className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              <Icon name="alert" size={18} /> 동시 수정 충돌이 감지되었습니다
            </span>
            {conflictQueue.length > 1 && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                대기 {conflictQueue.length}건
              </span>
            )}
          </AlertDialogTitle>
          <AlertDialogDescription>
            두 기기에서 같은 메모를 동시에 수정했습니다. 내용을 조용히 덮어쓰지 않고 양쪽 버전을
            모두 보존했으니 원하는 방향을 선택하세요.
          </AlertDialogDescription>

          {activeConflict && (
            <>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-muted)] p-3">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Icon name="monitor" size={13} /> 현재 기기 버전
                    </span>
                    <span className="text-[11px] text-[var(--fg-muted)]">
                      rev.{activeConflict.localMemo.revision} ·{' '}
                      {new Date(activeConflict.localMemo.updatedAt).toLocaleTimeString('ko-KR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="mb-1 truncate text-xs font-semibold">
                    {getDisplayTitle(activeConflict.localMemo)}
                  </div>
                  <pre className="max-h-40 overflow-auto whitespace-pre-wrap font-sans text-xs leading-relaxed">
                    {activeConflict.localMemo.contentMd || '(빈 메모)'}
                  </pre>
                </div>

                <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-muted)] p-3">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Icon name="phone" size={13} /> 원격 기기 ({activeConflict.remoteMemo.updatedByDevice})
                    </span>
                    <span className="text-[11px] text-[var(--fg-muted)]">
                      rev.{activeConflict.remoteMemo.revision} ·{' '}
                      {new Date(activeConflict.remoteMemo.updatedAt).toLocaleTimeString('ko-KR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="mb-1 truncate text-xs font-semibold">
                    {getDisplayTitle(activeConflict.remoteMemo)}
                  </div>
                  <pre className="max-h-40 overflow-auto whitespace-pre-wrap font-sans text-xs leading-relaxed">
                    {activeConflict.remoteMemo.contentMd || '(빈 메모)'}
                  </pre>
                </div>
              </div>

              <div className="mt-2.5 max-h-28 overflow-auto rounded-md border border-[var(--border)] bg-[var(--bg-canvas)] p-2 font-mono text-[11px]">
                {diffLines.map((line, idx) => (
                  <div
                    key={idx}
                    className={
                      line.type === 'added'
                        ? 'bg-blue-500/15 px-1 text-blue-600 dark:text-blue-300'
                        : line.type === 'removed'
                          ? 'bg-amber-500/15 px-1 text-amber-700 dark:text-amber-300'
                          : 'px-1 text-[var(--fg-muted)]'
                    }
                  >
                    {line.type === 'added' ? '+ ' : line.type === 'removed' ? '- ' : '  '}
                    {line.text}
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button variant="outline" size="md" onClick={() => void resolveActiveConflict('local')}>
              현재 기기 유지
            </Button>
            <Button variant="outline" size="md" onClick={() => void resolveActiveConflict('remote')}>
              원격 버전 적용
            </Button>
            <Button variant="primary" size="md" onClick={() => void resolveActiveConflict('both')}>
              둘 다 남기기 (사본 생성)
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      {/* 4. Google Account, Help & Obsidian Vault Settings Modals */}
      <SyncAccountModal />
      <HelpSettingsModal />
      <ObsidianSettingsModal />

      {/* 5. Toast Notification with Undo */}
      {toast && (
        <div
          role="status"
          data-testid="toast-banner"
          className="fixed right-4 bottom-4 z-50 flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-xs text-slate-50 shadow-xl"
        >
          <span>{toast.message}</span>
          {(toast.canUndoTrash || toast.canUndoArchive) && (
            <button
              type="button"
              data-testid="toast-undo-btn"
              onClick={() => void (toast.canUndoArchive ? undoLastArchive() : undoLastTrash())}
              className="cursor-pointer rounded bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-900 hover:bg-slate-200"
            >
              실행 취소
            </button>
          )}
        </div>
      )}
    </>
  );
}
