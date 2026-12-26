import Dexie, { type EntityTable } from 'dexie';
import type { Essay, EssayComment, Folder, Note, Reference, SavedList, StoredImage, Version } from './types';

export const db = new Dexie('draftwork') as Dexie & {
  essays: EntityTable<Essay, 'id'>;
  folders: EntityTable<Folder, 'id'>;
  notes: EntityTable<Note, 'id'>;
  versions: EntityTable<Version, 'id'>;
  comments: EntityTable<EssayComment, 'id'>;
  references: EntityTable<Reference, 'id'>;
  images: EntityTable<StoredImage, 'id'>;
  lists: EntityTable<SavedList, 'id'>;
};

db.version(1).stores({
  essays: 'id, folderId, updatedAt',
  folders: 'id, parentId',
  notes: 'id, updatedAt',
  versions: 'id, essayId',
  comments: 'id, essayId',
  references: 'id',
});

db.version(2).stores({ images: 'id', lists: 'id' });

/** Each tab writes a key of its own behind this in localStorage, so tabs cannot erase each other's text. */
export const draftPrefix = (essayId: string) => `draftwork:unsaved:${essayId}`;

/** Whether a write failed because the browser has no room left. Dexie wraps that in errors of its own. */
export function isStorageFull(error: unknown): boolean {
  const { name, inner, failures } = (error ?? {}) as { name?: string; inner?: unknown; failures?: unknown[] };
  return name === 'QuotaExceededError' || (inner !== undefined && isStorageFull(inner)) || !!failures?.some(isStorageFull);
}
