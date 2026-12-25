import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../ui';
import { useEnterOnAtom } from './atoms';
import './references.css';

/**
 * The number comes from the CSS counter `footnote` (styles/document.css). Click, or Enter while it is
 * selected, opens its text. A footnote inserted without text opens at once.
 */
export function FootnoteView({ node, selected, editor, getPos, updateAttributes, deleteNode }: NodeViewProps) {
  const [open, setOpen] = useState(() => !node.attrs.text && editor.isFocused);
  const mark = useRef<HTMLElement>(null);
  // Versions are shown in a read-only editor.
  const show = useCallback(() => setOpen(editor.isEditable), [editor]);
  useEnterOnAtom(editor, selected, show);

  function close(backToText: boolean) {
    setOpen(false);
    const pos = getPos();
    // A footnote that says nothing would still get a number.
    const blank = !node.attrs.text.trim();
    if (blank) deleteNode();
    if (!backToText || pos === undefined) return;
    editor.commands.setTextSelection(blank ? pos : pos + 1);
    // At once: `commands.focus` waits for the next frame, and a key pressed until then would be lost.
    editor.view.focus();
  }

  return (
    <NodeViewWrapper
      as="span"
      ref={mark}
      className={selected || open ? 'footnote is-selected' : 'footnote'}
      role="note"
      aria-label={`Footnote: ${node.attrs.text}`}
      data-tip={open ? undefined : node.attrs.text}
      onClick={show}
    >
      {open && <FootnoteEditor anchor={mark} text={node.attrs.text} onChange={(text) => updateAttributes({ text })} onClose={close} />}
    </NodeViewWrapper>
  );
}

interface FootnoteEditorProps {
  anchor: RefObject<HTMLElement | null>;
  text: string;
  onChange: (text: string) => void;
  onClose: (backToText: boolean) => void;
}

/** Lives outside the editor's own elements, so typing here never reaches the essay's key handling. */
function FootnoteEditor({ anchor, text, onChange, onClose }: FootnoteEditorProps) {
  const [draft, setDraft] = useState(text);
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const closed = useRef(false);

  /** Once only: giving the focus back is itself a reason to close. */
  function close(backToText: boolean) {
    if (closed.current) return;
    closed.current = true;
    onClose(backToText);
  }

  // Not a layout effect: the mark around this is attached only after those have run.
  useEffect(() => {
    const [at, el] = [anchor.current!, box.current!];
    const stop = autoUpdate(at, el, () =>
      computePosition(at, el, { strategy: 'fixed', middleware: [offset(6), flip(), shift({ padding: 8 })] }).then(({ x, y }) =>
        Object.assign(el.style, { left: `${x}px`, top: `${y}px` }),
      ),
    );
    // After the click or command that opened this has put the focus back into the text.
    const frame = requestAnimationFrame(() => field.current?.focus({ preventScroll: true }));
    return () => {
      stop();
      cancelAnimationFrame(frame);
    };
  }, [anchor]);

  return createPortal(
    <div
      ref={box}
      className="footnote-editor"
      role="dialog"
      aria-label="Footnote"
      onClick={(e) => e.stopPropagation()}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && document.hasFocus() && close(false)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) close(true);
      }}
    >
      <textarea
        ref={field}
        className="input"
        rows={3}
        aria-label="Footnote text"
        value={draft}
        onChange={(e) => {
          // One paragraph: a footnote is stored as plain text.
          const next = e.target.value.replace(/\s*\n\s*/g, ' ');
          setDraft(next);
          onChange(next);
        }}
      />
      <Button onClick={() => close(true)}>Done</Button>
    </div>,
    document.body,
  );
}
