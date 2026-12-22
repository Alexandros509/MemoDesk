import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// In-memory Firestore: path -> document. `beforeRead` runs while a collection read is in flight.
const cloud = vi.hoisted(() => ({
  docs: new Map<string, unknown>(),
  beforeRead: null as null | (() => Promise<void>),
}));

vi.mock('firebase/firestore', () => {
  const join = (parts: unknown[]) =>
    parts.map((p) => (typeof p === 'string' ? p : (p as { path?: string }).path)).filter(Boolean).join('/');
  const snapshot = (path: string) => ({
    exists: () => cloud.docs.has(path),
    data: () => structuredClone(cloud.docs.get(path)),
  });
  return {
    collection: (...parts: unknown[]) => ({ path: join(parts) }),
    doc: (...parts: unknown[]) => ({ path: join(parts) }),
    getDoc: async (ref: { path: string }) => snapshot(ref.path),
    getDocs: async (ref: { path: string }) => {
      const docs = [...cloud.docs.keys()].filter((k) => k.startsWith(`${ref.path}/`)).map(snapshot);
      if (ref.path.endsWith('/memos')) await cloud.beforeRead?.();
      return { docs };
    },
    setDoc: async (ref: { path: string }, value: unknown) => {
      cloud.docs.set(ref.path, structuredClone(value));
    },
    deleteDoc: async (ref: { path: string }) => {
      cloud.docs.delete(ref.path);
    },
    onSnapshot: () => () => undefined,
  };
});
vi.mock('@/infrastructure/sync/firebaseRuntime', () => ({ ensureFirebaseInstances: () => ({ db: {} }) }));

import { configureMemoDeskPorts, useMemoDeskStore } from '@/application/store/useMemoDeskStore';
import type { AuthUser, FirebaseConfigInput, Memo } from '@/domain/models/types';
import type { AuthPort, VaultExportPort } from '@/domain/ports';
import { asDeviceId, asMemoId, asRevision } from '@/domain/value-objects/ids';
import { MemoDeskDexieDb } from '@/infrastructure/persistence/dexieDb';
import {
  DexieAccountDataAdapter,
  DexieExportLedgerAdapter,
  DexieLayoutPresetRepository,
  DexieMemoRepository,
  DexieOutboxAdapter,
  DexieRemoteApplyAdapter,
  DexieSettingsRepository,
  DexieSyncMetaAdapter,
  DexieWorkspaceRepository,
} from '@/infrastructure/persistence/dexieRepositories';
import { FirebaseSyncAdapter } from '@/infrastructure/sync/firebaseSyncAdapter';

class FakeAuth implements AuthPort {
  config: FirebaseConfigInput | null = null;
  user: AuthUser | null = null;
  private listeners = new Set<(user: AuthUser | null) => void>();
  isConfigured() { return this.config !== null; }
  getConfig() { return this.config; }
  async saveConfig(config: FirebaseConfigInput) { this.config = config; }
  async clearConfig() { this.config = null; this.become(null); }
  getCurrentUser() { return this.user; }
  onAuthStateChanged(listener: (user: AuthUser | null) => void) {
    this.listeners.add(listener);
    listener(this.user);
    return () => this.listeners.delete(listener);
  }
  async signInWithGoogle() { return this.user!; }
  async signOut() { this.become(null); }
  become(uid: string | null) {
    this.user = uid ? { uid, email: null, displayName: uid, photoURL: null } : null;
    for (const cb of this.listeners) cb(this.user);
  }
}

const state = () => useMemoDeskStore.getState();
const memoId = asMemoId('memo-seed-1');
const cloudMemo = (uid: string, id: string = memoId) => cloud.docs.get(`users/${uid}/memos/${id}`) as Memo | undefined;
const cloudText = (uid: string) => JSON.stringify([...cloud.docs].filter(([k]) => k.startsWith(`users/${uid}/`)));

