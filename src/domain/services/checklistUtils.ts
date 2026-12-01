export interface CompletedChecklistItem {
  /** Index of the completed item within the returned completedItems array */
  completedIndex: number;
  /** Original 0-based line index inside contentMd */
  lineIndex: number;
  /** Visible item label without the `- [x] ` prefix */
  text: string;
  /** Exact raw Markdown line preserved verbatim for lossless recombination */
  rawLine: string;
}

export interface PartitionedChecklist {
  /** Markdown containing everything except collapsible top-level checked items */
  activeMd: string;
  /** Top-level completed checklist lines extracted for collapsible bottom display */
  completedItems: CompletedChecklistItem[];
}

const FENCE_RE = /^\s*(```|~~~)/;
const TOP_LEVEL_CHECKED_RE = /^([-*+])\s+\[[xX]\](?:\s+(.*))?$/;
const INDENTED_CHILD_RE = /^(?: {2,}|\t+)\S/;

/**
 * Separates standalone top-level completed checklist items (`- [x] ...`) outside fenced code blocks
 * so the UI can fold them into a Keep/TickTick-style collapsible drawer underneath the editor
 * while keeping nested sub-lists and prose intact.
 */
export function partitionCompletedChecklist(contentMd: string): PartitionedChecklist {
  const normalized = contentMd.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const activeLines: string[] = [];
  const completedItems: CompletedChecklistItem[] = [];
  let inFence = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (FENCE_RE.test(line)) {
      inFence = !inFence;
      activeLines.push(line);
      continue;
    }
    if (!inFence) {
      const match = TOP_LEVEL_CHECKED_RE.exec(line);
      const nextLine = lines[i + 1] ?? '';
      // Never detach a parent task that owns indented sub-items right below it
      if (match && !INDENTED_CHILD_RE.test(nextLine)) {
        completedItems.push({
          completedIndex: completedItems.length,
          lineIndex: i,
          text: (match[2] ?? '').trim(),
          rawLine: line,
        });
        continue;
      }
    }
    activeLines.push(line);
  }

  return {
    activeMd: activeLines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, ''),
    completedItems,
  };
}

/**
 * Recombines edited active Markdown with preserved collapsed completed lines losslessly.
 * Any newly checked lines emitted inside `nextActiveMd` stay intact alongside existing collapsed lines.
 */
export function recombinePartitionedMarkdown(
  nextActiveMd: string,
  preservedCompletedRawLines: string[],
): string {
  const cleanActive = nextActiveMd.replace(/\r\n/g, '\n').replace(/\n+$/g, '');
  if (preservedCompletedRawLines.length === 0) {
    return cleanActive;
  }
  const completedBlock = preservedCompletedRawLines.join('\n');
  if (!cleanActive) {
    return completedBlock;
  }
  return `${cleanActive}\n${completedBlock}`;
}

/**
 * Restores a specific completed checklist item back to unchecked (`- [ ] ...`) inside `contentMd`.
 */
export function uncheckCompletedChecklistItem(contentMd: string, lineIndex: number): string {
  const normalized = contentMd.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const target = lines[lineIndex];
  if (target === undefined) return normalized;
  const match = TOP_LEVEL_CHECKED_RE.exec(target);
  if (!match) return normalized;
  const bullet = match[1] ?? '-';
  const text = match[2] ?? '';
  lines[lineIndex] = text ? `${bullet} [ ] ${text}` : `${bullet} [ ] `;
  return lines.join('\n');
}

/**
 * Removes a single completed checklist item line from `contentMd`.
 */
export function removeCompletedChecklistItem(contentMd: string, lineIndex: number): string {
  const normalized = contentMd.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) return normalized;
  lines.splice(lineIndex, 1);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
}
