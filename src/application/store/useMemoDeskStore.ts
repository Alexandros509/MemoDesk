import { create } from 'zustand';
import {
  DEFAULT_APPEARANCE,
  DEFAULT_MOBILE_PREFS,
  DEFAULT_OBSIDIAN_EXPORT_CONFIG,
  DEFAULT_SYNC_POLICY,
  type AppearanceSettings,
  type AuthUser,
  type AvailableUpdate,
  type BoardViewMode,
  type BuiltInPresetKey,
  type CanvasMemoItem,
  type ConflictRecord,
  type Memo,
  type MemoColor,
  type MobileDevicePrefs,
  type ObsidianExportConfig,
  type ObsidianExportRecord,
  type RemoteChangeEvent,
  type SavedLayoutPreset,
  type SidebarTab,
  type SortMode,
  type SplitDirection,
  type SplitNode,
  type SyncPolicy,
  type SyncStatus,
  type UpdateInstallProgress,
  type ObsidianExportOutcome,
  type Workspace,
  type WorkspaceIcon,
} from '@/domain/models/types';
import type {
  AppUpdaterPort,
  AccountDataPort,
  AuthPort,
  BackupPort,
  ExportLedgerPort,
  LayoutPresetRepository,
  MemoRepository,
  OutboxPort,
  PlatformWindowPort,
  SettingsRepository,
  SyncMetaPort,
  SyncPort,
  VaultExportPort,
  WorkspaceRepository,
} from '@/domain/ports';
import { parseAndValidateBackup, serializeBackup } from '@/domain/services/backupCodec';
import {
  exportLedgerKey,
  normalizeVaultIdentity,
  buildDailyRelativePath,
  buildObsidianFileName,
  buildObsidianRelativePath,
  buildStoredZipArchive,
  formatLocalDateTokens,
  getWikilinkTarget,
  isMemoCreatedToday,
  renderObsidianSeedMarkdown,
  shouldAutoExportMemo,
} from '@/domain/services/obsidianExport';
import {
  bringCanvasItemToFront,
  ensureCanvasItemsForMemos,
  estimateNaturalMemoHeight,
  packCanvasPreservingSizes,
  packMasonryCanvasItems,
  removeCanvasItem,
  resolveCanvasOverlaps,
  moveCanvasWithResistance,
  updateCanvasItemGeometry,
} from '@/domain/services/canvasLayout';
import {
  resolveConflict,
  type ConflictResolutionChoice,
} from '@/domain/services/conflictDetector';
import {
  archiveMemoEntity,
  createNewMemo,
  isMemoOpenable,
  isPristineEmptyMemo,
  isTrashBlankMemo,
  restoreMemoEntity,
  trashMemoEntity,
  unarchiveMemoEntity,
  updateMemoEntity,
  type UpdateMemoPatch,
} from '@/domain/services/memoLifecycle';
import {
  appendMemoToTree,
  applyBuiltInPreset,
  assignMemoToLeaf,
  clearMemoFromTree,
  closeLeaf,
  collectLeafMemoIds,
  countEmptyLeaves,
  countLeaves,
  extractSkeleton,
  findLeafById,
  hydrateSkeletonWithMemos,
  pruneEmptyLeaves,
  splitLeafWithMemo,
  swapLeafMemos,
  updateSplitRatio,
} from '@/domain/services/splitTree';
import { parseFirebaseConfigInput } from '@/domain/services/syncMerge';
import {
  describeSyncPolicy,
  normalizeMobilePrefs,
  normalizeSyncPolicy,
  SYNC_POLICY_PRESETS,
} from '@/domain/services/syncPolicy';
import { APP_VERSION } from '@/domain/services/semver';
import {
  asDeviceId,
  createLayoutPresetId,
  createLeafId,
  createSplitId,
  createWorkspaceId,
  type DeviceId,
  type LayoutPresetId,
  type LeafId,
  type MemoId,
  type SplitId,
  type WorkspaceId,
} from '@/domain/value-objects/ids';
import { createSeedData } from '../seed/initialData';

export interface MemoDeskPorts {
  memoRepo: MemoRepository;
  workspaceRepo: WorkspaceRepository;
  presetRepo: LayoutPresetRepository;
  settingsRepo: SettingsRepository;
  outbox: OutboxPort;
  syncMeta: SyncMetaPort;
  exportLedger?: ExportLedgerPort;
  accountData?: AccountDataPort;
  auth: AuthPort;
  sync: SyncPort;
  platform: PlatformWindowPort;
  backup: BackupPort;
  vaultExport?: VaultExportPort;
  updater: AppUpdaterPort;
}

export interface ToastNotice {
  id: number;
  message: string;
  canUndoTrash?: boolean;
  canUndoArchive?: boolean;
}

interface TrashUndoSnapshot {
  memoId: MemoId;
  previousMemo: Memo;
  previousLayouts: Array<{
    workspaceId: WorkspaceId;
    layout: SplitNode;
    canvasItems?: CanvasMemoItem[];
  }>;
}

export interface MemoDeskState {
  initialized: boolean;
  deviceId: DeviceId;
  memos: Record<string, Memo>;
  workspaces: Workspace[];
  savedLayouts: SavedLayoutPreset[];
  settings: AppearanceSettings;
  activeWorkspaceId: WorkspaceId | null;

  // Cloud auth & sync state
  authUser: AuthUser | null;
  firebaseConfigured: boolean;
  firebaseProjectId: string | null;
  googleWebClientId: string | null;
  authLoading: boolean;
  authError: string | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  lastSyncedAt: number | null;
  pendingSyncCount: number;
  syncModalOpen: boolean;

  // Per-device local preferences (NOT synced across devices)
  syncPolicy: SyncPolicy;
  mobilePrefs: MobileDevicePrefs;
  obsidianConfig: ObsidianExportConfig;
  exportLedger: Record<string, ObsidianExportRecord>;
  exportLedgerLoadError: string | null;
  supportsDirectVault: boolean;
  collapseCompletedChecklists: boolean;

  // App updater state
  appVersion: string;
  availableUpdate: AvailableUpdate | null;
  updateChecking: boolean;
  updateProgress: UpdateInstallProgress | null;
  updateError: string | null;

  // UI view & native window state
  isDesktopNative: boolean;
  isMobileNative: boolean;
  desktopOS: PlatformWindowPort['desktopOS'] | null;
  lowMemorySupported: boolean;
  lowMemoryMode: boolean;
  activeLowMemoryMode: boolean;
  sidebarOpen: boolean;
  sidebarTab: SidebarTab;
  searchQuery: string;
  filterColors: MemoColor[];
  filterTags: string[];
  sortBy: SortMode;
  focusedMemoId: MemoId | null;
  alwaysOnTop: boolean;
  isMaximized: boolean;
  isFullscreen: boolean;
  minimizedToTray: boolean;
  commandOpen: boolean;
  helpOpen: boolean;
  obsidianModalOpen: boolean;
  pendingObsidianConflict: { memoId: MemoId; relativePath: string } | null;
  conflictQueue: ConflictRecord[];
  activeConflict: ConflictRecord | null;
  pendingPermanentDeleteId: MemoId | null;
  pendingBulkDelete: { mode: 'selected' | 'all'; memoIds: MemoId[] } | null;
  toast: ToastNotice | null;
  lastTrashUndo: TrashUndoSnapshot | null;
  lastArchiveUndo: TrashUndoSnapshot | null;

  // Actions
  bootstrap: () => Promise<void>;
  setSidebarOpen: (open: boolean) => void;
  setSidebarTab: (tab: SidebarTab) => void;
  setSearchQuery: (q: string) => void;
  toggleFilterColor: (color: MemoColor) => void;
  toggleFilterTag: (tag: string) => void;
  clearMemoFilters: () => void;
  setSortBy: (sort: SortMode) => void;
  setCollapseCompletedChecklists: (enabled: boolean) => void;
  setActiveWorkspace: (workspaceId: WorkspaceId) => void;
  addWorkspace: (name?: string, icon?: WorkspaceIcon) => Promise<void>;
  renameWorkspace: (id: WorkspaceId, name: string) => Promise<void>;
  deleteWorkspace: (id: WorkspaceId) => Promise<void>;
  transferMemo: (memoId: MemoId, targetId: WorkspaceId, shared?: boolean, sourceId?: WorkspaceId) => Promise<void>;
  flushMemoSave: (memoId: MemoId) => Promise<void>;
  setHelpOpen: (open: boolean) => void;
  setObsidianModalOpen: (open: boolean) => void;
  setPendingObsidianConflict: (conflict: { memoId: MemoId; relativePath: string } | null) => void;
  setFocusedMemoId: (memoId: MemoId | null) => void;
  setCommandOpen: (open: boolean) => void;
  setSyncModalOpen: (open: boolean) => void;
  setPendingPermanentDeleteId: (memoId: MemoId | null) => void;
  setPendingBulkDelete: (target: { mode: 'selected' | 'all'; memoIds: MemoId[] } | null) => void;
  clearToast: () => void;

  // Cloud Auth & Config
  saveFirebaseConfig: (rawInput: string, googleWebClientId?: string) => Promise<boolean>;
  clearFirebaseConfig: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;

  // Memo lifecycle
  createMemo: (opts?: {
    targetLeafId?: LeafId;
    template?: 'blank' | 'checklist';
    position?: { x: number; y: number };
    boardWidth?: number;
  }) => Promise<MemoId>;
  updateMemo: (memoId: MemoId, patch: UpdateMemoPatch) => Promise<void>;
  togglePinMemo: (memoId: MemoId) => Promise<void>;
  closeMemoFromBoard: (leafId: LeafId, collapseSlot?: boolean) => Promise<void>;
  closeMemoFromActiveWorkspace: (memoId: MemoId) => Promise<void>;
  openMemoInBoard: (
    memoId: MemoId,
    targetLeafId?: LeafId,
    position?: { x: number; y: number },
    boardWidth?: number,
  ) => Promise<void>;
  archiveMemo: (memoId: MemoId) => Promise<void>;
  unarchiveMemo: (memoId: MemoId) => Promise<void>;
  undoLastArchive: () => Promise<void>;
  trashMemo: (memoId: MemoId) => Promise<void>;
  undoLastTrash: () => Promise<void>;
  restoreMemo: (memoId: MemoId) => Promise<void>;
  permanentDeleteMemo: (memoId: MemoId) => Promise<void>;
  purgeEmptyTrashedMemos: () => Promise<number>;
  bulkRestoreMemos: (memoIds: MemoId[]) => Promise<void>;
  bulkPermanentDeleteMemos: (memoIds: MemoId[]) => Promise<void>;
  emptyAllTrash: () => Promise<void>;

  // Split tree & freeform variable-size canvas layouts
  setWorkspaceViewMode: (mode: BoardViewMode, boardWidth?: number) => Promise<void>;
  moveCanvasMemo: (memoId: MemoId, x: number, y: number, baseItems?: CanvasMemoItem[], pushActivated?: boolean, canStartPush?: boolean) => boolean;
  resizeCanvasMemo: (memoId: MemoId, width: number, height: number, baseItems?: CanvasMemoItem[]) => void;
  restoreCanvasItems: (items: CanvasMemoItem[]) => void;
  bringCanvasMemoToFront: (memoId: MemoId) => void;
  fitCanvasMemoHeight: (memoId: MemoId) => Promise<void>;
  autoArrangeCanvas: (boardWidth: number, fitContentHeight?: boolean) => Promise<void>;
  repackCanvas: (boardWidth: number) => Promise<void>;
  undoCanvasArrange: () => Promise<void>;
  splitPane: (leafId: LeafId, dir: SplitDirection) => Promise<MemoId | null>;
  pruneEmptySlotsInActiveWorkspace: () => Promise<void>;
  resizeSplit: (splitId: SplitId, ratio: number) => void;
  commitActiveWorkspaceLayout: () => Promise<void>;
  swapLeaves: (leafA: LeafId, leafB: LeafId) => Promise<void>;
  applyPreset: (preset: BuiltInPresetKey) => Promise<void>;
  saveCurrentLayout: (name: string) => Promise<void>;
  loadSavedLayout: (presetId: LayoutPresetId) => Promise<void>;
  deleteSavedLayout: (presetId: LayoutPresetId) => Promise<void>;

  // Theme & appearance
  updateSettings: (patch: Partial<AppearanceSettings>) => Promise<void>;

  // Sync, conflicts, backup, app update & desktop window
  updateSyncPolicy: (patch: Partial<SyncPolicy>) => void;
  applySyncPolicyPreset: (preset: 'smart' | 'lifecycle' | 'manual') => void;
  updateMobilePrefs: (patch: Partial<MobileDevicePrefs>) => void;
  notifyEditorBlur: () => void;
  checkForAppUpdate: (silent?: boolean) => Promise<void>;
  installAvailableUpdate: () => Promise<void>;
  triggerSync: (opts?: { pullRemote?: boolean; showFeedback?: boolean }) => Promise<void>;
  resolveActiveConflict: (choice: ConflictResolutionChoice) => Promise<void>;
  dismissConflict: () => void;
  exportBackupJson: () => Promise<string>;
  importBackupJson: (rawJson: string) => Promise<void>;
  updateObsidianConfig: (patch: Partial<ObsidianExportConfig>) => void;
  pickObsidianVaultFolder: () => Promise<string | null>;
  exportMemoToObsidian: (
    memoId: MemoId,
    opts?: { mode?: 'auto' | 'manual' | 'force' | 'copy' | 'batch' | 'retry' },
  ) => Promise<ObsidianExportOutcome | null>;
  exportTodayToObsidian: () => Promise<{
    created: number;
    updated: number;
    skippedModified: number;
    unchanged: number;
    failed: number;
    partial: number;
  }>;
  openMemoInObsidian: (memoId: MemoId) => Promise<void>;
  exportMemoAsMarkdown: (memoId: MemoId) => Promise<void>;
  exportAllAsMarkdownZip: (opts?: { todayOnly?: boolean }) => Promise<void>;
  toggleAlwaysOnTop: () => Promise<void>;
  hideToTray: () => Promise<void>;
  restoreFromTray: () => void;
  startWindowDrag: () => Promise<void>;
  minimizeWindow: () => Promise<void>;
  toggleMaximize: () => Promise<void>;
  toggleFullscreen: () => Promise<void>;
  setLowMemoryMode: (enabled: boolean) => Promise<void>;
  relaunchDesktopApp: () => Promise<void>;
}

let portsRef: MemoDeskPorts | null = null;
let portSubscriptions: Array<() => void> = [];
let autoSyncTimer: ReturnType<typeof setTimeout> | null = null;
let syncIntervalTimer: ReturnType<typeof setInterval> | null = null;
let toastSeq = 0;
let lastTypedAt = 0;
const localMemoWrites = new Map<MemoId, Promise<void>>();
const localMemoErrors = new Map<MemoId, unknown>();
let accountQueue: Promise<void> = Promise.resolve();
let accountSwitching = false;
/** Bumped at every account change, so waiting work for the previous account can stop. */
let accountGeneration = 0;
let accountSwitchCancelledExports = false;

function isCheckboxToggleOnly(prevMd: string, nextMd: string): boolean {
  if (prevMd === nextMd) return false;
  const normalizeChecks = (s: string) => s.replace(/^(\s*[-*+]\s+\[)[ xX](\])/gm, '$1 $2');
  return normalizeChecks(prevMd) === normalizeChecks(nextMd);
}

const SYNC_POLICY_STORAGE_KEY = 'memodesk_sync_policy_v1';
const MOBILE_PREFS_STORAGE_KEY = 'memodesk_mobile_prefs_v1';
const OBSIDIAN_CONFIG_STORAGE_KEY = 'memodesk_obsidian_config_v1';
const CHECKLIST_COLLAPSE_STORAGE_KEY = 'memodesk_collapse_completed_v1';
const OBSIDIAN_FIRST_EXPORT_STORAGE_KEY = 'memodesk_obsidian_first_export_v1';
/** The first export fixes the note's file name, so wait until the user has stopped writing for a while. */
const OBSIDIAN_FIRST_EXPORT_DELAY_MS = 60_000;
let obsidianGeneration = 0;
let obsidianExportQueue: Promise<unknown> = Promise.resolve();
const obsidianAutoTimers = new Map<MemoId, ReturnType<typeof setTimeout>>();

