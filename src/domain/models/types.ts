import type {
  DeviceId,
  LayoutPresetId,
  LeafId,
  MemoId,
  Revision,
  SplitId,
  WorkspaceId,
} from '../value-objects/ids';

export type MemoColor = 'default' | 'butter' | 'mint' | 'sky' | 'peach' | 'lavender' | 'rose' | 'coral' | 'sand' | 'gray';
export type MemoStatus = 'active' | 'archived' | 'trashed';
export type SplitDirection = 'row' | 'col';
export type WorkspaceIcon = 'briefcase' | 'lightbulb' | 'home' | 'folder';
export type AppTheme = 'light' | 'paper' | 'dark';
export type SyncStatus = 'local' | 'syncing' | 'synced' | 'retry';
export type BuiltInPresetKey = '2col' | '3col' | '2x2' | '1+2';
export type BoardViewMode = 'split' | 'canvas';
export type SidebarTab = 'all' | 'archived' | 'trash';
export type SortMode = 'updated' | 'title';

export interface Memo {
  id: MemoId;
  title: string;
  contentMd: string;
  plainText: string;
  color: MemoColor;
  tags: string[];
  status: MemoStatus;
  revision: Revision;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  originWorkspaceId: WorkspaceId;
  updatedByDevice: DeviceId;
  /** Keep-style pin flag: pinned memos surface in a dedicated top section */
  pinned?: boolean;
  /** One-way flag: true once any real title/text/tag/checked item has ever been recorded */
  hasEverHadContent?: boolean;
}

export interface LeafNode {
  type: 'leaf';
  id: LeafId;
  memoId: MemoId | null;
}

export interface SplitBranchNode {
  type: 'split';
  id: SplitId;
  dir: SplitDirection;
  ratio: number;
  a: SplitNode;
  b: SplitNode;
}

export type SplitNode = LeafNode | SplitBranchNode;

export interface CanvasMemoItem {
  memoId: MemoId;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
}

export interface Workspace {
  id: WorkspaceId;
  name: string;
  icon: WorkspaceIcon;
  order: number;
  viewMode?: BoardViewMode;
  layout: SplitNode;
  canvasItems?: CanvasMemoItem[];
  /** Last explicit arrangement only; viewport fitting never changes this snapshot. */
  previousCanvasItems?: CanvasMemoItem[];
  updatedAt: number;
}

export interface SavedLayoutPreset {
  id: LayoutPresetId;
  name: string;
  skeleton: SplitNode;
  createdAt: number;
}

export interface AppearanceSettings {
  theme: AppTheme;
  fontSize: number;
  lineHeight: number;
  tileGap: number;
  defaultMemoColor: MemoColor;
  tagRules?: TagRule[];
}

export interface TagRule { tag: string; keywords: string[] }

export interface OutboxOperation {
  id: string;
  entityType: 'memo' | 'workspace' | 'preset' | 'settings';
  entityId: string;
  op: 'upsert' | 'delete';
  createdAt: number;
  retryCount: number;
}

export interface ConflictRecord {
  id: string;
  memoId: MemoId;
  localMemo: Memo;
  remoteMemo: Memo;
  detectedAt: number;
}

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

export interface FirebaseConfigInput {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  googleWebClientId?: string;
}

export interface SyncMetaRecord {
  key: string;
  entityType: OutboxOperation['entityType'];
  entityId: string;
  lastSyncedRevision: number;
  lastSyncedAt: number;
}

export type RemoteChangeEvent =
  | {
      entityType: 'snapshot';
      memos: Memo[];
      workspaces: Workspace[];
      presets: SavedLayoutPreset[];
      settings: AppearanceSettings | null;
    }
  /** `replaces`: the local memo the sync decision was based on. */
  | { entityType: 'memo'; op: 'upsert'; memo: Memo; replaces?: Memo }
  | { entityType: 'memo'; op: 'delete'; memoId: MemoId; replaces?: Memo }
  | { entityType: 'workspace'; op: 'upsert'; workspace: Workspace }
  | { entityType: 'workspace'; op: 'delete'; workspaceId: WorkspaceId }
  | { entityType: 'preset'; op: 'upsert'; preset: SavedLayoutPreset }
  | { entityType: 'preset'; op: 'delete'; presetId: LayoutPresetId }
  | { entityType: 'settings'; op: 'upsert'; settings: AppearanceSettings; updatedAt: number };

export type UpdatePlatform = 'tauri' | 'android' | 'web';

