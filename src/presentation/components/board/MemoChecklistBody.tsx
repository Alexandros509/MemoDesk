import { useMemo, useState } from 'react';
import { useMemoDeskStore } from '@/application/store/useMemoDeskStore';
import {
  partitionCompletedChecklist,
  recombinePartitionedMarkdown,
  removeCompletedChecklistItem,
  uncheckCompletedChecklistItem,
} from '@/domain/services/checklistUtils';
import { MemoMarkdownEditor, type MemoMarkdownEditorProps } from '../editor/MemoMarkdownEditor';
import { Icon } from '../icons/UntitledIcons';
import { markdownToTipTapHtml, tipTapHtmlToMarkdown } from '../editor/markdownCodec';

export interface MemoChecklistBodyProps extends MemoMarkdownEditorProps {
  /** Stable logical memo identifier used for test IDs */
  logicalMemoId: string;
}

/**
 * Keep/TickTick-style wrapper around MemoMarkdownEditor that optionally folds standalone
 * completed checklist items (`- [x] ...`) into a collapsible bottom drawer without ever
 * losing Markdown data when editing the active area.
 */
export function MemoChecklistBody({
  logicalMemoId,
  contentMd,
  onChangeMd,
  ...rest
}: MemoChecklistBodyProps) {
  const collapseCompleted = useMemoDeskStore((s) => s.collapseCompletedChecklists);
  const [expanded, setExpanded] = useState(false);

  const partitioned = useMemo(
    () => (collapseCompleted ? partitionCompletedChecklist(contentMd) : null),
    [collapseCompleted, contentMd],
  );

  const hasCollapsed = Boolean(partitioned && partitioned.completedItems.length > 0);
  const editorMd = hasCollapsed ? partitioned!.activeMd : contentMd;
  const completedItems = hasCollapsed ? partitioned!.completedItems : [];

  const handleEditorChange = (nextActiveMd: string) => {
    if (!hasCollapsed) {
      onChangeMd(nextActiveMd);
      return;
    }
    const recombined = recombinePartitionedMarkdown(
      nextActiveMd,
      partitioned!,
    );
    onChangeMd(recombined);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <MemoMarkdownEditor {...rest} contentMd={editorMd} onChangeMd={handleEditorChange}
        restoreFullSource={(visibleMd) => {
          if (visibleMd === tipTapHtmlToMarkdown(markdownToTipTapHtml(editorMd))) return contentMd;
          return hasCollapsed ? recombinePartitionedMarkdown(visibleMd, partitioned!) : visibleMd;
        }} />
      {hasCollapsed && (
        <div
          data-testid={`completed-checklist-${logicalMemoId}`}
          className="shrink-0 border-t border-slate-500/10 px-3 py-1"
        >
          <button
            type="button"
            data-testid={`completed-checklist-toggle-${logicalMemoId}`}
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-[11px] font-medium text-[var(--fg-muted)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--fg)]"
          >
            <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={12} />
            <span>완료됨 ({completedItems.length})</span>
          </button>

          {expanded && (
            <ul className="mt-1 flex max-h-36 flex-col gap-0.5 overflow-y-auto pb-0.5">
              {completedItems.map((item) => (
                <li
                  key={`${item.lineIndex}-${item.text}`}
                  className="group/done flex items-center gap-1.5 rounded px-1 py-0.5 text-[12px] text-[var(--fg-muted)] hover:bg-[var(--bg-muted)]/60"
                >
                  <input
                    type="checkbox"
                    checked
                    aria-label={`${item.text || '완료 항목'} 완료 해제`}
                    onChange={() => onChangeMd(uncheckCompletedChecklistItem(contentMd, item.lineIndex))}
                    className="h-3.5 w-3.5 shrink-0 cursor-pointer accent-[var(--primary)]"
                  />
                  <span className="flex-1 truncate line-through opacity-75">
                    {item.text || '(빈 항목)'}
                  </span>
                  <button
                    type="button"
                    aria-label={`${item.text || '완료 항목'} 삭제`}
                    onClick={() => onChangeMd(removeCompletedChecklistItem(contentMd, item.lineIndex))}
                    className="cursor-pointer px-1 text-[11px] opacity-0 transition-opacity group-hover/done:opacity-80 hover:text-[var(--danger)] hover:opacity-100"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
