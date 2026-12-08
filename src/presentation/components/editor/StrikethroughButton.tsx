import { useEditorState, type Editor } from '@tiptap/react';
import { Button } from '../ui/primitives';

export function StrikethroughButton({
  editor,
  size = 'icon',
  disabled = false,
}: {
  editor: Editor | null;
  size?: 'icon' | 'xsIcon';
  disabled?: boolean;
}) {
  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => current?.isActive('strike') ?? false,
  }) ?? false;
  const preserveSelection = (event: { preventDefault: () => void }) => event.preventDefault();

  return (
    <Button
      size={size}
      variant={active ? 'active' : 'ghost'}
      title="취소선"
      aria-label="취소선"
      aria-pressed={active}
      disabled={disabled || !editor || editor.isDestroyed}
      onMouseDown={preserveSelection}
      onPointerDown={preserveSelection}
      onClick={() => editor?.chain().focus().toggleStrike().run()}
    >
      <span aria-hidden="true" className="text-sm font-semibold line-through">S</span>
    </Button>
  );
}
