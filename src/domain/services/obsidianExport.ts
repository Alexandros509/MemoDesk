import type { Memo, ObsidianExportConfig, Workspace } from '../models/types';
import { getDisplayTitle, isPristineEmptyMemo } from './memoLifecycle';
import { collectLeafMemoIds } from './splitTree';

export interface DateTokens {
  YYYY: string;
  YY: string;
  MM: string;
  DD: string;
  isoDate: string;
  shortDate: string;
}

export function formatLocalDateTokens(timestamp: number): DateTokens {
  const d = new Date(timestamp);
  const YYYY = String(d.getFullYear());
  const YY = YYYY.slice(-2);
  const MM = String(d.getMonth() + 1).padStart(2, '0');
  const DD = String(d.getDate()).padStart(2, '0');
  return {
    YYYY,
    YY,
    MM,
    DD,
    isoDate: `${YYYY}-${MM}-${DD}`,
    shortDate: `${YY}${MM}${DD}`,
  };
}

export function isMemoCreatedToday(memo: Pick<Memo, 'createdAt'>, now: number = Date.now()): boolean {
  return formatLocalDateTokens(memo.createdAt).isoDate === formatLocalDateTokens(now).isoDate;
}

/**
 * Sanitizes a filename stem to be 100% compatible with Obsidian wikilinks and Windows/macOS/Linux filesystems.
 * Strips OS-illegal characters (`\ / : * ? " < > |`) and Obsidian wikilink-breaking characters (`# ^ [ ]`).
 */
