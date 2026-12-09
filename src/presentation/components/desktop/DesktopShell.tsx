import { useEffect, useRef, useState } from 'react';
import { WorkspaceTab } from './WorkspaceTab';
import {
  getActiveWorkspace,
  useMemoDeskStore,
} from '@/application/store/useMemoDeskStore';
import type { SyncStatus } from '@/domain/models/types';
import { countEmptyLeaves, countLeaves } from '@/domain/services/splitTree';
import { isMemoOpenable } from '@/domain/services/memoLifecycle';
import { describeSyncPolicy } from '@/domain/services/syncPolicy';
import { FreeformCanvasBoard } from '../board/FreeformCanvasBoard';
import { SplitTreeBoard } from '../board/SplitTreeView';
import { Icon } from '../icons/UntitledIcons';
import { SidebarForge } from '../sidebar/SidebarForge';
import { Button, Popover, PopoverContent, PopoverTrigger, Slider } from '../ui/primitives';

const SYNC_META: Record<SyncStatus, { label: string; ringClass: string }> = {
  synced: { label: '동기화 완료', ringClass: 'presence-synced' },
  syncing: { label: '동기화 중', ringClass: 'presence-syncing' },
  local: { label: '기기에 저장됨', ringClass: 'presence-local' },
  retry: { label: '재시도 필요', ringClass: 'presence-retry' },
};

