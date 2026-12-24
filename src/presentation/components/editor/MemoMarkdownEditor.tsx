import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Selection } from '@tiptap/pm/state';
import { useEffect, useRef } from 'react';
import { useMemoDeskStore } from '@/application/store/useMemoDeskStore';
import { markdownToTipTapHtml, tipTapHtmlToMarkdown } from './markdownCodec';
import { registerEditorSource } from './editorCommit';

export interface MemoMarkdownEditorProps {
  memoId: string;
  contentMd: string;
  onChangeMd: (nextMd: string) => void;
  restoreFullSource?: (visibleMd: string) => string;
  onEditorReady?: (editor: Editor | null) => void;
  onFocusEditor?: (editor: Editor) => void;
  onBlurEditor?: () => void;
  autoFocus?: boolean;
  placeholder?: string;
  autoGrow?: boolean;
  className?: string;
}

const DEFAULT_PLACEHOLDER = '여기를 클릭해 바로 작성하세요... (Ctrl+B 굵게 · - [ ] 체크박스)';

export function MemoMarkdownEditor({
  memoId,
  contentMd,
  onChangeMd,
  restoreFullSource,
  onEditorReady,
  onFocusEditor,
  onBlurEditor,
  autoFocus = false,
  placeholder = DEFAULT_PLACEHOLDER,
  autoGrow = false,
  className = '',
}: MemoMarkdownEditorProps) {
  const lastEmittedMdRef = useRef<string>(contentMd);
  const onChangeRef = useRef(onChangeMd);
  onChangeRef.current = onChangeMd;
  const onFocusRef = useRef(onFocusEditor);
  onFocusRef.current = onFocusEditor;
  const onBlurRef = useRef(onBlurEditor);
  onBlurRef.current = onBlurEditor;
  const sourceRef = useRef({ contentMd, restoreFullSource });
  sourceRef.current = { contentMd, restoreFullSource };

  const editor: Editor | null = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      TaskList,
      TaskItem.configure({
        nested: false,
      }),
      Link.configure({
        openOnClick: false,
        autolink: true,
      }),
      Placeholder.configure({
        placeholder,
      }),
    ],
    content: markdownToTipTapHtml(contentMd),
    parseOptions: { preserveWhitespace: true },
    editorProps: {
      handleKeyDown(view, event) {
        // Native body editing owns Ctrl+T (macOS: Command+T); browsers retain new tabs.
        const platform = useMemoDeskStore.getState();
        const strikeModifier = platform.desktopOS === 'macos'
          ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
        if (platform.isDesktopNative && editor && editor.isEditable &&
          !event.defaultPrevented && !event.isComposing && !view.composing && strikeModifier &&
          !event.shiftKey && !event.altKey && event.key.toLowerCase() === 't') {
          if (!event.repeat) editor.commands.toggleStrike();
          return true;
        }
        if (event.key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.altKey &&
          !event.metaKey && !event.defaultPrevented && !event.isComposing && !view.composing &&
          view.state.selection.empty) {
          const { $from } = view.state.selection;
          // The first item has no preceding sibling to nest under. Keep focus
          // in the editor instead of tabbing to an unrelated board control.
          if ($from.depth >= 3 && $from.parent.type.name === 'paragraph' &&
            $from.node(-1).type.name === 'listItem' && $from.index(-2) === 0) return true;
        }
        const removeEmptyListMarker = event.key === 'Backspace' && !event.shiftKey;
        const outdentParagraph = event.key === 'Tab' && event.shiftKey;
        if ((removeEmptyListMarker || outdentParagraph) && editor && !event.defaultPrevented &&
          !event.isComposing && !view.composing && !event.altKey &&
          !event.ctrlKey && !event.metaKey && view.state.selection.empty) {
          const { $from } = view.state.selection;
          if ($from.parent.type.name === 'paragraph' && (outdentParagraph ||
            ($from.parentOffset === 0 && $from.parent.content.size === 0))) {
            const item = $from.node($from.depth - 1);
            if (item.type.name === 'listItem' || item.type.name === 'taskItem') {
              // Backspace only removes empty markers; nonempty text keeps normal
              // deletion semantics. Shift+Tab explicitly outdents one paragraph.
              return $from.index($from.depth - 1) === 0
                ? editor.commands.liftListItem(item.type.name)
                : editor.commands.lift('paragraph');
            }
            // Default joinBackward can pull the empty paragraph back into the
            // preceding list, where the next Backspace would lift it again.
            if (removeEmptyListMarker) {
              const start = $from.before();
              const previous = view.state.doc.resolve(start).nodeBefore;
              if (previous && ['bulletList', 'orderedList', 'taskList'].includes(previous.type.name)) {
                const tr = view.state.tr.delete(start, $from.after());
                tr.setSelection(Selection.near(tr.doc.resolve(start), -1));
                view.dispatch(tr.scrollIntoView());
                return true;
              }
            }
          }
        }
        if (event.key !== 'ArrowUp' || event.isComposing || view.composing || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey || !view.state.selection.empty) return false;
        if (!view.endOfTextblock('up')) return false;
        const first = view.coordsAtPos(Selection.atStart(view.state.doc).from);
        if (view.coordsAtPos(view.state.selection.from).top > first.bottom) return false;
        const title = view.dom.closest('.memo-surface, [data-mobile-card="true"]')?.querySelector<HTMLInputElement>('input[data-memo-title]');
        if (!title) return false;
        title.focus(); title.setSelectionRange(title.value.length, title.value.length);
        return true;
      },
      attributes: {
        class: 'memodesk-tiptap',
        'data-testid': `memo-editor-${memoId}`,
        spellcheck: 'false',
      },
      handleClick(_view, _pos, event) {
        const target = event.target as HTMLElement | null;
        const anchor = target?.closest('a');
        if (anchor && (event.ctrlKey || event.metaKey)) {
          const href = anchor.getAttribute('href');
          if (href) window.open(href, '_blank', 'noopener,noreferrer');
          return true;
        }
        return false;
      },
    },
    onUpdate({ editor: ed }) {
      const md = tipTapHtmlToMarkdown(ed.getHTML());
      if (md !== lastEmittedMdRef.current) {
        lastEmittedMdRef.current = md;
        onChangeRef.current(md);
      }
    },
    onFocus({ editor: ed }) {
      onFocusRef.current?.(ed);
    },
    onBlur() {
      onBlurRef.current?.();
    },
  });

  useEffect(() => {
    if (!editor) return;
    return registerEditorSource(editor, () => {
      const { contentMd: source, restoreFullSource: restore } = sourceRef.current;
      const visible = tipTapHtmlToMarkdown(editor.getHTML());
      const canonical = tipTapHtmlToMarkdown(markdownToTipTapHtml(source));
      return restore ? restore(visible) : visible === canonical ? source : visible;
    });
  }, [editor]);

  useEffect(() => {
    onEditorReady?.(editor ?? null);
    return () => onEditorReady?.(null);
  }, [editor, onEditorReady]);

  useEffect(() => {
    if (!editor) return;
    const title = editor.view.dom.closest('.memo-surface, [data-mobile-card="true"]')?.querySelector<HTMLInputElement>('input[data-memo-title]');
    if (!title) return;
    const navigate = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowDown' || event.isComposing || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey || title.selectionStart !== title.selectionEnd) return;
      event.preventDefault(); editor.commands.focus('start');
    };
    title.addEventListener('keydown', navigate);
    return () => title.removeEventListener('keydown', navigate);
  }, [editor]);

  // Sync external updates (e.g., switching tabs, conflict resolution, backup import, undo)
  useEffect(() => {
    if (!editor) return;
    if (contentMd !== lastEmittedMdRef.current) {
      lastEmittedMdRef.current = contentMd;
      editor.commands.setContent(markdownToTipTapHtml(contentMd), false, { preserveWhitespace: true });
    }
  }, [editor, contentMd]);

  useEffect(() => {
    if (autoFocus && editor) {
      editor.commands.focus('end');
    }
  }, [autoFocus, editor]);

  return (
    <div
      className={`${
        autoGrow
          ? 'min-h-[68px] overflow-visible scroll-mt-4 scroll-mb-24 px-3.5 pt-1.5 pb-3.5 cursor-text'
          : 'flex-1 min-h-0 overflow-y-auto px-3.5 pt-1.5 pb-3.5 cursor-text'
      } ${className}`}
      onClick={(e) => {
        // Clicking empty bottom space of the memo card immediately focuses cursor at the end (sticky-note UX)
        if (editor && e.target === e.currentTarget) {
          editor.commands.focus('end');
        }
      }}
    >
      <EditorContent editor={editor} className={autoGrow ? 'min-h-[56px]' : 'h-full'} />
    </div>
  );
}
