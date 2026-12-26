import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { href } from '../../app/router';
import { plainText } from '../../core/outline';
import { sentenceAt } from '../../core/sentences';
import { db } from '../../db/db';
import { createNote, deleteNote } from '../../db/repo';
import { saveNote } from '../../db/saveNote';
import type { Note, NoteLink } from '../../db/types';
import { DocField } from '../../editor/DocField';
import { parseDoc } from '../../editor/schema';
import { Button, confirm, IconButton, Menu, Panel, toast, useDraft } from '../../ui';
import { useDoc, useWorkspace, type Workspace } from '../../workspace/context';
import { leaveListItem } from '../../workspace/focus';
import { docText } from '../home/library';
import { parseTags } from '../references/tags';
import { NoteSummary } from './NoteSummary';
import { insertPassage, locate } from './passages';
import { useNotes } from './useNotes';
import './notes.css';

/** Notes linked to this essay, or all of them. One is open at a time. */
export function NotesPanel() {
  const ws = useWorkspace();
  const notes = useNotes();
  const [all, setAll] = useState(false);
  const [tag, setTag] = useState('');
  const [openId, setOpenId] = useState(ws.rightItemId);
  const [asked, setAsked] = useState(ws.rightItemId);
  if (asked !== ws.rightItemId) {
    setAsked(ws.rightItemId);
    setOpenId(ws.rightItemId);
  }

  const inScope = (notes ?? [])
    .filter((n) => all || n.id === openId || n.links.some((l) => l.essayId === ws.essay.id))
    // By creation, so a note stays where it is while it is being written.
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt - a.createdAt);
  const tags = [...new Set(inScope.flatMap((n) => n.tags))].sort((a, b) => a.localeCompare(b));
  const activeTag = tags.includes(tag) ? tag : '';
  const shown = inScope.filter((n) => !activeTag || n.id === openId || n.tags.includes(activeTag));

  return (
    <Panel
      title="Notes"
      actions={
        <IconButton icon="plus" label="New note" onClick={async () => setOpenId(await createNote({ links: [{ essayId: ws.essay.id }] }))} />
      }
    >
      <div className="notes-filters">
        <select className="input" aria-label="Which notes" value={all ? 'all' : 'essay'} onChange={(e) => setAll(e.target.value === 'all')}>
          <option value="essay">This essay</option>
          <option value="all">All notes</option>
        </select>
        {tags.length > 0 && (
          <select className="input" aria-label="Tag" value={activeTag} onChange={(e) => setTag(e.target.value)}>
            <option value="">All tags</option>
            {tags.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        )}
      </div>
      <ul className="notes-list" aria-label="Notes">
        {shown.map((note) => (
          <li key={note.id}>
            {note.id === openId ? (
              <OpenNote
                note={note}
                onClose={() => {
                  flushSync(() => setOpenId(null));
                  document.getElementById(`note-${note.id}`)?.focus();
                }}
              />
            ) : (
              <button type="button" id={`note-${note.id}`} className="card notes-closed" aria-expanded={false} onClick={() => setOpenId(note.id)}>
                <NoteSummary note={note} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {notes && !shown.length && (
        <p className="empty">
          {all ? 'No notes yet.' : 'No notes for this essay yet.'} Add one with the plus button, or save a sentence for later with Alt+Shift+L.
        </p>
      )}
    </Panel>
  );
}

/** What the cursor is in, as a link for a note. */
function linkHere({ editor, essay }: Workspace, what: 'sentence' | 'paragraph'): NoteLink | null {
  const { doc, selection } = editor.state;
  const { parent } = selection.$head;
  const quote = what === 'sentence' ? sentenceAt(doc, selection.head)?.text : parent.isTextblock && plainText(parent);
  return quote ? { essayId: essay.id, anchorId: parent.attrs.id, quote } : null;
}

function OpenNote({ note, onClose }: { note: Note; onClose: () => void }) {
  const ws = useWorkspace();
  const title = useDraft(note.title, (title) => void saveNote(note.id, { title }));
  const tags = useDraft(note.tags.join(', '), (tags) => void saveNote(note.id, { tags: parseTags(tags) }));
  const [isNew] = useState(!note.title && !docText(note.body).trim());
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    card.current!.scrollIntoView({ block: 'nearest' });
    if (!isNew) card.current!.focus({ preventScroll: true });
  }, [isNew]);

  async function remove() {
    const saved = note.kind === 'saved';
    const sure = await confirm({
      title: saved ? 'Delete this saved passage?' : 'Delete this note?',
      body: 'This cannot be undone.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!sure) return;
    leaveListItem();
    await deleteNote(note.id);
  }

  function link(what: 'sentence' | 'paragraph') {
    const next = linkHere(ws, what);
    if (!next) toast(`Put the cursor into a ${what} of the essay first.`);
    else if (!note.links.some((l) => l.essayId === next.essayId && l.anchorId === next.anchorId && l.quote === next.quote)) {
      // A link to the essay as a whole says nothing more once there is a precise one.
      void saveNote(note.id, { links: [...note.links.filter((l) => l.essayId !== next.essayId || l.anchorId), next] });
    }
  }

  function insert() {
    const { schema } = ws.editor;
    const body = schema.nodeFromJSON(parseDoc(note.body).toJSON());
    const anchorId = note.links.find((l) => l.essayId === ws.essay.id)?.anchorId;
    if (!ws.apply((s) => insertPassage(s, body, anchorId))) return toast('There is nothing to insert.');
    const { head } = ws.editor.state.selection;
    const sentence = sentenceAt(ws.editor.state.doc, head);
    if (sentence) ws.reveal(sentence);
    // The note stays until the writer says otherwise: undo takes the text out again but could not bring the note back.
    toast('Inserted at the cursor. The saved copy is still here.', {
      action: { label: 'Delete the copy', onSelect: () => deleteNote(note.id) },
    });
  }

  return (
    <article ref={card} tabIndex={-1} className="card is-current notes-open" aria-label={note.title || 'Note'}>
      <header>
        <input
          className="notes-title"
          aria-label="Note title"
          placeholder="Title"
          {...title}
        />
        <IconButton icon="pin" label="Pin note" pressed={note.pinned} onClick={() => saveNote(note.id, { pinned: !note.pinned })} />
        <Menu
          label="Note actions"
          items={[
            { label: 'Link to the current sentence', icon: 'link', onSelect: () => link('sentence') },
            { label: 'Link to the current paragraph', icon: 'paragraph', onSelect: () => link('paragraph') },
            'separator',
            { label: 'Delete note', icon: 'trash', danger: true, onSelect: remove },
          ]}
        />
        <IconButton icon="close" label="Close note" onClick={onClose} />
      </header>
      <DocField
        label="Note text"
        placeholder="Write a note"
        autoFocus={isNew}
        doc={note.body}
        onChange={(body) => void saveNote(note.id, { body })}
      />
      {note.kind === 'saved' && (
        <Button icon="arrowDown" onClick={insert}>
          Insert at the cursor
        </Button>
      )}
      <Links note={note} />
      <label className="field">
        Tags, separated by commas
        <input className="input" {...tags} />
      </label>
    </article>
  );
}

function Links({ note }: { note: Note }) {
  const ws = useWorkspace();
  const doc = useDoc();
  const essays = useLiveQuery(() => db.essays.bulkGet(note.links.map((l) => l.essayId)), [note.links]);
  if (!essays || !note.links.length) return null;

  return (
    <ul className="notes-links" aria-label="Linked passages">
      {note.links.map((link, i) => {
        const here = link.essayId === ws.essay.id;
        const range = here && locate(doc, link);
        // The text of a saved passage is the note itself.
        const quote = note.kind === 'note' && link.quote;
        const name = here ? 'This essay' : (essays[i]?.name ?? 'An essay that was deleted');
        return (
          <li key={`${link.essayId} ${link.anchorId} ${link.quote}`}>
            <div>
              {quote && <blockquote>{quote}</blockquote>}
              {range ? (
                <button type="button" onClick={() => ws.reveal(range)}>
                  {note.kind === 'saved' ? 'Show where it was' : 'Show in the text'}
                </button>
              ) : here || !essays[i] ? (
                <small className="hint">{here && link.anchorId ? 'No longer in the text' : name}</small>
              ) : (
                <a href={href({ page: 'essay', id: link.essayId, blockId: link.anchorId })}>{name}</a>
              )}
            </div>
            <IconButton
              icon="close"
              label={`Remove link: ${quote || name}`}
              onClick={() => saveNote(note.id, { links: note.links.filter((l) => l !== link) })}
            />
          </li>
        );
      })}
    </ul>
  );
}
