import { useEditorState } from '@tiptap/react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button, IconButton, toast } from '../../ui';
import { useWorkspace } from '../../workspace/context';
import { findState, replaceAll, replaceMatch, setFind, showMatch, stepFind } from './find';

/** Each new `request` object puts the focus back in the field, and searches for `initial` when it is set. */
export function FindBar({ request, onClose }: { request: { initial: string }; onClose: () => void }) {
  const { editor, apply, snapshot } = useWorkspace();
  const { view } = editor;
  const { query, matchCase, matches, current } = useEditorState({
    editor,
    selector: (s) => findState(s.editor.state),
    equalityFn: Object.is,
  });
  const [replacement, setReplacement] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const search = (meta: Parameters<typeof setFind>[1]) => {
    view.dispatch(setFind(view.state, meta));
    showMatch(view);
  };

  useEffect(() => {
    if (request.initial) search({ query: request.initial, near: view.state.selection.from });
    input.current!.focus();
    input.current!.select();
  }, [request]);
  useEffect(() => () => void (view.isDestroyed || view.dispatch(setFind(view.state, { query: '' }))), [view]);

  /** Leaves the cursor on the match, so writing goes on from there. */
  function close() {
    const match = matches[current];
    onClose();
    if (match) editor.chain().setTextSelection(match).focus().run();
    else editor.commands.focus();
  }

  function replace(op: typeof replaceMatch) {
    const done = apply((s) => op(s, replacement));
    // The buttons are disabled without a match, and a disabled button drops the focus.
    if (!findState(view.state).matches.length) input.current!.focus();
    return done;
  }

  async function replaceEvery() {
    const { length } = matches;
    await snapshot(`Before replacing “${query}”`);
    if (replace(replaceAll)) toast(`Replaced ${length} ${length === 1 ? 'match' : 'matches'}.`);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  }

  return (
    <div className="find" role="search" aria-label="Find and replace" onKeyDown={onKeyDown}>
      <form
        className="find-row"
        onSubmit={(e) => {
          e.preventDefault();
          stepFind(view, 1);
        }}
      >
        <input
          ref={input}
          className="input"
          aria-label="Find"
          placeholder="Find"
          value={query}
          onChange={(e) => search({ query: e.target.value })}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || !e.shiftKey) return;
            e.preventDefault();
            stepFind(view, -1);
          }}
        />
        <span className="find-count" role="status">
          {query && (matches.length ? `${current + 1} of ${matches.length}` : 'No match')}
        </span>
        <button
          type="button"
          className="icon-button"
          aria-label="Match case"
          data-tip="Match case"
          aria-pressed={matchCase}
          onClick={() => search({ matchCase: !matchCase })}
        >
          Aa
        </button>
        <IconButton icon="arrowUp" label="Previous match" shortcut="Shift+Enter" disabled={!matches.length} onClick={() => stepFind(view, -1)} />
        <IconButton icon="arrowDown" label="Next match" shortcut="Enter" disabled={!matches.length} onClick={() => stepFind(view, 1)} />
        <IconButton icon="close" label="Close find" shortcut="Esc" onClick={close} />
      </form>
      <form
        className="find-row"
        onSubmit={(e) => {
          e.preventDefault();
          replace(replaceMatch);
          showMatch(view);
        }}
      >
        <input
          className="input"
          aria-label="Replace with"
          placeholder="Replace with"
          value={replacement}
          onChange={(e) => setReplacement(e.target.value)}
        />
        <Button type="submit" disabled={!matches.length}>
          Replace
        </Button>
        <Button disabled={!matches.length} onClick={() => void replaceEvery()}>
          Replace all
        </Button>
      </form>
    </div>
  );
}
