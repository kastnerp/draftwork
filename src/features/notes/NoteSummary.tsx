import type { Note } from '../../db/types';
import { Icon } from '../../ui';
import { shorten } from '../../ui/format';
import { docText } from '../home/library';
import './notes.css';

/** A note in a list: its title or first words, the start of its text, and its tags. */
export function NoteSummary({ note }: { note: Note }) {
  const text = docText(note.body).trim();
  const title = note.title || shorten(text) || 'Untitled note';
  const repeats = text.startsWith(title.replace(/…$/, ''));
  return (
    <>
      <strong>
        {note.pinned && (
          <>
            <Icon name="pin" size={14} />
            <span className="visually-hidden">Pinned: </span>
          </>
        )}
        {title}
      </strong>
      {text && !repeats && <span className="notes-text">{text.slice(0, 160)}</span>}
      <small className="hint">{[note.kind === 'saved' && 'Saved for later', ...note.tags].filter(Boolean).join(' · ')}</small>
    </>
  );
}