export function DesktopShell() {
  const workspaces = useMemoDeskStore((s) => s.workspaces);
  const activeWorkspaceId = useMemoDeskStore((s) => s.activeWorkspaceId);
  const memos = useMemoDeskStore((s) => s.memos);
  const savedLayouts = useMemoDeskStore((s) => s.savedLayouts);
  const settings = useMemoDeskStore((s) => s.settings);
  const sidebarOpen = useMemoDeskStore((s) => s.sidebarOpen);
  const alwaysOnTop = useMemoDeskStore((s) => s.alwaysOnTop);
  const isMaximized = useMemoDeskStore((s) => s.isMaximized);
  const isFullscreen = useMemoDeskStore((s) => s.isFullscreen);
  const minimizedToTray = useMemoDeskStore((s) => s.minimizedToTray);
  const syncStatus = useMemoDeskStore((s) => s.syncStatus);
  const authUser = useMemoDeskStore((s) => s.authUser);
  const pendingSyncCount = useMemoDeskStore((s) => s.pendingSyncCount);
  const syncPolicy = useMemoDeskStore((s) => s.syncPolicy);
  const conflictCount = useMemoDeskStore((s) => s.conflictQueue.length);
  const availableUpdate = useMemoDeskStore((s) => s.availableUpdate);
  const lowMemorySupported = useMemoDeskStore((s) => s.lowMemorySupported);
  const lowMemoryMode = useMemoDeskStore((s) => s.lowMemoryMode);
  const activeLowMemoryMode = useMemoDeskStore((s) => s.activeLowMemoryMode);

  const setSidebarOpen = useMemoDeskStore((s) => s.setSidebarOpen);
  const addWorkspace = useMemoDeskStore((s) => s.addWorkspace);
  const setWorkspaceViewMode = useMemoDeskStore((s) => s.setWorkspaceViewMode);
  const autoArrangeCanvas = useMemoDeskStore((s) => s.autoArrangeCanvas);
  const repackCanvas = useMemoDeskStore(s => s.repackCanvas);
  const undoArrange = useMemoDeskStore(s => s.undoCanvasArrange);
  const createMemo = useMemoDeskStore((s) => s.createMemo);
  const applyPreset = useMemoDeskStore((s) => s.applyPreset);
  const pruneEmptySlotsInActiveWorkspace = useMemoDeskStore(
    (s) => s.pruneEmptySlotsInActiveWorkspace,
  );
  const saveCurrentLayout = useMemoDeskStore((s) => s.saveCurrentLayout);
  const loadSavedLayout = useMemoDeskStore((s) => s.loadSavedLayout);
  const updateSettings = useMemoDeskStore((s) => s.updateSettings);
  const setCommandOpen = useMemoDeskStore((s) => s.setCommandOpen);
  const setSyncModalOpen = useMemoDeskStore((s) => s.setSyncModalOpen);
  const triggerSync = useMemoDeskStore((s) => s.triggerSync);
  const toggleAlwaysOnTop = useMemoDeskStore((s) => s.toggleAlwaysOnTop);
  const hideToTray = useMemoDeskStore((s) => s.hideToTray);
  const restoreFromTray = useMemoDeskStore((s) => s.restoreFromTray);
  const startWindowDrag = useMemoDeskStore((s) => s.startWindowDrag);
  const minimizeWindow = useMemoDeskStore((s) => s.minimizeWindow);
  const toggleMaximize = useMemoDeskStore((s) => s.toggleMaximize);
  const setLowMemoryMode = useMemoDeskStore((s) => s.setLowMemoryMode);
  const relaunchDesktopApp = useMemoDeskStore((s) => s.relaunchDesktopApp);
  const collapseCompletedChecklists = useMemoDeskStore((s) => s.collapseCompletedChecklists);
  const setCollapseCompletedChecklists = useMemoDeskStore((s) => s.setCollapseCompletedChecklists);

  const [layoutNameDraft, setLayoutNameDraft] = useState('');
  const toolbarRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = toolbarRef.current;
    if (!el) return;
    let frame = 0;
    const fit = () => {
      el.dataset.rows = 'one';
      el.dataset.compact = 'false';
      if (el.scrollWidth > el.clientWidth + 1) el.dataset.compact = 'true';
      if (el.scrollWidth > el.clientWidth + 1) {
        el.dataset.rows = 'two';
        // Restore readable button labels on the second row whenever they fit cleanly within 2 rows
        el.dataset.compact = 'false';
        const tools = el.querySelector<HTMLElement>('.desktop-tools');
        if (
          el.scrollWidth > el.clientWidth + 1 ||
          el.getBoundingClientRect().height > 90 ||
          (tools !== null && tools.scrollWidth > tools.clientWidth + 1)
        ) {
          el.dataset.compact = 'true';
        }
      }
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit); };
    const resize = new ResizeObserver(schedule); resize.observe(el);
    const content = new MutationObserver(schedule); content.observe(el, { childList: true, characterData: true, subtree: true });
    fit(); return () => { resize.disconnect(); content.disconnect(); cancelAnimationFrame(frame); };
  }, []);

  const activeWs = getActiveWorkspace({ workspaces, activeWorkspaceId });
  const activeViewMode = activeWs?.viewMode ?? 'split';
  const activeMemoCount = Object.values(memos).filter((m) => m.status === 'active').length;
  const syncMeta = SYNC_META[syncStatus];
  const isWindowExpanded = isMaximized || isFullscreen;
  const collapsibleEmptyCount = (() => {
    if (!activeWs || activeViewMode !== 'split') return 0;
    const total = countLeaves(activeWs.layout);
    const empty = countEmptyLeaves(activeWs.layout, (id) => isMemoOpenable(memos[id]));
    return empty === total ? Math.max(0, total - 1) : empty;
  })();

  return (
    <div
      data-testid="desktop-shell"
      className={`relative flex h-full w-full flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--fg)] ${
        alwaysOnTop ? 'ring-2 ring-inset ring-[var(--primary)]' : ''
      }`}
    >
      {settings.theme === 'paper' && <div className="paper-grain" />}

      {/* Frameless 44px Top Chrome Strip */}
      <header ref={toolbarRef} data-testid="desktop-toolbar" className="desktop-toolbar group/bar relative z-10 flex shrink-0 items-center gap-2 border-b border-[var(--border)] bg-[var(--bg-chrome)] px-2.5 backdrop-blur-md select-none">
        <Button
          variant={sidebarOpen ? 'active' : 'ghost'}
          data-testid="toggle-sidebar-btn"
          onClick={() => setSidebarOpen(!sidebarOpen)}
          title="메모 보관함 열기/접기"
          aria-label="보관함 열기/접기"
        >
          <Icon name="sidebar" size={14} />
          <span>보관함</span>
          <span className="toolbar-badge rounded-full border border-[var(--border)] bg-[var(--bg-surface)] px-1.5 text-[10.5px] text-[var(--fg-muted)]">
            {activeMemoCount}
          </span>
        </Button>

        {/* shadcn Workspace Tabs */}
        <nav
          aria-label="작업공간 탭"
          className="inline-flex items-center gap-0.5 rounded-lg bg-[var(--bg-muted)] p-0.5"
        >
          {workspaces.map(ws => <WorkspaceTab key={ws.id} workspace={ws}/>)}
          <button
            type="button"
            title="새 작업공간 추가"
            aria-label="새 작업공간 추가"
            onClick={() => void addWorkspace()}
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[var(--fg-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--fg)]"
          >
            <Icon name="plus" size={13} />
          </button>
        </nav>

        {/* Frameless Window Drag Region (double-click toggles maximize) */}
        <div
          data-tauri-drag-region
          title="드래그해 창 이동 · 더블클릭 시 최대화/복원"
          onMouseDown={(e) => {
            if (e.buttons === 1 && e.detail === 1) void startWindowDrag();
          }}
          onDoubleClick={() => void toggleMaximize()}
          className="group/drag flex min-h-7 min-w-6 flex-1 cursor-grab items-center justify-center self-stretch"
        >
          <div className="h-1 w-10 rounded-full bg-[var(--border-strong)] opacity-45 transition-all group-hover/drag:w-14 group-hover/drag:opacity-85" />
        </div>

        {/* Board Mode Switcher: Split Tiling vs Variable-Size Freeform Sticky Board */}
        <div className="desktop-tools">
        <div
          role="group"
          aria-label="보드 배치 모드"
          className="inline-flex items-center gap-0.5 rounded-lg bg-[var(--bg-muted)] p-0.5"
        >
          <button
            type="button"
            data-testid="mode-split-btn"
            title="겹치지 않는 이진 분할 타일링"
            onClick={() => void setWorkspaceViewMode('split')}
            className={`inline-flex h-6 cursor-pointer items-center gap-1 rounded-md px-2 text-[11.5px] font-medium transition-all ${
              activeViewMode === 'split'
                ? 'bg-[var(--bg-surface)] font-semibold text-[var(--fg)] shadow-2xs'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
            }`}
          >
            <Icon name="layout" size={12} />
            <span>분할</span>
          </button>
          <button
            type="button"
            data-testid="mode-canvas-btn"
            title="메모마다 원하는 가로·세로 크기로 자유롭게 배치"
            onClick={() =>
              void setWorkspaceViewMode(
                'canvas',
                typeof window !== 'undefined' ? window.innerWidth - (sidebarOpen ? 280 : 0) : 1200,
              )
            }
            className={`inline-flex h-6 cursor-pointer items-center gap-1 rounded-md px-2 text-[11.5px] font-medium transition-all ${
              activeViewMode === 'canvas'
                ? 'bg-[var(--bg-surface)] font-semibold text-[var(--fg)] shadow-2xs'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
            }`}
          >
            <Icon name="stickyBoard" size={12} />
            <span>자유 크기</span>
          </button>
        </div>

        {/* Auto-appearing 1-click Empty Slot Cleanup Button (Split Mode only, when empty slots exist) */}
        {collapsibleEmptyCount > 0 && (
          <Button
            variant="outline"
            data-testid="prune-empty-slots-btn"
            title={`비어 있는 메모 칸 ${collapsibleEmptyCount}개를 한 번에 접기`}
            onClick={() => void pruneEmptySlotsInActiveWorkspace()}
            className="h-7 gap-1 px-2 text-[11.5px]"
          >
            <Icon name="minimize" size={12} />
            <span>빈 칸 정리 ({collapsibleEmptyCount})</span>
          </Button>
        )}

        {/* Command Palette Trigger */}
        <Button
          variant="ghost"
          title="커맨드 팔레트 (Ctrl+K)"
          aria-label="커맨드 팔레트 (Ctrl+K)"
          data-testid="open-command-btn"
          onClick={() => setCommandOpen(true)}
        >
          <Icon name="command" size={13} />
          <kbd className="font-mono text-[10.5px] opacity-75">Ctrl+K</kbd>
        </Button>

        {/* Layout Preset Popover */}
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="ghost" data-testid="layout-popover-btn" title="배치·정리·되돌리기" aria-label="배치·정리·되돌리기">
              <Icon name="layout" size={14} /><span>배치</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent>
            <div className="mb-0.5 text-[13px] font-semibold">
              {activeViewMode === 'canvas' ? '자유 크기 보드 도구' : '분할 레이아웃'}
            </div>
            <div className="mb-3 text-[11.5px] text-[var(--fg-muted)]">
              {activeViewMode === 'canvas'
                ? '카드별 가로·세로 크기 조절 및 겹치지 않는 자동 정렬'
                : '겹치지 않는 타일 프리셋 선택 및 현재 배치 저장'}
            </div>

            {activeViewMode === 'canvas' && (
              <div className="mb-3 flex flex-col gap-1.5 border-b border-[var(--border)] pb-3">
                <Button variant="primary" onClick={() => void createMemo()}>
                  <Icon name="plus" size={13} /> 새 스티커 메모 추가
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    void autoArrangeCanvas(
                      typeof window !== 'undefined'
                        ? window.innerWidth - (sidebarOpen ? 280 : 0)
                        : 1200,
                      false,
                    )
                  }
                >
                  <Icon name="stickyBoard" size={13} /> 자동 정리 (크기 유지)
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    void autoArrangeCanvas(
                      typeof window !== 'undefined'
                        ? window.innerWidth - (sidebarOpen ? 280 : 0)
                        : 1200,
                      true,
                    )
                  }
                >
                  <Icon name="fitHeight" size={13} /> 내용 높이 맞춤
                </Button>
                <Button variant="outline" onClick={() => void repackCanvas(document.querySelector('[data-testid="freeform-canvas-board"]')?.clientWidth ?? 1200)}><Icon name="layout" size={13}/>전체 재정렬</Button>
                <Button variant="outline" disabled={!activeWs?.previousCanvasItems} onClick={() => void undoArrange()}><Icon name="undo" size={13}/>직전 정리 되돌리기</Button>
              </div>
            )}

            {activeViewMode === 'split' && collapsibleEmptyCount > 0 && (
              <div className="mb-3 border-b border-[var(--border)] pb-3">
                <Button
                  variant="outline"
                  className="w-full justify-center"
                  data-testid="popover-prune-empty-btn"
                  onClick={() => void pruneEmptySlotsInActiveWorkspace()}
                >
                  <Icon name="minimize" size={13} /> 비어 있는 메모 칸 {collapsibleEmptyCount}개 한 번에 정리
                </Button>
              </div>
            )}

            <div className="mb-3 grid grid-cols-2 gap-1.5">
              <Button variant="outline" onClick={() => void applyPreset('2col')}>
                <Icon name="columns" size={13} /> 2열
              </Button>
              <Button variant="outline" onClick={() => void applyPreset('3col')}>
                <Icon name="columns" size={13} /> 3열
              </Button>
              <Button
                variant="outline"
                data-testid="preset-2x2"
                onClick={() => void applyPreset('2x2')}
              >
                <Icon name="grid" size={13} /> 2×2
              </Button>
              <Button variant="outline" onClick={() => void applyPreset('1+2')}>
                <Icon name="layout" size={13} /> 1+2
              </Button>
            </div>

            <div className="border-t border-[var(--border)] pt-2.5">
              <div className="mb-1.5 font-semibold">현재 배치 이름 붙여 저장</div>
              <div className="mb-2 flex gap-1.5">
                <input
                  type="text"
                  value={layoutNameDraft}
                  onChange={(e) => setLayoutNameDraft(e.target.value)}
                  placeholder="배치 이름..."
                  className="h-7 flex-1 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2 text-xs text-[var(--fg)] outline-none focus:border-[var(--fg)]"
                />
                <Button
                  variant="primary"
                  onClick={() => {
                    void saveCurrentLayout(layoutNameDraft);
                    setLayoutNameDraft('');
                  }}
                >
                  저장
                </Button>
              </div>
              <div className="flex flex-col gap-1">
                {savedLayouts.map((preset) => (
                  <Button
                    key={preset.id}
                    variant="outline"
                    className="justify-between"
                    onClick={() => void loadSavedLayout(preset.id)}
                  >
                    <span className="truncate">{preset.name}</span>
                    <span className="text-[10.5px] text-[var(--fg-muted)]">적용</span>
                  </Button>
                ))}
              </div>
            </div>
          </PopoverContent>
        </Popover>

        {/* Theme & Style Popover */}
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="ghost" data-testid="style-popover-btn" title="스타일·글꼴·테마" aria-label="스타일·글꼴·테마">
              <Icon name="sliders" size={14}/><span>스타일</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent>
            <div className="mb-0.5 text-[13px] font-semibold">테마 및 메모 스타일</div>
            <div className="mb-3 text-[11.5px] text-[var(--fg-muted)]">
              전체 테마를 바꿔도 개별 메모 색상은 유지됩니다.
            </div>
            <div className="mb-3.5 grid grid-cols-3 gap-0.5 rounded-lg bg-[var(--bg-muted)] p-0.5">
              {(['light', 'paper', 'dark'] as const).map((themeKey) => (
                <button
                  key={themeKey}
                  type="button"
                  data-testid={`theme-btn-${themeKey}`}
                  onClick={() => void updateSettings({ theme: themeKey })}
                  className={`h-6 cursor-pointer rounded-md text-xs font-medium ${
                    settings.theme === themeKey
                      ? 'bg-[var(--bg-surface)] font-semibold text-[var(--fg)] shadow-2xs'
                      : 'text-[var(--fg-muted)]'
                  }`}
                >
                  {themeKey === 'light' ? '밝음' : themeKey === 'paper' ? '종이색' : '어둠'}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              <div>
                <div className="mb-1.5 flex justify-between text-[11.5px] text-[var(--fg-muted)]">
                  <span>글꼴 크기</span>
                  <span>{settings.fontSize}px</span>
                </div>
                <Slider
                  min={12}
                  max={18}
                  step={1}
                  value={[settings.fontSize]}
                  onValueChange={([val]) => {
                    if (val !== undefined) void updateSettings({ fontSize: val });
                  }}
                />
              </div>

              <div>
                <div className="mb-1.5 flex justify-between text-[11.5px] text-[var(--fg-muted)]">
                  <span>줄 간격</span>
                  <span>{settings.lineHeight.toFixed(1)}</span>
                </div>
                <Slider
                  min={1.3}
                  max={2.0}
                  step={0.1}
                  value={[settings.lineHeight]}
                  onValueChange={([val]) => {
                    if (val !== undefined) void updateSettings({ lineHeight: val });
                  }}
                />
              </div>

              <div>
                <div className="mb-1.5 flex justify-between text-[11.5px] text-[var(--fg-muted)]">
                  <span>칸 간격</span>
                  <span>{settings.tileGap}px</span>
                </div>
                <Slider
                  min={4}
                  max={16}
                  step={2}
                  value={[settings.tileGap]}
                  onValueChange={([val]) => {
                    if (val !== undefined) void updateSettings({ tileGap: val });
                  }}
                />
              </div>

              <div className="border-t border-[var(--border)] pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-semibold text-[var(--fg)]">
                    완료된 체크리스트 하단 접기
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={collapseCompletedChecklists}
                    data-testid="collapse-completed-toggle"
                    onClick={() => setCollapseCompletedChecklists(!collapseCompletedChecklists)}
                    className={`inline-flex h-5 cursor-pointer items-center rounded-full border px-2 text-[10.5px] font-semibold transition-colors ${
                      collapseCompletedChecklists
                        ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-fg)]'
                        : 'border-[var(--border-strong)] bg-[var(--bg-muted)] text-[var(--fg-muted)]'
                    }`}
                  >
                    {collapseCompletedChecklists ? '켜짐' : '꺼짐'}
                  </button>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--fg-muted)]">
                  체크 완료한 항목을 본문 아래 접이식 목록으로 모아 남은 할 일에 집중합니다.
                </p>
              </div>

              {lowMemorySupported && (
                <div className="border-t border-[var(--border)] pt-3">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-semibold text-[var(--fg)]">
                      저메모리 모드 (이 PC 전용)
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={lowMemoryMode}
                      data-testid="low-memory-mode-toggle"
                      onClick={() => void setLowMemoryMode(!lowMemoryMode)}
                      className={`inline-flex h-5 cursor-pointer items-center rounded-full border px-2 text-[10.5px] font-semibold transition-colors ${
                        lowMemoryMode
                          ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-fg)]'
                          : 'border-[var(--border-strong)] bg-[var(--bg-muted)] text-[var(--fg-muted)]'
                      }`}
                    >
                      {lowMemoryMode ? '켜짐' : '꺼짐'}
                    </button>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[var(--fg-muted)]">
                    GPU 가속과 블러 효과를 꺼서 메모리 사용량을 줄입니다. 클라우드로 동기화되지 않으며 변경 시 재시작이 필요합니다.
                  </p>
                  {lowMemoryMode !== activeLowMemoryMode && (
                    <button
                      type="button"
                      data-testid="relaunch-app-btn"
                      onClick={() => void relaunchDesktopApp()}
                      className="mt-2 inline-flex h-7 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[var(--primary)] px-2.5 text-[11.5px] font-semibold text-[var(--primary-fg)] transition-opacity hover:opacity-90"
                    >
                      <Icon name="restore" size={12} />
                      <span>지금 재시작해 적용</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </PopoverContent>
        </Popover>

        {/* Optional 1-click Update Available Pill */}
        {availableUpdate && (
          <button
            type="button"
            data-testid="desktop-update-pill"
            onClick={() => setSyncModalOpen(true)}
            title={`새 버전 v${availableUpdate.latestVersion} 업데이트 가능`}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-blue-500/40 bg-blue-500/12 px-2.5 text-[11px] font-semibold text-blue-700 transition-colors hover:bg-blue-500/20 dark:text-blue-300"
          >
            <Icon name="download" size={12} />
            <span className="toolbar-badge">v{availableUpdate.latestVersion}</span>
          </button>
        )}

        {/* 1-Click Manual Sync Button (always available when signed in) */}
        {authUser && (
          <button
            type="button"
            data-testid="desktop-quick-sync-btn"
            disabled={syncStatus === 'syncing'}
            onClick={() => void triggerSync({ pullRemote: true, showFeedback: true })}
            title={`지금 클라우드 동기화 (Ctrl+Shift+S) · ${describeSyncPolicy(syncPolicy)}`}
            aria-label="지금 클라우드 동기화"
            className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border px-2 text-[11px] font-medium transition-colors disabled:opacity-50 ${
              pendingSyncCount > 0
                ? 'border-amber-500/45 bg-amber-500/12 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300'
                : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--fg-muted)] hover:border-[var(--border-strong)] hover:text-[var(--fg)]'
            }`}
          >
            <Icon
              name="restore"
              size={12}
              className={syncStatus === 'syncing' ? 'animate-spin' : ''}
            />
            <span>동기화</span>
            {pendingSyncCount > 0 && (
              <span className="toolbar-badge rounded-full bg-amber-600 px-1.5 text-[10px] font-bold text-white">
                {pendingSyncCount}
              </span>
            )}
          </button>
        )}

        {/* Fluent 2 Presence Sync Status & Google Account Trigger */}
        <button
          type="button"
          data-testid="sync-status-btn"
          onClick={() => setSyncModalOpen(true)}
          title={
            authUser
              ? `Google 동기화 (${authUser.email ?? authUser.displayName ?? '연결됨'}) · ${describeSyncPolicy(syncPolicy)} · 클릭해 설정`
              : '저장 및 클라우드 동기화 · 클릭해 Google 로그인 설정'
          }
          className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-[11.5px] font-medium text-[var(--fg-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg)]"
        >
          <span className={`presence-ring ${syncMeta.ringClass}`} />
          <span>{syncMeta.label}</span>
          {authUser && (
            <span className="max-w-20 truncate border-l border-[var(--border)] pl-1.5 text-[10.5px] text-[var(--fg-muted)]">
              {authUser.displayName || authUser.email?.split('@')[0] || 'Google'}
            </span>
          )}
          {conflictCount > 0 && (
            <span className="toolbar-badge rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white">
              {conflictCount}
            </span>
          )}
        </button>

        {/* Corner Window Controls: subtle at rest, visible on hover/focus */}
        <Button title="도움말·단축키·태그 설정" aria-label="도움말·단축키·태그 설정" size="icon" onClick={() => useMemoDeskStore.getState().setHelpOpen(true)}><Icon name="help" size={14}/></Button>
        </div>
        <div
          className={`flex items-center gap-0.5 border-l border-[var(--border)] pl-2 transition-opacity ${
            alwaysOnTop
              ? 'opacity-100'
              : 'opacity-40 focus-within:opacity-100 group-hover/bar:opacity-100'
          }`}
        >
          <Button
            size="icon"
            variant={alwaysOnTop ? 'active' : 'ghost'}
            title="항상 위 고정 (Always on Top)"
            aria-label="항상 위 고정"
            onClick={() => void toggleAlwaysOnTop()}
          >
            <Icon name="pin" size={13} />
          </Button>
          <Button
            size="icon"
            title="최소화"
            aria-label="최소화"
            onClick={() => void minimizeWindow()}
          >
            <Icon name="minus" size={13} />
          </Button>
          <Button
            size="icon"
            data-testid="toggle-maximize-btn"
            title={isWindowExpanded ? '이전 크기로 복원' : '최대화 (작업표시줄 유지 · 전체화면은 F11)'}
            aria-label={isWindowExpanded ? '이전 크기로 복원' : '최대화'}
            onClick={() => void toggleMaximize()}
          >
            <Icon name={isWindowExpanded ? 'restoreWindow' : 'square'} size={13} />
          </Button>
          <Button
            size="icon"
            variant="dangerGhost"
            title="시스템 트레이로 닫기 (Ctrl+Alt+M 복원)"
            aria-label="트레이로 닫기"
            onClick={() => void hideToTray()}
          >
            <Icon name="close" size={13} />
          </Button>
        </div>
      </header>

      {/* Main Content Area: Collapsible Sidebar + Non-Overlapping Tiling Board */}
      <div className="relative z-2 flex min-h-0 flex-1 overflow-hidden">
        <aside
          className={`shrink-0 overflow-hidden border-[var(--border)] transition-all duration-200 ${
            sidebarOpen ? 'w-[280px] border-r opacity-100' : 'w-0 border-r-0 opacity-0'
          }`}
        >
          <div className="h-full w-[280px]">
            <SidebarForge />
          </div>
        </aside>

        {activeWs &&
          (activeViewMode === 'canvas' ? (
            <FreeformCanvasBoard workspace={activeWs} />
          ) : (
            <SplitTreeBoard layout={activeWs.layout} />
          ))}
      </div>

      {/* Web/Dev Tray Simulation Overlay */}
      {minimizedToTray && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-zinc-950/80 p-6 text-center text-zinc-50 backdrop-blur-md">
          <Icon name="cloud" size={26} />
          <div className="text-base font-semibold">시스템 트레이에 상주 중</div>
          <p className="max-w-xs text-xs leading-relaxed text-zinc-300">
            창을 닫아도 MemoDesk가 백그라운드에서 유지됩니다. 트레이 아이콘 클릭 또는{' '}
            <strong>Ctrl+Alt+M</strong>으로 즉시 복원할 수 있습니다.
          </p>
          <Button
            variant="outline"
            size="md"
            className="border-none bg-zinc-50 text-zinc-950 hover:bg-zinc-200"
            onClick={restoreFromTray}
          >
            MemoDesk 즉시 복원
          </Button>
        </div>
      )}
    </div>
  );
}
