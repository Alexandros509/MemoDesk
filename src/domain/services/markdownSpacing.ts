/** Expand editor spacing HTML for previews/geometry, keeping code literal. */
export function expandMarkdownLineBreaks(contentMd: string): string {
  let fence: { char: string; length: number } | null = null;
  let inlineTicks = 0;
  return contentMd.split('\n').map((line) => {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (marker && (!fence || (marker[1]![0] === fence.char && marker[1]!.length >= fence.length && !marker[2]!.trim()))) {
      fence = fence ? null : { char: marker[1]![0]!, length: marker[1]!.length };
      return line;
    }
    if (fence) return line;
    return line.replace(/(?<!\\)(`+|<p><\/p>|<br\s*\/?>)/gi, (part: string) => {
      if (part.startsWith('`')) {
        if (!inlineTicks) inlineTicks = part.length;
        else if (inlineTicks === part.length) inlineTicks = 0;
        return part;
      }
      return inlineTicks ? part : '\n';
    });
  }).join('\n');
}
