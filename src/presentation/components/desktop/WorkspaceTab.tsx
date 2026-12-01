import { useState } from 'react';
import { useMemoDeskStore } from '@/application/store/useMemoDeskStore';
import type { Workspace } from '@/domain/models/types';
import { asMemoId, asWorkspaceId } from '@/domain/value-objects/ids';
import { Icon } from '../icons/UntitledIcons';
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, Button, Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '../ui/primitives';

export function WorkspaceTab({ workspace, mobile = false }: { workspace: Workspace; mobile?: boolean }) {
  const active = useMemoDeskStore(s => s.activeWorkspaceId === workspace.id);
  const count = useMemoDeskStore(s => s.workspaces.length);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [name, setName] = useState(workspace.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);
  const openMenu = () => {
    setName(workspace.name);
    setError('');
    setOpen(true);
  };
  const run = async (deleting: boolean) => {
    setBusy(true); setError('');
    try { const s = useMemoDeskStore.getState(); if (deleting) await s.deleteWorkspace(workspace.id); else await s.renameWorkspace(workspace.id, name); setOpen(false); setConfirm(false); }
    catch { setError('저장하지 못했습니다. 다시 시도해주세요.'); }
    finally { setBusy(false); }
  };
  return (
    <Popover open={open} onOpenChange={value => { setOpen(value); if (value) { setName(workspace.name); setError(''); } }}>
      <PopoverAnchor asChild>
        <div
          className={`workspace-tab-group ${over ? 'workspace-drop-active' : ''} ${mobile ? 'workspace-tab-mobile' : ''}`}
          data-workspace-drop={workspace.id}
          onContextMenu={e => { e.preventDefault(); openMenu(); }}
          onDragOver={e => { if (e.dataTransfer.types.includes('text/memo-id')) { e.preventDefault(); setOver(true); } }}
          onDragLeave={() => setOver(false)}
          onDrop={e => {
            e.preventDefault(); setOver(false);
            const id = e.dataTransfer.getData('text/memo-id');
            if (!id) return;
            void useMemoDeskStore.getState().transferMemo(
              asMemoId(id),
              asWorkspaceId(workspace.id),
              false,
              e.dataTransfer.getData('text/source-workspace-id') ? asWorkspaceId(e.dataTransfer.getData('text/source-workspace-id')) : undefined,
            ).catch(() => {
              const message = '메모를 이동하지 못했습니다. 메모 메뉴에서 출발 공간을 확인한 뒤 다시 시도해주세요.';
              setError(message);
              useMemoDeskStore.setState({ toast: { id: Date.now(), message } });
            });
          }}
        >
          <button
            type="button"
            data-testid={`ws-tab-${workspace.id}`}
            aria-pressed={active}
            title={mobile ? undefined : '우클릭해 공간 이름 변경·삭제'}
            className={`workspace-tab ${active ? 'workspace-tab-active' : ''}`}
            onClick={() => useMemoDeskStore.getState().setActiveWorkspace(workspace.id)}
            onKeyDown={e => {
              if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
                e.preventDefault();
                openMenu();
              }
            }}
          >
            <Icon name={workspace.icon} size={13} />
            <span>{workspace.name}</span>
          </button>
          {mobile && active && (
            <PopoverTrigger asChild>
              <Button size="xsIcon" className="workspace-manage" aria-label={`${workspace.name} 공간 관리`} title="공간 이름 변경·삭제">
                <Icon name="more" size={12} />
              </Button>
            </PopoverTrigger>
          )}
          <AlertDialog open={confirm} onOpenChange={setConfirm}>
            <AlertDialogContent>
              <AlertDialogTitle>{workspace.name} 공간을 삭제할까요?</AlertDialogTitle>
              <AlertDialogDescription>공간만 삭제합니다. 메모는 보관함에 남고 다른 공간에 표시 중인 메모도 유지됩니다.</AlertDialogDescription>
              <div className="mt-4 flex justify-end gap-2">
                <Button disabled={busy} onClick={() => setConfirm(false)}>취소</Button>
                <Button variant="danger" disabled={busy} onClick={() => void run(true)}>공간만 삭제</Button>
              </div>
              {error && <p role="alert">{error}</p>}
            </AlertDialogContent>
          </AlertDialog>
          {error && !open && !confirm && <span role="alert" className="sr-only">{error}</span>}
        </div>
      </PopoverAnchor>
      <PopoverContent>
        <label className="block font-medium">
          공간 이름
          <input
            aria-label="공간 이름"
            value={name}
            maxLength={60}
            onChange={e => setName(e.target.value)}
            className="mt-2 w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] p-2 text-[var(--fg)]"
            onKeyDown={e => { if (e.key === 'Enter' && name.trim()) void run(false); }}
          />
        </label>
        <div className="mt-3 flex gap-2">
          <Button variant="primary" disabled={busy || !name.trim()} onClick={() => void run(false)}>이름 저장</Button>
          <Button variant="dangerGhost" disabled={busy || count <= 1} onClick={() => setConfirm(true)}>공간 삭제</Button>
        </div>
        {count <= 1 && <p className="mt-2 text-[var(--fg-muted)]">마지막 공간은 유지됩니다.</p>}
        {error && <p role="alert" className="mt-2 text-[var(--danger)]">{error}</p>}
      </PopoverContent>
    </Popover>
  );
}
