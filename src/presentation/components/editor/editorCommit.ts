import type { Editor } from '@tiptap/react';
import { tipTapHtmlToMarkdown } from './markdownCodec';

export class CompositionPendingError extends Error {}

const readers = new WeakMap<Editor, () => string>();

export function registerEditorSource(editor: Editor, read: () => string): () => void {
  readers.set(editor, read);
  return () => { readers.delete(editor); };
}

/** Every explicit commit must include content folded out of the visible editor. */
export function readEditorSource(editor: Editor): string {
  if (editor.isDestroyed) throw new Error('편집기가 닫혔습니다. 다시 시도해주세요.');
  return readers.get(editor)?.() ?? tipTapHtmlToMarkdown(editor.getHTML());
}

export async function settleEditorComposition(editor: Editor | null): Promise<void> {
  if (editor && !editor.isDestroyed && editor.view.composing) {
    await new Promise<void>((resolve, reject) => {
      const dom = editor.view.dom;
      const finish = () => { clearTimeout(timer); dom.removeEventListener('compositionend', finish); resolve(); };
      const timer = setTimeout(() => { dom.removeEventListener('compositionend', finish); reject(new CompositionPendingError('입력을 마친 뒤 다시 완료해주세요.')); }, 1500);
      dom.addEventListener('compositionend', finish, { once: true });
    });
  }
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}