describe('account separation and edits during sync', () => {
  let db: MemoDeskDexieDb;
  let auth: FakeAuth;
  const writeVaultNote = vi.fn<VaultExportPort['writeVaultNote']>();

  const signIn = async (uid: string) => {
    auth.become(uid);
    await vi.waitFor(async () => {
      expect((await db.accountState.get('owner'))?.uid).toBe(uid);
      expect(state().initialized).toBe(true);
      expect(state().syncStatus).toBe('synced');
    });
  };
  const editRemotely = (uid: string, contentMd: string) => {
    const memo = cloudMemo(uid)!;
    cloud.docs.set(`users/${uid}/memos/${memoId}`, {
      ...memo,
      contentMd,
      revision: asRevision((memo.revision as number) + 1),
      updatedAt: Date.now() + 1000,
      updatedByDevice: asDeviceId('other-device'),
    });
  };

  beforeEach(async () => {
    cloud.docs.clear();
    cloud.beforeRead = null;
    db = new MemoDeskDexieDb(`Race_${Math.random().toString(36).slice(2)}`);
    auth = new FakeAuth();
    const shared = {
      memoRepo: new DexieMemoRepository(db),
      workspaceRepo: new DexieWorkspaceRepository(db),
      presetRepo: new DexieLayoutPresetRepository(db),
      settingsRepo: new DexieSettingsRepository(db),
      outbox: new DexieOutboxAdapter(db),
      syncMeta: new DexieSyncMetaAdapter(db),
    };
    configureMemoDeskPorts({
      ...shared,
      accountData: new DexieAccountDataAdapter(db),
      exportLedger: new DexieExportLedgerAdapter(db),
      vaultExport: {
        supportsDirectVault: true,
        pickVaultFolder: async () => null,
        writeVaultNote,
        appendDailySeedLink: async () => 'linked',
        openInObsidian: async () => undefined,
        exportSingleMarkdown: async () => 'downloaded',
        exportZipArchive: async () => undefined,
      },
      auth,
      sync: new FirebaseSyncAdapter({ ...shared, remoteApply: new DexieRemoteApplyAdapter(db) }),
      platform: {
        isDesktopNative: false,
        isMobileNative: false,
        startDrag: async () => undefined,
        minimize: async () => undefined,
        toggleMaximize: async () => false,
        isMaximized: async () => false,
        toggleFullscreen: async () => false,
        onWindowStateChange: () => () => undefined,
        onHardwareBackButton: () => () => undefined,
        hideToTray: async () => undefined,
        setAlwaysOnTop: async () => undefined,
      },
      backup: { downloadJson: async () => undefined },
      updater: { currentVersion: '0', platform: 'web', checkForUpdate: async () => null, downloadAndInstall: async () => undefined },
    });
    await state().bootstrap();
  });

  it('keeps each account to its own cloud and restores local data on return', async () => {
    await state().updateMemo(memoId, { contentMd: 'secret of A' });
    await signIn('A');
    expect(cloudMemo('A')!.contentMd).toBe('secret of A');

    await state().signOut();
    await state().updateMemo(memoId, { contentMd: 'A offline edit' });
    await signIn('B');
    expect(cloudText('B')).not.toContain('secret of A');
    expect(cloudText('B')).not.toContain('A offline edit');
    expect(state().memos[memoId]!.contentMd).not.toContain('A offline');
    await state().updateMemo(memoId, { contentMd: 'B note' });

    // Straight from B to A, without signing out first.
    await signIn('A');
    expect(state().memos[memoId]!.contentMd).toBe('A offline edit');
    expect(cloudMemo('A')!.contentMd).toBe('A offline edit');
    expect(cloudText('A')).not.toContain('B note');

    await signIn('B');
    expect(state().memos[memoId]!.contentMd).toBe('B note');
  });

  it('does not let a sync still running for A write into B', async () => {
    await signIn('A');
    editRemotely('A', 'late A data');
    let release!: () => void;
    let reading!: () => void;
    const started = new Promise<void>((r) => { reading = r; });
    cloud.beforeRead = () => { reading(); return new Promise((r) => { release = r; }); };
    const sync = state().triggerSync();
    await started;
    cloud.beforeRead = null;
    await signIn('B');
    release();
    await sync;
    expect(JSON.stringify(await db.memos.toArray())).not.toContain('late A data');
    expect(JSON.stringify(state().memos)).not.toContain('late A data');
    expect(cloudText('B')).not.toContain('late A data');
  });

  it('carries memos over after the Firebase settings were reset', async () => {
    await state().updateMemo(memoId, { contentMd: 'moving house' });
    await signIn('old-project');
    await state().clearFirebaseConfig();
    await signIn('new-project');
    expect(cloudMemo('new-project')!.contentMd).toBe('moving house');
  });

  it('reports a conflict for an edit made while the remote copy was downloading', async () => {
    await signIn('A');
    editRemotely('A', 'remote text');
    cloud.beforeRead = async () => {
      cloud.beforeRead = null;
      await state().updateMemo(memoId, { contentMd: 'typed during sync' });
    };
    await state().triggerSync();
    expect(state().memos[memoId]!.contentMd).toBe('typed during sync');
    expect((await db.memos.get(memoId))!.contentMd).toBe('typed during sync');
    expect(state().activeConflict?.remoteMemo.contentMd).toBe('remote text');
    expect(cloudMemo('A')!.contentMd).toBe('remote text');
  });

  it('reports a conflict for an edit made while the remote copy is being applied', async () => {
    await signIn('A');
    editRemotely('A', 'remote text');
    let writing: Promise<void> | undefined;
    const apply = DexieRemoteApplyAdapter.prototype.apply;
    const spy = vi.spyOn(DexieRemoteApplyAdapter.prototype, 'apply').mockImplementation(async function (this: DexieRemoteApplyAdapter, change, op) {
      const applied = await apply.call(this, change, op);
      if (change.entityId === memoId) writing = state().updateMemo(memoId, { contentMd: 'typed at the last moment' });
      return applied;
    });
    await state().triggerSync();
    spy.mockRestore();
    await writing;
    await state().triggerSync();
    expect(state().memos[memoId]!.contentMd).toBe('typed at the last moment');
    expect(state().activeConflict?.remoteMemo.contentMd).toBe('remote text');
    expect(cloudMemo('A')!.contentMd).toBe('remote text');
  });

  it('finishes the first sync when a theme and a preset were changed before signing in', async () => {
    await signIn('A');
    await signIn('B');
    const theme = state().settings.theme === 'dark' ? 'light' : 'dark';
    // A fresh device: untouched seed, never synced, with only settings and preset changes waiting.
    await db.delete();
    await db.open();
    auth.become(null);
    await state().bootstrap();
    editRemotely('A', 'cloud memo');
    await state().updateSettings({ theme });
    const preset = { ...(await new DexieLayoutPresetRepository(db).getAll())[0]!, id: 'preset-mine' as never, name: 'mine' };
    await db.presets.put(preset);
    await db.outbox.put({ id: 'preset:preset-mine', entityType: 'preset', entityId: 'preset-mine', op: 'upsert', createdAt: 1, retryCount: 0 });
    await signIn('A');
    expect(state().memos[memoId]!.contentMd).toBe('cloud memo');
    expect(state().settings.theme).toBe(theme);
    expect(state().savedLayouts.some((p) => p.id === preset.id)).toBe(true);
    expect(cloudText('A')).toContain('preset-mine');
    expect(await db.outbox.count()).toBe(0);
  });

  it('blocks writes from another tab that still shows the previous account', async () => {
    await signIn('A');
    const otherDb = new MemoDeskDexieDb(db.name);
    const reload = vi.fn();
    new DexieAccountDataAdapter(otherDb, reload);
    const switching = new DexieAccountDataAdapter(db, () => undefined);
    const stale = (await otherDb.memos.get(memoId))!;
    await switching.switchTo('B', { memos: [], workspaces: [], savedLayouts: [] });
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    await expect(new DexieMemoRepository(otherDb).upsert(stale)).rejects.toThrow();
    expect(await db.memos.count()).toBe(0);
  });

  it('keeps Obsidian export records with the account that wrote the notes', async () => {
    await signIn('A');
    await db.vaultExportLedger.put({ key: 'v:seed', vaultId: 'v', memoId } as never);
    await signIn('B');
    expect(await db.vaultExportLedger.count()).toBe(0);
    await signIn('A');
    expect((await db.vaultExportLedger.get('v:seed'))?.memoId).toBe(memoId);
  });

  it.each(['one memo', 'all of today'])('finishes a running Obsidian export (%s) before switching accounts', async (kind) => {
    await signIn('A');
    state().updateObsidianConfig({ vaultPath: 'C:/vault', enabled: true, linkDailyNote: false });
    await state().updateMemo(memoId, { contentMd: 'A text' });
    let finish!: () => void;
    writeVaultNote.mockReset();
    writeVaultNote.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => { finish = resolve; });
      return { status: 'created', relativePath: 'from-A.md', contentHash: 'hash-A' };
    });
    const exporting = kind === 'one memo' ? state().exportMemoToObsidian(memoId) : state().exportTodayToObsidian();
    const queued = state().exportMemoToObsidian(asMemoId('memo-seed-2'));
    await vi.waitFor(() => expect(writeVaultNote).toHaveBeenCalledOnce());

    auth.become('B');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect((await db.accountState.get('owner'))?.uid).toBe('A');
    finish();
    await exporting;
    expect(await queued).toBe('cancelled');
    await signIn('B');
    expect(writeVaultNote).toHaveBeenCalledOnce();
    expect(await db.vaultExportLedger.count()).toBe(0);
    expect(state().exportLedger).toEqual({});

    // The same memo id in B must not be written over the file that belongs to A.
    await state().updateMemo(memoId, { contentMd: 'B text' });
    writeVaultNote.mockResolvedValueOnce({ status: 'created', relativePath: 'from-B.md', contentHash: 'hash-B' });
    await state().exportMemoToObsidian(memoId);
    expect(writeVaultNote.mock.lastCall![0]).toMatchObject({ expectedHash: null });
    expect(writeVaultNote.mock.lastCall![0].relativePath).not.toBe('from-A.md');

    await signIn('A');
    expect(Object.values(state().exportLedger)).toMatchObject([{ relativePath: 'from-A.md', contentHash: 'hash-A' }]);
  });

  it('does not offer to overwrite a file of the previous account', async () => {
    await signIn('A');
    state().updateObsidianConfig({ vaultPath: 'C:/vault', enabled: true, linkDailyNote: false });
    await state().updateMemo(memoId, { contentMd: 'A text' });
    writeVaultNote.mockReset();
    writeVaultNote.mockResolvedValueOnce({ status: 'created', relativePath: 'from-A.md', contentHash: 'hash-A' });
    await state().exportMemoToObsidian(memoId);
    let finish!: () => void;
    writeVaultNote.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => { finish = resolve; });
      return { status: 'modified_in_obsidian', relativePath: 'from-A.md', contentHash: 'edited' };
    });
    await state().updateMemo(memoId, { contentMd: 'A text 2' });
    const exporting = state().exportMemoToObsidian(memoId);
    const queued = state().exportMemoToObsidian(asMemoId('memo-seed-2'));
    await vi.waitFor(() => expect(writeVaultNote).toHaveBeenCalledTimes(2));

    auth.become('B');
    await new Promise((resolve) => setTimeout(resolve, 50));
    finish();
    expect(await exporting).toBe('modified_in_obsidian');
    expect(await queued).toBe('cancelled');
    await vi.waitFor(async () => expect((await db.accountState.get('owner'))?.uid).toBe('B'));
    await vi.waitFor(() => expect(state().initialized).toBe(true));
    expect(state().pendingObsidianConflict).toBeNull();
    expect(state().toast?.message).toContain('Obsidian 내보내기는 취소');
  });

  it('keeps an offline theme change instead of the cloud copy', async () => {
    await signIn('A');
    await state().signOut();
    const theme = state().settings.theme === 'dark' ? 'light' : 'dark';
    await state().updateSettings({ theme });
    await signIn('A');
    expect(state().settings.theme).toBe(theme);
  });
});
