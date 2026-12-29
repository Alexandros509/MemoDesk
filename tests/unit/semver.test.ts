import { afterEach, describe, expect, it, vi } from 'vitest';
import { CrossPlatformUpdaterAdapter } from '@/infrastructure/platform/appUpdaterAdapter';
import {
  compareSemver,
  isNewerVersion,
  normalizeVersion,
  pickAndroidApkAsset,
} from '@/domain/services/semver';

const readLatestManifest = vi.hoisted(() => vi.fn());
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true },
  registerPlugin: () => ({ readLatestManifest }),
}));

describe('Android release manifest', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses only the native manifest and pins the APK to the published version', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    readLatestManifest.mockResolvedValueOnce({
      version: 'v99.1.2', notes: '변경', pub_date: '2026-12-01T00:00:00Z',
      downloadUrl: 'https://example.com/bad.apk',
    });
    expect(await new CrossPlatformUpdaterAdapter().checkForUpdate()).toMatchObject({
      platform: 'android', latestVersion: '99.1.2', notes: '변경', publishedAt: '2026-12-01T00:00:00Z',
      downloadUrl: 'https://github.com/Alexandros509/MemoDesk/releases/download/v99.1.2/MemoDesk-v99.1.2-android.apk',
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not offer the installed version or a downgrade', async () => {
    const updater = new CrossPlatformUpdaterAdapter();
    for (const version of [updater.currentVersion, '0.0.1']) {
      readLatestManifest.mockResolvedValueOnce({ version });
      expect(await updater.checkForUpdate()).toBeNull();
    }
  });

  it('reports invalid manifests and HTTP failures instead of claiming the app is current', async () => {
    const updater = new CrossPlatformUpdaterAdapter();
    readLatestManifest.mockResolvedValueOnce({ version: '99.1.2/../evil' });
    await expect(updater.checkForUpdate()).rejects.toThrow('버전');
    readLatestManifest.mockRejectedValueOnce(new Error('HTTP 403'));
    await expect(updater.checkForUpdate()).rejects.toThrow('HTTP 403');
  });
});

describe('semver domain service', () => {
  it('normalizes version tags and compares semver accurately', () => {
    expect(normalizeVersion('v0.2.0')).toBe('0.2.0');
    expect(compareSemver('0.2.0', '0.1.0')).toBe(1);
    expect(compareSemver('v1.0.0', '0.9.9')).toBe(1);
    expect(compareSemver('0.1.0', 'v0.1.0')).toBe(0);
    expect(compareSemver('0.1.0', '0.2.0')).toBe(-1);
    expect(compareSemver('1.0.0', '1.0.0-rc.1')).toBe(1);
    expect(isNewerVersion('v0.1.1', '0.1.0')).toBe(true);
    expect(isNewerVersion('v0.1.0', '0.1.0')).toBe(false);
  });

  it('picks the Android APK download asset from GitHub release assets', () => {
    const url = pickAndroidApkAsset([
      { name: 'MemoDesk_0.2.0_x64-setup.exe', browser_download_url: 'https://example.com/a.exe' },
      { name: 'MemoDesk-v0.2.0-android.apk', browser_download_url: 'https://example.com/app.apk' },
      { name: 'SHA256SUMS.txt', browser_download_url: 'https://example.com/sha.txt' },
    ]);
    expect(url).toBe('https://example.com/app.apk');
    expect(pickAndroidApkAsset([])).toBeNull();
  });
});
