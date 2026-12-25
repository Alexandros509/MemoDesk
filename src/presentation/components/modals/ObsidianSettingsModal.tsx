import { useMemo, useState } from 'react';
import { useMemoDeskStore } from '@/application/store/useMemoDeskStore';
import type { Memo, ObsidianAutoMode } from '@/domain/models/types';
import { buildObsidianRelativePath, normalizeVaultIdentity } from '@/domain/services/obsidianExport';
import { asDeviceId, asMemoId, asRevision, asWorkspaceId } from '@/domain/value-objects/ids';
import { Icon } from '../icons/UntitledIcons';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  Button,
} from '../ui/primitives';

const FILE_PATTERN_PRESETS = ['{YYYY-MM-DD} {title}', '{YYMMDD} {title}', '{title}'] as const;

export function ObsidianSettingsModal() {
  const open = useMemoDeskStore((s) => s.obsidianModalOpen);
  const setOpen = useMemoDeskStore((s) => s.setObsidianModalOpen);
  const config = useMemoDeskStore((s) => s.obsidianConfig);
  const updateConfig = useMemoDeskStore((s) => s.updateObsidianConfig);
  const pickVaultFolder = useMemoDeskStore((s) => s.pickObsidianVaultFolder);
  const supportsDirectVault = useMemoDeskStore((s) => s.supportsDirectVault);
  const workspaces = useMemoDeskStore((s) => s.workspaces);
  const memos = useMemoDeskStore((s) => s.memos);
  const ledgerLoadError = useMemoDeskStore((s) => s.exportLedgerLoadError);
  const exportLedger = useMemoDeskStore((s) => s.exportLedger);
  const exportMemoToObsidian = useMemoDeskStore((s) => s.exportMemoToObsidian);
  const exportTodayToObsidian = useMemoDeskStore((s) => s.exportTodayToObsidian);
  const exportAllAsMarkdownZip = useMemoDeskStore((s) => s.exportAllAsMarkdownZip);
  const pendingConflict = useMemoDeskStore((s) => s.pendingObsidianConflict);
  const setPendingConflict = useMemoDeskStore((s) => s.setPendingObsidianConflict);

  const [busy, setBusy] = useState(false);

  const previewSample = useMemo<Memo>(() => {
    const firstActive = Object.values(memos).find((m) => m.status === 'active');
    if (firstActive) return firstActive;
    const now = Date.now();
    return {
      id: asMemoId('preview'),
      title: '오늘의 씨앗 아이디어',
      contentMd: '',
      plainText: '',
      color: 'default',
      tags: ['씨앗'],
      status: 'active',
      revision: asRevision(1),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      originWorkspaceId: asWorkspaceId('ws-work'),
      updatedByDevice: asDeviceId('preview'),
    };
  }, [memos]);

  const previewPath = buildObsidianRelativePath(previewSample, config);
  const ledgerValues = Object.values(exportLedger).filter((r) => r.vaultId === normalizeVaultIdentity(config.vaultPath));
  const conflictRecords = ledgerValues.filter((r) => Boolean(r.conflictState));
  const conflictRecord = pendingConflict ? ledgerValues.find(r => r.memoId === pendingConflict.memoId) : undefined;
  const conflictMissing = conflictRecord?.conflictState === 'missing_in_obsidian';
  const conflictMemo = pendingConflict ? memos[pendingConflict.memoId] : undefined;

  const toggleWorkspace = (wsId: typeof workspaces[number]['id']) => {
    const exists = config.autoWorkspaceIds.includes(wsId);
    updateConfig({
      autoWorkspaceIds: exists
        ? config.autoWorkspaceIds.filter((id) => id !== wsId)
        : [...config.autoWorkspaceIds, wsId],
    });
  };

  return (
    <>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent
          data-testid="obsidian-settings-dialog"
          className="max-h-[90dvh] max-w-xl overflow-y-auto"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <AlertDialogTitle>Obsidian 볼트 연동 · Markdown Export</AlertDialogTitle>
              <AlertDialogDescription>
                {supportsDirectVault
                  ? '이 PC의 로컬 볼트 폴더에 단방향/증분으로 .md 씨앗 노트를 내보냅니다. 볼트 경로와 설정은 이 기기에만 저장되며 클라우드로 동기화되지 않습니다.'
                  : '로컬 볼트 직접 쓰기는 Windows PC 앱에서 지원됩니다. 여기서는 Obsidian 호환 파일명·프론트매터 형식을 설정하고 .md / ZIP으로 내보낼 수 있습니다.'}
              </AlertDialogDescription>
            </div>
            <Button size="xsIcon" aria-label="닫기" onClick={() => setOpen(false)}>
              <Icon name="close" size={14} />
            </Button>
          </div>

          <div className="mt-4 space-y-4 text-xs">
            {/* 1. Local Vault Path (PC direct write) */}
            {supportsDirectVault && (
              <section className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--bg-muted)]/45 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--fg)]">로컬 Obsidian 볼트 연결 (이 PC 전용)</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={config.enabled}
                    data-testid="obsidian-enabled-toggle"
                    onClick={() => updateConfig({ enabled: !config.enabled })}
                    className={`inline-flex h-5 cursor-pointer items-center rounded-full border px-2 text-[10.5px] font-semibold transition-colors ${
                      config.enabled
                        ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-fg)]'
                        : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--fg-muted)]'
                    }`}
                  >
                    {config.enabled ? '켜짐' : '꺼짐'}
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    aria-label="Obsidian 볼트 폴더 경로"
                    data-testid="obsidian-vault-path-input"
                    value={config.vaultPath}
                    onChange={(e) => updateConfig({ vaultPath: e.target.value })}
                    placeholder="볼트 폴더 경로를 선택하거나 붙여넣으세요"
                    className="h-8 flex-1 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 font-mono text-[11.5px] text-[var(--fg)] outline-none focus:border-[var(--fg)]"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void pickVaultFolder()}
                  >
                    <Icon name="folder" size={13} /> 폴더 선택
                  </Button>
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--fg-muted)]">
                  Obsidian에서 이미 수정하거나 승격(`type: note`)한 파일은 해시 검증으로 자동 덮어쓰기를 중단하고 보호합니다. Android 작성 메모는 Firebase 동기화로 PC에 수신된 뒤 자동 반영됩니다.
                </p>
              </section>
            )}

            {/* 2. Target Subfolder, Filename Pattern & Frontmatter */}
            <section className="space-y-2.5 rounded-lg border border-[var(--border)] p-3">
              <div className="font-semibold text-[var(--fg)]">파일 경로 · Obsidian 호환 형식</div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="text-[11px] text-[var(--fg-muted)]">대상 하위 폴더</span>
                  <input
                    type="text"
                    aria-label="대상 하위 폴더"
                    data-testid="obsidian-subfolder-input"
                    value={config.targetSubfolder}
                    onChange={(e) => updateConfig({ targetSubfolder: e.target.value })}
                    placeholder="01.Fleeting"
                    className="mt-1 h-8 w-full rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 font-mono text-[11.5px] text-[var(--fg)] outline-none focus:border-[var(--fg)]"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] text-[var(--fg-muted)]">YAML type 값</span>
                  <input
                    type="text"
                    aria-label="YAML type 값"
                    value={config.frontmatterType}
                    onChange={(e) => updateConfig({ frontmatterType: e.target.value })}
                    placeholder="seed"
                    className="mt-1 h-8 w-full rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 font-mono text-[11.5px] text-[var(--fg)] outline-none focus:border-[var(--fg)]"
                  />
                </label>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[11px] text-[var(--fg-muted)]">파일명 패턴 (위키링크 금지문자 자동 제거)</span>
                  <div className="flex gap-1">
                    {FILE_PATTERN_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => updateConfig({ fileNameTemplate: preset })}
                        className={`cursor-pointer rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                          config.fileNameTemplate === preset
                            ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-fg)]'
                            : 'border-[var(--border)] bg-[var(--bg-muted)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="text"
                  aria-label="파일명 패턴"
                  data-testid="obsidian-filename-template-input"
                  value={config.fileNameTemplate}
                  onChange={(e) => updateConfig({ fileNameTemplate: e.target.value })}
                  className="h-8 w-full rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 font-mono text-[11.5px] text-[var(--fg)] outline-none focus:border-[var(--fg)]"
                />
                <div
                  data-testid="obsidian-preview-path"
                  className="mt-1 truncate font-mono text-[11px] text-[var(--fg-muted)]"
                >
                  미리보기: {previewPath}
                </div>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-[11.5px] text-[var(--fg)]">
                <input
                  type="checkbox"
                  checked={config.includeDescription}
                  onChange={(e) => updateConfig({ includeDescription: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[var(--primary)]"
                />
                <span>프론트매터에 <code className="font-mono">description: &quot;&quot;</code> 필드 포함</span>
              </label>
            </section>

            {/* 3. Auto Export Rules & Daily Note Link (PC direct write) */}
            {supportsDirectVault && (
              <section className="space-y-3 rounded-lg border border-[var(--border)] p-3">
                <div>
                  <div className="mb-1.5 font-semibold text-[var(--fg)]">자동 내보내기 조건</div>
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--bg-muted)] p-0.5">
                    {(
                      [
                        { id: 'off', label: '수동만' },
                        { id: 'filtered', label: '조건부 자동 (권장)' },
                        { id: 'all', label: '전체 활성 메모' },
                      ] as Array<{ id: ObsidianAutoMode; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateConfig({ autoMode: opt.id })}
                        className={`h-7 cursor-pointer rounded-md text-[11px] font-medium transition-all ${
                          config.autoMode === opt.id
                            ? 'bg-[var(--bg-surface)] font-semibold text-[var(--fg)] shadow-2xs'
                            : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {config.autoMode !== 'off' && (
                  <p className="text-[11px] text-[var(--fg-muted)]">
                    새 메모는 입력을 멈추고 1분 뒤에 처음 보냅니다. 파일 이름은 그때의 제목으로 정해집니다.
                  </p>
                )}

                {config.autoMode === 'filtered' && (
                  <div className="space-y-2 rounded-md bg-[var(--bg-muted)]/45 p-2.5">
                    <div>
                      <div className="mb-1 text-[11px] font-medium text-[var(--fg-muted)]">
                        자동 내보내기 작업공간
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {workspaces.map((ws) => {
                          const checked = config.autoWorkspaceIds.includes(ws.id);
                          return (
                            <button
                              key={ws.id}
                              type="button"
                              aria-pressed={checked}
                              onClick={() => toggleWorkspace(ws.id)}
                              className={`cursor-pointer rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                                checked
                                  ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-fg)]'
                                  : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--fg-muted)]'
                              }`}
                            >
                              {ws.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <label className="block">
                      <span className="text-[11px] text-[var(--fg-muted)]">
                        자동 내보내기 태그 (쉼표로 구분)
                      </span>
                      <input
                        type="text"
                        aria-label="자동 내보내기 태그"
                        value={config.autoTags.join(', ')}
                        onChange={(e) =>
                          updateConfig({
                            autoTags: e.target.value
                              .split(/[,，]/)
                              .map((t) => t.trim().replace(/^#/, ''))
                              .filter(Boolean),
                          })
                        }
                        placeholder="씨앗, fleeting"
                        className="mt-1 h-7.5 w-full rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2 text-[11.5px] text-[var(--fg)] outline-none focus:border-[var(--fg)]"
                      />
                    </label>
                  </div>
                )}

                <div className="space-y-2 border-t border-[var(--border)] pt-2.5">
                  <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-[var(--fg)]">
                    <input
                      type="checkbox"
                      checked={config.linkDailyNote}
                      onChange={(e) => updateConfig({ linkDailyNote: e.target.checked })}
                      className="h-3.5 w-3.5 accent-[var(--primary)]"
                    />
                    <span>생성일 데일리 노트가 이미 있을 때만 [[링크]] 1회 추가</span>
                  </label>

                  {config.linkDailyNote && (
                    <div className="grid grid-cols-3 gap-2">
                      <label className="block">
                        <span className="text-[10.5px] text-[var(--fg-muted)]">데일리 폴더</span>
                        <input
                          type="text"
                          value={config.dailyFolder}
                          onChange={(e) => updateConfig({ dailyFolder: e.target.value })}
                          className="mt-0.5 h-7.5 w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 font-mono text-[11px]"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10.5px] text-[var(--fg-muted)]">데일리 파일명</span>
                        <input
                          type="text"
                          value={config.dailyFilePattern}
                          onChange={(e) => updateConfig({ dailyFilePattern: e.target.value })}
                          className="mt-0.5 h-7.5 w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 font-mono text-[11px]"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10.5px] text-[var(--fg-muted)]">링크 섹션 헤딩</span>
                        <input
                          type="text"
                          value={config.dailySectionHeading}
                          onChange={(e) => updateConfig({ dailySectionHeading: e.target.value })}
                          className="mt-0.5 h-7.5 w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 font-mono text-[11px]"
                        />
                      </label>
                    </div>
                  )}
                </div>
              </section>
            )}

            {ledgerLoadError && <p role="alert" className="text-sm text-[var(--danger)]">내보내기 이력을 읽지 못해 파일 쓰기를 보류했습니다. 앱을 다시 열고 재시도해주세요. {ledgerLoadError}</p>}
            {/* 4. Immediate Batch Actions & Status */}
            <section className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--bg-muted)]/35 p-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {supportsDirectVault && (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busy || !config.vaultPath.trim()}
                    data-testid="obsidian-export-today-btn"
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await exportTodayToObsidian();
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <Icon name="upload" size={13} /> 오늘 작성분 볼트로 일괄 내보내기
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="obsidian-zip-today-btn"
                  onClick={() => void exportAllAsMarkdownZip({ todayOnly: true })}
                >
                  <Icon name="fileText" size={13} /> 오늘분 .md ZIP
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="obsidian-zip-all-btn"
                  onClick={() => void exportAllAsMarkdownZip()}
                >
                  <Icon name="download" size={13} /> 전체 활성 메모 .md ZIP
                </Button>
              </div>

              {ledgerValues.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[var(--fg-muted)]">
                  <span>이 PC에서 볼트로 내보낸 메모: {ledgerValues.length}건</span>
                  {conflictRecords.length > 0 && (
                    <span className="font-semibold text-amber-700 dark:text-amber-300">
                      Obsidian 수정 보호 중: {conflictRecords.length}건
                    </span>
                  )}
                </div>
              )}
              {ledgerValues.length > 0 && <ul className="max-h-48 space-y-2 overflow-y-auto text-xs" aria-label="볼트 내보내기 결과">
                {ledgerValues.map((r) => <li key={r.memoId} className="border-t border-[var(--border)] pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate">{memos[r.memoId]?.title || '제목 없음'}</span>
                    <span className="shrink-0">{r.conflictState ? '보호' : r.status === 'failed' ? '실패' : r.status === 'partial' ? '부분 성공' : r.status === 'created' ? '생성' : r.status === 'updated' ? '갱신' : r.status === 'unchanged' ? '최신' : '기존 내보내기 이력'}</span>
                  </div>
                  {r.error && <p className="mt-1 break-words text-[var(--fg-muted)]" role="status">{r.failureStage === 'daily' ? '파일 저장됨 · 데일리 링크 대기: ' : ''}{r.error}</p>}
                  {r.conflictState === 'missing_in_obsidian' && <p className="mt-1 text-[var(--fg-muted)]">외부 이동·삭제 확인 필요 · 자동 재생성 보류</p>}
                  {r.conflictState && <Button variant="outline" size="sm" disabled={busy} onClick={() => void exportMemoToObsidian(r.memoId, { mode: 'manual' })}>보호 처리 선택</Button>}
                  {r.failureStage && !r.conflictState && <Button variant="outline" size="sm" disabled={busy} onClick={async () => {
                    setBusy(true); try { await exportMemoToObsidian(r.memoId, { mode: 'retry' }); } finally { setBusy(false); }
                  }}>{r.failureStage === 'daily' ? '데일리 링크만 재시도' : '실패 단계 재시도'}</Button>}
                </li>)}
              </ul>}
            </section>
          </div>

          <div className="mt-4 flex justify-end">
            <Button variant="primary" onClick={() => setOpen(false)}>
              닫기
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      {/* Hash-Mismatch Overwrite Protection Dialog */}
      <AlertDialog
        open={Boolean(pendingConflict)}
        onOpenChange={(v) => {
          if (!v) setPendingConflict(null);
        }}
      >
        <AlertDialogContent data-testid="obsidian-conflict-dialog">
          <AlertDialogTitle>{conflictMissing ? '외부에서 이동·삭제된 파일 확인' : 'Obsidian 기존 파일 보호'}</AlertDialogTitle>
          <AlertDialogDescription>
            볼트의 <strong className="font-mono text-[var(--fg)]">{pendingConflict?.relativePath}</strong> 파일이
            {conflictMissing ? '원래 경로에 없습니다. 자동 재생성을 보류했습니다. 기존 파일을 확인하거나 새 사본을 선택해주세요.' : '이미 존재하거나 Obsidian에서 수정되었습니다. 기존 내용을 지키기 위해 자동 덮어쓰기를 중단했습니다.'}
            {conflictMemo ? ` (${conflictMemo.title || '제목 없음'})` : ''}
          </AlertDialogDescription>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setPendingConflict(null)}>
              취소
            </Button>
            <Button
              variant="dangerGhost"
              data-testid="obsidian-conflict-force-btn"
              disabled={busy || conflictMissing}
              onClick={async () => {
                if (!pendingConflict) return;
                setBusy(true); try { await exportMemoToObsidian(pendingConflict.memoId, { mode: 'force' }); } finally { setBusy(false); }
              }}
            >
              강제 덮어쓰기
            </Button>
            <Button
              variant="primary"
              data-testid="obsidian-conflict-copy-btn"
              disabled={busy}
              onClick={async () => {
                if (!pendingConflict) return;
                setBusy(true); try { await exportMemoToObsidian(pendingConflict.memoId, { mode: 'copy' }); } finally { setBusy(false); }
              }}
            >
              새 사본으로 내보내기
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
