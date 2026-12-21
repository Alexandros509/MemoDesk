import { marked, Renderer, type Tokens } from 'marked';

/**
 * Custom marked renderer that converts GFM task items into TipTap TaskList markup
 * cleanly at the AST level — supporting loose lists, nested lists, and mixed lists
 * without fragile HTML regexes.
 */
function createTipTapRenderer(): Renderer {
  const renderer = new Renderer();

  renderer.checkbox = function () {
    return '';
  };

  renderer.list = function (token: Tokens.List): string {
    if (token.ordered || !token.items.some((item) => item.task)) {
      return Renderer.prototype.list.call(this, token);
    }

    // Split mixed regular bullets and task items into separate <ul> and <ul data-type="taskList"> runs
    const chunks: string[] = [];
    let currentKind: 'task' | 'bullet' | null = null;
    let currentHtml: string[] = [];

    const flush = () => {
      if (!currentKind || currentHtml.length === 0) return;
      if (currentKind === 'task') {
        chunks.push(`<ul data-type="taskList">${currentHtml.join('')}</ul>`);
      } else {
        chunks.push(`<ul>${currentHtml.join('')}</ul>`);
      }
      currentHtml = [];
    };

    for (const item of token.items) {
      const kind: 'task' | 'bullet' = item.task ? 'task' : 'bullet';
      if (currentKind !== kind) {
        flush();
        currentKind = kind;
      }
      if (kind === 'task') {
        const checked = Boolean(item.checked);
        const parsedBody = this.parser.parse(item.tokens).trim();
        const wrapped = parsedBody.startsWith('<p>') ? parsedBody : `<p>${parsedBody}</p>`;
        currentHtml.push(
          `<li data-type="taskItem" data-checked="${checked ? 'true' : 'false'}"><label><input type="checkbox"${checked ? ' checked="checked"' : ''}><span></span></label><div>${wrapped}</div></li>`,
        );
      } else {
        currentHtml.push(this.listitem(item));
      }
    }
    flush();

    return chunks.join('\n');
  };

  return renderer;
}

const tipTapRenderer = createTipTapRenderer();

/**
 * Converts GFM Markdown (stored in domain Memo.contentMd) into TipTap-compatible HTML,
 * including TipTap TaskList (`ul[data-type="taskList"] > li[data-type="taskItem"]`).
 */
export function markdownToTipTapHtml(md: string): string {
  const normalized = md.replace(/\r\n/g, '\n');
  if (!normalized.trim()) return '<p></p>';

  return marked.parse(normalized, {
    gfm: true,
    breaks: true,
    renderer: tipTapRenderer,
  }) as string;
}

