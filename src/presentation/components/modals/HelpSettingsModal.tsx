import { useEffect, useState } from 'react';
import { useMemoDeskStore } from '@/application/store/useMemoDeskStore';
import { DEFAULT_TAG_RULES } from '@/domain/services/tagSuggestions';
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, Button } from '../ui/primitives';

export function HelpSettingsModal() {
  const open = useMemoDeskStore(s => s.helpOpen);
  const rules = useMemoDeskStore(s => s.settings.tagRules);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setDraft((rules ?? DEFAULT_TAG_RULES).map(r => `${r.tag}: ${r.keywords.join(', ')}`).join('\n')); setError(''); } }, [open, rules]);
  const save = async () => {
    const parsed = draft.split('\n').filter(line => line.trim()).map(line => {
      const colon = line.indexOf(':');
      return { tag: colon < 0 ? '' : line.slice(0, colon).trim().replace(/^#/, ''), keywords: colon < 0 ? [] : line.slice(colon + 1).split(/[,，]/).map(s => s.trim()).filter(Boolean) };
    });
    if (parsed.some(r => !r.tag || !r.keywords.length) || parsed.length > 50) { setError('각 줄을 태그: 키워드, 키워드 형식으로 입력해주세요. 최대 50개 규칙입니다.'); return; }
    setSaving(true); setError('');
    try {
      await useMemoDeskStore.getState().updateSettings({ tagRules: parsed });
      useMemoDeskStore.setState({ toast: { id: Date.now(), message: '로컬 태그 추천 규칙을 저장했습니다.' } });
      useMemoDeskStore.getState().setHelpOpen(false);
    }
    catch { setError('규칙을 저장하지 못했습니다. 다시 시도해주세요.'); }
    finally { setSaving(false); }
  };
  return <AlertDialog open={open} onOpenChange={value => useMemoDeskStore.getState().setHelpOpen(value)}><AlertDialogContent className="max-h-[90dvh] overflow-y-auto" data-testid="help-settings-dialog">
    <AlertDialogTitle>도움말·단축키·태그 설정</AlertDialogTitle>
    <AlertDialogDescription>메모 이동·공유는 각 카드의 ⋯ 메뉴에서, 공간 이름 변경·삭제는 PC 탭 우클릭(모바일은 선택된 탭 ⋯)에서 실행할 수 있습니다.</AlertDialogDescription>
    <dl className="my-4 grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-xs">
      <dt>Ctrl / ⌘ K</dt><dd>명령 검색</dd><dt>Ctrl / ⌘ Shift S</dt><dd>지금 동기화</dd><dt>Ctrl / ⌘ B</dt><dd>편집 중 굵게</dd><dt>Ctrl / ⌘ T</dt><dd>PC 앱 본문 편집 중 취소선 (Mac은 ⌘)</dd><dt>F11</dt><dd>전체화면</dd><dt>Esc</dt><dd>집중 확대 닫기</dd><dt>Ctrl Alt M</dt><dd>PC 앱 열기·숨기기 (웹에서는 앱 내부에서만)</dd><dt>↑ / ↓</dt><dd>본문 첫 줄 ↑는 제목으로, 제목 ↓는 본문으로</dd>
    </dl>
    <p className="mb-2 text-xs text-[var(--fg-muted)]">웹에서는 Ctrl+T가 브라우저 새 탭 단축키입니다. Mac에서는 ⌘+T입니다. 취소선은 메모 하단의 S̶ 버튼을 사용해주세요.</p>
    <p className="mb-2 text-xs text-[var(--fg-muted)]">화면에서 닫기는 현재 공간만, 휴지통은 같은 원본 메모 전체에 적용됩니다. 추천 태그는 눌러 적용할 때만 저장됩니다.</p>
    <label className="block text-xs font-medium">로컬 태그 추천 규칙<textarea aria-label="태그 추천 규칙" aria-invalid={!!error} value={draft} onChange={e => setDraft(e.target.value)} rows={5} className="mt-2 w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] p-2 font-mono text-xs text-[var(--fg)]"/></label>
    <p className="my-2 text-xs text-[var(--fg-muted)]">예: 회의: 미팅, meeting · 각 규칙은 한 줄씩 입력합니다. AI/API 없이 이 기기에서 추천합니다.</p>
    {error && <p role="alert" className="text-xs text-[var(--danger)]">{error}</p>}
    <div className="mt-4 flex justify-end gap-2"><Button onClick={() => useMemoDeskStore.getState().setHelpOpen(false)}>닫기</Button><Button variant="primary" disabled={saving} onClick={() => void save()}>{saving ? '저장 중…' : '규칙 저장'}</Button></div>
  </AlertDialogContent></AlertDialog>;
}