/** Memos still waiting for their first export, kept so that closing the app does not drop them. */
function loadWaitingFirstExports(): MemoId[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(OBSIDIAN_FIRST_EXPORT_STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is MemoId => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function saveWaitingFirstExports(ids: MemoId[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(OBSIDIAN_FIRST_EXPORT_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

function loadLocalObsidianConfig(): ObsidianExportConfig {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_OBSIDIAN_EXPORT_CONFIG };
  }
  try {
    const raw = window.localStorage.getItem(OBSIDIAN_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_OBSIDIAN_EXPORT_CONFIG };
    const parsed = JSON.parse(raw) as Partial<ObsidianExportConfig>;
    return {
      ...DEFAULT_OBSIDIAN_EXPORT_CONFIG,
      ...parsed,
      autoWorkspaceIds: Array.isArray(parsed.autoWorkspaceIds) ? parsed.autoWorkspaceIds : [],
      autoTags: Array.isArray(parsed.autoTags)
        ? parsed.autoTags.filter((t): t is string => typeof t === 'string')
        : [...DEFAULT_OBSIDIAN_EXPORT_CONFIG.autoTags],
    };
  } catch {
    return { ...DEFAULT_OBSIDIAN_EXPORT_CONFIG };
  }
}

function saveLocalObsidianConfig(config: ObsidianExportConfig): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(OBSIDIAN_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

function loadLocalCollapseCompleted(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return true;
  try {
    const raw = window.localStorage.getItem(CHECKLIST_COLLAPSE_STORAGE_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

function saveLocalCollapseCompleted(enabled: boolean): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(CHECKLIST_COLLAPSE_STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage quota errors
  }
}

function loadLocalSyncPolicy(): SyncPolicy {
  if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_SYNC_POLICY };
  try {
    const raw = window.localStorage.getItem(SYNC_POLICY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SYNC_POLICY };
    return normalizeSyncPolicy(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SYNC_POLICY };
  }
}

function saveLocalSyncPolicy(policy: SyncPolicy): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SYNC_POLICY_STORAGE_KEY, JSON.stringify(policy));
  } catch {
    // Ignore storage quota errors
  }
}

function loadLocalMobilePrefs(): MobileDevicePrefs {
  if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_MOBILE_PREFS };
  try {
    const raw = window.localStorage.getItem(MOBILE_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_MOBILE_PREFS };
    return normalizeMobilePrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_MOBILE_PREFS };
  }
}