function escapeInlineMarkdown(text: string): string {
  // Escape GFM inline syntax punctuation inside plain text nodes so literal text like `2*3*4`
  // or `~~raw~~` or `<div>` never mutates into formatting or HTML on reload.
  return text.replace(/&(?=#(?:\d+|x[\da-f]+);|[a-z][a-z0-9]+;)/gi, '&amp;')
    .replace(/([\\*_~`[\]<])/g, '\\$1');
}

function codeFence(text: string, minimum: number): string {
  let length = minimum;
  for (const match of text.matchAll(/`+/g)) length = Math.max(length, match[0].length + 1);
  return '`'.repeat(length);
}

function escapeLeadingBlockSyntax(blockText: string): string {
  return blockText
    .split('\n')
    .map((line) =>
      line
        .replace(/^(\s*)(#{1,6})(\s|$)/, '$1\\$2$3')
        .replace(/^(\s*)>/, '$1\\>')
        .replace(/^(\s*)([-+])(\s)/, '$1\\$2$3')
        .replace(/^(\s*\d+)([.)])(\s)/, '$1\\$2$3')
        .replace(/^(\s*)(-{3,})([ \t]*)$/, '$1\\$2$3'),
    )
    .join('\n');
}

function inlineNodeToMarkdown(node: ChildNode): string {
  if (node.nodeType === 3) {
    return escapeInlineMarkdown(node.textContent ?? '');
  }
  if (node.nodeType !== 1) return '';
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  // Never escape text inside inline <code> elements
  if (tag === 'code') {
    const raw = el.textContent ?? '';
    if (!raw) return '';
    const fence = codeFence(raw, 1);
    // Markdown strips one pair of padding spaces except on all-space spans.
    const pad = /^`|`$/.test(raw) || (/^ .* $/.test(raw) && raw.trim()) ? ' ' : '';
    return fence + pad + raw + pad + fence;
  }

  const children = Array.from(el.childNodes).map(inlineNodeToMarkdown).join('');
  // Markdown emphasis cannot open or close against whitespace. Emit only
  // fixed tag names, never attributes from clipboard HTML.
  if (/^\s|\s$/.test(children)) {
    if (tag === 'strong' || tag === 'b') return `<strong>${children}</strong>`;
    if (tag === 'em' || tag === 'i') return `<em>${children}</em>`;
    if (['s', 'del', 'strike'].includes(tag)) return `<s>${children}</s>`;
  }

  switch (tag) {
    case 'strong':
    case 'b':
      return children ? `**${children}**` : '';
    case 'em':
    case 'i':
      return children ? `*${children}*` : '';
    case 'del':
    case 's':
    case 'strike':
      return children ? `~~${children}~~` : '';
    case 'a': {
      const href = el.getAttribute('href') ?? '';
      return href ? `[${children || href}](${href})` : children;
    }
    case 'br':
      // Literal Markdown newlines can merge into a paragraph boundary or vanish
      // at EOF. An inline HTML break preserves even consecutive/trailing breaks.
      return '<br>';
    default:
      return children;
  }
}

function serializeListItemChildren(
  container: ParentNode,
  prefix: string,
  indent: string,
  markerWidth = 2,
): string {
  const blocks: string[] = [];

  for (const child of Array.from(container.childNodes)) {
    if (child.nodeType === 3) {
      const raw = (child.textContent ?? '').trim();
      if (raw) blocks.push(escapeLeadingBlockSyntax(escapeInlineMarkdown(raw)));
      continue;
    }
    if (child.nodeType !== 1) continue;
    const childEl = child as HTMLElement;
    // Skip the checkbox wrapper; retain every content block in its original order.
    if (childEl.tagName.toLowerCase() === 'label') continue;
    const block = blockNodeToMarkdown(childEl);
    if (block) blocks.push(block);
  }

  if (blocks.length === 0) return prefix;
  // Blank separators preserve real paragraphs. Continuations align with the
  // Markdown list marker (10. needs four spaces; [ ] is content, not a marker).
  const continuation = `${indent}${' '.repeat(markerWidth)}`;
  return blocks.map((block, blockIndex) => block.split('\n').map((line, lineIndex) =>
    `${blockIndex === 0 && lineIndex === 0 ? prefix : continuation}${line}`,
  ).join('\n')).join('\n\n');
}

function blockNodeToMarkdown(node: ChildNode, indent = ''): string {
  if (node.nodeType === 3) {
    return (node.textContent ?? '').trim();
  }
  if (node.nodeType !== 1) return '';
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'h1') return `# ${Array.from(el.childNodes).map(inlineNodeToMarkdown).join('').trim()}`;
  if (tag === 'h2') return `## ${Array.from(el.childNodes).map(inlineNodeToMarkdown).join('').trim()}`;
  if (tag === 'h3') return `### ${Array.from(el.childNodes).map(inlineNodeToMarkdown).join('').trim()}`;

  if (tag === 'p') {
    const text = escapeLeadingBlockSyntax(Array.from(el.childNodes).map(inlineNodeToMarkdown).join(''));
    // Markdown ignores surplus blank lines; keep intentional empty paragraphs
    // explicitly so reopening the editor recreates their exact number/location.
    // Encode boundary spaces so GFM cannot consume them as block indentation.
    return text.replace(/^[ \t]+|[ \t]+$/g, spaces =>
      spaces.replace(/ /g, '&#32;').replace(/\t/g, '&#9;')) || '<p></p>';
  }

  if (tag === 'hr') {
    return '---';
  }

  if (tag === 'blockquote') {
    const innerBlocks = Array.from(el.childNodes)
      .map((child) => blockNodeToMarkdown(child, ''))
      .filter((chunk) => chunk.length > 0);
    if (innerBlocks.length === 0) return '';
    return innerBlocks
      .join('\n\n')
      .split('\n')
      .map((line) => (line.length > 0 ? `> ${line}` : '>'))
      .join('\n');
  }

  if (tag === 'pre') {
    const codeEl = el.querySelector('code');
    const langMatch = codeEl?.className.match(/language-([^\s]+)/);
    const lang = langMatch?.[1] ?? '';
    const codeText = (codeEl?.textContent ?? el.textContent ?? '').replace(/\n$/, '');
    const fence = codeFence(codeText, 3);
    return `${fence}${lang}\n${codeText}\n${fence}`;
  }

  if (tag === 'ul') {
    const isTaskList = el.getAttribute('data-type') === 'taskList';
    const items = Array.from(el.children)
      .filter((c) => c.tagName.toLowerCase() === 'li')
      .map((li) => {
        if (isTaskList || li.getAttribute('data-type') === 'taskItem') {
          const checked = li.getAttribute('data-checked') === 'true';
          const div = li.querySelector(':scope > div');
          const prefix = `${indent}- [${checked ? 'x' : ' '}] `;
          return serializeListItemChildren(div ?? li, prefix, indent);
        }
        return serializeListItemChildren(li, `${indent}- `, indent);
      });
    return items.join('\n');
  }

  if (tag === 'ol') {
    const startAttr = Number.parseInt(el.getAttribute('start') ?? '1', 10);
    const start = Number.isFinite(startAttr) && startAttr > 0 ? startAttr : 1;
    const items = Array.from(el.children)
      .filter((c) => c.tagName.toLowerCase() === 'li')
      .map((li, idx) => {
        const marker = `${start + idx}. `;
        return serializeListItemChildren(li, `${indent}${marker}`, indent, marker.length);
      });
    return items.join('\n');
  }

  return Array.from(el.childNodes).map(inlineNodeToMarkdown).join('');
}

/**
 * Serializes TipTap editor HTML back into clean, deterministic GFM Markdown
 * preserving strikethrough, blockquotes (multi-paragraph), horizontal rules,
 * nested lists, code blocks, and task checklists.
 */
export function tipTapHtmlToMarkdown(html: string): string {
  if (typeof DOMParser === 'undefined') return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const blocks = Array.from(doc.body.childNodes)
    .filter((node) => node.nodeType === 1 || Boolean(node.textContent?.trim()))
    .map((node) => blockNodeToMarkdown(node, ''));
  if (blocks.length === 1 && blocks[0] === '<p></p>') return '';
  // Never normalize document-wide whitespace: it also belongs to code blocks.
  return blocks.join('\n\n');
}
