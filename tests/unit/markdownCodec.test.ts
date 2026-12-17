import { describe, expect, it } from 'vitest';
import { markdownToTipTapHtml } from '@/presentation/components/editor/markdownCodec';

describe('markdownCodec GFM -> TipTap HTML conversion', () => {
  it('keeps explicit empty paragraphs and trailing hard breaks when parsing stored Markdown', () => {
    const html = markdownToTipTapHtml('<p></p>\n\nfirst<br><br>last<br>\n\n<p></p>');
    expect(html.match(/<p><\/p>/g)).toHaveLength(2);
    expect(html).toContain('first<br><br>last<br>');
  });

  it('converts strikethrough, horizontal rules, multi-paragraph blockquotes, and nested lists cleanly', () => {
    const md = [
      '일반 문단과 ~~취소선~~ 그리고 **굵게**',
      '',
      '---',
      '',
      '> quote one',
      '>',
      '> quote two',
      '',
      '- 상위 항목',
      '  - 하위 항목 1',
      '  - 하위 항목 2',
      '',
      '- [ ] 할 일',
      '- [x] 완료',
    ].join('\n');

    const html = markdownToTipTapHtml(md);
    expect(html).toContain('<del>취소선</del>');
    expect(html).toContain('<hr>');
    expect(html).toContain('<blockquote>');
    expect(html).toContain('<p>quote one</p>');
    expect(html).toContain('<p>quote two</p>');
    expect(html).toContain('<ul>');
    expect(html).toContain('하위 항목 1');
    // Task list following a normal list is transformed without swallowing the preceding normal list
    expect(html).toContain('<ul data-type="taskList">');
    expect(html).toContain('data-checked="false"');
    expect(html).toContain('data-checked="true"');
  });

  it('keeps escaped literal punctuation as plain text without turning into formatting or headings', () => {
    const escapedMd = [
      '2\\*3\\*4 및 a\\_b\\_c 그리고 \\~\\~문자그대로\\~\\~',
      '',
      '\\# 제목이 아닌 문단',
      '',
      '\\### 소제목이 아닌 문단',
      '',
      '\\> 인용이 아닌 문단',
      '',
      '\\- 목록이 아닌 문단',
      '',
      '1\\. 번호목록이 아닌 문단',
      '',
      '\\---',
      '',
      '인라인 코드 `2*3*4` 그대로',
    ].join('\n');

    const html = markdownToTipTapHtml(escapedMd);
    expect(html).not.toContain('<em>');
    expect(html).not.toContain('<del>');
    expect(html).not.toContain('<h1>');
    expect(html).not.toContain('<h3>');
    expect(html).not.toContain('<blockquote>');
    expect(html).not.toContain('<ul>');
    expect(html).not.toContain('<ol>');
    expect(html).not.toContain('<hr>');
    expect(html).toContain('2*3*4');
    expect(html).toContain('a_b_c');
    expect(html).toContain('~~문자그대로~~');
    expect(html).toContain('# 제목이 아닌 문단');
    expect(html).toContain('### 소제목이 아닌 문단');
    expect(html).toContain('<code>2*3*4</code>');
  });
});
