import { describe, expect, it } from 'vitest';
import {
  compareSemver,
  isNewerVersion,
  normalizeVersion,
  pickAndroidApkAsset,
} from '@/domain/services/semver';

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
