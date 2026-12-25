import type { Node } from '@tiptap/pm/model';
import { newId } from '../core/id';
import { db } from './db';
import type { StoredImage } from './types';

export const getImage = (id: string) => db.images.get(id);
/** The pictures of a document, for export. */
export async function getImages(doc: Node): Promise<StoredImage[]> {
  const ids = new Set<string>();
  doc.descendants((node) => void (node.type.name === 'image' && ids.add(node.attrs.imageId)));
  return (await db.images.bulkGet([...ids])).filter((image) => image !== undefined);
}
export const addImage = (init: Omit<StoredImage, 'id'>, id = newId()) => db.images.add({ ...init, id });

/** Deletes pictures that no essay, note, version or unsaved draft holds any more. */
export const sweepImages = () =>
  db.transaction('rw', db.images, db.essays, db.notes, db.versions, async () => {
    const unused = new Set(await db.images.toCollection().primaryKeys());
    if (!unused.size) return;
    const keep = (json: string) => {
      for (const [, id] of json.matchAll(/"imageId":"([^"]+)"/g)) unused.delete(id);
    };
    for (const table of [db.essays, db.notes, db.versions]) await table.each((row) => keep(JSON.stringify(row)));
    Object.values(localStorage).forEach(keep);
    await db.images.bulkDelete([...unused]);
  });
