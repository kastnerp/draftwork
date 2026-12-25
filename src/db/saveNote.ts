import { useSyncExternalStore } from 'react';
import { isStorageFull } from './db';
import { updateNote } from './repo';

type NotePatch = Parameters<typeof updateNote>[1];

const RETRY = 5000;

/** Edits that are not stored yet, by note id. They outlive the field they were typed in, so closing a note loses nothing. */
const pending = new Map<string, NotePatch>();
/** The same once a save has failed, for the screen. Null while all is well. */
let unsaved: ReadonlyMap<string, NotePatch> | null = null;
let full = false;
let retry: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

/** Changes a note. What cannot be stored now is kept and tried again, together with later edits. */
export async function saveNote(id: string, patch: NotePatch = {}): Promise<void> {
  const edits = { ...pending.get(id), ...patch };
  pending.set(id, edits);
  let failed = unsaved !== null;
  try {
    await updateNote(id, edits);
    // Otherwise a later edit has taken these over and is on its way.
    if (pending.get(id) === edits) pending.delete(id);
  } catch (error) {
    console.error(error);
    failed = true;
    full = isStorageFull(error);
    clearTimeout(retry);
    retry = setTimeout(retryNotes, RETRY);
  }
  if (!failed) return;
  unsaved = pending.size ? new Map(pending) : null;
  listeners.forEach((notify) => notify());
}

export const retryNotes = () => Promise.all([...pending.keys()].map((id) => saveNote(id)));

/** The edits that could not be stored so far, or null. Show them, and never "Saved" beside them. */
export const useUnsavedNotes = () =>
  useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => unsaved,
  );

/** Whether they could not be stored because storage is full. */
export const isNoteStorageFull = () => unsaved !== null && full;

globalThis.addEventListener?.('beforeunload', (event) => unsaved && event.preventDefault());
