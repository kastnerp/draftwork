import { useLiveQuery } from 'dexie-react-hooks';
import { listNotes } from '../../db/repo';
import { useUnsavedNotes } from '../../db/saveNote';

/** Every note as the writer left it, also when an edit could not be stored yet. */
export function useNotes() {
  const unsaved = useUnsavedNotes();
  const notes = useLiveQuery(listNotes);
  return unsaved ? notes?.map((note) => ({ ...note, ...unsaved.get(note.id) })) : notes;
}
