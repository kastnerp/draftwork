import { useEditorState } from '@tiptap/react';
import { Fragment } from 'react';
import { topBlock } from '../../core/blocks';
import { BETWEEN, caretInBlock, textblocks, type OutlineItem } from '../../core/outline';
import { InlineContent } from '../../editor/InlineContent';
import { addNote, saveForLater, type Passage } from '../../workspace/actions';
import { useWorkspace } from '../../workspace/context';
import { IconButton } from '../../ui';
import { DragRow, focusActiveRow, Slot } from './drag';
import { movingBlocks, type Place } from './places';
import type { Selection } from './selection';

/** Id of the topic, or the whole paragraph, list or quote, that the cursor is in. */
export function useActiveItemId(): string | null {
  const { editor } = useWorkspace();
  return useEditorState({
    editor,
    selector: ({ editor }) => (topBlock(editor.state.selection)?.attrs.id as string | undefined) ?? null,
  });
}

interface BlockListProps {
  items: OutlineItem[];
  places: Map<string, Place>;
  selection: Selection;
  /** The selected items of the whole panel, in order. They move together. */
  selected: OutlineItem[];
  activeId: string | null;
}

/** Whole paragraphs, lists and quotes to select and drag. */
export function BlockList({ items, places, selection, selected, activeId }: BlockListProps) {
  const ws = useWorkspace();
  return (
    <ul>
      {items.map((item) => (
        <li key={item.id}>
          <DragRow
            id={item.id}
            moving={movingBlocks(selection.has(item.id) ? selected : [item])}
            active={item.id === activeId}
            selected={selection.has(item.id)}
          >
            <button
              type="button"
              className="reorder-pick"
              data-type={item.type}
              aria-pressed={selection.has(item.id)}
              aria-current={item.id === activeId || undefined}
              onClick={(event) => {
                if (!selection.click(item.id, event)) return;
                ws.apply((s) => caretInBlock(s, item.id));
                ws.scrollToBlock(item.id);
              }}
            >
              <span className="reorder-text">
                {textblocks(item.node)
                  .filter((block) => block.content.size)
                  .map((block, i) => (
                    <Fragment key={i}>
                      {i > 0 && BETWEEN}
                      <InlineContent content={block.content} />
                    </Fragment>
                  ))}
                {!item.node.textContent && <span className="empty">{item.type === 'image' ? `Picture: ${item.text}` : 'Empty paragraph'}</span>}
              </span>
            </button>
          </DragRow>
          <Slot place={places.get(`after:${item.id}`)!} />
        </li>
      ))}
    </ul>
  );
}

/** Panel buttons for the selected rows. Always there, so selecting does not shift the list. */
export function SelectionActions({ passage, onMove }: { passage: Passage | null; onMove: () => void }) {
  const ws = useWorkspace();
  return (
    <>
      <IconButton icon="arrowDown" label="Move selection to…" disabled={!passage} onClick={onMove} />
      <IconButton icon="note" label="Add a note to the selection" disabled={!passage} onClick={() => void addNote(ws, passage!)} />
      <IconButton
        icon="save"
        label="Save selection for later"
        disabled={!passage}
        onClick={() => void saveForLater(ws, passage!).then(focusActiveRow)}
      />
    </>
  );
}