export interface AvailableUpdate {
  currentVersion: string;
  latestVersion: string;
  notes: string;
  publishedAt: string | null;
  downloadUrl: string | null;
  releaseUrl: string;
  platform: UpdatePlatform;
}

export type UpdateInstallProgress =
  | { phase: 'downloading'; percent: number }
  | { phase: 'installing' }
  | { phase: 'permission-required'; message: string };

export interface MemoDeskBackup {
  schemaVersion: 1;
  app: 'MemoDesk';
  exportedAt: string;
  memos: Memo[];
  workspaces: Workspace[];
  savedLayouts: SavedLayoutPreset[];
  settings: AppearanceSettings;
}

export type SyncIntervalSec = 0 | 15 | 30 | 60 | 180 | 300;

/**
 * Per-device local sync trigger policy (intentionally NOT synced across devices
 * so PC and Mobile can maintain independent battery/network preferences).
 */
export interface SyncPolicy {
  /** Push pending changes shortly after blurring an editor */
  onBlur: boolean;
  /** Seconds to wait after editor blur before pushing */
  blurDelaySec: number;
  /** Pull on app open/resume and push on app hide/background/close */
  onLifecycle: boolean;
  /** Periodic sync interval in seconds (0 = disabled) */
  intervalSec: SyncIntervalSec;
  /** Keep live Firestore snapshot listeners active (false = pull only on lifecycle/interval/manual) */
  realtimePull: boolean;
}

/**
 * Per-device local mobile editor preferences.
 */
export interface MobileDevicePrefs {
  /** When true, tapping a memo card opens Focused Single-Card view immediately */
  autoFocusOnTap: boolean;
}

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  theme: 'light',
  fontSize: 14,
  lineHeight: 1.62,
  tileGap: 8,
  defaultMemoColor: 'default',
};

export const DEFAULT_SYNC_POLICY: SyncPolicy = {
  onBlur: true,
  blurDelaySec: 3,
  onLifecycle: true,
  intervalSec: 30,
  realtimePull: true,
};

export const DEFAULT_MOBILE_PREFS: MobileDevicePrefs = {
  autoFocusOnTap: false,
};

export type ObsidianAutoMode = 'off' | 'filtered' | 'all';

/**
 * Per-device local Obsidian vault export configuration.
 * Intentionally NEVER synced to Firestore or included in public JSON backups so local filesystem paths stay private.
 */
export interface ObsidianExportConfig {
  enabled: boolean;
  vaultPath: string;
  targetSubfolder: string;
  fileNameTemplate: string;
  frontmatterType: string;
  includeDescription: boolean;
  autoMode: ObsidianAutoMode;
  autoWorkspaceIds: WorkspaceId[];
  autoTags: string[];
  linkDailyNote: boolean;
  dailyFolder: string;
  dailyFilePattern: string;
  dailySectionHeading: string;
}

export interface ObsidianExportRecord {
  memoId: MemoId;
  vaultId: string;
  ownership: 'managed' | 'unverified';
  relativePath: string;
  contentHash: string;
  exportedAt: number;
  dailyLinkedDate?: string;
  conflictState?: 'modified_in_obsidian' | 'missing_in_obsidian' | null;
  status?: ObsidianExportOutcome;
  failureStage?: 'write' | 'daily' | 'ledger';
  error?: string;
  dailyPending?: { relativePath: string; sectionHeading: string; wikilinkTarget: string; date: string };
}

export type VaultWriteOutcome = 'created' | 'updated' | 'unchanged' | 'modified_in_obsidian' | 'missing_in_obsidian';
export type ObsidianExportOutcome = VaultWriteOutcome | 'failed' | 'partial' | 'cancelled';

export interface VaultWriteResult {
  status: VaultWriteOutcome;
  relativePath: string;
  contentHash: string;
}

export const DEFAULT_OBSIDIAN_EXPORT_CONFIG: ObsidianExportConfig = {
  enabled: false,
  vaultPath: '',
  targetSubfolder: '01.Fleeting',
  fileNameTemplate: '{YYYY-MM-DD} {title}',
  frontmatterType: 'seed',
  includeDescription: true,
  autoMode: 'filtered',
  autoWorkspaceIds: [],
  autoTags: ['씨앗'],
  linkDailyNote: true,
  dailyFolder: '02.Daily',
  dailyFilePattern: '{YYYY-MM-DD}.md',
  dailySectionHeading: '## 오늘의 씨앗',
};
