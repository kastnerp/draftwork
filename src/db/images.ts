import type { Node } from '@tiptap/pm/model';
import { newId } from '../core/id';
import { db, draftPrefix } from './db';
import type { StoredImage } from './types';

export const getImage = (id: string) => db.images.get(id);
/** The pictures of a document, for export. */
export async function getImages(doc: Node): Promise<StoredImage[]> {
  const ids = new Set<string>();
  doc.descendants((node) => void (node.type.name === 'image' && ids.add(node.attrs.imageId)));
  return (await db.images.bulkGet([...ids])).filter((image) => image !== undefined);
}
export const addImage = (init: Omit<StoredImage, 'id'>, id = newId()) => db.images.add({ ...init, id });

/** The pictures that a text, as JSON, refers to. */
export const imageIds = (json: string): string[] => Array.from(json.matchAll(/"imageId":"([^"]+)"/g), ([, id]) => id);

/** The pictures that stored essays, notes and versions hold, without those of the essay `except`. */
export async function usedImages(except?: string): Promise<Set<string>> {
  const used = new Set<string>();
  for (const table of [db.essays, db.notes, db.versions]) {
    await table.each((row) => row.id !== except && imageIds(JSON.stringify(row)).forEach((id) => used.add(id)));
  }
  return used;
}

/** Which of these pictures nothing stored holds, and no unsaved draft. `open` are texts on screen, the one of `essayId` in place of its stored copy. */
export async function unusedImages(ids: string[], open: object[] = [], essayId?: string): Promise<string[]> {
  if (!ids.length) return ids;
  const used = await usedImages(essayId);
  for (const json of [...Object.values(localStorage), ...open.map((text) => JSON.stringify(text))]) imageIds(json).forEach((id) => used.add(id));
  return ids.filter((id) => !used.has(id));
}

const allIds = () => db.images.toCollection().primaryKeys();

/** Makes room when storage is full. `revision` is the stored one that the open text goes on from. Returns how many pictures went. */
export const deleteUnusedImages = (essayId: string, revision: number, open: object[]): Promise<number> =>
  db.transaction('rw', db.images, db.essays, db.notes, db.versions, async () => {
    // Another tab may have saved this essay since. Then its text counts too.
    const isOurs = (await db.essays.get(essayId))?.revision === revision;
    const unused = await unusedImages(await allIds(), open, isOurs ? essayId : undefined);
    await db.images.bulkDelete(unused);
    return unused.length;
  });

/** When a sweep first found a picture unused, by id. */
const UNUSED = 'draftwork:unused-pictures';
const DAY = 24 * 60 * 60 * 1000;

/** A text that holds these pictures was saved, so their day starts again. */
export function markUsed(text: object): void {
  const stored = localStorage.getItem(UNUSED);
  if (!stored || stored === '{}') return;
  const since = JSON.parse(stored);
  for (const id of imageIds(JSON.stringify(text))) delete since[id];
  localStorage.setItem(UNUSED, JSON.stringify(since));
}

/** Removes the unsaved copies of an essay that is gone. Nothing could open them again. */
export function dropDrafts(isGone: (key: string) => boolean): void {
  for (const key of Object.keys(localStorage)) if (key.startsWith(draftPrefix('')) && isGone(key)) localStorage.removeItem(key);
}

/** Deletes pictures that have been unused for a day. Until then, one that was cut can still be pasted. */
export const sweepImages = () =>
  db.transaction('rw', db.images, db.essays, db.notes, db.versions, async () => {
    const since: Record<string, number> = JSON.parse(localStorage.getItem(UNUSED) ?? '{}');
    const waiting: typeof since = {};
    const essays = new Set(await db.essays.toCollection().primaryKeys());
    dropDrafts((key) => !essays.has(key.slice(draftPrefix('').length).split(':')[0]));
    for (const id of await unusedImages(await allIds())) {
      if (Date.now() - since[id] >= DAY) await db.images.delete(id);
      else waiting[id] = since[id] ?? Date.now();
    }
    localStorage.setItem(UNUSED, JSON.stringify(waiting));
  });
