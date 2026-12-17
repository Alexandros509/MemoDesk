import { expandMarkdownLineBreaks } from './markdownSpacing';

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
  sourceMd: string;
  /** Markdown containing everything except collapsible top-level checked items */
  activeMd: string;
  /** Top-level completed checklist lines extracted for collapsible bottom display */
  completedItems: CompletedChecklistItem[];
}

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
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
  let fence: { char: string; length: number } | null = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const marker = FENCE_RE.exec(line);
    if (marker && (!fence || (marker[1]![0] === fence.char && marker[1]!.length >= fence.length && !marker[2]!.trim()))) {
      fence = fence ? null : { char: marker[1]![0]!, length: marker[1]!.length };
      activeLines.push(line);
      continue;
    }
    if (!fence) {
      const match = TOP_LEVEL_CHECKED_RE.exec(line);
      const nextLine = lines.slice(i + 1).find((candidate) => candidate.trim()) ?? '';
      // Never detach a parent task that owns indented sub-items right below it
      if (match && !INDENTED_CHILD_RE.test(nextLine)) {
        completedItems.push({
          completedIndex: completedItems.length,
          lineIndex: i,
          text: expandMarkdownLineBreaks(match[2] ?? '').trim(),
          rawLine: line,
        });
        continue;
      }
    }
    activeLines.push(line);
  }

  return {
    sourceMd: normalized,
    activeMd: activeLines.join('\n'),
    completedItems,
  };
}

/**
 * Recombines edited active Markdown with preserved collapsed completed lines losslessly.
 * Any newly checked lines emitted inside `nextActiveMd` stay intact alongside existing collapsed lines.
 */
export function recombinePartitionedMarkdown(
  nextActiveMd: string,
  partition: PartitionedChecklist,
): string {
  const cleanActive = nextActiveMd.replace(/\r\n/g, '\n');
  if (cleanActive === partition.activeMd) return partition.sourceMd;
  const before = partition.activeMd.split('\n');
  const after = cleanActive ? cleanActive.split('\n') : [];
  // Map old line boundaries to edited lines. LCS keeps hidden tasks beside their
  // original neighbours even when visible lines are inserted or removed.
  const anchors: [number, number][] = [];
  if (before.length * after.length <= 1_000_000) {
    const rows = Array.from({ length: before.length + 1 }, () => new Uint32Array(after.length + 1));
    for (let i = before.length - 1; i >= 0; i -= 1) {
      for (let j = after.length - 1; j >= 0; j -= 1) {
        rows[i]![j] = before[i] === after[j] ? rows[i + 1]![j + 1]! + 1 : Math.max(rows[i + 1]![j]!, rows[i]![j + 1]!);
      }
    }
    let i = 0; let j = 0;
    while (i < before.length && j < after.length) {
      if (before[i] === after[j]) { anchors.push([i++, j++]); }
      else if (rows[i + 1]![j]! > rows[i]![j + 1]!) i += 1;
      else j += 1;
    }
  } else {
    // Bounded fallback for very large notes; monotonic anchors preserve order.
    let j = 0;
    before.forEach((line, i) => {
      const found = after.indexOf(line, j);
      if (found >= 0) { anchors.push([i, found]); j = found + 1; }
    });
  }
  const insertions = new Map<number, string[]>();
  partition.completedItems.forEach((item, index) => {
    const boundary = item.lineIndex - index;
    const next = anchors.find(([oldLine]) => oldLine >= boundary);
    const prev = anchors.filter(([oldLine]) => oldLine < boundary).at(-1);
    const oldStart = prev ? prev[0] + 1 : 0;
    const newStart = prev ? prev[1] + 1 : 0;
    const oldEnd = next?.[0] ?? before.length;
    const newEnd = next?.[1] ?? after.length;
    const at = Math.min(newEnd, newStart + Math.round((boundary - oldStart) * (newEnd - newStart) / Math.max(1, oldEnd - oldStart)));
    insertions.set(at, [...(insertions.get(at) ?? []), item.rawLine]);
  });
  return Array.from({ length: after.length + 1 }, (_, i) => [...(insertions.get(i) ?? []), ...(i < after.length ? [after[i]!] : [])]).flat().join('\n');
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
  return lines.join('\n');
}
