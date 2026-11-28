import { useEffect, useState } from 'react';
import { useMemoDeskStore } from '@/application/store/useMemoDeskStore';
import type { SyncIntervalSec, SyncStatus } from '@/domain/models/types';
import {
  describeSyncPolicy,
  getSyncPolicyPresetId,
  SYNC_BLUR_DELAY_OPTIONS,
  SYNC_INTERVAL_OPTIONS,
} from '@/domain/services/syncPolicy';
import { Icon } from '../icons/UntitledIcons';
import { Button } from '../ui/primitives';

const SYNC_STATUS_DESC: Record<SyncStatus, { label: string; ring: string; hint: string }> = {
  synced: {
    label: '동기화 완료',
    ring: 'presence-synced',
    hint: '모든 메모·보관함·휴지통·테마가 클라우드와 최신 상태입니다.',
  },
  syncing: {
    label: '동기화 중',
    ring: 'presence-syncing',
    hint: '변경사항을 Firebase Firestore와 주고받고 있습니다.',
  },
  local: {
    label: '기기에 저장됨',
    ring: 'presence-local',
    hint: '변경사항은 이 기기의 로컬 저장소(IndexedDB)에 안전하게 보관 중입니다.',
  },
  retry: {
    label: '재시도 필요',
    ring: 'presence-retry',
    hint: '클라우드 연결을 확인한 뒤 다시 시도해 주세요. 로컬 메모는 유실되지 않습니다.',
  },
};

