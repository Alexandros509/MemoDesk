import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { configureMemoDeskPorts } from './application/store/useMemoDeskStore';
import { BrowserBackupAdapter } from './infrastructure/backup/browserBackupAdapter';
import { defaultDexieDb } from './infrastructure/persistence/dexieDb';
import {
  DexieLayoutPresetRepository,
  DexieMemoRepository,
  DexieOutboxAdapter,
  DexieSettingsRepository,
  DexieSyncMetaAdapter,
  DexieWorkspaceRepository,
} from './infrastructure/persistence/dexieRepositories';
import { CrossPlatformUpdaterAdapter } from './infrastructure/platform/appUpdaterAdapter';
import { TauriOrWebWindowAdapter } from './infrastructure/platform/platformWindowAdapter';
import { FirebaseAuthAdapter } from './infrastructure/sync/firebaseAuthAdapter';
import { FirebaseSyncAdapter } from './infrastructure/sync/firebaseSyncAdapter';
import { App } from './presentation/App';
import './presentation/theme/styles.css';

// Composition root: bind concrete Infrastructure adapters to pure Domain ports
const memoRepo = new DexieMemoRepository(defaultDexieDb);
const workspaceRepo = new DexieWorkspaceRepository(defaultDexieDb);
const presetRepo = new DexieLayoutPresetRepository(defaultDexieDb);
const settingsRepo = new DexieSettingsRepository(defaultDexieDb);
const outbox = new DexieOutboxAdapter(defaultDexieDb);
const syncMeta = new DexieSyncMetaAdapter(defaultDexieDb);

configureMemoDeskPorts({
  memoRepo,
  workspaceRepo,
  presetRepo,
  settingsRepo,
  outbox,
  syncMeta,
  auth: new FirebaseAuthAdapter(),
  sync: new FirebaseSyncAdapter({
    memoRepo,
    workspaceRepo,
    presetRepo,
    settingsRepo,
    outbox,
    syncMeta,
  }),
  platform: new TauriOrWebWindowAdapter(),
  backup: new BrowserBackupAdapter(),
  updater: new CrossPlatformUpdaterAdapter(),
});

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
