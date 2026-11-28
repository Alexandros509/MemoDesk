import {
  DEFAULT_APPEARANCE,
  type AppearanceSettings,
  type Memo,
  type MemoDeskBackup,
  type SavedLayoutPreset,
  type Workspace,
} from '../models/types';

export function serializeBackup(params: {
  memos: Memo[];
  workspaces: Workspace[];
  savedLayouts: SavedLayoutPreset[];
  settings: AppearanceSettings;
  exportedAt?: string;
}): string {
  const payload: MemoDeskBackup = {
    schemaVersion: 1,
    app: 'MemoDesk',
    exportedAt: params.exportedAt ?? new Date().toISOString(),
    memos: params.memos,
    workspaces: params.workspaces,
    savedLayouts: params.savedLayouts,
    settings: params.settings,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseAndValidateBackup(rawJson: string): MemoDeskBackup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('올바른 JSON 형식이 아닙니다.');
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('백업 데이터 구조가 올바르지 않습니다.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.app !== 'MemoDesk' || obj.schemaVersion !== 1) {
    throw new Error('지원하지 않는 MemoDesk 백업 버전입니다.');
  }
  if (!Array.isArray(obj.memos) || !Array.isArray(obj.workspaces)) {
    throw new Error('메모 또는 작업공간 목록이 누락되었습니다.');
  }

  for (const item of obj.memos) {
    if (
      typeof item !== 'object' ||
      item === null ||
      typeof (item as Record<string, unknown>).id !== 'string' ||
      typeof (item as Record<string, unknown>).contentMd !== 'string'
    ) {
      throw new Error('손상된 메모 항목이 포함되어 있습니다.');
    }
  }

  for (const ws of obj.workspaces) {
    if (
      typeof ws !== 'object' ||
      ws === null ||
      typeof (ws as Record<string, unknown>).id !== 'string' ||
      typeof (ws as Record<string, unknown>).name !== 'string' ||
      typeof (ws as Record<string, unknown>).layout !== 'object'
    ) {
      throw new Error('손상된 작업공간 항목이 포함되어 있습니다.');
    }
  }

  const savedLayouts = Array.isArray(obj.savedLayouts)
    ? (obj.savedLayouts as SavedLayoutPreset[])
    : [];

  const settings: AppearanceSettings =
    typeof obj.settings === 'object' && obj.settings !== null
      ? { ...DEFAULT_APPEARANCE, ...(obj.settings as Partial<AppearanceSettings>) }
      : { ...DEFAULT_APPEARANCE };

  return {
    schemaVersion: 1,
    app: 'MemoDesk',
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    memos: obj.memos as Memo[],
    workspaces: obj.workspaces as Workspace[],
    savedLayouts,
    settings,
  };
}
