import { describe, expect, it } from 'vitest';
import { markdownToTipTapHtml } from '@/presentation/components/editor/markdownCodec';

describe('markdownCodec GFM -> TipTap HTML conversion', () => {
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
});
