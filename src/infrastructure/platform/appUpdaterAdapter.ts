import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type {
  AvailableUpdate,
  UpdateInstallProgress,
  UpdatePlatform,
} from '@/domain/models/types';
import type { AppUpdaterPort } from '@/domain/ports';
import {
  APP_VERSION,
  GITHUB_LATEST_RELEASE_API,
  GITHUB_RELEASES_PAGE_URL,
  isNewerVersion,
  normalizeVersion,
  pickAndroidApkAsset,
  type ReleaseAssetLike,
} from '@/domain/services/semver';

interface ApkUpdaterPluginContract {
  readLatestManifest(): Promise<{ version?: unknown; notes?: unknown; pub_date?: unknown }>;
  downloadAndInstall(options: { url: string }): Promise<{
    status: 'installer-launched' | 'permission-required';
  }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (data: { percent: number }) => void,
  ): Promise<PluginListenerHandle>;
}

const ApkUpdater = registerPlugin<ApkUpdaterPluginContract>('ApkUpdater');

function detectPlatform(): UpdatePlatform {
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    return 'tauri';
  }
  try {
    if (Capacitor.isNativePlatform()) {
      return 'android';
    }
  } catch {
    // Fallback to web
  }
  return 'web';
}

interface GitHubReleaseResponse {
  tag_name?: string;
  body?: string;
  published_at?: string;
  html_url?: string;
  assets?: ReleaseAssetLike[];
}

interface TauriUpdateHandle {
  version: string;
  body?: string;
  date?: string;
  downloadAndInstall: (
    onEvent?: (event: {
      event: 'Started' | 'Progress' | 'Finished';
      data: { contentLength?: number; chunkLength?: number };
    }) => void,
  ) => Promise<void>;
}

export class CrossPlatformUpdaterAdapter implements AppUpdaterPort {
  readonly currentVersion = APP_VERSION;
  readonly platform: UpdatePlatform = detectPlatform();
  private pendingTauriUpdate: TauriUpdateHandle | null = null;

  async checkForUpdate(): Promise<AvailableUpdate | null> {
    if (this.platform === 'tauri') {
      const { check } = await import('@tauri-apps/plugin-updater');
      const update = (await check()) as unknown as TauriUpdateHandle | null;
      if (!update || !isNewerVersion(update.version, this.currentVersion)) {
        this.pendingTauriUpdate = null;
        return null;
      }
      this.pendingTauriUpdate = update;
      return {
        currentVersion: this.currentVersion,
        latestVersion: normalizeVersion(update.version),
        notes: update.body ?? '',
        publishedAt: update.date ?? null,
        downloadUrl: null,
        releaseUrl: GITHUB_RELEASES_PAGE_URL,
        platform: 'tauri',
      };
    }

    if (this.platform === 'android') {
      // Native HTTP follows GitHub asset redirects without WebView CORS restrictions.
      const manifest = await ApkUpdater.readLatestManifest();
      const version = manifest?.version;
      if (typeof version !== 'string' || !/^v?\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(version)) {
        throw new Error('업데이트 정보의 버전이 올바르지 않습니다.');
      }
      const latestVersion = normalizeVersion(version);
      if (!isNewerVersion(latestVersion, this.currentVersion)) return null;
      // The published manifest contains desktop assets only. Keep the APK
      // pinned to the same release and filename enforced by verify-release.py.
      const tag = `v${latestVersion}`;
      const releases = GITHUB_RELEASES_PAGE_URL.replace(/\/latest$/, '');
      return {
        currentVersion: this.currentVersion,
        latestVersion,
        notes: typeof manifest.notes === 'string' ? manifest.notes : '',
        publishedAt: typeof manifest.pub_date === 'string' ? manifest.pub_date : null,
        downloadUrl: `${releases}/download/${tag}/MemoDesk-${tag}-android.apk`,
        releaseUrl: `${releases}/tag/${tag}`,
        platform: 'android',
      };
    }

    // Browser only: release assets do not provide WebView/browser CORS access.
    const response = await fetch(GITHUB_LATEST_RELEASE_API, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (response.status === 404) {
      return null;
    }
    if (!response.ok) {
      throw new Error(`업데이트 확인 실패 (HTTP ${response.status})`);
    }
    const release = (await response.json()) as GitHubReleaseResponse;
    const tag = release.tag_name;
    if (!tag || !isNewerVersion(tag, this.currentVersion)) {
      return null;
    }

    const apkUrl = pickAndroidApkAsset(release.assets ?? []);
    return {
      currentVersion: this.currentVersion,
      latestVersion: normalizeVersion(tag),
      notes: release.body ?? '',
      publishedAt: release.published_at ?? null,
      downloadUrl: apkUrl,
      releaseUrl: release.html_url ?? GITHUB_RELEASES_PAGE_URL,
      platform: this.platform,
    };
  }

  async downloadAndInstall(
    update: AvailableUpdate,
    onProgress?: (progress: UpdateInstallProgress) => void,
  ): Promise<void> {
    if (this.platform === 'tauri') {
      const handle = this.pendingTauriUpdate;
      if (!handle) {
        const refreshed = await this.checkForUpdate();
        if (!refreshed || !this.pendingTauriUpdate) {
          throw new Error('설치할 업데이트 패키지를 찾지 못했습니다.');
        }
      }
      const activeHandle = this.pendingTauriUpdate!;
      let totalBytes = 0;
      let downloadedBytes = 0;

      await activeHandle.downloadAndInstall((ev) => {
        if (ev.event === 'Started') {
          totalBytes = ev.data.contentLength ?? 0;
          downloadedBytes = 0;
          onProgress?.({ phase: 'downloading', percent: 0 });
        } else if (ev.event === 'Progress') {
          downloadedBytes += ev.data.chunkLength ?? 0;
          const pct =
            totalBytes > 0
              ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100))
              : 50;
          onProgress?.({ phase: 'downloading', percent: pct });
        } else if (ev.event === 'Finished') {
          onProgress?.({ phase: 'installing' });
        }
      });

      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('relaunch_app');
      return;
    }

    if (this.platform === 'android') {
      if (!update.downloadUrl) {
        if (typeof window !== 'undefined') {
          window.open(update.releaseUrl, '_blank', 'noopener,noreferrer');
        }
        return;
      }

      onProgress?.({ phase: 'downloading', percent: 0 });
      const listener = await ApkUpdater.addListener('downloadProgress', ({ percent }) => {
        onProgress?.({ phase: 'downloading', percent });
      });

      try {
        const res = await ApkUpdater.downloadAndInstall({ url: update.downloadUrl });
        if (res.status === 'permission-required') {
          onProgress?.({
            phase: 'permission-required',
            message:
              'Android 설정에서 MemoDesk의 "이 출처 허용"을 켠 뒤 돌아와서 업데이트 버튼을 한 번 더 눌러 주세요.',
          });
          return;
        }
        onProgress?.({ phase: 'installing' });
      } finally {
        await listener.remove();
      }
      return;
    }

    // Web browser fallback: open GitHub release page
    if (typeof window !== 'undefined') {
      window.open(update.releaseUrl, '_blank', 'noopener,noreferrer');
    }
  }
}
