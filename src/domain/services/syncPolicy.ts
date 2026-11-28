import {
  DEFAULT_MOBILE_PREFS,
  DEFAULT_SYNC_POLICY,
  type MobileDevicePrefs,
  type SyncIntervalSec,
  type SyncPolicy,
} from '../models/types';

export const SYNC_INTERVAL_OPTIONS: ReadonlyArray<{ value: SyncIntervalSec; label: string }> = [
  { value: 0, label: '끄기' },
  { value: 15, label: '15초' },
  { value: 30, label: '30초' },
  { value: 60, label: '1분' },
  { value: 180, label: '3분' },
  { value: 300, label: '5분' },
];

export const SYNC_BLUR_DELAY_OPTIONS: ReadonlyArray<number> = [2, 3, 5, 10];

export type SyncPolicyPresetId = 'smart' | 'lifecycle' | 'manual' | 'custom';

export const SYNC_POLICY_PRESETS: Record<Exclude<SyncPolicyPresetId, 'custom'>, SyncPolicy> = {
  smart: {
    onBlur: true,
    blurDelaySec: 3,
    onLifecycle: true,
    intervalSec: 30,
    realtimePull: true,
  },
  lifecycle: {
    onBlur: false,
    blurDelaySec: 3,
    onLifecycle: true,
    intervalSec: 0,
    realtimePull: false,
  },
  manual: {
    onBlur: false,
    blurDelaySec: 3,
    onLifecycle: false,
    intervalSec: 0,
    realtimePull: false,
  },
};

const VALID_INTERVALS = new Set<number>([0, 15, 30, 60, 180, 300]);

export function normalizeSyncPolicy(raw: unknown): SyncPolicy {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SYNC_POLICY };
  const obj = raw as Record<string, unknown>;

  const rawInterval = typeof obj.intervalSec === 'number' ? obj.intervalSec : DEFAULT_SYNC_POLICY.intervalSec;
  const intervalSec = (VALID_INTERVALS.has(rawInterval) ? rawInterval : DEFAULT_SYNC_POLICY.intervalSec) as SyncIntervalSec;

  const rawDelay = typeof obj.blurDelaySec === 'number' && Number.isFinite(obj.blurDelaySec)
    ? Math.round(obj.blurDelaySec)
    : DEFAULT_SYNC_POLICY.blurDelaySec;
  const blurDelaySec = Math.max(1, Math.min(30, rawDelay));

  return {
    onBlur: typeof obj.onBlur === 'boolean' ? obj.onBlur : DEFAULT_SYNC_POLICY.onBlur,
    blurDelaySec,
    onLifecycle: typeof obj.onLifecycle === 'boolean' ? obj.onLifecycle : DEFAULT_SYNC_POLICY.onLifecycle,
    intervalSec,
    realtimePull: typeof obj.realtimePull === 'boolean' ? obj.realtimePull : DEFAULT_SYNC_POLICY.realtimePull,
  };
}

export function normalizeMobilePrefs(raw: unknown): MobileDevicePrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_MOBILE_PREFS };
  const obj = raw as Record<string, unknown>;
  return {
    autoFocusOnTap:
      typeof obj.autoFocusOnTap === 'boolean'
        ? obj.autoFocusOnTap
        : DEFAULT_MOBILE_PREFS.autoFocusOnTap,
  };
}

export function isManualOnlySyncPolicy(policy: SyncPolicy): boolean {
  return !policy.onBlur && !policy.onLifecycle && policy.intervalSec === 0 && !policy.realtimePull;
}

export function getSyncPolicyPresetId(policy: SyncPolicy): SyncPolicyPresetId {
  for (const id of ['smart', 'lifecycle', 'manual'] as const) {
    const p = SYNC_POLICY_PRESETS[id];
    if (
      policy.onBlur === p.onBlur &&
      policy.onLifecycle === p.onLifecycle &&
      policy.intervalSec === p.intervalSec &&
      policy.realtimePull === p.realtimePull &&
      (!policy.onBlur || policy.blurDelaySec === p.blurDelaySec)
    ) {
      return id;
    }
  }
  return 'custom';
}

export function describeSyncPolicy(policy: SyncPolicy): string {
  if (isManualOnlySyncPolicy(policy)) {
    return '수동 전용 (동기화 버튼 클릭 시에만)';
  }
  const parts: string[] = [];
  if (policy.onBlur) parts.push(`편집 종료 ${policy.blurDelaySec}초`);
  if (policy.onLifecycle) parts.push('앱 전환');
  if (policy.intervalSec > 0) {
    const opt = SYNC_INTERVAL_OPTIONS.find((o) => o.value === policy.intervalSec);
    parts.push(`${opt?.label ?? `${policy.intervalSec}초`} 주기`);
  }
  if (policy.realtimePull) parts.push('실시간 수신');
  return parts.join(' · ');
}
