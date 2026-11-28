declare const brand: unique symbol;

type Branded<T, B extends string> = T & { readonly [brand]: B };

export type MemoId = Branded<string, 'MemoId'>;
export type WorkspaceId = Branded<string, 'WorkspaceId'>;
export type LeafId = Branded<string, 'LeafId'>;
export type SplitId = Branded<string, 'SplitId'>;
export type LayoutPresetId = Branded<string, 'LayoutPresetId'>;
export type DeviceId = Branded<string, 'DeviceId'>;
export type Revision = Branded<number, 'Revision'>;

function randomSuffix(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10);
}

export const asMemoId = (raw: string): MemoId => raw as MemoId;
export const asWorkspaceId = (raw: string): WorkspaceId => raw as WorkspaceId;
export const asLeafId = (raw: string): LeafId => raw as LeafId;
export const asSplitId = (raw: string): SplitId => raw as SplitId;
export const asLayoutPresetId = (raw: string): LayoutPresetId => raw as LayoutPresetId;
export const asDeviceId = (raw: string): DeviceId => raw as DeviceId;
export const asRevision = (raw: number): Revision => Math.max(1, Math.floor(raw)) as Revision;

export const createMemoId = (): MemoId => asMemoId(`memo-${Date.now().toString(36)}-${randomSuffix()}`);
export const createWorkspaceId = (): WorkspaceId => asWorkspaceId(`ws-${Date.now().toString(36)}-${randomSuffix()}`);
export const createLeafId = (): LeafId => asLeafId(`leaf-${randomSuffix()}`);
export const createSplitId = (): SplitId => asSplitId(`split-${randomSuffix()}`);
export const createLayoutPresetId = (): LayoutPresetId => asLayoutPresetId(`preset-${randomSuffix()}`);
export const nextRevision = (rev: Revision): Revision => asRevision((rev as number) + 1);
