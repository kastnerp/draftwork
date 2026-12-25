import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { href } from '../../app/router';
import { db } from '../../db/db';
import { createNote, deleteNote } from '../../db/repo';
import { retryNotes, saveNote, useUnsavedNotes } from '../../db/saveNote';
import type { Note } from '../../db/types';
import { DocField } from '../../editor/DocField';
import { Button, confirm, IconButton, useDraft } from '../../ui';
import { docText, search } from '../home/library';
import { NoteSummary } from '../notes/NoteSummary';
import { useNotes } from '../notes/useNotes';
import { parseTags } from '../references/tags';
import './notes-page.css';

export function NotesPage() {
  const notes = useNotes();
  const unsaved = useUnsavedNotes();
  const [openId, setOpenId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');

  const tags = [...new Set(notes?.flatMap((n) => n.tags))].sort((a, b) => a.localeCompare(b));
  // The last note with a tag can lose it while the filter is on.
  const activeTag = tags.includes(tag) ? tag : '';
  const shown = notes?.filter(
    (n) => (!activeTag || n.tags.includes(activeTag)) && search(query, `${n.title} ${n.tags.join(' ')}`, docText(n.body)),
  );
  const open = notes?.find((n) => n.id === openId);

  async function add() {
    const id = await createNote({ tags: activeTag ? [activeTag] : [] });
    setQuery('');
    setOpenId(id);
  }

  return (
    <div className="notes-page" data-open={open ? '' : undefined}>
      <header className="page-head">
        <h1 tabIndex={-1}>Notes</h1>
        <Button variant="primary" icon="plus" onClick={add}>
          New note
        </Button>
      </header>
      <div className="save-state" role="status" data-status={unsaved ? 'error' : undefined}>
        {unsaved && (
          <>
            Not saved. Keep this page open.
            <Button variant="danger" onClick={() => void retryNotes()}>
              Try again
            </Button>
          </>
        )}
      </div>
      {notes?.length === 0 && (
        <p className="empty">No notes yet. Write one here, or add notes and save sentences for later while you work on an essay.</p>
      )}
      {notes && notes.length > 0 && (
        <div className="notes-page-columns">
          <section className="notes-page-list" aria-label="All notes">
            <input
              className="input"
              type="search"
              aria-label="Search notes"
              placeholder="Search notes"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {tags.length > 0 && (
              <select className="input" aria-label="Tag" value={activeTag} onChange={(e) => setTag(e.target.value)}>
                <option value="">All tags</option>
                {tags.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            )}
            <ul className="notes-list">
              {shown!.map((note) => (
                <li key={note.id}>
                  <button type="button" className="card notes-closed" aria-current={note.id === openId || undefined} onClick={() => setOpenId(note.id)}>
                    <NoteSummary note={note} />
                  </button>
                </li>
              ))}
            </ul>
            {!shown!.length && <p className="empty">No note matches.</p>}
          </section>
          {open ? (
            <NoteEditor key={open.id} note={open} onClose={() => setOpenId(null)} />
          ) : (
            <p className="empty notes-page-hint">Choose a note to read or change it.</p>
          )}
        </div>
      )}
    </div>
  );
}

function NoteEditor({ note, onClose }: { note: Note; onClose: () => void }) {
  const title = useDraft(note.title, (title) => void saveNote(note.id, { title }));
  const tags = useDraft(note.tags.join(', '), (tags) => void saveNote(note.id, { tags: parseTags(tags) }));
  const [isNew] = useState(!note.title && !docText(note.body).trim());
  const article = useRef<HTMLElement>(null);
  // Not the title of an existing note: on a phone that would open the keyboard just to read it.
  useEffect(() => void (isNew || article.current!.focus()), [isNew]);

  async function remove() {
    const sure = await confirm({
      title: 'Delete this note?',
      body: 'This cannot be undone.',
      confirmLabel: 'Delete note',
      danger: true,
    });
    if (!sure) return;
    await deleteNote(note.id);
    onClose();
    document.querySelector<HTMLElement>('main h1')?.focus();
  }

  return (
    <article ref={article} tabIndex={-1} className="notes-page-editor" aria-label="Note">
      <header>
        <Button className="notes-page-back" variant="quiet" onClick={onClose}>
          All notes
        </Button>
        <input
          className="notes-page-title"
          aria-label="Note title"
          placeholder="Title"
          autoFocus={isNew}
          {...title}
        />
        <IconButton icon="pin" label="Pin note" pressed={note.pinned} onClick={() => saveNote(note.id, { pinned: !note.pinned })} />
        <IconButton icon="trash" label="Delete note" onClick={remove} />
      </header>
      <DocField
        label="Note text"
        placeholder="Write a note"
        doc={note.body}
        onChange={(body) => void saveNote(note.id, { body })}
      />
      <label className="field">
        Tags, separated by commas
        <input className="input" {...tags} />
      </label>
      {note.links.length > 0 && <Links links={note.links} />}
    </article>
  );
}

function Links({ links }: { links: Note['links'] }) {
  const essays = useLiveQuery(() => db.essays.bulkGet(links.map((l) => l.essayId)), [links]);
  return (
    <section className="notes-page-links" aria-label="Linked essays">
      <ul>
        {essays &&
          links.map(({ essayId, anchorId, quote }, i) => (
            <li key={i}>
              {quote && <blockquote>{quote}</blockquote>}
              {essays[i] ? (
                <a href={href({ page: 'essay', id: essayId, blockId: anchorId })}>{essays[i].name}</a>
              ) : (
                <span className="empty">The essay is not in this library.</span>
              )}
            </li>
          ))}
      </ul>
    </section>
  );
}
