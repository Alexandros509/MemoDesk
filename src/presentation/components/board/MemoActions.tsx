import { exportLedgerKey } from '@/domain/services/obsidianExport';
import { useState } from 'react';
import { useMemoDeskStore } from '@/application/store/useMemoDeskStore';
import { asWorkspaceId, type MemoId } from '@/domain/value-objects/ids';
import { collectLeafMemoIds } from '@/domain/services/splitTree';
import { Button, Popover, PopoverContent, PopoverTrigger } from '../ui/primitives';
import { Icon } from '../icons/UntitledIcons';

export function MemoActions({ memoId }: { memoId: MemoId }) {
  const workspaces = useMemoDeskStore(s => s.workspaces);
  const activeId = useMemoDeskStore(s => s.activeWorkspaceId);
  const memo = useMemoDeskStore(s => s.memos[memoId]);
  const transfer = useMemoDeskStore(s => s.transferMemo);
  const togglePinMemo = useMemoDeskStore(s => s.togglePinMemo);
  const archiveMemo = useMemoDeskStore(s => s.archiveMemo);
  const unarchiveMemo = useMemoDeskStore(s => s.unarchiveMemo);
  const supportsDirectVault = useMemoDeskStore(s => s.supportsDirectVault);
  const exportRecord = useMemoDeskStore(s => s.exportLedger[exportLedgerKey(s.obsidianConfig.vaultPath, memoId)]);
  const exportMemoToObsidian = useMemoDeskStore(s => s.exportMemoToObsidian);
  const openMemoInObsidian = useMemoDeskStore(s => s.openMemoInObsidian);
  const exportMemoAsMarkdown = useMemoDeskStore(s => s.exportMemoAsMarkdown);
  const holders = workspaces.filter(ws => collectLeafMemoIds(ws.layout).includes(memoId) || ws.canvasItems?.some(i => i.memoId === memoId));
  const [sourceChoice, setSourceChoice] = useState('');
  const source = holders.some(ws => ws.id === sourceChoice) ? sourceChoice
    : holders.some(ws => ws.id === activeId) ? activeId : holders.length === 1 ? holders[0]!.id : null;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (id: typeof activeId, shared: boolean) => {
    if (!id) return;
    setBusy(true); setError('');
    try { await transfer(memoId, id, shared, source ? asWorkspaceId(source) : undefined); setSourceChoice(''); setOpen(false); }
    catch { setError('이동을 저장하지 못했습니다. 다시 시도해주세요.'); }
    finally { setBusy(false); }
  };
  return <Popover open={open} onOpenChange={value => { setOpen(value); if (value) { setSourceChoice(''); setError(''); } }}>
    <PopoverTrigger asChild><Button size="xsIcon" onClick={e => e.stopPropagation()} aria-label="메모 이동·다른 공간에도 표시" title="메모 이동·내보내기·고정"><Icon name="more" size={14} /></Button></PopoverTrigger>
    <PopoverContent className="memo-actions-menu" onClick={e => e.stopPropagation()}>
      <p className="mb-2 font-semibold">공간으로 이동</p>
      {holders.length > 1 && !holders.some(ws => ws.id === activeId) && <label className="mb-2 block">출발 공간<select aria-label="출발 공간" value={sourceChoice} onChange={e => setSourceChoice(e.target.value)} className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] p-1"><option value="">옮길 공간을 선택하세요</option>{holders.map(ws => <option key={ws.id} value={ws.id}>{ws.name}</option>)}</select></label>}
      {workspaces.map(ws => <Button key={ws.id} disabled={busy || ws.id === source || (!source && holders.length > 1)} className="w-full justify-start" onClick={() => void run(ws.id, false)}>{ws.name}{ws.id === source ? ' · 출발 공간' : ''}</Button>)}
      <details className="mt-2 border-t border-[var(--border)] pt-2"><summary className="cursor-pointer text-[var(--fg-muted)]">다른 공간에도 표시</summary>
        <p className="my-2 text-[var(--fg-muted)]">같은 원본입니다. 한쪽의 수정이 다른 공간에도 반영됩니다.</p>
        {workspaces.filter(ws => !holders.some(holder => holder.id === ws.id)).length === 0
          ? <p className="text-[var(--fg-muted)]">모든 공간에 이미 표시 중입니다.</p>
          : workspaces.filter(ws => !holders.some(holder => holder.id === ws.id)).map(ws => <Button key={ws.id} disabled={busy} className="w-full justify-start" onClick={() => void run(ws.id, true)}>{ws.name}에도 표시</Button>)}
      </details>
      <div className="mt-2 flex flex-col gap-0.5 border-t border-[var(--border)] pt-2">
        <Button disabled={busy} className="w-full justify-start" onClick={() => { setOpen(false); void togglePinMemo(memoId); }}>
          <Icon name="pin" size={13} /> {memo?.pinned ? '상단 고정 해제' : '상단에 고정'}
        </Button>
        {memo && memo.status !== 'trashed' && (
          <Button
            disabled={busy}
            data-testid={`menu-archive-${memoId}`}
            className="w-full justify-start"
            onClick={() => {
              setOpen(false);
              void (memo.status === 'archived' ? unarchiveMemo(memoId) : archiveMemo(memoId));
            }}
          >
            <Icon name="archive" size={13} />{' '}
            {memo.status === 'archived' ? '보관 해제 (전체로 이동)' : '보관처리 (화면에서 닫기)'}
          </Button>
        )}
        <Button disabled={busy} className="w-full justify-start" onClick={() => { setOpen(false); void exportMemoAsMarkdown(memoId); }}>
          <Icon name="fileText" size={13} /> Markdown (.md) 내보내기
        </Button>
        {supportsDirectVault && (
          <>
            <Button disabled={busy} className="w-full justify-start" onClick={() => { setOpen(false); void exportMemoToObsidian(memoId, { mode: 'manual' }); }}>
              <Icon name="upload" size={13} /> {exportRecord?.conflictState === 'modified_in_obsidian' ? 'Obsidian 내보내기 (수정됨)' : exportRecord ? 'Obsidian 노트 갱신' : 'Obsidian으로 내보내기'}
            </Button>
            {exportRecord && (
              <Button disabled={busy} className="w-full justify-start" onClick={() => { setOpen(false); void openMemoInObsidian(memoId); }}>
                <Icon name="externalLink" size={13} /> Obsidian에서 열기
              </Button>
            )}
          </>
        )}
      </div>
      {busy && <p role="status">저장 중…</p>}{error && <p role="alert" className="mt-2 text-[var(--danger)]">{error}</p>}
    </PopoverContent>
  </Popover>;
}
