import { Fragment, Slice } from '@tiptap/pm/model';
import { EditorContent, useEditor } from '@tiptap/react';
import { useEffect, useMemo, useRef } from 'react';
import { joinFragments } from '../core/blocks';
import { draftExtensions } from './extensions';
import { parseDoc, type DocJSON } from './schema';

interface DocFieldProps {
  /** Accessible name. */
  label: string;
  doc: DocJSON;
  /** Called on every edit. Not called when `doc` changes from outside. */
  onChange: (doc: DocJSON) => void;
  placeholder?: string;
  /** Holds one paragraph only, for a sentence variant: pasted blocks are flattened and Enter adds nothing. */
  inline?: boolean;
  autoFocus?: boolean;
  /** Return true when the key was handled. */
  onKeyDown?: (event: KeyboardEvent) => boolean;
}

/** Joins pasted paragraphs with spaces; a one-paragraph document would drop all but the first. */
function flatten(slice: Slice): Slice {
  const parts: Fragment[] = [];
  slice.content.descendants((node) => {
    if (!node.isTextblock) return true;
    if (parts.length) parts.push(Fragment.from(node.type.schema.text(' ')));
    parts.push(node.content);
    return false;
  });
  return parts.length ? new Slice(joinFragments(parts), 0, 0) : slice;
}

/**
 * A small rich-text field with the essay schema, for note bodies and variants. Give it a `key` per
 * record. While it has focus the writer's text wins; otherwise it follows `doc`.
 */
export function DocField({ label, doc, onChange, placeholder = '', inline = false, autoFocus = false, onKeyDown }: DocFieldProps) {
  const latest = useRef({ onChange, onKeyDown });
  useEffect(() => void (latest.current = { onChange, onKeyDown }));

  const extensions = useMemo(() => draftExtensions(placeholder, inline), [inline, placeholder]);
  const editor = useEditor({
    extensions,
    content: useMemo(() => parseDoc(doc).toJSON(), []),
    autofocus: autoFocus ? 'end' : false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: { 'aria-label': label, 'aria-multiline': String(!inline), role: 'textbox', class: 'document is-field' },
      transformPasted: (slice) => (inline ? flatten(slice) : slice),
      handleKeyDown: (_view, event) => latest.current.onKeyDown?.(event) ?? false,
    },
    onUpdate: ({ editor }) => latest.current.onChange(editor.getJSON()),
  });

  useEffect(() => {
    if (editor.isFocused) return;
    const next = editor.schema.nodeFromJSON(parseDoc(doc).toJSON());
    if (!next.eq(editor.state.doc)) editor.commands.setContent(next.toJSON(), { emitUpdate: false });
  }, [doc, editor]);

  return <EditorContent editor={editor} />;
}
