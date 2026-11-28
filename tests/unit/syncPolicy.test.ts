import { describe, expect, it } from 'vitest';
import {
  describeSyncPolicy,
  getSyncPolicyPresetId,
  isManualOnlySyncPolicy,
  normalizeMobilePrefs,
  normalizeSyncPolicy,
  SYNC_POLICY_PRESETS,
} from '@/domain/services/syncPolicy';

describe('syncPolicy domain service', () => {
  it('recognizes presets and identifies manual-only policy accurately', () => {
    expect(getSyncPolicyPresetId(SYNC_POLICY_PRESETS.smart)).toBe('smart');
    expect(getSyncPolicyPresetId(SYNC_POLICY_PRESETS.lifecycle)).toBe('lifecycle');
    expect(getSyncPolicyPresetId(SYNC_POLICY_PRESETS.manual)).toBe('manual');

    expect(isManualOnlySyncPolicy(SYNC_POLICY_PRESETS.manual)).toBe(true);
    expect(isManualOnlySyncPolicy(SYNC_POLICY_PRESETS.smart)).toBe(false);
    expect(isManualOnlySyncPolicy(SYNC_POLICY_PRESETS.lifecycle)).toBe(false);

    const custom = { ...SYNC_POLICY_PRESETS.manual, intervalSec: 60 as const };
    expect(getSyncPolicyPresetId(custom)).toBe('custom');
    expect(isManualOnlySyncPolicy(custom)).toBe(false);
    expect(describeSyncPolicy(custom)).toContain('1분 주기');
    expect(describeSyncPolicy(SYNC_POLICY_PRESETS.manual)).toContain('수동 전용');
  });

  it('normalizes invalid persisted JSON safely to valid bounds and defaults', () => {
    const normalized = normalizeSyncPolicy({
      onBlur: false,
      blurDelaySec: 999,
      onLifecycle: 'bad',
      intervalSec: 42,
      realtimePull: false,
    });
    expect(normalized.onBlur).toBe(false);
    expect(normalized.blurDelaySec).toBe(30);
    expect(normalized.onLifecycle).toBe(true);
    expect(normalized.intervalSec).toBe(30);
    expect(normalized.realtimePull).toBe(false);

    expect(normalizeMobilePrefs(null)).toEqual({ autoFocusOnTap: false });
    expect(normalizeMobilePrefs({ autoFocusOnTap: true })).toEqual({ autoFocusOnTap: true });
  });
});
