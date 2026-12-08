import type { Editor } from '@tiptap/react';
import { Icon } from '../icons/UntitledIcons';
import { Button } from '../ui/primitives';
import { StrikethroughButton } from './StrikethroughButton';

/** Shared desktop controls stay visible in cards and expanded editing. */
export function MemoFormattingControls({ editor }: { editor: Editor | null }) {
  const preserveSelection = (event: { preventDefault: () => void }) => event.preventDefault();
  return (
    <div role="group" aria-label="본문 서식" className="inline-flex shrink-0 items-center gap-0.5">
      <Button size="xsIcon" title="굵게 (Ctrl+B)" disabled={!editor || editor.isDestroyed}
        onMouseDown={preserveSelection} onPointerDown={preserveSelection}
        onClick={() => editor?.chain().focus().toggleBold().run()}>
        <Icon name="bold" size={12} />
      </Button>
      <StrikethroughButton editor={editor} size="xsIcon" />
      <Button size="xsIcon" title="체크리스트 토글" disabled={!editor || editor.isDestroyed}
        onMouseDown={preserveSelection} onPointerDown={preserveSelection}
        onClick={() => editor?.chain().focus().toggleTaskList().run()}>
        <Icon name="checkSquare" size={12} />
      </Button>
      <Button size="xsIcon" title="글머리 목록" disabled={!editor || editor.isDestroyed}
        onMouseDown={preserveSelection} onPointerDown={preserveSelection}
        onClick={() => editor?.chain().focus().toggleBulletList().run()}>
        <Icon name="list" size={12} />
      </Button>
    </div>
  );
}
