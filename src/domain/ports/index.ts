import type {
  AppearanceSettings,
  AuthUser,
  AvailableUpdate,
  ConflictRecord,
  FirebaseConfigInput,
  Memo,
  ObsidianExportRecord,
  OutboxOperation,
  RemoteChangeEvent,
  SavedLayoutPreset,
  SyncMetaRecord,
  SyncStatus,
  UpdateInstallProgress,
  UpdatePlatform,
  VaultWriteResult,
  Workspace,
} from '../models/types';
import type { LayoutPresetId, MemoId, Revision, WorkspaceId } from '../value-objects/ids';

export interface MemoRepository {
  getAll(): Promise<Memo[]>;
  upsert(memo: Memo): Promise<void>;
  bulkReplace(memos: Memo[]): Promise<void>;
  hardDelete(memoId: MemoId): Promise<void>;
}

export interface WorkspaceRepository {
  getAll(): Promise<Workspace[]>;
  upsert(workspace: Workspace): Promise<void>;
  bulkReplace(workspaces: Workspace[]): Promise<void>;
  delete(workspaceId: WorkspaceId): Promise<void>;
  /** Commit a workspace operation and its cloud outbox as one local transaction. */
  commitChanges(change: {
    workspaces: Workspace[];
    memos?: Memo[];
    deleteIds?: WorkspaceId[];
    operations: Array<Omit<OutboxOperation, 'id' | 'createdAt' | 'retryCount'>>;
  }): Promise<void>;
}

export interface LayoutPresetRepository {
  getAll(): Promise<SavedLayoutPreset[]>;
  upsert(preset: SavedLayoutPreset): Promise<void>;
  bulkReplace(presets: SavedLayoutPreset[]): Promise<void>;
  delete(presetId: LayoutPresetId): Promise<void>;
}

export interface SettingsRepository {
  get(): Promise<AppearanceSettings | null>;
  save(settings: AppearanceSettings): Promise<void>;
}

export interface OutboxPort {
  enqueue(op: Omit<OutboxOperation, 'id' | 'createdAt' | 'retryCount'>): Promise<void>;
  listPending(): Promise<OutboxOperation[]>;
  /**
   * Removes an outbox entry. When `expectedCreatedAt` is provided, deletion happens
   * atomically ONLY if no newer edit overwrote the entry while sync was in flight.
   * Returns true if the entry was removed, false if a newer change superseded it.
   */
  remove(id: string, expectedCreatedAt?: number): Promise<boolean>;
  clear(): Promise<void>;
}

export interface SyncMetaPort {
  get(entityType: OutboxOperation['entityType'], entityId: string): Promise<SyncMetaRecord | null>;
  getAll(): Promise<SyncMetaRecord[]>;
  set(record: Omit<SyncMetaRecord, 'key'>): Promise<void>;
  remove(entityType: OutboxOperation['entityType'], entityId: string): Promise<void>;
  clear(): Promise<void>;
}

export interface AuthPort {
  isConfigured(): boolean;
  getConfig(): FirebaseConfigInput | null;
  saveConfig(config: FirebaseConfigInput): Promise<void>;
  clearConfig(): Promise<void>;
  getCurrentUser(): AuthUser | null;
  onAuthStateChanged(listener: (user: AuthUser | null) => void): () => void;
  signInWithGoogle(): Promise<AuthUser>;
  signOut(): Promise<void>;
}

export interface SyncStartOptions {
  subscribeRealtime?: boolean;
  initialSync?: boolean;
}

export interface TriggerSyncOptions {
  pullRemote?: boolean;
}

export interface SyncPort {
  readonly mode: 'local-only' | 'firebase';
  getStatus(): SyncStatus;
  getLastSyncedAt(): number | null;
  getLastError(): string | null;
  onStatusChange(listener: (status: SyncStatus, error: string | null) => void): () => void;
  onRemoteChange(listener: (event: RemoteChangeEvent) => void): () => void;
  onConflictDetected(listener: (conflict: ConflictRecord) => void): () => void;
  startRealtime(userId: string, options?: SyncStartOptions): Promise<void>;
  stopRealtime(): void;
  triggerSync(options?: TriggerSyncOptions): Promise<SyncStatus>;
  acknowledgeRemoteRevision(memoId: MemoId, revision: Revision): Promise<void>;
}

export interface WindowStateSnapshot {
  maximized: boolean;
  fullscreen: boolean;
}

export interface PcRuntimePrefs {
  lowMemoryMode: boolean;
  activeLowMemoryMode: boolean;
}

export interface PlatformWindowPort {
  readonly isDesktopNative: boolean;
  readonly isMobileNative: boolean;
  readonly desktopOS?: 'windows' | 'macos' | 'linux';
  startDrag(): Promise<void>;
  minimize(): Promise<void>;
  toggleMaximize(): Promise<boolean>;
  isMaximized(): Promise<boolean>;
  toggleFullscreen(): Promise<boolean>;
  onWindowStateChange(listener: (state: WindowStateSnapshot) => void): () => void;
  onHardwareBackButton(handler: () => boolean): () => void;
  hideToTray(): Promise<void>;
  setAlwaysOnTop(pinned: boolean): Promise<void>;
  getPcRuntimePrefs?(): Promise<PcRuntimePrefs>;
  setLowMemoryMode?(enabled: boolean): Promise<PcRuntimePrefs>;
  relaunchApp?(): Promise<void>;
}

export interface BackupPort {
  downloadJson(filename: string, content: string): Promise<void>;
}

export interface ExportLedgerPort {
  migrateLegacy(vaultId: string): Promise<void>;
  get(vaultId: string, memoId: MemoId): Promise<ObsidianExportRecord | null>;
  getAll(): Promise<ObsidianExportRecord[]>;
  upsert(record: ObsidianExportRecord): Promise<void>;
  remove(vaultId: string, memoId: MemoId): Promise<void>;
  clear(): Promise<void>;
}

export type DailyLinkOutcome = 'linked' | 'already_linked' | 'missing_daily';

export interface VaultExportPort {
  readonly supportsDirectVault: boolean;
  pickVaultFolder(): Promise<string | null>;
  writeVaultNote(params: {
    vaultPath: string;
    relativePath: string;
    content: string;
    expectedHash?: string | null;
    forceOverwrite?: boolean;
  }): Promise<VaultWriteResult>;
  appendDailySeedLink(params: {
    vaultPath: string;
    dailyRelativePath: string;
    sectionHeading: string;
    wikilinkTarget: string;
  }): Promise<DailyLinkOutcome>;
  openInObsidian(params: { vaultPath: string; relativePath: string }): Promise<void>;
  exportSingleMarkdown(filename: string, content: string): Promise<'shared' | 'downloaded'>;
  exportZipArchive(filename: string, data: Uint8Array): Promise<void>;
}

export interface AppUpdaterPort {
  readonly currentVersion: string;
  readonly platform: UpdatePlatform;
  checkForUpdate(): Promise<AvailableUpdate | null>;
  downloadAndInstall(
    update: AvailableUpdate,
    onProgress?: (progress: UpdateInstallProgress) => void,
  ): Promise<void>;
}
