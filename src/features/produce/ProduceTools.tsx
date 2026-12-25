import { useEditorState } from '@tiptap/react';
import { useEffect, useState } from 'react';
import { MOD } from '../../app/ShortcutsDialog';
import { IconButton, isDialogOpen, toast } from '../../ui';
import { useWorkspace } from '../../workspace/context';
import { SaveIndicator } from '../../workspace/TopBar';
import { BubbleToolbar } from './BubbleToolbar';
import { FindBar } from './FindBar';
import './produce.css';

/** Text toolbar, find and replace, and undo. Always mounted beside the editor, so they work in every step. */
export function ProduceTools() {
  const { editor, full, showText } = useWorkspace();
  const [find, setFind] = useState<{ initial: string } | null>(null);
  const [linking, setLinking] = useState(false);
  const can = useEditorState({ editor, selector: ({ editor: e }) => ({ undo: e.can().undo(), redo: e.can().redo() }) });

  function openFind() {
    showText();
    const { from, to } = editor.state.selection;
    const selected = editor.state.doc.textBetween(from, to, '\n');
    setFind({ initial: selected.length <= 100 && !selected.includes('\n') ? selected : '' });
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // On a Mac, Ctrl+F and Ctrl+K move the cursor and delete text.
      const mod = MOD === 'Cmd' ? event.metaKey : event.ctrlKey;
      if (!mod || event.altKey || event.shiftKey || isDialogOpen()) return;
      const key = event.key.toLowerCase();
      // Pressed again inside the find bar, it opens the browser's own search.
      if (key === 'f' && !(event.target as Element).closest('.find')) {
        event.preventDefault();
        openFind();
      }
      if (key === 'k' && editor.isFocused) {
        event.preventDefault();
        if (editor.state.selection.empty) editor.commands.extendMarkRange('link');
        if (editor.state.selection.empty) toast('Select the text for the link first.');
        else setLinking(true);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editor]);

  return (
    <>
      <BubbleToolbar linking={linking} setLinking={setLinking} />
      {find && <FindBar request={find} onClose={() => setFind(null)} />}
      <div className="produce-bar">
        {full.on ? (
          <>
            <SaveIndicator />
            <IconButton icon="center" label="Keep the line in the middle" pressed={full.centred} onClick={() => full.setCentred(!full.centred)} />
          </>
        ) : (
          <>
            <IconButton icon="undo" label="Undo" shortcut={`${MOD}+Z`} disabled={!can.undo} onClick={() => editor.commands.undo()} />
            <IconButton icon="redo" label="Redo" shortcut={`${MOD}+Shift+Z`} disabled={!can.redo} onClick={() => editor.commands.redo()} />
            <IconButton icon="search" label="Find and replace" shortcut={`${MOD}+F`} pressed={find !== null} onClick={() => (find ? setFind(null) : openFind())} />
          </>
        )}
        <IconButton icon="fullScreen" label={full.on ? 'Leave full screen' : 'Full screen'} shortcut="Ctrl+Alt+F" onClick={() => full.set(!full.on)} />
      </div>
    </>
  );
}