function formatSyncTime(ts: number | null): string {
  if (!ts) return '기록 없음';
  return new Date(ts).toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function SyncAccountModal() {
  const open = useMemoDeskStore((s) => s.syncModalOpen);
  const setOpen = useMemoDeskStore((s) => s.setSyncModalOpen);
  const authUser = useMemoDeskStore((s) => s.authUser);
  const firebaseConfigured = useMemoDeskStore((s) => s.firebaseConfigured);
  const firebaseProjectId = useMemoDeskStore((s) => s.firebaseProjectId);
  const googleWebClientId = useMemoDeskStore((s) => s.googleWebClientId);
  const isMobileNative = useMemoDeskStore((s) => s.isMobileNative);
  const authLoading = useMemoDeskStore((s) => s.authLoading);
  const authError = useMemoDeskStore((s) => s.authError);
  const syncStatus = useMemoDeskStore((s) => s.syncStatus);
  const syncError = useMemoDeskStore((s) => s.syncError);
  const lastSyncedAt = useMemoDeskStore((s) => s.lastSyncedAt);
  const pendingSyncCount = useMemoDeskStore((s) => s.pendingSyncCount);
  const syncPolicy = useMemoDeskStore((s) => s.syncPolicy);
  const mobilePrefs = useMemoDeskStore((s) => s.mobilePrefs);
  const conflictCount = useMemoDeskStore((s) => s.conflictQueue.length);
  const appVersion = useMemoDeskStore((s) => s.appVersion);
  const availableUpdate = useMemoDeskStore((s) => s.availableUpdate);
  const updateChecking = useMemoDeskStore((s) => s.updateChecking);
  const updateProgress = useMemoDeskStore((s) => s.updateProgress);
  const updateError = useMemoDeskStore((s) => s.updateError);

  const saveFirebaseConfig = useMemoDeskStore((s) => s.saveFirebaseConfig);
  const clearFirebaseConfig = useMemoDeskStore((s) => s.clearFirebaseConfig);
  const signInWithGoogle = useMemoDeskStore((s) => s.signInWithGoogle);
  const signOut = useMemoDeskStore((s) => s.signOut);
  const triggerSync = useMemoDeskStore((s) => s.triggerSync);
  const updateSyncPolicy = useMemoDeskStore((s) => s.updateSyncPolicy);
  const applySyncPolicyPreset = useMemoDeskStore((s) => s.applySyncPolicyPreset);
  const updateMobilePrefs = useMemoDeskStore((s) => s.updateMobilePrefs);
  const checkForAppUpdate = useMemoDeskStore((s) => s.checkForAppUpdate);
  const installAvailableUpdate = useMemoDeskStore((s) => s.installAvailableUpdate);

  const [configDraft, setConfigDraft] = useState('');
  const [webClientIdDraft, setWebClientIdDraft] = useState('');
  const [editingConfig, setEditingConfig] = useState(false);

  useEffect(() => {
    if (!open) {
      setEditingConfig(false);
      return;
    }
    setWebClientIdDraft(googleWebClientId ?? '');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen, googleWebClientId]);

  if (!open) return null;

  const statusMeta = SYNC_STATUS_DESC[syncStatus];
  const showConfigEditor = !firebaseConfigured || editingConfig;
  const activePresetId = getSyncPolicyPresetId(syncPolicy);
  const isCompactViewport =
    isMobileNative || (typeof window !== 'undefined' && window.innerWidth < 768);
  const userInitial = (
    authUser?.displayName?.trim()?.[0] ??
    authUser?.email?.trim()?.[0] ??
    'G'
  ).toUpperCase();

  return (
    <div
      data-testid="sync-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sync-modal-title"
        className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--fg)] shadow-2xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-4 py-3">
          <div className="flex items-center gap-2">
            <Icon name="cloud" size={16} />
            <h2 id="sync-modal-title" className="text-sm font-semibold">
              Google 계정 · 클라우드 동기화
            </h2>
          </div>
          <Button size="icon" aria-label="닫기" onClick={() => setOpen(false)}>
            <Icon name="close" size={14} />
          </Button>
        </div>

        <div className="space-y-4 overflow-y-auto p-4 text-xs">
          {/* Fluent 2 Presence Sync Status Summary */}
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-muted)] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 font-semibold">
                <span className={`presence-ring ${statusMeta.ring}`} />
                <span>{statusMeta.label}</span>
              </span>
              <span className="text-[11px] text-[var(--fg-muted)]">
                마지막 동기화: {formatSyncTime(lastSyncedAt)}
              </span>
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-[var(--fg-muted)]">
              {statusMeta.hint}
            </p>
            {syncError && (
              <div
                data-testid="sync-error-banner"
                className="mt-2 rounded-md border border-red-500/35 bg-red-500/10 px-2.5 py-2 text-[11.5px] text-red-600 dark:text-red-300"
              >
                {syncError}
              </div>
            )}
            {conflictCount > 0 && (
              <div className="mt-2 flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11.5px] text-amber-700 dark:text-amber-300">
                <Icon name="alert" size={13} />
                <span>해결 대기 중인 동시 수정 충돌 {conflictCount}건이 있습니다.</span>
              </div>
            )}
          </div>

          {/* Signed-in Account View */}
          {authUser ? (
            <div className="space-y-3">
              <div className="flex items-center gap-3 rounded-lg border border-[var(--border)] p-3">
                {authUser.photoURL ? (
                  <img
                    src={authUser.photoURL}
                    alt={authUser.displayName ?? 'Google 프로필'}
                    className="h-9 w-9 rounded-full border border-[var(--border)] object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-sm font-semibold text-[var(--primary-fg)]">
                    {userInitial}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold">
                    {authUser.displayName || 'Google 사용자'}
                  </div>
                  <div className="truncate text-[11.5px] text-[var(--fg-muted)]">
                    {authUser.email}
                  </div>
                  {firebaseProjectId && (
                    <div className="mt-0.5 text-[10.5px] text-[var(--fg-muted)]">
                      프로젝트: <span className="font-mono">{firebaseProjectId}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="primary"
                    size="md"
                    disabled={syncStatus === 'syncing'}
                    data-testid="sync-now-btn"
                    onClick={() => void triggerSync({ pullRemote: true, showFeedback: true })}
                  >
                    <Icon name="restore" size={13} />
                    <span>
                      {syncStatus === 'syncing'
                        ? '동기화 중...'
                        : pendingSyncCount > 0
                          ? `지금 동기화 (${pendingSyncCount})`
                          : '지금 동기화'}
                    </span>
                  </Button>
                  <Button
                    variant="outline"
                    size="md"
                    data-testid="sign-out-btn"
                    onClick={() => void signOut()}
                  >
                    로그아웃
                  </Button>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingConfig((v) => !v)}
                  className="cursor-pointer text-[11px] text-[var(--fg-muted)] underline-offset-2 hover:text-[var(--fg)] hover:underline"
                >
                  {editingConfig ? '설정 닫기' : 'Firebase 설정 변경'}
                </button>
              </div>
            </div>
          ) : (
            /* Signed-out View */
            firebaseConfigured &&
            !editingConfig && (
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2">
                  <span className="text-[11.5px] text-[var(--fg-muted)]">
                    연결된 Firebase 프로젝트:{' '}
                    <strong className="font-mono text-[var(--fg)]">{firebaseProjectId}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingConfig(true)}
                    className="cursor-pointer text-[11px] text-[var(--fg-muted)] hover:text-[var(--fg)] hover:underline"
                  >
                    수정
                  </button>
                </div>

                <Button
                  variant="primary"
                  size="md"
                  disabled={authLoading}
                  data-testid="google-signin-btn"
                  className="w-full justify-center"
                  onClick={() => void signInWithGoogle()}
                >
                  <Icon name="cloud" size={14} />
                  <span>
                    {authLoading
                      ? isMobileNative
                        ? 'Google 계정 선택 창 대기 중...'
                        : '브라우저에서 Google 로그인 대기 중...'
                      : 'Google 계정으로 로그인'}
                  </span>
                </Button>

                <p className="text-[11px] leading-relaxed text-[var(--fg-muted)]">
                  {isMobileNative
                    ? 'Android 네이티브 Google 계정 선택 창을 통해 안전하게 로그인합니다.'
                    : 'PC 앱에서는 기본 브라우저가 열려 안전하게 Google 인증을 완료한 뒤 자동으로 MemoDesk에 연결됩니다.'}
                </p>

                {authError && (
                  <div
                    data-testid="auth-error-banner"
                    className="rounded-md border border-red-500/35 bg-red-500/10 px-2.5 py-2 text-[11.5px] text-red-600 dark:text-red-300"
                  >
                    {authError}
                  </div>
                )}
              </div>
            )
          )}

          {/* Firebase Config Setup / Editor */}
          {showConfigEditor && (
            <div className="space-y-2.5 border-t border-[var(--border)] pt-3">
              <div className="font-semibold text-[12.5px]">
                {firebaseConfigured ? 'Firebase 프로젝트 설정 변경' : 'Firebase 프로젝트 연결 (최초 1회)'}
              </div>
              <ol className="list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-[var(--fg-muted)]">
                <li>Firebase 콘솔에서 웹 앱 추가 후 <code className="font-mono">firebaseConfig</code> 복사</li>
                <li>Authentication → Sign-in method에서 <strong>Google</strong> 활성화</li>
                <li>Firestore Database 생성 후 프로젝트의 <code className="font-mono">firestore.rules</code> 적용</li>
              </ol>

              <textarea
                data-testid="firebase-config-input"
                rows={5}
                value={configDraft}
                onChange={(e) => setConfigDraft(e.target.value)}
                placeholder={'const firebaseConfig = {\n  apiKey: "...",\n  authDomain: "my-project.firebaseapp.com",\n  projectId: "my-project",\n  appId: "1:...:web:..."\n};'}
                className="w-full resize-none rounded-lg border border-[var(--border)] bg-[var(--bg-canvas)] p-2.5 font-mono text-[11px] text-[var(--fg)] outline-none focus:border-[var(--fg)]"
              />

              <div className="space-y-1">
                <label
                  htmlFor="google-web-client-id-input"
                  className="block text-[11px] font-medium text-[var(--fg-muted)]"
                >
                  Android 네이티브 로그인용 Google 웹 클라이언트 ID{' '}
                  <span className="opacity-75">{isMobileNative ? '(Android 필수)' : '(PC는 선택)'}</span>
                </label>
                <input
                  id="google-web-client-id-input"
                  data-testid="google-web-client-id-input"
                  type="text"
                  value={webClientIdDraft}
                  onChange={(e) => setWebClientIdDraft(e.target.value)}
                  placeholder="1234567890-xxxx.apps.googleusercontent.com"
                  className="h-8 w-full rounded-md border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 font-mono text-[11px] text-[var(--fg)] outline-none focus:border-[var(--fg)]"
                />
              </div>

              {authError && (
                <div
                  data-testid="auth-error-banner"
                  className="rounded-md border border-red-500/35 bg-red-500/10 px-2.5 py-2 text-[11.5px] text-red-600 dark:text-red-300"
                >
                  {authError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="primary"
                    size="md"
                    data-testid="save-firebase-config-btn"
                    onClick={async () => {
                      const ok = await saveFirebaseConfig(configDraft, webClientIdDraft);
                      if (ok) {
                        setConfigDraft('');
                        setEditingConfig(false);
                      }
                    }}
                  >
                    Firebase 연결 저장
                  </Button>
                  {editingConfig && (
                    <Button variant="outline" size="md" onClick={() => setEditingConfig(false)}>
                      취소
                    </Button>
                  )}
                </div>

                {firebaseConfigured && (
                  <Button
                    variant="dangerGhost"
                    size="sm"
                    onClick={() => {
                      void clearFirebaseConfig();
                      setEditingConfig(false);
                    }}
                  >
                    설정 초기화
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Per-Device Sync Policy Settings (Independent per PC / Mobile) */}
          <div
            data-testid="sync-policy-section"
            className="space-y-2.5 border-t border-[var(--border)] pt-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[12.5px]">동기화 타이밍 (이 기기 전용)</span>
              <span className="text-[10.5px] text-[var(--fg-muted)]">PC·모바일 독립 저장</span>
            </div>

            <div className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--bg-muted)] p-0.5">
              {(
                [
                  { id: 'smart', label: '스마트 권장' },
                  { id: 'lifecycle', label: '앱 전환 시만' },
                  { id: 'manual', label: '완전 수동' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`sync-preset-${preset.id}`}
                  onClick={() => applySyncPolicyPreset(preset.id)}
                  className={`h-7 cursor-pointer rounded-md text-[11px] font-medium transition-all ${
                    activePresetId === preset.id
                      ? 'bg-[var(--bg-surface)] font-semibold text-[var(--fg)] shadow-2xs'
                      : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--bg-canvas)] p-2.5 text-[11.5px]">
              <div className="flex items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 select-none">
                  <input
                    type="checkbox"
                    data-testid="sync-toggle-onblur"
                    checked={syncPolicy.onBlur}
                    onChange={(e) => updateSyncPolicy({ onBlur: e.target.checked })}
                    className="h-3.5 w-3.5 accent-[var(--primary)]"
                  />
                  <span>편집 종료(포커스 해제) 시 자동 업로드</span>
                </label>
                {syncPolicy.onBlur && (
                  <select
                    aria-label="포커스 해제 지연 시간"
                    value={syncPolicy.blurDelaySec}
                    onChange={(e) => updateSyncPolicy({ blurDelaySec: Number(e.target.value) })}
                    className="h-6 rounded border border-[var(--border)] bg-[var(--bg-surface)] px-1.5 text-[11px] text-[var(--fg)] outline-none"
                  >
                    {SYNC_BLUR_DELAY_OPTIONS.map((sec) => (
                      <option key={sec} value={sec}>
                        {sec}초 후
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <label className="flex cursor-pointer items-center gap-2 select-none">
                <input
                  type="checkbox"
                  data-testid="sync-toggle-lifecycle"
                  checked={syncPolicy.onLifecycle}
                  onChange={(e) => updateSyncPolicy({ onLifecycle: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[var(--primary)]"
                />
                <span>앱 열기 · 백그라운드/종료 전환 시 동기화</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 select-none">
                <input
                  type="checkbox"
                  data-testid="sync-toggle-realtime"
                  checked={syncPolicy.realtimePull}
                  onChange={(e) => updateSyncPolicy({ realtimePull: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[var(--primary)]"
                />
                <span>다른 기기 변경사항 실시간 자동 수신</span>
              </label>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[var(--fg-muted)]">주기적 자동 동기화</span>
                <select
                  data-testid="sync-interval-select"
                  aria-label="주기적 자동 동기화 간격"
                  value={syncPolicy.intervalSec}
                  onChange={(e) =>
                    updateSyncPolicy({ intervalSec: Number(e.target.value) as SyncIntervalSec })
                  }
                  className="h-6 rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 text-[11px] text-[var(--fg)] outline-none"
                >
                  {SYNC_INTERVAL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="text-[10.5px] text-[var(--fg-muted)]">
              현재 동작: <strong className="text-[var(--fg)]">{describeSyncPolicy(syncPolicy)}</strong>
              <br />
              * 로컬 기기 저장은 설정과 무관하게 항상 즉시 이루어집니다.
            </div>
          </div>

          {/* Per-Device Mobile Editing Preference */}
          {isCompactViewport && (
            <div
              data-testid="mobile-prefs-section"
              className="space-y-2 border-t border-[var(--border)] pt-3"
            >
              <div className="font-semibold text-[12.5px]">모바일 편집 설정 (이 기기 전용)</div>
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-canvas)] p-2.5 text-[11.5px] select-none">
                <input
                  type="checkbox"
                  data-testid="mobile-autofocus-toggle"
                  checked={mobilePrefs.autoFocusOnTap}
                  onChange={(e) => updateMobilePrefs({ autoFocusOnTap: e.target.checked })}
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--primary)]"
                />
                <span>
                  <span className="block font-medium text-[var(--fg)]">
                    메모 탭 시 바로 전체화면 집중 편집으로 열기
                  </span>
                  <span className="mt-0.5 block text-[10.5px] text-[var(--fg-muted)]">
                    끄면 목록에서 1탭 바로 수정 + 키보드 위 슬림 서식 바 사용 (카드 상단 더블 탭으로 언제든 확대 가능)
                  </span>
                </span>
              </label>
            </div>
          )}

          {/* App Version & 1-Click Auto Updater Section */}
          <div className="space-y-2 border-t border-[var(--border)] pt-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11.5px] text-[var(--fg-muted)]">
                <span>앱 버전</span>
                <span className="rounded bg-[var(--bg-muted)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--fg)]">
                  v{appVersion}
                </span>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={updateChecking || Boolean(updateProgress)}
                data-testid="check-update-btn"
                onClick={() => void checkForAppUpdate(false)}
              >
                <Icon name="download" size={12} />
                <span>{updateChecking ? '확인 중...' : '업데이트 확인'}</span>
              </Button>
            </div>

            {availableUpdate && (
              <div
                data-testid="update-available-card"
                className="space-y-2 rounded-lg border border-blue-500/35 bg-blue-500/10 p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-blue-700 dark:text-blue-300">
                    새 버전 v{availableUpdate.latestVersion} 사용 가능
                  </span>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={
                      updateProgress?.phase === 'downloading' ||
                      updateProgress?.phase === 'installing'
                    }
                    data-testid="install-update-btn"
                    onClick={() => void installAvailableUpdate()}
                  >
                    {updateProgress?.phase === 'downloading'
                      ? `다운로드 ${updateProgress.percent}%`
                      : updateProgress?.phase === 'installing'
                        ? '설치 준비 중...'
                        : '지금 업데이트'}
                  </Button>
                </div>

                {availableUpdate.notes && (
                  <p className="line-clamp-3 whitespace-pre-wrap text-[11px] leading-relaxed text-[var(--fg-muted)]">
                    {availableUpdate.notes}
                  </p>
                )}

                {updateProgress?.phase === 'downloading' && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all dark:bg-blue-400"
                      style={{ width: `${Math.max(4, updateProgress.percent)}%` }}
                    />
                  </div>
                )}

                {updateProgress?.phase === 'permission-required' && (
                  <div className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                    {updateProgress.message}
                  </div>
                )}
              </div>
            )}

            {updateError && (
              <div className="rounded-md border border-red-500/35 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-600 dark:text-red-300">
                {updateError}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