export function sanitizeObsidianFilename(raw: string): string {
  const printable = Array.from(raw)
    .map((ch) => (ch.charCodeAt(0) < 32 ? ' ' : ch))
    .join('');
  const cleaned = printable
    .replace(/[\\/:*?"<>|#^[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 80)
    .trim();
  return cleaned || '제목 없음';
}

export function normalizeVaultSubfolder(folder: string): string {
  const parts = folder
    .replace(/\\/g, '/')
    .split('/')
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0 && segment !== '.' && segment !== '..');
  return parts.join('/');
}

function applyDateAndTitleTemplate(template: string, timestamp: number, title: string): string {
  const t = formatLocalDateTokens(timestamp);
  return template
    .replace(/\{YYYY-MM-DD\}/g, t.isoDate)
    .replace(/\{YYMMDD\}/g, t.shortDate)
    .replace(/\{YYYY\}/g, t.YYYY)
    .replace(/\{YY\}/g, t.YY)
    .replace(/\{MM\}/g, t.MM)
    .replace(/\{DD\}/g, t.DD)
    .replace(/\{title\}/g, title);
}

export function buildObsidianFileName(
  memo: Memo,
  template: string = '{YYYY-MM-DD} {title}',
  disambiguator?: number,
): string {
  const rawTitle = getDisplayTitle(memo);
  const rawStem = applyDateAndTitleTemplate(template.trim() || '{YYYY-MM-DD} {title}', memo.createdAt, rawTitle);
  const withoutMd = rawStem.replace(/\.md$/i, '');
  const safeStem = sanitizeObsidianFilename(withoutMd);
  const suffix = disambiguator && disambiguator > 1 ? ` (${disambiguator})` : '';
  return `${safeStem}${suffix}.md`;
}

export function buildObsidianRelativePath(
  memo: Memo,
  config: Pick<ObsidianExportConfig, 'targetSubfolder' | 'fileNameTemplate'>,
  disambiguator?: number,
): string {
  const folder = normalizeVaultSubfolder(config.targetSubfolder);
  const fileName = buildObsidianFileName(memo, config.fileNameTemplate, disambiguator);
  return folder ? `${folder}/${fileName}` : fileName;
}

export function buildDailyRelativePath(
  timestamp: number,
  config: Pick<ObsidianExportConfig, 'dailyFolder' | 'dailyFilePattern'>,
): string {
  const folder = normalizeVaultSubfolder(config.dailyFolder);
  const pattern = config.dailyFilePattern.trim() || '{YYYY-MM-DD}.md';
  const rawName = applyDateAndTitleTemplate(pattern, timestamp, '');
  const stem = sanitizeObsidianFilename(rawName.replace(/\.md$/i, ''));
  const fileName = `${stem}.md`;
  return folder ? `${folder}/${fileName}` : fileName;
}

export function getWikilinkTarget(relativePath: string): string {
  const normalized = relativePath.replace(/\\/g, '/');
  const base = normalized.slice(normalized.lastIndexOf('/') + 1);
  return base.replace(/\.md$/i, '');
}

function escapeYamlScalar(value: string): string {
  if (/^[a-zA-Z0-9가-힣._/-]+$/.test(value) && !/^(true|false|null|~)$/i.test(value)) {
    return value;
  }
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/** Escapes text that would turn into a heading, quote, list, or rule once it starts its own line. */
function escapeLineStart(text: string): string {
  return text
    .replace(/^(?=#{1,6}(?:\s|$)|>|[-+](?:\s|$)|-+\s*$|=+\s*$)/, '\\')
    .replace(/^(\d+)([.)])(?=\s|$)/, '$1\\$2');
}

/**
 * The editor stores line breaks, empty paragraphs, and edge spaces as `<br>`, `<p></p>`, and `&#32;` so that
 * reopening a memo is lossless. An exported note is read as plain Markdown, so write real line breaks instead.
 * Code, escaped literals (`\<br>`), table rows, and headings are left as they are.
 */
export function toReadableMarkdown(md: string): string {
  const out: string[] = [];
  let fence = '';
  for (const line of md.replace(/\r\n/g, '\n').split('\n')) {
    const [prefix = '', quote = '', marker = ''] =
      /^((?:[ \t]|>)*)((?:(?:[-*+]|\d+[.)])[ \t]+)*)(?:\[[ xX]\][ \t]+)?/.exec(line) ?? [];
    const text = line.slice(prefix.length);
    const mark = /^(`{3,}|~{3,})(.*)$/.exec(text);
    if (fence) {
      if (mark?.[1]?.startsWith(fence) && !mark[2]?.trim()) fence = '';
      out.push(line);
      continue;
    }
    if (mark?.[1] && !(mark[1].startsWith('`') && mark[2]?.includes('`'))) {
      fence = mark[1];
      out.push(line);
      continue;
    }
    if (/^(?:\||#{1,6}\s)/.test(text)) {
      out.push(line);
      continue;
    }
    if (text === '<p></p>') {
      out.push(prefix.trimEnd() ? prefix : '');
      continue;
    }

    // Emphasis cannot span a blank line, so keep consecutive breaks inside formatted text.
    const formatted = /(?:^|[^\\])(?:\*|~~)|<(?:strong|em|s)>/.test(text);
    const continuation = quote + ' '.repeat(marker.length);
    const pieces = text
      .replace(/^(?:&#(?:32|9);)+|(?:&#(?:32|9);)+$/g, '')
      .replace(/\\.|(`+)(?!`).*?[^`]\1(?!`)|(?:<br>)+/g, (token) =>
        token.startsWith('<br>') && !(formatted && token.length > 4) ? token.replace(/<br>/g, '\n') : token,
      )
      .split('\n');
    pieces.forEach((piece, i) => {
      if (i === 0) out.push(prefix + piece.trimEnd());
      else out.push((continuation + escapeLineStart(piece.trim())).trimEnd());
    });
  }
  return out.join('\n').trimEnd();
}

/**
 * Renders an Obsidian-compatible Seed / Fleeting Markdown document matching standard YAML frontmatter.
 */
export function renderObsidianSeedMarkdown(
  memo: Memo,
  config: Pick<ObsidianExportConfig, 'frontmatterType' | 'includeDescription'>,
): string {
  const { isoDate } = formatLocalDateTokens(memo.createdAt);
  const displayTitle = getDisplayTitle(memo);
  const fmType = config.frontmatterType.trim() || 'seed';
  const frontmatter: string[] = ['---', `type: ${escapeYamlScalar(fmType)}`, `created: ${isoDate}`];
  if (config.includeDescription) {
    frontmatter.push('description: ""');
  }
  const cleanTags = memo.tags
    .map((tag) => tag.trim().replace(/^#/, ''))
    .filter((tag) => tag.length > 0);
  if (cleanTags.length === 0) {
    frontmatter.push('tags: []');
  } else {
    frontmatter.push('tags:');
    for (const tag of cleanTags) {
      frontmatter.push(`  - ${escapeYamlScalar(tag)}`);
    }
  }
  // Lets a person or tool trace the note back to its memo. The app itself keeps using the export ledger.
  frontmatter.push(`origin: ${escapeYamlScalar(`memodesk:${memo.id}`)}`);
  frontmatter.push('---');

  const body = toReadableMarkdown(memo.contentMd);
  if (!body) {
    return `${frontmatter.join('\n')}\n# ${displayTitle}\n`;
  }
  return `${frontmatter.join('\n')}\n# ${displayTitle}\n\n${body}\n`;
}

/**
 * Inserts `- [[wikilinkTarget]]` exactly once under `sectionHeading` inside an existing Daily note.
 * Never alters unrelated sections (e.g. `## 몸으로 쓴 글`). Replaces an empty `- [[]]` placeholder when present.
 */
export function insertDailySeedLink(
  dailyContent: string,
  sectionHeading: string,
  wikilinkTarget: string,
): { content: string; status: 'linked' | 'already_linked' } {
  const normalized = dailyContent.replace(/\r\n/g, '\n');
  const escapedTarget = wikilinkTarget.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const existingLinkRe = new RegExp(`\\[\\[(?:[^\\]|]*/)?${escapedTarget}(?:\\|[^\\]]*)?\\]\\]`);
  if (existingLinkRe.test(normalized)) {
    return { content: dailyContent, status: 'already_linked' };
  }

  const bulletLine = `- [[${wikilinkTarget}]]`;
  const heading = sectionHeading.trim() || '## 오늘의 씨앗';
  const lines = normalized.split('\n');
  const headingIdx = lines.findIndex((line) => line.trim() === heading);

  if (headingIdx === -1) {
    const trimmedEnd = normalized.replace(/\n+$/g, '');
    const prefix = trimmedEnd ? `${trimmedEnd}\n\n` : '';
    return { content: `${prefix}${heading}\n${bulletLine}\n`, status: 'linked' };
  }

  let sectionEnd = lines.length;
  for (let i = headingIdx + 1; i < lines.length; i += 1) {
    if (/^#{1,6}\s+/.test(lines[i] ?? '')) {
      sectionEnd = i;
      break;
    }
  }

  // Replace empty placeholder `- [[]]` inside this section if present
  for (let i = headingIdx + 1; i < sectionEnd; i += 1) {
    if (/^\s*[-*+]\s+\[\[\s*\]\]\s*$/.test(lines[i] ?? '')) {
      lines[i] = bulletLine;
      return { content: `${lines.join('\n').replace(/\n*$/, '\n')}`, status: 'linked' };
    }
  }

  // Insert right after the last non-empty line in the target section
  let insertAt = headingIdx + 1;
  for (let i = sectionEnd - 1; i > headingIdx; i -= 1) {
    if ((lines[i] ?? '').trim().length > 0) {
      insertAt = i + 1;
      break;
    }
  }
  lines.splice(insertAt, 0, bulletLine);
  return { content: `${lines.join('\n').replace(/\n*$/, '\n')}`, status: 'linked' };
}

export function shouldAutoExportMemo(
  memo: Memo,
  workspaces: Workspace[],
  config: ObsidianExportConfig,
): boolean {
  if (!config.enabled || !config.vaultPath.trim() || config.autoMode === 'off') return false;
  if (memo.status !== 'active' || isPristineEmptyMemo(memo)) return false;
  if (config.autoMode === 'all') return true;

  // Filtered mode: match either configured workspaces or configured tags
  const allowedWs = new Set(config.autoWorkspaceIds);
  if (allowedWs.size > 0) {
    if (allowedWs.has(memo.originWorkspaceId)) return true;
    for (const ws of workspaces) {
      if (!allowedWs.has(ws.id)) continue;
      const inSplit = collectLeafMemoIds(ws.layout).includes(memo.id);
      const inCanvas = Boolean(ws.canvasItems?.some((item) => item.memoId === memo.id));
      if (inSplit || inCanvas) return true;
    }
  }

  const allowedTags = new Set(
    config.autoTags.map((t) => t.trim().replace(/^#/, '').toLowerCase()).filter(Boolean),
  );
  if (allowedTags.size > 0) {
    if (memo.tags.some((t) => allowedTags.has(t.trim().replace(/^#/, '').toLowerCase()))) {
      return true;
    }
  }

  return false;
}

// ================= Zero-Dependency Standards-Compliant ZIP (Store + UTF-8 Flag) =================

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = (CRC32_TABLE[(c ^ bytes[i]!) & 0xff] ?? 0) ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear());
  const time =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((Math.floor(date.getSeconds() / 2)) & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f);
  return { time, date: dosDate };
}

/**
 * Builds a valid UTF-8 PKZIP archive (Store method 0) with zero third-party dependencies.
 */
export function buildStoredZipArchive(
  entries: Array<{ name: string; content: string; modifiedAt?: number }>,
): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name.replace(/\\/g, '/'));
    const dataBytes = encoder.encode(entry.content);
    const sum = crc32(dataBytes);
    const dt = dosDateTime(new Date(entry.modifiedAt ?? Date.now()));

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed (2.0)
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Compression method: Store
    lv.setUint16(10, dt.time, true);
    lv.setUint16(12, dt.date, true);
    lv.setUint32(14, sum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // Store
    cv.setUint16(12, dt.time, true);
    cv.setUint16(14, dt.date, true);
    cv.setUint32(16, sum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true); // Relative offset of local header
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, dataBytes);
    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // End of central directory signature
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLength = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of localParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(eocd, cursor);
  return out;
}
/** Local identity only: never included in synced settings or backups. */
export function normalizeVaultIdentity(path: string): string {
  const normalized = path.trim().replace(/\\/g, '/').replace(/\/+$/g, '');
  return /^[a-z]:/i.test(normalized) || normalized.startsWith('//') ? normalized.toLowerCase() : normalized;
}

export function exportLedgerKey(vaultPath: string, memoId: string): string {
  return JSON.stringify([normalizeVaultIdentity(vaultPath), memoId]);
}