function saveLocalMobilePrefs(prefs: MobileDevicePrefs): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(MOBILE_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

function cleanupRuntimeHandles(): void {
  obsidianGeneration += 1;
  if (autoSyncTimer) {
    clearTimeout(autoSyncTimer);
    autoSyncTimer = null;
  }
  if (syncIntervalTimer) {
    clearInterval(syncIntervalTimer);
    syncIntervalTimer = null;
  }
  for (const timer of obsidianAutoTimers.values()) {
    clearTimeout(timer);
  }
  obsidianAutoTimers.clear();
  for (const unsub of portSubscriptions) {
    unsub();
  }
  portSubscriptions = [];
}

function requirePorts(): MemoDeskPorts {
  if (!portsRef) {
    throw new Error('MemoDeskPorts have not been initialized. Call configureMemoDeskPorts() first.');
  }
  return portsRef;
}

export function configureMemoDeskPorts(ports: MemoDeskPorts): void {
  localMemoWrites.clear();
  localMemoErrors.clear();
  accountQueue = Promise.resolve();
  accountSwitching = false;
  cleanupRuntimeHandles();
  portsRef = ports;
}

function getOrCreateDeviceId(): DeviceId {
  if (typeof window !== 'undefined' && window.localStorage) {
    const key = 'memodesk_device_id';
    const existing = window.localStorage.getItem(key);
    if (existing) return asDeviceId(existing);
    const created = `device-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    window.localStorage.setItem(key, created);
    return asDeviceId(created);
  }
  return asDeviceId('pc-local');
}

function sortWorkspaces(list: Workspace[]): Workspace[] {
  return [...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

function getOpenMemoIdsForWorkspace(ws: Workspace): MemoId[] {
  const fromTree = collectLeafMemoIds(ws.layout);
  const fromCanvas = (ws.canvasItems ?? []).map((c) => c.memoId);
  const seen = new Set<MemoId>();
  const combined: MemoId[] = [];
  for (const id of [...fromCanvas, ...fromTree]) {
    if (!seen.has(id)) {
      seen.add(id);
      combined.push(id);
    }
  }
  return combined;
}

export const useMemoDeskStore = create<MemoDeskState>((set, get) => {
  const showToast = (message: string, undoKind?: boolean | 'trash' | 'archive') => {
    toastSeq += 1;
    set({
      toast: {
        id: toastSeq,
        message,
        canUndoTrash: undoKind === true || undoKind === 'trash',
        canUndoArchive: undoKind === 'archive',
      },
    });
  };

  const refreshPendingSyncCount = () => {
    const ports = portsRef;
    if (!ports) return;
    void ports.outbox.listPending().then((ops) => {
      set({ pendingSyncCount: ops.length });
    });
  };

  const reconfigureSyncInterval = () => {
    if (syncIntervalTimer) {
      clearInterval(syncIntervalTimer);
      syncIntervalTimer = null;
    }
    const { authUser, syncPolicy } = get();
    if (!authUser || syncPolicy.intervalSec <= 0) return;
    syncIntervalTimer = setInterval(() => {
      const st = get();
      if (!st.authUser || !portsRef) return;
      // Yield periodic upload briefly while the user is actively typing
      if (Date.now() - lastTypedAt < 3000) return;
      if (st.pendingSyncCount > 0 || !st.syncPolicy.realtimePull) {
        void st.triggerSync({ pullRemote: !st.syncPolicy.realtimePull });
      }
    }, syncPolicy.intervalSec * 1000);
  };

  const scheduleAutoSync = (kindOrDelay: 'typing' | 'action' | number = 'action') => {
    refreshPendingSyncCount();
    const ports = portsRef;
    const { authUser, syncPolicy } = get();
    if (!ports || !authUser) return;

    // Never push mid-typing: clear any pending blur timer and wait for blur / lifecycle / interval / manual sync
    if (kindOrDelay === 'typing') {
      if (autoSyncTimer) {
        clearTimeout(autoSyncTimer);
        autoSyncTimer = null;
      }
      return;
    }

    if (!syncPolicy.onBlur) return;

    const delayMs = Math.max(1000, syncPolicy.blurDelaySec * 1000);
    if (autoSyncTimer) {
      clearTimeout(autoSyncTimer);
    }
    autoSyncTimer = setTimeout(() => {
      autoSyncTimer = null;
      if (!get().authUser || !portsRef) return;
      void get().triggerSync({ pullRemote: false });
    }, delayMs);
  };

  /** Returns false, changing nothing, when the memo on screen is newer than the one sync judged. */
  const applyRemoteEvent = (event: RemoteChangeEvent): boolean => {
    if (event.entityType === 'memo') {
      const memoId = event.op === 'delete' ? event.memoId : event.memo.id;
      const shown = get().memos[memoId];
      const edited =
        event.replaces !== undefined &&
        shown !== undefined &&
        (shown.revision !== event.replaces.revision || shown.updatedAt !== event.replaces.updatedAt);
      if (edited || localMemoWrites.has(memoId)) return false;
    }
    set((s) => {
      if (event.entityType === 'snapshot') {
        const memoRecord: Record<string, Memo> = {};
        for (const m of event.memos) {
          memoRecord[m.id] = m;
        }
        const sortedWs = sortWorkspaces(event.workspaces);
        const stillHasActive = sortedWs.some((w) => w.id === s.activeWorkspaceId);
        const nextActiveId = stillHasActive ? s.activeWorkspaceId : (sortedWs[0]?.id ?? null);
        return {
          memos: memoRecord,
          workspaces: sortedWs,
          savedLayouts: event.presets,
          settings: event.settings ?? s.settings,
          activeWorkspaceId: nextActiveId,
          focusedMemoId: s.focusedMemoId && memoRecord[s.focusedMemoId] ? s.focusedMemoId : null,
        };
      }

      if (event.entityType === 'memo') {
        if (event.op === 'delete') {
          const nextMemos = { ...s.memos };
          delete nextMemos[event.memoId];
          const nextBulk = s.pendingBulkDelete
            ? {
                ...s.pendingBulkDelete,
                memoIds: s.pendingBulkDelete.memoIds.filter((id) => id !== event.memoId),
              }
            : null;
          return {
            memos: nextMemos,
            focusedMemoId: s.focusedMemoId === event.memoId ? null : s.focusedMemoId,
            pendingPermanentDeleteId:
              s.pendingPermanentDeleteId === event.memoId ? null : s.pendingPermanentDeleteId,
            pendingBulkDelete: nextBulk && nextBulk.memoIds.length > 0 ? nextBulk : null,
          };
        }
        return {
          memos: { ...s.memos, [event.memo.id]: event.memo },
        };
      }

      if (event.entityType === 'workspace') {
        if (event.op === 'delete') {
          const filtered = s.workspaces.filter((w) => w.id !== event.workspaceId);
          return {
            workspaces: filtered,
            activeWorkspaceId:
              s.activeWorkspaceId === event.workspaceId
                ? (filtered[0]?.id ?? null)
                : s.activeWorkspaceId,
          };
        }
        const exists = s.workspaces.some((w) => w.id === event.workspace.id);
        const updatedList = exists
          ? s.workspaces.map((w) => (w.id === event.workspace.id ? event.workspace : w))
          : [...s.workspaces, event.workspace];
        return {
          workspaces: sortWorkspaces(updatedList),
        };
      }

      if (event.entityType === 'preset') {
        if (event.op === 'delete') {
          return {
            savedLayouts: s.savedLayouts.filter((p) => p.id !== event.presetId),
          };
        }
        const exists = s.savedLayouts.some((p) => p.id === event.preset.id);
        return {
          savedLayouts: exists
            ? s.savedLayouts.map((p) => (p.id === event.preset.id ? event.preset : p))
            : [...s.savedLayouts, event.preset],
        };
      }

      return { settings: event.settings };
    });
    return true;
  };

  const enqueueConflict = (conflict: ConflictRecord) => {
    set((s) => {
      const filtered = s.conflictQueue.filter((c) => c.memoId !== conflict.memoId);
      const nextQueue = [...filtered, conflict];
      return {
        conflictQueue: nextQueue,
        activeConflict: nextQueue[0] ?? null,
      };
    });
  };

  const startAccountSync = (uid: string) => {
    const policy = get().syncPolicy;
    void requirePorts().sync.startRealtime(uid, {
      subscribeRealtime: policy.realtimePull,
      initialSync: policy.onLifecycle || policy.realtimePull,
    });
  };

  /** Swaps this device's local data before syncing, so one account's memos never reach another's cloud. */
  const enterAccount = async (uid: string, isCurrent: () => boolean) => {
    const { accountData, sync, auth, memoRepo, workspaceRepo, presetRepo, settingsRepo, exportLedger } = requirePorts();
    if (!accountData || !isCurrent()) return;
    accountSwitching = true;
    try {
      if (!(await accountData.claim(uid))) {
        sync.stopRealtime();
        if (autoSyncTimer) {
          clearTimeout(autoSyncTimer);
          autoSyncTimer = null;
        }
        accountSwitchCancelledExports = obsidianAutoTimers.size > 0;
        for (const timer of obsidianAutoTimers.values()) clearTimeout(timer);
        obsidianAutoTimers.clear();
        saveWaitingFirstExports([]);
        // Cancels waiting Obsidian exports. A running one must record its file with the old account.
        accountGeneration += 1;
        // Unmount the editors, then wait until their last edits are stored with the old account.
        set({ initialized: false });
        await new Promise((resolve) => setTimeout(resolve, 0));
        await obsidianExportQueue;
        while (localMemoWrites.size > 0) await Promise.all(localMemoWrites.values());
        if (localMemoErrors.size > 0) throw new Error('저장하지 못한 메모가 있습니다.');

        await accountData.switchTo(uid, createSeedData(get().deviceId));
        const [memos, workspaces, savedLayouts, settings, ledger] = await Promise.all([
          memoRepo.getAll(),
          workspaceRepo.getAll(),
          presetRepo.getAll(),
          settingsRepo.get(),
          exportLedger?.getAll() ?? [],
        ]);
        set((s) => ({
          exportLedger: Object.fromEntries(ledger.map((r) => [exportLedgerKey(r.vaultId, r.memoId), r])),
          memos: Object.fromEntries(memos.map((m) => [m.id, m])),
          workspaces,
          savedLayouts,
          settings: settings ?? s.settings,
          activeWorkspaceId: workspaces[0]?.id ?? null,
          focusedMemoId: null,
          conflictQueue: [],
          activeConflict: null,
          pendingObsidianConflict: null,
          lastTrashUndo: null,
          lastArchiveUndo: null,
          pendingPermanentDeleteId: null,
          pendingBulkDelete: null,
        }));
        refreshPendingSyncCount();
        showToast(`계정을 바꿨습니다 · 이전 계정의 메모는 이 기기에 따로 보관되며, 그 계정으로 로그인하면 돌아옵니다.${accountSwitchCancelledExports ? ' 끝나지 않은 Obsidian 내보내기는 취소했습니다.' : ''}`);
      }
    } catch (error) {
      console.error('Account switch failed', error);
      if (isCurrent()) {
        await auth.signOut().catch(() => undefined);
        set({ authUser: null, authError: '이전 계정의 메모를 안전하게 보관하지 못해 로그인을 취소했습니다. 다시 시도해 주세요.' });
      }
      return;
    } finally {
      accountSwitching = false;
      set({ initialized: true });
    }
    if (isCurrent()) startAccountSync(uid);
  };

  const scheduleObsidianAutoExport = (memoId: MemoId, delayMs = 2000) => {
    const ports = portsRef;
    if (!ports?.vaultExport?.supportsDirectVault) return;
    const { memos, workspaces, obsidianConfig, exportLedger } = get();
    const memo = memos[memoId];
    if (!memo || !shouldAutoExportMemo(memo, workspaces, obsidianConfig)) return;
    const isFirst = !exportLedger[exportLedgerKey(obsidianConfig.vaultPath, memoId)];
    if (isFirst) saveWaitingFirstExports([...new Set([...loadWaitingFirstExports(), memoId])]);
    const prev = obsidianAutoTimers.get(memoId);
    if (prev) clearTimeout(prev);
    const timer = setTimeout(() => {
      obsidianAutoTimers.delete(memoId);
      void get().exportMemoToObsidian(memoId, { mode: 'auto' }).then((outcome) => {
        // Keep waiting if nothing was written, or if the memo was edited again meanwhile.
        if (outcome === 'failed' || outcome === 'cancelled' || obsidianAutoTimers.has(memoId)) return;
        const waiting = loadWaitingFirstExports();
        if (waiting.includes(memoId)) saveWaitingFirstExports(waiting.filter((id) => id !== memoId));
      });
    }, isFirst ? Math.max(delayMs, OBSIDIAN_FIRST_EXPORT_DELAY_MS) : delayMs);
    obsidianAutoTimers.set(memoId, timer);
  };

  /**
   * Restarts the wait after a relaunch or a settings change. Settings change one click or keystroke at a time, so a
   * memo they exclude for a moment keeps waiting; it is dropped only if it is still excluded at the next launch.
   */
  const resumeWaitingFirstExports = (atLaunch = false) => {
    const { memos, workspaces, obsidianConfig } = get();
    const autoExportOn = obsidianConfig.enabled && obsidianConfig.autoMode !== 'off';
    const waiting = loadWaitingFirstExports().filter((id) => {
      const memo = memos[id];
      return autoExportOn && memo && (!atLaunch || shouldAutoExportMemo(memo, workspaces, obsidianConfig));
    });
    saveWaitingFirstExports(waiting);
    for (const memoId of waiting) scheduleObsidianAutoExport(memoId);
  };

  return {
    initialized: false,
    deviceId: getOrCreateDeviceId(),
    memos: {},
    workspaces: [],
    savedLayouts: [],
    settings: { ...DEFAULT_APPEARANCE },
    activeWorkspaceId: null,

    authUser: null,
    firebaseConfigured: false,
    firebaseProjectId: null,
    googleWebClientId: null,
    authLoading: false,
    authError: null,
    syncStatus: 'local',
    syncError: null,
    lastSyncedAt: null,
    pendingSyncCount: 0,
    syncModalOpen: false,

    syncPolicy: loadLocalSyncPolicy(),
    mobilePrefs: loadLocalMobilePrefs(),
    obsidianConfig: loadLocalObsidianConfig(),
    exportLedger: {},
    exportLedgerLoadError: null,
    supportsDirectVault: false,
    collapseCompletedChecklists: loadLocalCollapseCompleted(),

    appVersion: APP_VERSION,
    availableUpdate: null,
    updateChecking: false,
    updateProgress: null,
    updateError: null,

    isDesktopNative: false,
    isMobileNative: false,
    desktopOS: null,
    lowMemorySupported: false,
    lowMemoryMode: false,
    activeLowMemoryMode: false,
    sidebarOpen: false,
    sidebarTab: 'all',
    searchQuery: '',
    filterColors: [],
    filterTags: [],
    sortBy: 'updated',
    focusedMemoId: null,
    alwaysOnTop: false,
    isMaximized: false,
    isFullscreen: false,
    minimizedToTray: false,
    commandOpen: false,
    helpOpen: false,
    obsidianModalOpen: false,
    pendingObsidianConflict: null,
    conflictQueue: [],
    activeConflict: null,
    pendingPermanentDeleteId: null,
    pendingBulkDelete: null,
    toast: null,
    lastTrashUndo: null,
    lastArchiveUndo: null,

    bootstrap: async () => {
      const ports = requirePorts();
      cleanupRuntimeHandles();

      let ledgerLoadError: string | null = null;
      const loadedObsidianConfig = loadLocalObsidianConfig();
      const [
        storedMemos,
        storedWorkspaces,
        storedPresets,
        storedSettings,
        initialMaximized,
        pcRuntimePrefs,
        storedLedger,
      ] = await Promise.all([
        ports.memoRepo.getAll(),
        ports.workspaceRepo.getAll(),
        ports.presetRepo.getAll(),
        ports.settingsRepo.get(),
        ports.platform.isMaximized().catch(() => false),
        ports.platform.isDesktopNative && ports.platform.getPcRuntimePrefs
          ? ports.platform
              .getPcRuntimePrefs()
              .catch(() => ({ lowMemoryMode: false, activeLowMemoryMode: false }))
          : Promise.resolve({ lowMemoryMode: false, activeLowMemoryMode: false }),
        ports.exportLedger ? ports.exportLedger.migrateLegacy(normalizeVaultIdentity(loadedObsidianConfig.vaultPath)).then(() => ports.exportLedger!.getAll()).catch((error: unknown) => { ledgerLoadError = String(error); return []; }) : Promise.resolve([]),
      ]);

      let memosList = storedMemos;
      let workspaces = storedWorkspaces;
      let savedLayouts = storedPresets;
      const settings = storedSettings ?? { ...DEFAULT_APPEARANCE };

      if (workspaces.length === 0) {
        const seed = createSeedData(get().deviceId);
        memosList = seed.memos;
        workspaces = seed.workspaces;
        savedLayouts = seed.savedLayouts;
        await Promise.all([
          ports.memoRepo.bulkReplace(memosList),
          ports.workspaceRepo.bulkReplace(workspaces),
          ports.presetRepo.bulkReplace(savedLayouts),
          ports.settingsRepo.save(settings),
        ]);
      }

      const memoRecord: Record<string, Memo> = {};
      for (const m of memosList) {
        memoRecord[m.id] = m;
      }

      const savedActiveWsId =
        typeof window !== 'undefined' && window.localStorage
          ? window.localStorage.getItem('memodesk_active_ws_id')
          : null;
      const resolvedActiveWs =
        workspaces.find((w) => w.id === savedActiveWsId) ?? workspaces[0];

      const cfg = ports.auth.getConfig();
      const initialUser = ports.auth.getCurrentUser();
      const initialPending = await ports.outbox.listPending();
      const loadedSyncPolicy = loadLocalSyncPolicy();
      const loadedMobilePrefs = loadLocalMobilePrefs();
      const loadedCollapseCompleted = loadLocalCollapseCompleted();
      const ledgerRecord: Record<string, ObsidianExportRecord> = {};
      for (const entry of storedLedger) {
        ledgerRecord[exportLedgerKey(entry.vaultId, entry.memoId)] = entry;
      }

      set({
        initialized: true,
        memos: memoRecord,
        workspaces,
        savedLayouts,
        settings,
        activeWorkspaceId: resolvedActiveWs?.id ?? null,
        firebaseConfigured: ports.auth.isConfigured(),
        firebaseProjectId: cfg?.projectId ?? null,
        googleWebClientId: cfg?.googleWebClientId ?? null,
        authUser: initialUser,
        appVersion: ports.updater.currentVersion,
        isDesktopNative: ports.platform.isDesktopNative,
        isMobileNative: ports.platform.isMobileNative,
        desktopOS: ports.platform.desktopOS ?? null,
        lowMemorySupported: ports.platform.isDesktopNative && (ports.platform.desktopOS ?? 'windows') === 'windows',
        lowMemoryMode: pcRuntimePrefs.lowMemoryMode,
        activeLowMemoryMode: pcRuntimePrefs.activeLowMemoryMode,
        isMaximized: initialMaximized,
        syncStatus: ports.sync.getStatus(),
        syncError: ports.sync.getLastError(),
        lastSyncedAt: ports.sync.getLastSyncedAt(),
        pendingSyncCount: initialPending.length,
        syncPolicy: loadedSyncPolicy,
        mobilePrefs: loadedMobilePrefs,
        obsidianConfig: loadedObsidianConfig,
        exportLedger: ledgerRecord,
        exportLedgerLoadError: ledgerLoadError,
        supportsDirectVault: Boolean(ports.vaultExport?.supportsDirectVault),
        collapseCompletedChecklists: loadedCollapseCompleted,
      });

      // Wire live Sync, Auth & Native Window state subscriptions
      let activeRealtimeUid: string | null = null;

      if (typeof document !== 'undefined' && typeof window !== 'undefined') {
        const onVisibilityChange = () => {
          const st = get();
          if (!st.authUser || !st.syncPolicy.onLifecycle) return;
          if (document.visibilityState === 'hidden') {
            if (st.pendingSyncCount > 0) {
              void st.triggerSync({ pullRemote: false });
            }
          } else if (document.visibilityState === 'visible') {
            void st.triggerSync({ pullRemote: true });
          }
        };
        const onPageHide = () => {
          const st = get();
          if (st.authUser && st.syncPolicy.onLifecycle && st.pendingSyncCount > 0) {
            void st.triggerSync({ pullRemote: false });
          }
        };
        document.addEventListener('visibilitychange', onVisibilityChange);
        window.addEventListener('pagehide', onPageHide);
        portSubscriptions.push(() => {
          document.removeEventListener('visibilitychange', onVisibilityChange);
          window.removeEventListener('pagehide', onPageHide);
        });
      }

      portSubscriptions.push(
        ports.platform.onHardwareBackButton(() => {
          const st = get();
          if (st.pendingObsidianConflict) {
            set({ pendingObsidianConflict: null });
            return true;
          }
          if (st.obsidianModalOpen) {
            set({ obsidianModalOpen: false });
            return true;
          }
          if (st.helpOpen) {
            set({ helpOpen: false });
            return true;
          }
          if (st.syncModalOpen) {
            set({ syncModalOpen: false });
            return true;
          }
          if (st.commandOpen) {
            set({ commandOpen: false });
            return true;
          }
          if (st.pendingBulkDelete) {
            set({ pendingBulkDelete: null });
            return true;
          }
          if (st.pendingPermanentDeleteId) {
            set({ pendingPermanentDeleteId: null });
            return true;
          }
          if (st.focusedMemoId) {
            const focusedId = st.focusedMemoId;
            void st
              .flushMemoSave(focusedId)
              .then(() => {
                if (get().focusedMemoId === focusedId) {
                  set({ focusedMemoId: null });
                }
              })
              .catch(() => {
                showToast('기기에 저장하지 못했습니다. 내용을 유지한 채 다시 시도해주세요.');
              });
            return true;
          }
          if (st.sidebarOpen) {
            set({ sidebarOpen: false });
            return true;
          }
          return false;
        }),
        ports.platform.onWindowStateChange(({ maximized, fullscreen }) => {
          set({ isMaximized: maximized, isFullscreen: fullscreen });
        }),
        ports.sync.onStatusChange((status, error) => {
          set({
            syncStatus: status,
            syncError: error,
            lastSyncedAt: ports.sync.getLastSyncedAt(),
          });
          refreshPendingSyncCount();
        }),
        ports.sync.onRemoteChange((event) => {
          if (!applyRemoteEvent(event)) return false;
          if (event.entityType === 'memo' && event.op === 'upsert') {
            scheduleObsidianAutoExport(event.memo.id, 1200);
          } else if (event.entityType === 'snapshot') {
            for (const memo of event.memos) {
              scheduleObsidianAutoExport(memo.id, 1800);
            }
          }
          return true;
        }),
        ports.sync.onConflictDetected((conflict) => {
          enqueueConflict(conflict);
        }),
        ports.auth.onAuthStateChanged((user) => {
          set({ authUser: user, authError: null });
          if (user && activeRealtimeUid !== user.uid) {
            const uid = user.uid;
            activeRealtimeUid = uid;
            if (ports.accountData) {
              accountQueue = accountQueue.then(() => enterAccount(uid, () => activeRealtimeUid === uid));
            } else {
              startAccountSync(uid);
            }
            reconfigureSyncInterval();
          } else if (!user && activeRealtimeUid !== null) {
            activeRealtimeUid = null;
            ports.sync.stopRealtime();
            reconfigureSyncInterval();
          }
        }),
      );

      resumeWaitingFirstExports(true);

      if (!initialUser) {
        const status = await ports.sync.triggerSync();
        set({ syncStatus: status });
      }

      // Quietly check for app updates in background on native PC/Android builds
      if (ports.platform.isDesktopNative || ports.platform.isMobileNative) {
        const timer = setTimeout(() => {
          void get().checkForAppUpdate(true);
        }, 3500);
        portSubscriptions.push(() => clearTimeout(timer));
      }
    },

    setSidebarOpen: (open) => set({ sidebarOpen: open }),
    setSidebarTab: (tab) => set({ sidebarTab: tab }),
    setSearchQuery: (q) => set({ searchQuery: q }),
    toggleFilterColor: (color) =>
      set((s) => ({
        filterColors: s.filterColors.includes(color)
          ? s.filterColors.filter((c) => c !== color)
          : [...s.filterColors, color],
      })),
    toggleFilterTag: (tag) =>
      set((s) => ({
        filterTags: s.filterTags.includes(tag)
          ? s.filterTags.filter((t) => t !== tag)
          : [...s.filterTags, tag],
      })),
    clearMemoFilters: () => set({ searchQuery: '', filterColors: [], filterTags: [] }),
    setSortBy: (sort) => set({ sortBy: sort }),
    setCollapseCompletedChecklists: (enabled) => {
      saveLocalCollapseCompleted(enabled);
      set({ collapseCompletedChecklists: enabled });
    },
    setActiveWorkspace: (workspaceId) => {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem('memodesk_active_ws_id', workspaceId);
      }
      set({ activeWorkspaceId: workspaceId, focusedMemoId: null });
    },
    setFocusedMemoId: (memoId) => set({ focusedMemoId: memoId }),
    setCommandOpen: (open) => set({ commandOpen: open }),
    setHelpOpen: (open) => set({ helpOpen: open }),
    setObsidianModalOpen: (open) => set({ obsidianModalOpen: open }),
    setPendingObsidianConflict: (conflict) => set({ pendingObsidianConflict: conflict }),
    setSyncModalOpen: (open) => set({ syncModalOpen: open, authError: open ? get().authError : null }),
    setPendingPermanentDeleteId: (memoId) => set({ pendingPermanentDeleteId: memoId }),
    setPendingBulkDelete: (target) => set({ pendingBulkDelete: target }),
    clearToast: () => set({ toast: null }),

    saveFirebaseConfig: async (rawInput, googleWebClientId) => {
      const ports = requirePorts();
      try {
        const parsed = parseFirebaseConfigInput(rawInput);
        const trimmedClientId = googleWebClientId?.trim();
        const existingClientId = ports.auth.getConfig()?.googleWebClientId;
        if (trimmedClientId) {
          parsed.googleWebClientId = trimmedClientId;
        } else if (!parsed.googleWebClientId && existingClientId) {
          parsed.googleWebClientId = existingClientId;
        }
        const previousProjectId = ports.auth.getConfig()?.projectId;
        await ports.auth.saveConfig(parsed);
        // The same person's memos follow them to a new Firebase project.
        if (previousProjectId && previousProjectId !== parsed.projectId) await ports.accountData?.release();
        set({
          firebaseConfigured: true,
          firebaseProjectId: parsed.projectId,
          googleWebClientId: parsed.googleWebClientId ?? null,
          authError: null,
        });
        showToast('Firebase 설정을 저장했습니다 · Google 로그인을 진행해 주세요.');
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Firebase 설정을 확인해 주세요.';
        set({ authError: msg });
        return false;
      }
    },

    clearFirebaseConfig: async () => {
      const ports = requirePorts();
      if (autoSyncTimer) {
        clearTimeout(autoSyncTimer);
        autoSyncTimer = null;
      }
      ports.sync.stopRealtime();
      await ports.auth.clearConfig();
      await ports.accountData?.release();
      const cfg = ports.auth.getConfig();
      set({
        authUser: null,
        firebaseConfigured: ports.auth.isConfigured(),
        firebaseProjectId: cfg?.projectId ?? null,
        googleWebClientId: cfg?.googleWebClientId ?? null,
        syncStatus: 'local',
        syncError: null,
        authError: null,
      });
      showToast('Firebase 연결 설정을 초기화했습니다.');
    },

    signInWithGoogle: async () => {
      const ports = requirePorts();
      set({ authLoading: true, authError: null });
      try {
        const user = await ports.auth.signInWithGoogle();
        set({ authUser: user, authLoading: false, authError: null });
        showToast(`Google 로그인 완료 (${user.email ?? user.displayName ?? '연결됨'})`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Google 로그인에 실패했습니다.';
        set({ authLoading: false, authError: msg });
      }
    },

    signOut: async () => {
      const ports = requirePorts();
      if (autoSyncTimer) {
        clearTimeout(autoSyncTimer);
        autoSyncTimer = null;
      }
      ports.sync.stopRealtime();
      await ports.auth.signOut();
      set({
        authUser: null,
        syncStatus: 'local',
        syncError: null,
        authError: null,
      });
      showToast('Google 계정에서 로그아웃했습니다 · 로컬 메모는 그대로 유지됩니다.');
    },

    renameWorkspace: async (id, name) => {
      const current = get().workspaces.find(ws => ws.id === id);
      if (!current || !name.trim()) return;
      const updated = { ...current, name: name.trim().slice(0, 60), updatedAt: Date.now() };
      await requirePorts().workspaceRepo.commitChanges({ workspaces: [updated], operations: [{ entityType: 'workspace', entityId: id, op: 'upsert' }] });
      set(s => ({ workspaces: s.workspaces.map(ws => ws.id === id ? updated : ws), syncStatus: 'local' }));
      scheduleAutoSync('action');
    },

    deleteWorkspace: async (id) => {
      const targetWs = get().workspaces.find(ws => ws.id === id);
      if (!targetWs) return;
      const affectedIds = new Set<MemoId>(getOpenMemoIdsForWorkspace(targetWs));
      for (const memo of Object.values(get().memos)) {
        if (memo.originWorkspaceId === id) affectedIds.add(memo.id);
      }
      await Promise.all([...affectedIds].map(memoId => get().flushMemoSave(memoId)));
      const { workspaces, memos, deviceId, activeWorkspaceId } = get();
      if (workspaces.length <= 1) { showToast('마지막 공간은 삭제할 수 없습니다.'); return; }
      const remaining = workspaces.filter(ws => ws.id !== id);
      if (remaining.length === workspaces.length) return;
      const fallback = remaining[0]!;
      const open = getAllOpenMemoIds(remaining);
      const removed = workspaces.find(ws => ws.id === id)!;
      const removedIds = new Set(getOpenMemoIdsForWorkspace(removed));
      const changed: Memo[] = [];
      for (const memo of Object.values(memos)) {
        const orphaned = memo.status === 'active' && removedIds.has(memo.id) && !open.has(memo.id);
        if (memo.originWorkspaceId !== id && !orphaned) continue;
        const next = orphaned ? archiveMemoEntity(memo, deviceId) : updateMemoEntity(memo, {}, deviceId);
        changed.push({ ...next, originWorkspaceId: memo.originWorkspaceId === id ? fallback.id : memo.originWorkspaceId });
      }
      await requirePorts().workspaceRepo.commitChanges({
        workspaces: [], deleteIds: [id], memos: changed,
        operations: [{ entityType: 'workspace', entityId: id, op: 'delete' }, ...changed.map(m => ({ entityType: 'memo' as const, entityId: m.id, op: 'upsert' as const }))],
      });
      const nextId = activeWorkspaceId === id ? fallback.id : activeWorkspaceId;
      set(s => ({ workspaces: remaining, memos: { ...s.memos, ...Object.fromEntries(changed.map(m => [m.id, m])) }, activeWorkspaceId: nextId, focusedMemoId: null, syncStatus: 'local' }));
      if (nextId) get().setActiveWorkspace(nextId);
      scheduleAutoSync('action');
      showToast('공간을 삭제했습니다. 메모는 보관함에 남아 있습니다.');
    },

    transferMemo: async (memoId, targetId, shared = false, sourceId) => {
      await get().flushMemoSave(memoId);
      const { workspaces, memos, deviceId, activeWorkspaceId, settings } = get();
      const original = memos[memoId];
      const target = workspaces.find(ws => ws.id === targetId);
      const holders = workspaces.filter(ws => getOpenMemoIdsForWorkspace(ws).includes(memoId));
      const source = holders.some(ws => ws.id === sourceId) ? sourceId
        : holders.some(ws => ws.id === activeWorkspaceId) ? activeWorkspaceId
        : holders.length === 1 ? holders[0]!.id : undefined;
      if (!shared && !source && holders.length > 1) throw new Error('여러 공간에 표시 중입니다. 메모 메뉴에서 출발 공간을 선택해주세요.');
      if (!original || original.status === 'trashed' || !target || (!shared && source === targetId && getOpenMemoIdsForWorkspace(target).includes(memoId))) return;
      const memo = { ...updateMemoEntity(original, {}, deviceId), originWorkspaceId: shared ? original.originWorkspaceId : targetId };
      const nextMemos = { ...memos, [memoId]: memo };
      const changed = workspaces.flatMap(ws => {
        if (ws.id === targetId) return [{ ...ws, layout: appendMemoToTree(ws.layout, memoId), canvasItems: ws.viewMode === 'canvas' || ws.canvasItems ? ensureCanvasItemsForMemos(ws.canvasItems, [...getOpenMemoIdsForWorkspace(ws), memoId], nextMemos, 1200, settings.tileGap + 4) : undefined, updatedAt: Date.now() }];
        if (!shared && ws.id === source) return [{ ...ws, layout: clearMemoFromTree(ws.layout, memoId), canvasItems: ws.canvasItems ? removeCanvasItem(ws.canvasItems, memoId) : undefined, updatedAt: Date.now() }];
        return [];
      });
      await requirePorts().workspaceRepo.commitChanges({ workspaces: changed, memos: [memo], operations: [
        { entityType: 'memo', entityId: memoId, op: 'upsert' }, ...changed.map(ws => ({ entityType: 'workspace' as const, entityId: ws.id, op: 'upsert' as const })),
      ] });
      set(s => ({ memos: { ...s.memos, [memoId]: memo }, workspaces: s.workspaces.map(ws => changed.find(c => c.id === ws.id) ?? ws), focusedMemoId: null, syncStatus: 'local' }));
      if (!shared) get().setActiveWorkspace(targetId);
      scheduleAutoSync('action');
      scheduleObsidianAutoExport(memoId, 500);
      showToast(shared ? `${target.name}에도 같은 메모를 표시합니다.` : `${target.name} 공간으로 이동했습니다.`);
    },

    flushMemoSave: async (memoId) => {
      let pending: Promise<void> | undefined;
      do { pending = localMemoWrites.get(memoId); if (pending) await pending; } while (pending && localMemoWrites.get(memoId) !== pending && localMemoWrites.has(memoId));
      if (localMemoErrors.has(memoId)) throw localMemoErrors.get(memoId);
    },

    addWorkspace: async (name, icon = 'folder') => {
      const ports = requirePorts();
      const existing = get().workspaces;
      const activeWs = existing.find((w) => w.id === get().activeWorkspaceId);
      const count = existing.length + 1;
      const maxOrder = existing.reduce((max, w) => Math.max(max, w.order ?? 0), -1);
      const ws: Workspace = {
        id: createWorkspaceId(),
        name: name?.trim() || `공간 ${count}`,
        icon,
        order: maxOrder + 1,
        viewMode: activeWs?.viewMode ?? 'split',
        layout: {
          type: 'split',
          id: createSplitId(),
          dir: 'row',
          ratio: 0.5,
          a: { type: 'leaf', id: createLeafId(), memoId: null },
          b: { type: 'leaf', id: createLeafId(), memoId: null },
        },
        canvasItems: [],
        updatedAt: Date.now(),
      };
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem('memodesk_active_ws_id', ws.id);
      }
      set((s) => ({
        workspaces: [...s.workspaces, ws],
        activeWorkspaceId: ws.id,
        focusedMemoId: null,
        syncStatus: 'local',
      }));
      await ports.workspaceRepo.upsert(ws);
      await ports.outbox.enqueue({ entityType: 'workspace', entityId: ws.id, op: 'upsert' });
      scheduleAutoSync(250);
      showToast(`"${ws.name}" 작업공간을 만들었습니다.`);
    },

    createMemo: async (opts = {}) => {
      const ports = requirePorts();
      const { activeWorkspaceId, workspaces, settings, deviceId, memos } = get();
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];
      if (!activeWs) throw new Error('활성 작업공간이 없습니다.');

      const contentMd = opts.template === 'checklist' ? '- [ ] ' : '';
      const title = '';
      const memo = createNewMemo({
        title,
        contentMd,
        color: settings.defaultMemoColor,
        originWorkspaceId: activeWs.id,
        deviceId,
      });

      const nextMemos = { ...memos, [memo.id]: memo };
      const nextLayout = opts.targetLeafId
        ? assignMemoToLeaf(activeWs.layout, opts.targetLeafId, memo.id)
        : appendMemoToTree(activeWs.layout, memo.id);

      const shouldUpdateCanvas =
        activeWs.viewMode === 'canvas' || (activeWs.canvasItems && activeWs.canvasItems.length > 0);
      const nextCanvasItems = shouldUpdateCanvas
        ? ensureCanvasItemsForMemos(
            activeWs.canvasItems,
            [...getOpenMemoIdsForWorkspace(activeWs), memo.id],
            nextMemos,
            opts.boardWidth ?? (typeof window !== 'undefined' ? window.innerWidth - 40 : 1200),
            settings.tileGap + 4,
            opts.position ? { memoId: memo.id, x: opts.position.x, y: opts.position.y } : undefined,
          )
        : activeWs.canvasItems;

      const updatedWs: Workspace = {
        ...activeWs,
        layout: nextLayout,
        canvasItems: nextCanvasItems,
        updatedAt: Date.now(),
      };

      set((s) => ({
        memos: { ...s.memos, [memo.id]: memo },
        workspaces: s.workspaces.map((w) => (w.id === updatedWs.id ? updatedWs : w)),
        syncStatus: 'local',
      }));

      await Promise.all([
        ports.memoRepo.upsert(memo),
        ports.workspaceRepo.upsert(updatedWs),
        ports.outbox.enqueue({ entityType: 'memo', entityId: memo.id, op: 'upsert' }),
        ports.outbox.enqueue({ entityType: 'workspace', entityId: updatedWs.id, op: 'upsert' }),
      ]);
      scheduleAutoSync(300);
      showToast('새 메모가 즉시 저장되었습니다.');
      return memo.id;
    },

    updateMemo: async (memoId, patch) => {
      const ports = requirePorts();
      const existing = get().memos[memoId];
      if (!existing) return;
      const updated = updateMemoEntity(existing, patch, get().deviceId);
      set((s) => ({
        memos: { ...s.memos, [memoId]: updated },
        syncStatus: 'local',
      }));
      const previous = localMemoWrites.get(memoId) ?? Promise.resolve();
      let writeFailed = false;
      const writing = previous.then(async () => {
        await ports.workspaceRepo.commitChanges({
          workspaces: [],
          memos: [updated],
          operations: [{ entityType: 'memo', entityId: memoId, op: 'upsert' }],
        });
        localMemoErrors.delete(memoId);
      }).catch(error => {
        writeFailed = true;
        localMemoErrors.set(memoId, error);
        showToast('기기에 저장하지 못했습니다. 내용을 유지한 채 다시 시도해주세요.');
      });
      localMemoWrites.set(memoId, writing);
      await writing;
      if (localMemoWrites.get(memoId) === writing) localMemoWrites.delete(memoId);
      if (writeFailed) return;
      const isDiscreteAction =
        patch.color !== undefined ||
        patch.tags !== undefined ||
        patch.pinned !== undefined ||
        (patch.title === undefined &&
          patch.contentMd !== undefined &&
          isCheckboxToggleOnly(existing.contentMd, patch.contentMd));
      if (isDiscreteAction) {
        scheduleAutoSync('action');
        scheduleObsidianAutoExport(memoId, 500);
      } else {
        lastTypedAt = Date.now();
        scheduleAutoSync('typing');
        scheduleObsidianAutoExport(memoId, 2200);
      }
    },

    togglePinMemo: async (memoId) => {
      const existing = get().memos[memoId];
      if (!existing) return;
      const nextPinned = !existing.pinned;
      await get().updateMemo(memoId, { pinned: nextPinned });
      showToast(nextPinned ? '메모를 상단에 고정했습니다.' : '메모 고정을 해제했습니다.');
    },

    closeMemoFromBoard: async (leafId, collapseSlot = true) => {
      const ports = requirePorts();
      const { activeWorkspaceId, workspaces, memos } = get();
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      if (!activeWs) return;

      const closedMemoId = findLeafById(activeWs.layout, leafId)?.memoId ?? null;
      const closedMemo = closedMemoId ? memos[closedMemoId] : undefined;
      const shouldPurgeEmpty = Boolean(
        closedMemo &&
        closedMemo.status === 'active' &&
        isPristineEmptyMemo(closedMemo) &&
        !workspaces.some(ws => ws.id !== activeWs.id && getOpenMemoIdsForWorkspace(ws).includes(closedMemo.id)),
      );

      const nextLayout = closeLeaf(activeWs.layout, leafId, collapseSlot);
      const nextCanvasItems =
        closedMemoId && activeWs.canvasItems
          ? removeCanvasItem(activeWs.canvasItems, closedMemoId)
          : activeWs.canvasItems;
      const now = Date.now();
      const updatedWs: Workspace = {
        ...activeWs,
        layout: nextLayout,
        canvasItems: nextCanvasItems,
        updatedAt: now,
      };

      const changedWsIds: WorkspaceId[] = [updatedWs.id];
      const nextWorkspaces = workspaces.map((w) => {
        if (w.id === updatedWs.id) return updatedWs;
        if (!shouldPurgeEmpty || !closedMemoId) return w;
        const cleaned = clearMemoFromTree(w.layout, closedMemoId);
        const hadCanvas = Boolean(w.canvasItems?.some((c) => c.memoId === closedMemoId));
        if (cleaned === w.layout && !hadCanvas) return w;
        changedWsIds.push(w.id);
        return {
          ...w,
          layout: cleaned,
          canvasItems: hadCanvas ? removeCanvasItem(w.canvasItems, closedMemoId) : w.canvasItems,
          updatedAt: now,
        };
      });

      set((s) => {
        let nextMemos = s.memos;
        if (shouldPurgeEmpty && closedMemoId) {
          nextMemos = { ...s.memos };
          delete nextMemos[closedMemoId];
        }
        return {
          memos: nextMemos,
          workspaces: nextWorkspaces,
          focusedMemoId:
            shouldPurgeEmpty && closedMemoId && s.focusedMemoId === closedMemoId
              ? null
              : s.focusedMemoId,
          syncStatus: 'local',
        };
      });

      await Promise.all([
        changedWsIds.length > 1
          ? ports.workspaceRepo.bulkReplace(nextWorkspaces)
          : ports.workspaceRepo.upsert(updatedWs),
        ...changedWsIds.map((wsId) =>
          ports.outbox.enqueue({ entityType: 'workspace', entityId: wsId, op: 'upsert' }),
        ),
        shouldPurgeEmpty && closedMemoId ? ports.memoRepo.hardDelete(closedMemoId) : Promise.resolve(),
        shouldPurgeEmpty && closedMemoId
          ? ports.outbox.enqueue({ entityType: 'memo', entityId: closedMemoId, op: 'delete' })
          : Promise.resolve(),
      ]);
      scheduleAutoSync(300);
      if (!closedMemoId) {
        showToast('빈 메모 칸을 닫았습니다.');
      } else if (shouldPurgeEmpty) {
        showToast('빈 메모를 자동 정리했습니다.');
      } else if (closedMemo?.status === 'archived') {
        showToast('화면에서 닫았습니다 · 보관됨 탭에 유지됩니다.');
      } else {
        showToast('화면에서 닫았습니다 · 메모는 보관함에 유지됩니다.');
      }
    },

    closeMemoFromActiveWorkspace: async (memoId) => {
      const ports = requirePorts();
      const { activeWorkspaceId, workspaces, memos } = get();
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      if (!activeWs) return;

      const closingMemo = memos[memoId];
      const shouldPurgeEmpty = Boolean(
        closingMemo &&
        closingMemo.status === 'active' &&
        isPristineEmptyMemo(closingMemo) &&
        !workspaces.some(ws => ws.id !== activeWs.id && getOpenMemoIdsForWorkspace(ws).includes(memoId)),
      );
      const now = Date.now();

      const nextLayout = clearMemoFromTree(activeWs.layout, memoId);
      const nextCanvasItems = activeWs.canvasItems
        ? removeCanvasItem(activeWs.canvasItems, memoId)
        : activeWs.canvasItems;
      const updatedWs: Workspace = {
        ...activeWs,
        layout: nextLayout,
        canvasItems: nextCanvasItems,
        updatedAt: now,
      };

      const changedWsIds: WorkspaceId[] = [updatedWs.id];
      const nextWorkspaces = workspaces.map((w) => {
        if (w.id === updatedWs.id) return updatedWs;
        if (!shouldPurgeEmpty) return w;
        const cleaned = clearMemoFromTree(w.layout, memoId);
        const hadCanvas = Boolean(w.canvasItems?.some((c) => c.memoId === memoId));
        if (cleaned === w.layout && !hadCanvas) return w;
        changedWsIds.push(w.id);
        return {
          ...w,
          layout: cleaned,
          canvasItems: hadCanvas ? removeCanvasItem(w.canvasItems, memoId) : w.canvasItems,
          updatedAt: now,
        };
      });

      set((s) => {
        let nextMemos = s.memos;
        if (shouldPurgeEmpty) {
          nextMemos = { ...s.memos };
          delete nextMemos[memoId];
        }
        return {
          memos: nextMemos,
          workspaces: nextWorkspaces,
          focusedMemoId: s.focusedMemoId === memoId ? null : s.focusedMemoId,
          syncStatus: 'local',
        };
      });

      await Promise.all([
        changedWsIds.length > 1
          ? ports.workspaceRepo.bulkReplace(nextWorkspaces)
          : ports.workspaceRepo.upsert(updatedWs),
        ...changedWsIds.map((wsId) =>
          ports.outbox.enqueue({ entityType: 'workspace', entityId: wsId, op: 'upsert' }),
        ),
        shouldPurgeEmpty ? ports.memoRepo.hardDelete(memoId) : Promise.resolve(),
        shouldPurgeEmpty
          ? ports.outbox.enqueue({ entityType: 'memo', entityId: memoId, op: 'delete' })
          : Promise.resolve(),
      ]);
      scheduleAutoSync(300);
      showToast(
        shouldPurgeEmpty
          ? '빈 메모를 자동 정리했습니다.'
          : closingMemo?.status === 'archived'
            ? '화면에서 닫았습니다 · 보관됨 탭에 유지됩니다.'
            : '화면에서 닫았습니다 · 메모는 보관함에 유지됩니다.',
      );
    },

    openMemoInBoard: async (memoId, targetLeafId, position, boardWidth) => {
      const ports = requirePorts();
      const memo = get().memos[memoId];
      if (!memo || !isMemoOpenable(memo)) return;

      const { activeWorkspaceId, workspaces, memos, settings } = get();
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];
      if (!activeWs) return;

      const nextLayout = targetLeafId
        ? assignMemoToLeaf(activeWs.layout, targetLeafId, memo.id)
        : appendMemoToTree(activeWs.layout, memo.id);

      let nextCanvasItems = activeWs.canvasItems;
      if (activeWs.viewMode === 'canvas' || (activeWs.canvasItems && activeWs.canvasItems.length > 0)) {
        nextCanvasItems = ensureCanvasItemsForMemos(
          activeWs.canvasItems,
          [...getOpenMemoIdsForWorkspace(activeWs), memo.id],
          memos,
          boardWidth ?? (typeof window !== 'undefined' ? window.innerWidth - 40 : 1200),
          settings.tileGap + 4,
          position ? { memoId: memo.id, x: position.x, y: position.y } : undefined,
        );
        if (position) {
          nextCanvasItems = resolveCanvasOverlaps(
            updateCanvasItemGeometry(nextCanvasItems, memo.id, {
              x: position.x,
              y: position.y,
            }),
            undefined,
            settings.tileGap + 4,
            memo.id,
          );
        }
        nextCanvasItems = bringCanvasItemToFront(nextCanvasItems, memo.id);
      }

      const updatedWs: Workspace = {
        ...activeWs,
        layout: nextLayout,
        canvasItems: nextCanvasItems,
        updatedAt: Date.now(),
      };

      set((s) => ({
        workspaces: s.workspaces.map((w) => (w.id === updatedWs.id ? updatedWs : w)),
        commandOpen: false,
        syncStatus: 'local',
      }));

      await Promise.all([
        ports.workspaceRepo.upsert(updatedWs),
        ports.outbox.enqueue({ entityType: 'workspace', entityId: updatedWs.id, op: 'upsert' }),
      ]);
      scheduleAutoSync(300);
    },

    archiveMemo: async (memoId) => {
      const ports = requirePorts();
      try {
        await get().flushMemoSave(memoId);
      } catch {
        showToast('기기에 저장하지 못했습니다. 내용을 유지한 채 다시 시도해주세요.');
        return;
      }
      const existing = get().memos[memoId];
      if (!existing || existing.status !== 'active') return;

      const now = Date.now();
      const changedWsIds: WorkspaceId[] = [];
      const nextWorkspaces = get().workspaces.map((ws) => {
        const cleanedLayout = clearMemoFromTree(ws.layout, memoId);
        const hadCanvas = Boolean(ws.canvasItems?.some((c) => c.memoId === memoId));
        if (cleanedLayout === ws.layout && !hadCanvas) return ws;
        changedWsIds.push(ws.id);
        return {
          ...ws,
          layout: cleanedLayout,
          canvasItems: hadCanvas ? removeCanvasItem(ws.canvasItems, memoId) : ws.canvasItems,
          updatedAt: now,
        };
      });

      if (isPristineEmptyMemo(existing)) {
        set((s) => {
          const nextMemos = { ...s.memos };
          delete nextMemos[memoId];
          return {
            memos: nextMemos,
            workspaces: nextWorkspaces,
            focusedMemoId: s.focusedMemoId === memoId ? null : s.focusedMemoId,
            syncStatus: 'local',
          };
        });
        await Promise.all([
          ports.memoRepo.hardDelete(memoId),
          ports.workspaceRepo.bulkReplace(nextWorkspaces),
          ports.outbox.enqueue({ entityType: 'memo', entityId: memoId, op: 'delete' }),
          ...changedWsIds.map((wsId) =>
            ports.outbox.enqueue({ entityType: 'workspace', entityId: wsId, op: 'upsert' }),
          ),
        ]);
        scheduleAutoSync(300);
        showToast('빈 메모를 자동 정리했습니다.');
        return;
      }

      const snapshot: TrashUndoSnapshot = {
        memoId,
        previousMemo: existing,
        previousLayouts: get().workspaces.map((ws) => ({
          workspaceId: ws.id,
          layout: structuredClone(ws.layout),
          canvasItems: ws.canvasItems ? structuredClone(ws.canvasItems) : undefined,
        })),
      };
      const archived = archiveMemoEntity(existing, get().deviceId, now);

      set((s) => ({
        memos: { ...s.memos, [memoId]: archived },
        workspaces: nextWorkspaces,
        focusedMemoId: s.focusedMemoId === memoId ? null : s.focusedMemoId,
        lastArchiveUndo: snapshot,
        syncStatus: 'local',
      }));

      await Promise.all([
        ports.memoRepo.upsert(archived),
        ports.workspaceRepo.bulkReplace(nextWorkspaces),
        ports.outbox.enqueue({ entityType: 'memo', entityId: memoId, op: 'upsert' }),
        ...changedWsIds.map((wsId) =>
          ports.outbox.enqueue({ entityType: 'workspace', entityId: wsId, op: 'upsert' }),
        ),
      ]);
      scheduleAutoSync(300);
      showToast('보관처리 되었습니다 · 보관됨 탭에서 언제든 다시 열 수 있습니다.', 'archive');
    },

    unarchiveMemo: async (memoId) => {
      const ports = requirePorts();
      try {
        await get().flushMemoSave(memoId);
      } catch {
        showToast('기기에 저장하지 못했습니다. 내용을 유지한 채 다시 시도해주세요.');
        return;
      }
      const existing = get().memos[memoId];
      if (!existing || existing.status !== 'archived') return;

      const unarchived = unarchiveMemoEntity(existing, get().deviceId);
      set((s) => ({
        memos: { ...s.memos, [memoId]: unarchived },
        lastArchiveUndo: s.lastArchiveUndo?.memoId === memoId ? null : s.lastArchiveUndo,
        syncStatus: 'local',
      }));

      await Promise.all([
        ports.memoRepo.upsert(unarchived),
        ports.outbox.enqueue({ entityType: 'memo', entityId: memoId, op: 'upsert' }),
      ]);
      scheduleAutoSync('action');
      scheduleObsidianAutoExport(memoId, 500);
      showToast('보관 해제했습니다 · 전체 탭으로 이동했습니다.');
    },

    undoLastArchive: async () => {
      const ports = requirePorts();
      const snap = get().lastArchiveUndo;
      if (!snap) return;

      const currentMemo = get().memos[snap.memoId];
      if (!currentMemo || currentMemo.status !== 'archived') {
        set({ lastArchiveUndo: null });
        return;
      }

      const now = Date.now();
      const restoredMemo: Memo = {
        ...currentMemo,
        status: snap.previousMemo.status,
        revision: ((currentMemo.revision as number) + 1) as Memo['revision'],
        updatedAt: now,
        updatedByDevice: get().deviceId,
      };

      const nextWorkspaces = get().workspaces.map((ws) => {
        const saved = snap.previousLayouts.find((p) => p.workspaceId === ws.id);
        return saved
          ? { ...ws, layout: saved.layout, canvasItems: saved.canvasItems, updatedAt: now }
          : ws;
      });

      set((s) => ({
        memos: { ...s.memos, [snap.memoId]: restoredMemo },
        workspaces: nextWorkspaces,
        lastArchiveUndo: null,
        syncStatus: 'local',
      }));

      await Promise.all([
        ports.memoRepo.upsert(restoredMemo),
        ports.workspaceRepo.bulkReplace(nextWorkspaces),
        ports.outbox.enqueue({ entityType: 'memo', entityId: snap.memoId, op: 'upsert' }),
        ...nextWorkspaces.map((ws) =>
          ports.outbox.enqueue({ entityType: 'workspace', entityId: ws.id, op: 'upsert' }),
        ),
      ]);
      scheduleAutoSync(300);
      showToast('보관처리를 실행 취소했습니다.');
    },

    trashMemo: async (memoId) => {
      const ports = requirePorts();
      const existing = get().memos[memoId];
      if (!existing) return;

      const now = Date.now();
      const changedWsIds: WorkspaceId[] = [];
      const nextWorkspaces = get().workspaces.map((ws) => {
        const cleanedLayout = clearMemoFromTree(ws.layout, memoId);
        const hadCanvas = Boolean(ws.canvasItems?.some((c) => c.memoId === memoId));
        if (cleanedLayout === ws.layout && !hadCanvas) return ws;
        changedWsIds.push(ws.id);
        return {
          ...ws,
          layout: cleanedLayout,
          canvasItems: hadCanvas ? removeCanvasItem(ws.canvasItems, memoId) : ws.canvasItems,
          updatedAt: now,
        };
      });

      // Strict 2-tier empty-memo guard: pristine empty memos (never edited, zero title/content/tags)
      // are permanently deleted right away instead of cluttering Trash.
      if (isPristineEmptyMemo(existing)) {
        set((s) => {
          const nextMemos = { ...s.memos };
          delete nextMemos[memoId];
          return {
            memos: nextMemos,
            workspaces: nextWorkspaces,
            focusedMemoId: s.focusedMemoId === memoId ? null : s.focusedMemoId,
            syncStatus: 'local',
          };
        });

        await Promise.all([
          ports.memoRepo.hardDelete(memoId),
          ports.workspaceRepo.bulkReplace(nextWorkspaces),
          ports.outbox.enqueue({ entityType: 'memo', entityId: memoId, op: 'delete' }),
          ...changedWsIds.map((wsId) =>
            ports.outbox.enqueue({ entityType: 'workspace', entityId: wsId, op: 'upsert' }),
          ),
        ]);
        scheduleAutoSync(300);
        showToast('빈 메모를 바로 삭제했습니다.');
        return;
      }

      const snapshot: TrashUndoSnapshot = {
        memoId,
        previousMemo: existing,
        previousLayouts: get().workspaces.map((ws) => ({
          workspaceId: ws.id,
          layout: structuredClone(ws.layout),
          canvasItems: ws.canvasItems ? structuredClone(ws.canvasItems) : undefined,
        })),
      };

      const trashed = trashMemoEntity(existing, get().deviceId);

      set((s) => ({
        memos: { ...s.memos, [memoId]: trashed },
        workspaces: nextWorkspaces,
        focusedMemoId: s.focusedMemoId === memoId ? null : s.focusedMemoId,
        lastTrashUndo: snapshot,
        syncStatus: 'local',
      }));

      await Promise.all([
        ports.memoRepo.upsert(trashed),
        ports.workspaceRepo.bulkReplace(nextWorkspaces),
        ports.outbox.enqueue({ entityType: 'memo', entityId: memoId, op: 'upsert' }),
        ...changedWsIds.map((wsId) =>
          ports.outbox.enqueue({ entityType: 'workspace', entityId: wsId, op: 'upsert' }),
        ),
      ]);
      scheduleAutoSync(400);
      showToast('휴지통으로 이동했습니다.', true);
    },

    undoLastTrash: async () => {
      const ports = requirePorts();
      const snap = get().lastTrashUndo;
      if (!snap) return;

      const currentMemo = get().memos[snap.memoId];
      const restoredMemo: Memo = currentMemo
        ? {
            ...snap.previousMemo,
            revision: ((currentMemo.revision as number) + 1) as Memo['revision'],
            updatedAt: Date.now(),
            updatedByDevice: get().deviceId,
          }
        : snap.previousMemo;

      const now = Date.now();
      const nextWorkspaces = get().workspaces.map((ws) => {
        const saved = snap.previousLayouts.find((p) => p.workspaceId === ws.id);
        return saved
          ? { ...ws, layout: saved.layout, canvasItems: saved.canvasItems, updatedAt: now }
          : ws;
      });

      set((s) => ({
        memos: { ...s.memos, [snap.memoId]: restoredMemo },
        workspaces: nextWorkspaces,
        lastTrashUndo: null,
        syncStatus: 'local',
      }));

      await Promise.all([
        ports.memoRepo.upsert(restoredMemo),
        ports.workspaceRepo.bulkReplace(nextWorkspaces),
        ports.outbox.enqueue({ entityType: 'memo', entityId: snap.memoId, op: 'upsert' }),
        ...nextWorkspaces.map((ws) =>
          ports.outbox.enqueue({ entityType: 'workspace', entityId: ws.id, op: 'upsert' }),
        ),
      ]);
      scheduleAutoSync(300);
      showToast('삭제를 실행 취소했습니다.');
    },

    restoreMemo: async (memoId) => {
      const ports = requirePorts();
      const existing = get().memos[memoId];
      if (!existing || existing.status !== 'trashed') return;

      const restored = restoreMemoEntity(existing, get().deviceId);
      const { workspaces, activeWorkspaceId, memos, settings } = get();
      const nextMemos = { ...memos, [memoId]: restored };
      const targetWs =
        workspaces.find((w) => w.id === restored.originWorkspaceId) ??
        workspaces.find((w) => w.id === activeWorkspaceId) ??
        workspaces[0];

      let nextWorkspaces = workspaces;
      if (targetWs) {
        const nextCanvas =
          targetWs.viewMode === 'canvas' || (targetWs.canvasItems && targetWs.canvasItems.length > 0)
            ? ensureCanvasItemsForMemos(
                targetWs.canvasItems,
                [...getOpenMemoIdsForWorkspace(targetWs), restored.id],
                nextMemos,
                typeof window !== 'undefined' ? window.innerWidth - 40 : 1200,
                settings.tileGap + 4,
              )
            : targetWs.canvasItems;
        const updatedWs: Workspace = {
          ...targetWs,
          layout: appendMemoToTree(targetWs.layout, restored.id),
          canvasItems: nextCanvas,
          updatedAt: Date.now(),
        };
        nextWorkspaces = workspaces.map((w) => (w.id === updatedWs.id ? updatedWs : w));
      }

      set((s) => ({
        memos: { ...s.memos, [memoId]: restored },
        workspaces: nextWorkspaces,
        activeWorkspaceId: targetWs ? targetWs.id : s.activeWorkspaceId,
        syncStatus: 'local',
      }));

      await Promise.all([
        ports.memoRepo.upsert(restored),
        ports.workspaceRepo.bulkReplace(nextWorkspaces),
        ports.outbox.enqueue({ entityType: 'memo', entityId: memoId, op: 'upsert' }),
        targetWs
          ? ports.outbox.enqueue({ entityType: 'workspace', entityId: targetWs.id, op: 'upsert' })
          : Promise.resolve(),
      ]);
      scheduleAutoSync(300);
      showToast(`"${restored.title || '제목 없음'}" 복원 완료`);
    },

    permanentDeleteMemo: async (memoId) => {
      const ports = requirePorts();
      const existing = get().memos[memoId];
      if (!existing || existing.status !== 'trashed') return;

      localMemoErrors.delete(memoId);
      const nextMemos = { ...get().memos };
      delete nextMemos[memoId];

      set({
        memos: nextMemos,
        pendingPermanentDeleteId: null,
        syncStatus: 'local',
      });

      await Promise.all([
        ports.memoRepo.hardDelete(memoId),
        ports.outbox.enqueue({ entityType: 'memo', entityId: memoId, op: 'delete' }),
      ]);
      scheduleAutoSync(250);
      showToast('메모를 영구 삭제했습니다.');
    },

    purgeEmptyTrashedMemos: async () => {
      const blankIds = Object.values(get().memos)
        .filter((m) => isTrashBlankMemo(m))
        .map((m) => m.id);
      if (blankIds.length === 0) {
        showToast('휴지통에 정리할 빈 메모가 없습니다.');
        return 0;
      }
      await get().bulkPermanentDeleteMemos(blankIds);
      showToast(`휴지통의 빈 메모 ${blankIds.length}개를 비웠습니다.`);
      return blankIds.length;
    },

    bulkRestoreMemos: async (memoIds) => {
      const ports = requirePorts();
      const { memos, workspaces, activeWorkspaceId, settings, deviceId } = get();
      const targets = memoIds
        .map((id) => memos[id])
        .filter((m): m is Memo => Boolean(m && m.status === 'trashed'));
      if (targets.length === 0) return;

      const now = Date.now();
      const nextMemos: Record<string, Memo> = { ...memos };
      const restoredList: Memo[] = [];
      let nextWorkspaces = [...workspaces];
      const changedWsIds = new Set<WorkspaceId>();

      for (const existing of targets) {
        const restored = restoreMemoEntity(existing, deviceId, now);
        nextMemos[restored.id] = restored;
        restoredList.push(restored);

        const targetWs =
          nextWorkspaces.find((w) => w.id === restored.originWorkspaceId) ??
          nextWorkspaces.find((w) => w.id === activeWorkspaceId) ??
          nextWorkspaces[0];
        if (targetWs) {
          const nextCanvas =
            targetWs.viewMode === 'canvas' || (targetWs.canvasItems && targetWs.canvasItems.length > 0)
              ? ensureCanvasItemsForMemos(
                  targetWs.canvasItems,
                  [...getOpenMemoIdsForWorkspace(targetWs), restored.id],
                  nextMemos,
                  typeof window !== 'undefined' ? window.innerWidth - 40 : 1200,
                  settings.tileGap + 4,
                )
              : targetWs.canvasItems;
          const updatedWs: Workspace = {
            ...targetWs,
            layout: appendMemoToTree(targetWs.layout, restored.id),
            canvasItems: nextCanvas,
            updatedAt: now,
          };
          nextWorkspaces = nextWorkspaces.map((w) => (w.id === updatedWs.id ? updatedWs : w));
          changedWsIds.add(updatedWs.id);
        }
      }

      set({
        memos: nextMemos,
        workspaces: nextWorkspaces,
        syncStatus: 'local',
      });

      await Promise.all([
        ...restoredList.map((m) => ports.memoRepo.upsert(m)),
        ports.workspaceRepo.bulkReplace(nextWorkspaces),
        ...restoredList.map((m) =>
          ports.outbox.enqueue({ entityType: 'memo', entityId: m.id, op: 'upsert' }),
        ),
        ...Array.from(changedWsIds).map((wsId) =>
          ports.outbox.enqueue({ entityType: 'workspace', entityId: wsId, op: 'upsert' }),
        ),
      ]);
      scheduleAutoSync(300);
      showToast(`선택한 메모 ${restoredList.length}개를 복원했습니다.`);
    },

    bulkPermanentDeleteMemos: async (memoIds) => {
      const ports = requirePorts();
      const currentMemos = get().memos;
      const targets = memoIds.filter((id) => currentMemos[id]?.status === 'trashed');
      if (targets.length === 0) {
        set({ pendingBulkDelete: null });
        return;
      }

      const nextMemos = { ...currentMemos };
      for (const id of targets) {
        localMemoErrors.delete(id);
        delete nextMemos[id];
      }

      set((s) => ({
        memos: nextMemos,
        pendingBulkDelete: null,
        pendingPermanentDeleteId:
          s.pendingPermanentDeleteId && targets.includes(s.pendingPermanentDeleteId)
            ? null
            : s.pendingPermanentDeleteId,
        syncStatus: 'local',
      }));

      await Promise.all([
        ...targets.map((id) => ports.memoRepo.hardDelete(id)),
        ...targets.map((id) =>
          ports.outbox.enqueue({ entityType: 'memo', entityId: id, op: 'delete' }),
        ),
      ]);
      scheduleAutoSync(250);
      showToast(`메모 ${targets.length}개를 영구 삭제했습니다.`);
    },

    emptyAllTrash: async () => {
      const trashedIds = Object.values(get().memos)
        .filter((m) => m.status === 'trashed')
        .map((m) => m.id);
      if (trashedIds.length === 0) {
        set({ pendingBulkDelete: null });
        return;
      }
      await get().bulkPermanentDeleteMemos(trashedIds);
      showToast(`휴지통을 모두 비웠습니다 (${trashedIds.length}개 영구 삭제).`);
    },

    setWorkspaceViewMode: async (mode, boardWidth) => {
      const ports = requirePorts();
      const requestedWorkspaceId = get().activeWorkspaceId;
      const outgoing = get().workspaces.find(ws => ws.id === requestedWorkspaceId);
      if (!outgoing) return;
      try {
        // The new board must never become visible before its memo writes finish.
        await Promise.all(getOpenMemoIdsForWorkspace(outgoing).map(id => get().flushMemoSave(id)));
      } catch (error) {
        showToast(`저장 실패로 보드를 전환하지 못했습니다. ${String(error)}`);
        return;
      }
      const { activeWorkspaceId, workspaces, memos, settings } = get();
      if (activeWorkspaceId !== requestedWorkspaceId) return;
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      if (!activeWs) return;

      const width = boardWidth ?? (typeof window !== 'undefined' ? window.innerWidth - 40 : 1200);
      const nextCanvasItems =
        mode === 'canvas'
          ? ensureCanvasItemsForMemos(
              activeWs.canvasItems,
              getOpenMemoIdsForWorkspace(activeWs),
              memos,
              width,
              settings.tileGap + 4,
            )
          : activeWs.canvasItems;

      const updatedWs: Workspace = {
        ...activeWs,
        viewMode: mode,
        canvasItems: nextCanvasItems,
        updatedAt: Date.now(),
      };

      try {
        await ports.workspaceRepo.commitChanges({ workspaces: [updatedWs],
          operations: [{ entityType: 'workspace', entityId: updatedWs.id, op: 'upsert' }] });
      } catch (error) {
        showToast(`저장 실패로 보드를 전환하지 못했습니다. ${String(error)}`);
        return;
      }
      set((s) => ({
        workspaces: s.workspaces.map((w) => (w.id === updatedWs.id ? updatedWs : w)),
        syncStatus: 'local',
      }));
      scheduleAutoSync(300);
      showToast(
        mode === 'canvas'
          ? '자유 크기 보드 모드 · 메모마다 가로·세로 크기를 자유롭게 조절하세요.'
          : '분할 타일링 모드로 전환했습니다.',
      );
    },

    moveCanvasMemo: (memoId, x, y, baseItems, pushActivated = false, canStartPush = true) => {
      const { activeWorkspaceId, workspaces, settings } = get();
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      const source = baseItems ?? activeWs?.canvasItems;
      if (!activeWs || !source) return pushActivated;
      const result = moveCanvasWithResistance(source, memoId, x, y, settings.tileGap + 4, pushActivated, canStartPush);
      const updatedWs: Workspace = { ...activeWs, canvasItems: result.items, updatedAt: Date.now() };
      set((s) => ({
        workspaces: s.workspaces.map((w) => (w.id === updatedWs.id ? updatedWs : w)),
      }));
      return result.pushActivated;
    },

    resizeCanvasMemo: (memoId, width, height, baseItems) => {
      const { activeWorkspaceId, workspaces, settings } = get();
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      const source = baseItems ?? activeWs?.canvasItems;
      if (!activeWs || !source) return;
      const resized = updateCanvasItemGeometry(source, memoId, { width, height });
      const nextItems = resolveCanvasOverlaps(resized, undefined, settings.tileGap + 4, memoId);
      const updatedWs: Workspace = { ...activeWs, canvasItems: nextItems, updatedAt: Date.now() };
      set((s) => ({
        workspaces: s.workspaces.map((w) => (w.id === updatedWs.id ? updatedWs : w)),
      }));
    },

    restoreCanvasItems: (items) => {
      const { activeWorkspaceId, workspaces } = get();
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      if (!activeWs) return;
      const updatedWs: Workspace = { ...activeWs, canvasItems: items.map((i) => ({ ...i })), updatedAt: Date.now() };
      set((s) => ({
        workspaces: s.workspaces.map((w) => (w.id === updatedWs.id ? updatedWs : w)),
      }));
    },

    bringCanvasMemoToFront: (memoId) => {
      const { activeWorkspaceId, workspaces } = get();
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      if (!activeWs || !activeWs.canvasItems) return;
      const nextItems = bringCanvasItemToFront(activeWs.canvasItems, memoId);
      if (nextItems === activeWs.canvasItems) return;
      const updatedWs: Workspace = { ...activeWs, canvasItems: nextItems };
      set((s) => ({
        workspaces: s.workspaces.map((w) => (w.id === updatedWs.id ? updatedWs : w)),
      }));
    },

    fitCanvasMemoHeight: async (memoId) => {
      const ports = requirePorts();
      const { activeWorkspaceId, workspaces, memos, settings } = get();
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      const memo = memos[memoId];
      if (!activeWs || !activeWs.canvasItems || !memo) return;
      const current = activeWs.canvasItems.find((i) => i.memoId === memoId);
      if (!current) return;

      const naturalHeight = estimateNaturalMemoHeight(memo, current.width);
      const fitted = updateCanvasItemGeometry(activeWs.canvasItems, memoId, {
        height: naturalHeight,
      });
      const nextItems = resolveCanvasOverlaps(fitted, undefined, settings.tileGap + 4, memoId);
      const updatedWs: Workspace = { ...activeWs, canvasItems: nextItems, updatedAt: Date.now() };
      set((s) => ({
        workspaces: s.workspaces.map((w) => (w.id === updatedWs.id ? updatedWs : w)),
        syncStatus: 'local',
      }));
      await ports.workspaceRepo.upsert(updatedWs);
      await ports.outbox.enqueue({ entityType: 'workspace', entityId: updatedWs.id, op: 'upsert' });
      scheduleAutoSync(300);
    },

    autoArrangeCanvas: async (boardWidth, fitContentHeight = false) => {
      const ports = requirePorts();
      const { activeWorkspaceId, workspaces, memos, settings } = get();
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      if (!activeWs) return;

      const activeMemos = getOpenMemoIdsForWorkspace(activeWs)
        .map((id) => memos[id])
        .filter((m): m is Memo => Boolean(m && isMemoOpenable(m)));

      const gap = settings.tileGap + 4;
      const current = ensureCanvasItemsForMemos(activeWs.canvasItems, activeMemos.map(m => m.id), memos, boardWidth, gap);
      const packed = fitContentHeight
        ? resolveCanvasOverlaps(
            current.map(item => ({ ...item, height: estimateNaturalMemoHeight(memos[item.memoId]!, item.width) })),
            undefined,
            gap,
          )
        : packCanvasPreservingSizes(current, boardWidth, gap);
      const updatedWs: Workspace = {
        ...activeWs,
        viewMode: 'canvas',
        canvasItems: packed,
        previousCanvasItems: current.map(item => ({ ...item })),
        updatedAt: Date.now(),
      };
      try {
        await ports.workspaceRepo.commitChanges({ workspaces: [updatedWs], operations: [{ entityType: 'workspace', entityId: updatedWs.id, op: 'upsert' }] });
      } catch {
        showToast('정리를 저장하지 못했습니다. 기존 배치를 유지합니다.');
        return;
      }
      set((s) => ({
        workspaces: s.workspaces.map((w) => (w.id === updatedWs.id ? updatedWs : w)),
        syncStatus: 'local',
      }));
      scheduleAutoSync(300);
      showToast(
        fitContentHeight
          ? '내용 길이에 맞춰 세로 높이를 조절하고 겹침 없이 정리했습니다.'
          : '메모 크기를 유지하고 자동 정리했습니다.',
      );
    },

    repackCanvas: async (boardWidth) => {
      const ws = getActiveWorkspace(get());
      if (!ws) return;
      const { memos: memoMap, settings } = get();
      const activeMemos = getOpenMemoIdsForWorkspace(ws)
        .map(id => memoMap[id])
        .filter((m): m is Memo => Boolean(m && isMemoOpenable(m)));
      const current = ensureCanvasItemsForMemos(
        ws.canvasItems,
        activeMemos.map(m => m.id),
        memoMap,
        boardWidth,
        settings.tileGap + 4,
      );
      const updated: Workspace = {
        ...ws,
        viewMode: 'canvas',
        previousCanvasItems: current.map(i => ({ ...i })),
        canvasItems: packMasonryCanvasItems(activeMemos, boardWidth, settings.tileGap + 4, current, false),
        updatedAt: Date.now(),
      };
      try {
        await requirePorts().workspaceRepo.commitChanges({ workspaces: [updated], operations: [{ entityType: 'workspace', entityId: ws.id, op: 'upsert' }] });
      } catch {
        showToast('재배치를 저장하지 못했습니다. 기존 배치를 유지합니다.');
        return;
      }
      set(s => ({ workspaces: s.workspaces.map(w => w.id === ws.id ? updated : w), syncStatus: 'local' }));
      scheduleAutoSync('action');
      showToast('전체를 재배치했습니다. 직전 정리로 되돌릴 수 있습니다.');
    },

    undoCanvasArrange: async () => {
      const ws = getActiveWorkspace(get());
      if (!ws?.previousCanvasItems) return;
      const open = new Set(getOpenMemoIdsForWorkspace(ws));
      const restored = ws.previousCanvasItems.filter(i => open.has(i.memoId) && isMemoOpenable(get().memos[i.memoId]));
      const next = ensureCanvasItemsForMemos(restored, [...open], get().memos);
      const updated = { ...ws, canvasItems: next, previousCanvasItems: undefined, updatedAt: Date.now() };
      try {
        await requirePorts().workspaceRepo.commitChanges({ workspaces: [updated], operations: [{ entityType: 'workspace', entityId: ws.id, op: 'upsert' }] });
      } catch {
        showToast('복원한 배치를 저장하지 못했습니다. 다시 시도해주세요.');
        return;
      }
      set(s => ({ workspaces: s.workspaces.map(w => w.id === ws.id ? updated : w), syncStatus: 'local' }));
      scheduleAutoSync('action');
      showToast('직전 정리 전 배치로 복원했습니다.');
    },

    splitPane: async (leafId, dir) => {
      const ports = requirePorts();
      const { activeWorkspaceId, workspaces, settings, deviceId } = get();
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      if (!activeWs) return null;

      const memo = createNewMemo({
        color: settings.defaultMemoColor,
        originWorkspaceId: activeWs.id,
        deviceId,
      });

      const nextLayout = splitLeafWithMemo(activeWs.layout, leafId, dir, memo.id);
      const updatedWs: Workspace = { ...activeWs, layout: nextLayout, updatedAt: Date.now() };

      set((s) => ({
        memos: { ...s.memos, [memo.id]: memo },
        workspaces: s.workspaces.map((w) => (w.id === updatedWs.id ? updatedWs : w)),
        syncStatus: 'local',
      }));

      await Promise.all([
        ports.memoRepo.upsert(memo),
        ports.workspaceRepo.upsert(updatedWs),
        ports.outbox.enqueue({ entityType: 'memo', entityId: memo.id, op: 'upsert' }),
        ports.outbox.enqueue({ entityType: 'workspace', entityId: updatedWs.id, op: 'upsert' }),
      ]);
      scheduleAutoSync(300);
      return memo.id;
    },

    pruneEmptySlotsInActiveWorkspace: async () => {
      const ports = requirePorts();
      const { activeWorkspaceId, workspaces, memos } = get();
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      if (!activeWs) return;

      const isActiveMemo = (id: MemoId) => isMemoOpenable(memos[id]);
      const totalLeaves = countLeaves(activeWs.layout);
      const emptyCount = countEmptyLeaves(activeWs.layout, isActiveMemo);
      const collapsibleCount = emptyCount === totalLeaves ? Math.max(0, totalLeaves - 1) : emptyCount;

      if (collapsibleCount <= 0) {
        showToast('정리할 빈 메모 칸이 없습니다.');
        return;
      }

      const nextLayout = pruneEmptyLeaves(activeWs.layout, isActiveMemo);
      const updatedWs: Workspace = { ...activeWs, layout: nextLayout, updatedAt: Date.now() };
      set((s) => ({
        workspaces: s.workspaces.map((w) => (w.id === updatedWs.id ? updatedWs : w)),
        syncStatus: 'local',
      }));
      await Promise.all([
        ports.workspaceRepo.upsert(updatedWs),
        ports.outbox.enqueue({ entityType: 'workspace', entityId: updatedWs.id, op: 'upsert' }),
      ]);
      scheduleAutoSync(300);
      showToast(`비어 있는 메모 칸 ${collapsibleCount}개를 정리했습니다.`);
    },

    resizeSplit: (splitId, ratio) => {
      const { activeWorkspaceId, workspaces } = get();
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      if (!activeWs) return;
      const nextLayout = updateSplitRatio(activeWs.layout, splitId, ratio);
      if (nextLayout === activeWs.layout) return;
      const updatedWs: Workspace = { ...activeWs, layout: nextLayout, updatedAt: Date.now() };
      set((s) => ({
        workspaces: s.workspaces.map((w) => (w.id === updatedWs.id ? updatedWs : w)),
      }));
    },

    commitActiveWorkspaceLayout: async () => {
      const ports = requirePorts();
      const { activeWorkspaceId, workspaces } = get();
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      if (!activeWs) return;
      set({ syncStatus: 'local' });
      await ports.workspaceRepo.upsert(activeWs);
      await ports.outbox.enqueue({ entityType: 'workspace', entityId: activeWs.id, op: 'upsert' });
      scheduleAutoSync(400);
    },

    swapLeaves: async (leafA, leafB) => {
      const ports = requirePorts();
      const { activeWorkspaceId, workspaces } = get();
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      if (!activeWs) return;
      const nextLayout = swapLeafMemos(activeWs.layout, leafA, leafB);
      if (nextLayout === activeWs.layout) return;
      const updatedWs: Workspace = { ...activeWs, layout: nextLayout, updatedAt: Date.now() };
      set((s) => ({
        workspaces: s.workspaces.map((w) => (w.id === updatedWs.id ? updatedWs : w)),
        syncStatus: 'local',
      }));
      await ports.workspaceRepo.upsert(updatedWs);
      await ports.outbox.enqueue({ entityType: 'workspace', entityId: updatedWs.id, op: 'upsert' });
      scheduleAutoSync(300);
      showToast('두 메모 칸의 위치를 맞바꿨습니다.');
    },

    applyPreset: async (preset) => {
      const ports = requirePorts();
      const { activeWorkspaceId, workspaces, memos } = get();
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      if (!activeWs) return;

      const currentIds = getOpenMemoIdsForWorkspace(activeWs).filter(
        (id) => isMemoOpenable(memos[id]),
      );
      const nextLayout = applyBuiltInPreset(preset, currentIds);
      const updatedWs: Workspace = {
        ...activeWs,
        viewMode: 'split',
        layout: nextLayout,
        updatedAt: Date.now(),
      };

      set((s) => ({
        workspaces: s.workspaces.map((w) => (w.id === updatedWs.id ? updatedWs : w)),
        syncStatus: 'local',
      }));
      await ports.workspaceRepo.upsert(updatedWs);
      await ports.outbox.enqueue({ entityType: 'workspace', entityId: updatedWs.id, op: 'upsert' });
      scheduleAutoSync(300);
      showToast(`"${preset}" 분할 배치를 적용했습니다.`);
    },

    saveCurrentLayout: async (name) => {
      const ports = requirePorts();
      const { activeWorkspaceId, workspaces, savedLayouts } = get();
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      if (!activeWs) return;

      const preset: SavedLayoutPreset = {
        id: createLayoutPresetId(),
        name: name.trim() || `저장된 배치 ${savedLayouts.length + 1}`,
        skeleton: extractSkeleton(activeWs.layout),
        createdAt: Date.now(),
      };
      set((s) => ({ savedLayouts: [...s.savedLayouts, preset], syncStatus: 'local' }));
      await ports.presetRepo.upsert(preset);
      await ports.outbox.enqueue({ entityType: 'preset', entityId: preset.id, op: 'upsert' });
      scheduleAutoSync(300);
      showToast(`"${preset.name}" 배치를 저장했습니다.`);
    },

    loadSavedLayout: async (presetId) => {
      const ports = requirePorts();
      const { activeWorkspaceId, workspaces, savedLayouts, memos } = get();
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      const preset = savedLayouts.find((p) => p.id === presetId);
      if (!activeWs || !preset) return;

      const currentIds = getOpenMemoIdsForWorkspace(activeWs).filter(
        (id) => isMemoOpenable(memos[id]),
      );
      const nextLayout = hydrateSkeletonWithMemos(preset.skeleton, currentIds);
      const updatedWs: Workspace = {
        ...activeWs,
        viewMode: 'split',
        layout: nextLayout,
        updatedAt: Date.now(),
      };

      set((s) => ({
        workspaces: s.workspaces.map((w) => (w.id === updatedWs.id ? updatedWs : w)),
        syncStatus: 'local',
      }));
      await ports.workspaceRepo.upsert(updatedWs);
      await ports.outbox.enqueue({ entityType: 'workspace', entityId: updatedWs.id, op: 'upsert' });
      scheduleAutoSync(300);
      showToast(`"${preset.name}" 배치를 불러왔습니다.`);
    },

    deleteSavedLayout: async (presetId) => {
      const ports = requirePorts();
      set((s) => ({
        savedLayouts: s.savedLayouts.filter((p) => p.id !== presetId),
        syncStatus: 'local',
      }));
      await ports.presetRepo.delete(presetId);
      await ports.outbox.enqueue({ entityType: 'preset', entityId: presetId, op: 'delete' });
      scheduleAutoSync(300);
    },

    updateSettings: async (patch) => {
      const ports = requirePorts();
      const next: AppearanceSettings = { ...get().settings, ...patch };
      await ports.settingsRepo.save(next);
      await ports.outbox.enqueue({ entityType: 'settings', entityId: 'appearance', op: 'upsert' });
      set({ settings: next, syncStatus: 'local' });
      scheduleAutoSync(800);
    },

    updateSyncPolicy: (patch) => {
      const prev = get().syncPolicy;
      const next = normalizeSyncPolicy({ ...prev, ...patch });
      saveLocalSyncPolicy(next);
      set({ syncPolicy: next });
      reconfigureSyncInterval();

      const authUser = get().authUser;
      // An account switch in progress starts sync with the new policy by itself.
      if (authUser && portsRef && !accountSwitching && prev.realtimePull !== next.realtimePull) {
        void portsRef.sync.startRealtime(authUser.uid, {
          subscribeRealtime: next.realtimePull,
          initialSync: false,
        });
      }
      if (!next.onBlur && autoSyncTimer) {
        clearTimeout(autoSyncTimer);
        autoSyncTimer = null;
      }
    },

    applySyncPolicyPreset: (preset) => {
      get().updateSyncPolicy({ ...SYNC_POLICY_PRESETS[preset] });
      showToast(`동기화 방식: ${describeSyncPolicy(get().syncPolicy)}`);
    },

    updateMobilePrefs: (patch) => {
      const next = normalizeMobilePrefs({ ...get().mobilePrefs, ...patch });
      saveLocalMobilePrefs(next);
      set({ mobilePrefs: next });
    },

    notifyEditorBlur: () => {
      const { authUser, syncPolicy, pendingSyncCount } = get();
      if (!authUser || !portsRef || !syncPolicy.onBlur || pendingSyncCount <= 0) return;
      const delayMs = Math.max(1000, syncPolicy.blurDelaySec * 1000);
      if (autoSyncTimer) {
        clearTimeout(autoSyncTimer);
      }
      autoSyncTimer = setTimeout(() => {
        autoSyncTimer = null;
        if (!get().authUser || !portsRef || get().pendingSyncCount <= 0) return;
        void get().triggerSync({ pullRemote: false });
      }, delayMs);
    },

    checkForAppUpdate: async (silent = false) => {
      const ports = requirePorts();
      if (get().updateChecking) return;
      set({ updateChecking: true, updateError: null });
      try {
        const found = await ports.updater.checkForUpdate();
        set({ availableUpdate: found, updateChecking: false, updateError: null });
        if (!silent) {
          if (found) {
            showToast(`새 버전 v${found.latestVersion} 업데이트가 있습니다.`);
          } else {
            showToast(`현재 최신 버전(v${ports.updater.currentVersion})을 사용 중입니다.`);
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '업데이트 확인에 실패했습니다.';
        set({
          updateChecking: false,
          updateError: silent ? null : msg,
        });
      }
    },

    installAvailableUpdate: async () => {
      const ports = requirePorts();
      const target = get().availableUpdate;
      if (!target) return;
      set({ updateProgress: { phase: 'downloading', percent: 0 }, updateError: null });
      try {
        await ports.updater.downloadAndInstall(target, (progress) => {
          set({ updateProgress: progress });
          if (progress.phase === 'permission-required') {
            showToast(progress.message);
          }
        });
        const latestPhase = get().updateProgress?.phase;
        if (latestPhase !== 'permission-required') {
          set({ updateProgress: null });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '업데이트 설치 중 오류가 발생했습니다.';
        set({ updateProgress: null, updateError: msg });
      }
    },

    triggerSync: async (opts) => {
      const ports = requirePorts();
      if (autoSyncTimer) {
        clearTimeout(autoSyncTimer);
        autoSyncTimer = null;
      }
      set({ syncStatus: 'syncing', syncError: null });
      const status = await ports.sync.triggerSync({
        pullRemote: opts?.pullRemote ?? true,
      });
      const remaining = await ports.outbox.listPending();
      set({
        syncStatus: status,
        syncError: ports.sync.getLastError(),
        lastSyncedAt: ports.sync.getLastSyncedAt(),
        pendingSyncCount: remaining.length,
      });
      if (opts?.showFeedback) {
        if (status === 'synced') {
          showToast('클라우드와 동기화를 완료했습니다.');
        } else if (status === 'retry') {
          showToast('동기화에 실패했습니다. 네트워크 상태를 확인해 주세요.');
        } else {
          showToast('기기에 저장됨 상태입니다.');
        }
      }
    },

    resolveActiveConflict: async (choice) => {
      const ports = requirePorts();
      const conflict = get().activeConflict;
      if (!conflict) return;

      const result = resolveConflict(conflict, choice, get().deviceId);
      const nextMemos = { ...get().memos, [result.primaryMemo.id]: result.primaryMemo };

      await ports.sync.acknowledgeRemoteRevision(conflict.memoId, conflict.remoteMemo.revision);
      await ports.memoRepo.upsert(result.primaryMemo);

      if (result.needsCloudPush) {
        await ports.outbox.enqueue({
          entityType: 'memo',
          entityId: result.primaryMemo.id,
          op: 'upsert',
        });
      } else {
        // Adopted remote version as-is: drop stale local pending ops so we don't bounce back to cloud
        const pending = await ports.outbox.listPending();
        for (const op of pending) {
          if (op.entityType === 'memo' && op.entityId === conflict.memoId) {
            await ports.outbox.remove(op.id);
          }
        }
      }

      if (result.duplicateCopy) {
        nextMemos[result.duplicateCopy.id] = result.duplicateCopy;
        await ports.memoRepo.upsert(result.duplicateCopy);
        await ports.outbox.enqueue({
          entityType: 'memo',
          entityId: result.duplicateCopy.id,
          op: 'upsert',
        });
      }

      set((s) => {
        const remaining = s.conflictQueue.filter((c) => c.id !== conflict.id);
        return {
          memos: nextMemos,
          conflictQueue: remaining,
          activeConflict: remaining[0] ?? null,
          syncStatus: result.needsCloudPush ? 'local' : s.syncStatus,
        };
      });

      refreshPendingSyncCount();
      if (result.needsCloudPush && get().authUser) {
        // Always propagate an explicit user conflict decision to cloud immediately (even in manual mode)
        void get().triggerSync({ pullRemote: false });
      }
      showToast(
        choice === 'both'
          ? '양쪽 버전을 모두 보존했습니다 (충돌 사본 생성).'
          : choice === 'local'
            ? '현재 기기 버전을 유지하고 클라우드에 반영합니다.'
            : '원격 기기 버전을 적용했습니다.',
      );
    },

    dismissConflict: () =>
      set((s) => {
        if (!s.activeConflict) return s;
        const remaining = s.conflictQueue.filter((c) => c.id !== s.activeConflict?.id);
        return {
          conflictQueue: remaining,
          activeConflict: remaining[0] ?? null,
        };
      }),

    exportBackupJson: async () => {
      const ports = requirePorts();
      const { memos, workspaces, savedLayouts, settings } = get();
      const json = serializeBackup({
        memos: Object.values(memos),
        workspaces,
        savedLayouts,
        settings,
      });
      const dateStr = new Date().toISOString().slice(0, 10);
      await ports.backup.downloadJson(`memodesk-backup-${dateStr}.json`, json);
      showToast('전체 백업 JSON 파일을 내보냈습니다.');
      return json;
    },

    importBackupJson: async (rawJson) => {
      const ports = requirePorts();
      const parsed = parseAndValidateBackup(rawJson);
      const memoRecord: Record<string, Memo> = {};
      for (const m of parsed.memos) {
        memoRecord[m.id] = m;
      }

      await Promise.all([
        ports.memoRepo.bulkReplace(parsed.memos),
        ports.workspaceRepo.bulkReplace(parsed.workspaces),
        ports.presetRepo.bulkReplace(parsed.savedLayouts),
        ports.settingsRepo.save(parsed.settings),
        ...parsed.memos.map((m) =>
          ports.outbox.enqueue({ entityType: 'memo', entityId: m.id, op: 'upsert' }),
        ),
        ...parsed.workspaces.map((w) =>
          ports.outbox.enqueue({ entityType: 'workspace', entityId: w.id, op: 'upsert' }),
        ),
        ...parsed.savedLayouts.map((p) =>
          ports.outbox.enqueue({ entityType: 'preset', entityId: p.id, op: 'upsert' }),
        ),
        ports.outbox.enqueue({ entityType: 'settings', entityId: 'appearance', op: 'upsert' }),
      ]);

      set({
        memos: memoRecord,
        workspaces: parsed.workspaces,
        savedLayouts: parsed.savedLayouts,
        settings: parsed.settings,
        activeWorkspaceId: parsed.workspaces[0]?.id ?? null,
        focusedMemoId: null,
        syncStatus: 'local',
      });
      scheduleAutoSync(400);
      showToast(`백업 복원 완료 (메모 ${parsed.memos.length}개)`);
    },

    updateObsidianConfig: (patch) => {
      obsidianGeneration += 1;
      for (const timer of obsidianAutoTimers.values()) clearTimeout(timer);
      obsidianAutoTimers.clear();
      const next: ObsidianExportConfig = {
        ...get().obsidianConfig,
        ...patch,
      };
      saveLocalObsidianConfig(next);
      set({ obsidianConfig: next, pendingObsidianConflict: normalizeVaultIdentity(next.vaultPath) !== normalizeVaultIdentity(get().obsidianConfig.vaultPath) ? null : get().pendingObsidianConflict });
      resumeWaitingFirstExports();
    },

    pickObsidianVaultFolder: async () => {
      const ports = requirePorts();
      if (!ports.vaultExport?.supportsDirectVault) return null;
      try {
        const picked = await ports.vaultExport.pickVaultFolder();
        if (picked) {
          get().updateObsidianConfig({ vaultPath: picked, enabled: true });
          showToast('Obsidian 볼트 폴더를 연결했습니다.');
        }
        return picked;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '볼트 폴더를 선택하지 못했습니다.';
        showToast(msg);
        return null;
      }
    },

    exportMemoToObsidian: (memoId, opts = {}) => {
      const mode = opts.mode ?? 'manual';
      const config = { ...get().obsidianConfig };
      const generation = obsidianGeneration;
      const account = accountGeneration;
      const ports = requirePorts();
      const quiet = mode === 'auto' || mode === 'batch';
      const run = async (): Promise<ObsidianExportOutcome | null> => {
        const vaultId = normalizeVaultIdentity(config.vaultPath);
        const key = exportLedgerKey(vaultId, memoId);
        const autoAllowed = () => {
          const state = get();
          const memo = state.memos[memoId];
          return generation === obsidianGeneration && Boolean(memo && shouldAutoExportMemo(memo, state.workspaces, state.obsidianConfig));
        };
        if ((accountSwitching && !get().initialized) || account !== accountGeneration) {
          accountSwitchCancelledExports = true;
          return 'cancelled';
        }
        if (mode === 'auto' && !autoAllowed()) return 'cancelled';
        if (!ports.vaultExport?.supportsDirectVault || !vaultId || !ports.exportLedger) {
          if (!quiet) showToast('먼저 PC 앱에서 Obsidian 볼트 폴더를 설정해주세요.');
          return 'failed';
        }
        if (get().exportLedgerLoadError) {
          if (!quiet) showToast('내보내기 이력을 읽지 못해 파일 쓰기를 보류했습니다. 앱을 다시 열고 재시도해주세요.');
          return 'failed';
        }
        let memo = get().memos[memoId];
        if (!memo || memo.status === 'trashed') return null;
        let record = get().exportLedger[key] ?? null;
        const publish = (next: ObsidianExportRecord) => set((state) => ({
          exportLedger: { ...state.exportLedger, [key]: next },
        }));
        const persist = async (next: ObsidianExportRecord) => {
          // Preserve successful write evidence in memory even if IndexedDB fails.
          publish(next);
          await ports.exportLedger!.upsert(next);
        };
        const protect = (state: 'modified_in_obsidian' | 'missing_in_obsidian') => {
          if (mode === 'manual') {
            set({ pendingObsidianConflict: { memoId, relativePath: record!.relativePath } });
            showToast(state === 'missing_in_obsidian' ? '외부에서 이동·삭제된 파일입니다. 자동 재생성을 보류했습니다.' : '기존 Obsidian 파일을 보호했습니다.');
          }
          return state;
        };
        if (record?.conflictState && mode !== 'force' && mode !== 'copy') return protect(record.conflictState);
        let stage: 'write' | 'daily' | 'ledger' = 'write';
        let wroteFile = false;
        let writeOutcome: ObsidianExportOutcome = 'unchanged';
        try {
          await get().flushMemoSave(memoId);
          memo = get().memos[memoId]!;
          if (!memo || memo.status === 'trashed') return null;
          if (mode === 'auto' && !autoAllowed()) return 'cancelled';
          // A daily retry never rewrites a successfully exported note.
          const retryLedger = mode === 'retry' && record?.failureStage === 'ledger' && record.ownership === 'managed';
          if (retryLedger) {
            stage = 'ledger';
            record = { ...record!, status: 'unchanged', failureStage: undefined, error: undefined };
            await persist(record);
          }
          const retryDaily = mode === 'retry' && record?.failureStage === 'daily' && record.dailyPending;
          if (!retryDaily && !retryLedger) {
            const content = renderObsidianSeedMarkdown(memo, config);
            let relativePath = record?.relativePath ?? buildObsidianRelativePath(memo, config);
            let result;
            if (mode === 'copy') {
              // A copy always gets a fresh path, including after external deletion.
              for (let n = 2; n <= 100; n += 1) {
                relativePath = buildObsidianRelativePath(memo, config, n);
                if (relativePath === record?.relativePath) continue;
                result = await ports.vaultExport.writeVaultNote({ vaultPath: config.vaultPath, relativePath, content, expectedHash: null, forceOverwrite: false });
                if (result.status !== 'modified_in_obsidian') break;
              }
              if (!result || result.status === 'modified_in_obsidian') throw new Error('새 사본의 파일명을 확보하지 못했습니다.');
            } else {
              result = await ports.vaultExport.writeVaultNote({
                vaultPath: config.vaultPath, relativePath, content,
                expectedHash: record?.ownership === 'managed' ? record.contentHash : record?.conflictState ? '' : null,
                forceOverwrite: mode === 'force',
              });
            }
            if (result.status === 'modified_in_obsidian' || result.status === 'missing_in_obsidian') {
              record = { ...record, memoId, vaultId, relativePath: result.relativePath,
                ownership: record?.ownership ?? 'unverified', contentHash: record?.contentHash ?? '',
                exportedAt: record?.exportedAt ?? 0, conflictState: result.status,
                status: result.status, failureStage: undefined, error: undefined };
              await persist(record);
              return protect(result.status);
            }
            wroteFile = true;
            writeOutcome = result.status;
            const date = formatLocalDateTokens(memo.createdAt).isoDate;
            const dailyLinkedDate = mode === 'copy' ? undefined : record?.dailyLinkedDate;
            record = { memoId, vaultId, relativePath: result.relativePath, ownership: 'managed',
              contentHash: result.contentHash, exportedAt: Date.now(), dailyLinkedDate,
              conflictState: null, status: result.status,
              dailyPending: config.linkDailyNote && dailyLinkedDate !== date ? {
                relativePath: buildDailyRelativePath(memo.createdAt, config), sectionHeading: config.dailySectionHeading,
                wikilinkTarget: getWikilinkTarget(result.relativePath), date,
              } : undefined };
            // Commit file ownership before attempting the independently retryable daily stage.
            stage = 'ledger';
            await persist(record);
          }
          if (record?.dailyPending) {
            stage = 'daily';
            if (mode === 'auto' && !autoAllowed()) throw new Error('자동 내보내기 설정이 바뀌어 데일리 링크를 보류했습니다.');
            const daily = record.dailyPending;
            const outcome = await ports.vaultExport.appendDailySeedLink({ vaultPath: config.vaultPath,
              dailyRelativePath: daily.relativePath, sectionHeading: daily.sectionHeading, wikilinkTarget: daily.wikilinkTarget });
            if (outcome === 'missing_daily') throw new Error('데일리 노트가 없습니다. 파일은 저장됐으며 링크만 재시도할 수 있습니다.');
            record = { ...record, dailyLinkedDate: daily.date, dailyPending: undefined,
              status: writeOutcome, failureStage: undefined, error: undefined };
            stage = 'ledger';
            await persist(record);
          }
          set((state) => ({ pendingObsidianConflict: state.pendingObsidianConflict?.memoId === memoId ? null : state.pendingObsidianConflict }));
          if (!quiet) showToast(writeOutcome === 'created' ? 'Obsidian 파일 생성 완료' : writeOutcome === 'updated' ? 'Obsidian 파일 갱신 완료' : 'Obsidian 파일이 최신 상태입니다.');
          return writeOutcome;
        } catch (err) {
          const error = err instanceof Error ? err.message : String(err);
          const status = wroteFile || record?.ownership === 'managed' && stage !== 'write' ? 'partial' : 'failed';
          const failed: ObsidianExportRecord = { ...record, memoId, vaultId,
            relativePath: record?.relativePath ?? buildObsidianRelativePath(memo, config),
            contentHash: record?.contentHash ?? '', ownership: record?.ownership ?? 'unverified',
            exportedAt: record?.exportedAt ?? 0, status, failureStage: stage, error };
          publish(failed);
          try { await ports.exportLedger.upsert(failed); }
          catch (ledgerError) {
            publish({ ...failed, error: `${error} · 이력 저장 실패: ${String(ledgerError)}` });
          }
          if (!quiet) showToast(`${status === 'partial' ? '부분 성공' : '내보내기 실패'}: ${error}`);
          return status;
        }
      };
      const task = obsidianExportQueue.then(run, run);
      obsidianExportQueue = task.then(() => undefined, () => undefined);
      return task;
    },

    exportTodayToObsidian: async () => {
      const summary = { created: 0, updated: 0, skippedModified: 0, unchanged: 0, failed: 0, partial: 0 };
      const ports = requirePorts();
      const { memos, obsidianConfig } = get();
      if (!ports.vaultExport?.supportsDirectVault) {
        showToast('로컬 Obsidian 볼트 일괄 내보내기는 Windows PC 앱에서 지원됩니다.');
        return summary;
      }
      if (!obsidianConfig.vaultPath.trim()) {
        set({ obsidianModalOpen: true });
        showToast('먼저 Obsidian 볼트 폴더를 설정해 주세요.');
        return summary;
      }

      const targets = Object.values(memos).filter(
        (m) => m.status === 'active' && !isPristineEmptyMemo(m) && isMemoCreatedToday(m),
      );
      if (targets.length === 0) {
        showToast('오늘 작성한 활성 메모가 없습니다.');
        return summary;
      }

      const account = accountGeneration;
      for (const memo of targets) {
        const outcome = await get().exportMemoToObsidian(memo.id, { mode: 'batch' });
        if (outcome === 'created') summary.created += 1;
        else if (outcome === 'updated') summary.updated += 1;
        else if (outcome === 'modified_in_obsidian' || outcome === 'missing_in_obsidian') summary.skippedModified += 1;
        else if (outcome === 'unchanged') summary.unchanged += 1;
        else if (outcome === 'partial') summary.partial += 1;
        else summary.failed += 1;
        if (account !== accountGeneration) {
          accountSwitchCancelledExports ||= memo !== targets.at(-1);
          return summary;
        }
      }

      const parts: string[] = [];
      if (summary.created > 0) parts.push(`생성 ${summary.created}건`);
      if (summary.updated > 0) parts.push(`갱신 ${summary.updated}건`);
      if (summary.unchanged > 0) parts.push(`최신 ${summary.unchanged}건`);
      if (summary.skippedModified > 0) parts.push(`보호 건너뜀 ${summary.skippedModified}건`);
      if (summary.partial) parts.push(`부분 성공 ${summary.partial}건`);
      if (summary.failed) parts.push(`실패 ${summary.failed}건`);
      showToast(`오늘 작성분 Obsidian 내보내기 ${summary.failed || summary.partial ? '결과' : '완료'} (${parts.join(' · ') || '변경 없음'})`);
      return summary;
    },

    openMemoInObsidian: async (memoId) => {
      const ports = requirePorts();
      const { obsidianConfig, exportLedger } = get();
      const record = exportLedger[exportLedgerKey(obsidianConfig.vaultPath, memoId)];
      if (!ports.vaultExport?.supportsDirectVault || !obsidianConfig.vaultPath.trim() || !record) {
        showToast('먼저 이 메모를 Obsidian으로 내보낸 뒤 열 수 있습니다.');
        return;
      }
      try {
        await ports.vaultExport.openInObsidian({
          vaultPath: obsidianConfig.vaultPath,
          relativePath: record.relativePath,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Obsidian에서 열지 못했습니다.';
        showToast(msg);
      }
    },

    exportMemoAsMarkdown: async (memoId) => {
      const ports = requirePorts();
      const { memos, obsidianConfig } = get();
      const memo = memos[memoId];
      if (!memo) return;
      const filename = buildObsidianFileName(memo, obsidianConfig.fileNameTemplate);
      const content = renderObsidianSeedMarkdown(memo, obsidianConfig);
      if (ports.vaultExport) {
        const method = await ports.vaultExport.exportSingleMarkdown(filename, content);
        showToast(
          method === 'shared'
            ? `Markdown 공유 시트를 열었습니다 (${filename})`
            : `Markdown 파일을 저장했습니다 (${filename})`,
        );
      } else {
        await ports.backup.downloadJson(filename, content);
        showToast(`Markdown 파일을 저장했습니다 (${filename})`);
      }
    },

    exportAllAsMarkdownZip: async (opts = {}) => {
      const ports = requirePorts();
      const { memos, obsidianConfig } = get();
      const activeList = Object.values(memos).filter((m) => {
        if (m.status !== 'active' || isPristineEmptyMemo(m)) return false;
        if (opts.todayOnly && !isMemoCreatedToday(m)) return false;
        return true;
      });
      if (activeList.length === 0) {
        showToast(opts.todayOnly ? '오늘 작성한 내보낼 메모가 없습니다.' : '내보낼 활성 메모가 없습니다.');
        return;
      }

      const usedNames = new Set<string>();
      const entries = activeList.map((memo) => {
        let candidate = buildObsidianRelativePath(memo, obsidianConfig);
        let suffix = 2;
        while (usedNames.has(candidate.toLowerCase())) {
          candidate = buildObsidianRelativePath(memo, obsidianConfig, suffix);
          suffix += 1;
        }
        usedNames.add(candidate.toLowerCase());
        return {
          name: candidate,
          content: renderObsidianSeedMarkdown(memo, obsidianConfig),
          modifiedAt: memo.updatedAt,
        };
      });

      const zipBytes = buildStoredZipArchive(entries);
      const todayStr = formatLocalDateTokens(Date.now()).isoDate;
      const zipName = opts.todayOnly
        ? `memodesk-markdown-${todayStr}.zip`
        : `memodesk-markdown-all-${todayStr}.zip`;
      if (ports.vaultExport) {
        await ports.vaultExport.exportZipArchive(zipName, zipBytes);
      }
      showToast(`Markdown ZIP 내보내기 완료 (${entries.length}개 파일)`);
    },

    toggleAlwaysOnTop: async () => {
      const ports = requirePorts();
      const next = !get().alwaysOnTop;
      set({ alwaysOnTop: next });
      await ports.platform.setAlwaysOnTop(next);
      showToast(next ? '항상 위 고정(Always on Top) 켜짐' : '항상 위 고정 해제됨');
    },

    hideToTray: async () => {
      const ports = requirePorts();
      if (ports.platform.isDesktopNative) {
        await ports.platform.hideToTray();
      } else {
        set({ minimizedToTray: true });
      }
    },

    restoreFromTray: () => set({ minimizedToTray: false }),

    startWindowDrag: async () => {
      await requirePorts().platform.startDrag();
    },

    minimizeWindow: async () => {
      const ports = requirePorts();
      if (ports.platform.isDesktopNative) {
        await ports.platform.minimize();
      } else {
        set({ minimizedToTray: true });
      }
    },

    toggleMaximize: async () => {
      const ports = requirePorts();
      const maximized = await ports.platform.toggleMaximize();
      set({ isMaximized: maximized, isFullscreen: false });
    },

    toggleFullscreen: async () => {
      const ports = requirePorts();
      const fullscreen = await ports.platform.toggleFullscreen();
      set({ isFullscreen: fullscreen });
    },

    setLowMemoryMode: async (enabled) => {
      const ports = requirePorts();
      if (!get().lowMemorySupported || !ports.platform.setLowMemoryMode) return;
      try {
        const next = await ports.platform.setLowMemoryMode(enabled);
        set({
          lowMemoryMode: next.lowMemoryMode,
          activeLowMemoryMode: next.activeLowMemoryMode,
        });
        showToast(
          next.lowMemoryMode !== next.activeLowMemoryMode
            ? next.lowMemoryMode
              ? '저메모리 모드가 저장되었습니다. 재시작하면 적용됩니다.'
              : '기본 GPU 렌더링으로 복귀 설정됨. 재시작하면 적용됩니다.'
            : next.lowMemoryMode
              ? '저메모리 모드가 적용 중입니다.'
              : '기본 GPU 렌더링 모드가 적용 중입니다.',
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : '저메모리 설정 저장에 실패했습니다.';
        showToast(msg);
      }
    },

    relaunchDesktopApp: async () => {
      const ports = requirePorts();
      if (!ports.platform.isDesktopNative || !ports.platform.relaunchApp) return;
      await ports.platform.relaunchApp();
    },
  };
});

export function getActiveWorkspace(state: Pick<MemoDeskState, 'workspaces' | 'activeWorkspaceId'>): Workspace | undefined {
  return state.workspaces.find((w) => w.id === state.activeWorkspaceId) ?? state.workspaces[0];
}

export function getAllOpenMemoIds(workspaces: Workspace[]): Set<MemoId> {
  const set = new Set<MemoId>();
  for (const ws of workspaces) {
    for (const id of getOpenMemoIdsForWorkspace(ws)) {
      set.add(id);
    }
  }
  return set;
}

export const MEMO_COLOR_OPTIONS: Array<{ id: MemoColor; name: string; dot: string }> = [
  { id: 'default', name: '기본', dot: '#e2e8f0' },
  { id: 'butter', name: '버터', dot: '#facc15' },
  { id: 'mint', name: '세이지', dot: '#4ade80' },
  { id: 'sky', name: '스카이', dot: '#38bdf8' },
  { id: 'peach', name: '피치', dot: '#fb923c' },
  { id: 'lavender', name: '라벤더', dot: '#c084fc' },
  { id: 'rose', name: '로즈', dot: 'var(--memo-dot-rose)' },
  { id: 'coral', name: '코랄', dot: 'var(--memo-dot-coral)' },
  { id: 'sand', name: '샌드', dot: 'var(--memo-dot-sand)' },
  { id: 'gray', name: '그레이', dot: 'var(--memo-dot-gray)' },
];
