import { marked } from 'marked';

/**
 * Converts GFM Markdown (stored in domain Memo.contentMd) into TipTap-compatible HTML,
 * including TipTap TaskList (`ul[data-type="taskList"] > li[data-type="taskItem"]`).
 */
export function markdownToTipTapHtml(md: string): string {
  const normalized = md.replace(/\r\n/g, '\n');
  if (!normalized.trim()) return '<p></p>';

  const rawHtml = marked.parse(normalized, { gfm: true, breaks: true }) as string;

  // Transform standard marked checkbox <li><input type="checkbox" ...> into TipTap TaskList markup
  return rawHtml
    .replace(/<ul>\s*(<li>\s*<input[^>]*type="checkbox"[\s\S]*?)<\/ul>/g, (_, inner: string) => {
      const transformed = inner.replace(
        /<li>\s*<input([^>]*)type="checkbox"([^>]*)>\s*([\s\S]*?)<\/li>/g,
        (_m: string, pre: string, post: string, content: string) => {
          const isChecked = /checked/i.test(pre + post);
          const clean = content.trim();
          const wrapped = clean.startsWith('<p>') ? clean : `<p>${clean}</p>`;
          return `<li data-type="taskItem" data-checked="${isChecked ? 'true' : 'false'}"><label><input type="checkbox"${isChecked ? ' checked="checked"' : ''}><span></span></label><div>${wrapped}</div></li>`;
        },
      );
      return `<ul data-type="taskList">${transformed}</ul>`;
    });
}

function inlineNodeToMarkdown(node: ChildNode): string {
  if (node.nodeType === 3) {
    return node.textContent ?? '';
  }
  if (node.nodeType !== 1) return '';
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  const children = Array.from(el.childNodes).map(inlineNodeToMarkdown).join('');

  switch (tag) {
    case 'strong':
    case 'b':
      return children ? `**${children}**` : '';
    case 'em':
    case 'i':
      return children ? `*${children}*` : '';
    case 'code':
      return children ? `\`${children}\`` : '';
    case 'a': {
      const href = el.getAttribute('href') ?? '';
      return href ? `[${children || href}](${href})` : children;
    }
    case 'br':
      return '\n';
    default:
      return children;
  }
}

function blockNodeToMarkdown(node: ChildNode): string {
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
    return Array.from(el.childNodes).map(inlineNodeToMarkdown).join('');
  }

  if (tag === 'pre') {
    const codeText = el.textContent ?? '';
    return `\`\`\`\n${codeText.replace(/\n$/, '')}\n\`\`\``;
  }

  if (tag === 'ul') {
    const isTaskList = el.getAttribute('data-type') === 'taskList';
    const items = Array.from(el.children)
      .filter((c) => c.tagName.toLowerCase() === 'li')
      .map((li) => {
        if (isTaskList || li.getAttribute('data-type') === 'taskItem') {
          const checked = li.getAttribute('data-checked') === 'true';
          const div = li.querySelector(':scope > div');
          const text = div
            ? Array.from(div.childNodes).map(blockNodeToMarkdown).join(' ').trim()
            : Array.from(li.childNodes).map(inlineNodeToMarkdown).join('').trim();
          return `- [${checked ? 'x' : ' '}] ${text}`;
        }
        const text = Array.from(li.childNodes).map(blockNodeToMarkdown).join(' ').trim();
        return `- ${text}`;
      });
    return items.join('\n');
  }

  if (tag === 'ol') {
    const items = Array.from(el.children)
      .filter((c) => c.tagName.toLowerCase() === 'li')
      .map((li, idx) => {
        const text = Array.from(li.childNodes).map(blockNodeToMarkdown).join(' ').trim();
        return `${idx + 1}. ${text}`;
      });
    return items.join('\n');
  }

  return Array.from(el.childNodes).map(inlineNodeToMarkdown).join('');
}

/**
 * Serializes TipTap editor HTML back into clean, deterministic GFM Markdown.
 */
export function tipTapHtmlToMarkdown(html: string): string {
  if (typeof DOMParser === 'undefined') return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const blocks = Array.from(doc.body.childNodes)
    .map(blockNodeToMarkdown)
    .filter((chunk, idx, arr) => chunk.length > 0 || (idx > 0 && idx < arr.length - 1));
  return blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trimEnd();
}
