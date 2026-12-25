import { newId } from '../core/id';
import { emptyDoc, type DocJSON } from '../editor/schema';
import { db, draftPrefix } from './db';
import { dropDrafts, imageIds, markUsed, unusedImages } from './images';
import type { Essay, EssayComment, Folder, Note, Reference, SavedList, Version } from './types';

/* Essays */

export const getEssay = (id: string) => db.essays.get(id);

/** Most recently changed first. */
export const listEssays = () =>
  db.essays.orderBy('updatedAt').reverse().filter((e) => e.trashedAt === null).toArray();

export const listTrash = () =>
  db.essays
    .filter((e) => e.trashedAt !== null)
    .toArray()
    .then((essays) => essays.sort((a, b) => b.trashedAt! - a.trashedAt!));

export async function createEssay(init: Partial<Pick<Essay, 'name' | 'folderId' | 'doc' | 'wordCount' | 'format' | 'citationStyle'>> = {}): Promise<string> {
  const now = Date.now();
  return db.essays.add({
    id: newId(),
    name: 'Untitled essay',
    folderId: null,
    status: 'not_started',
    starred: false,
    trashedAt: null,
    createdAt: now,
    updatedAt: now,
    revision: 0,
    doc: emptyDoc(),
    wordCount: 0,
    goal: { target: 0, display: 'both' },
    settings: { copySelected: true, warnDiscard: true, outlineColors: true },
    citationStyle: 'apa',
    ...init,
  });
}

/** Paths such as `goal.target`, so a change in one tab leaves the other fields as they are. */
type Fields<K extends 'goal' | 'settings' | 'format'> = {
  [F in keyof NonNullable<Essay[K]> as `${K}.${F & string}`]: NonNullable<Essay[K]>[F];
};
export type EssayPatch = Partial<
  Pick<Essay, 'name' | 'folderId' | 'status' | 'starred' | 'citationStyle' | 'keywords'> & Fields<'goal'> & Fields<'settings'> & Fields<'format'>
>;

/** Changes everything about an essay except its text, which only `saveEssayDoc` writes. */
export async function updateEssay(id: string, patch: EssayPatch): Promise<void> {
  await db.essays.update(id, 'name' in patch ? { ...patch, updatedAt: Date.now() } : patch);
}

export type SaveResult =
  | { status: 'saved'; revision: number }
  /** Another tab saved first. The text given here was kept as this version instead. */
  | { status: 'conflict'; versionId: string; latest: Essay };

export function saveEssayDoc(id: string, doc: DocJSON, wordCount: number, baseRevision: number): Promise<SaveResult> {
  return db.transaction('rw', db.essays, db.versions, async (): Promise<SaveResult> => {
    const latest = await db.essays.get(id);
    if (!latest) throw new Error('This essay was deleted in another tab.');
    if (latest.revision !== baseRevision) {
      return { status: 'conflict', latest, versionId: await createVersion(id, doc, 'Conflict: this tab’s copy') };
    }
    const revision = baseRevision + 1;
    const status = latest.status === 'not_started' && wordCount > 0 ? 'in_progress' : latest.status;
    await db.essays.update(id, { doc, wordCount, revision, status, updatedAt: Date.now() });
    markUsed(doc);
    return { status: 'saved', revision };
  });
}

export const trashEssay = (id: string) => db.essays.update(id, { trashedAt: Date.now() });

/** Takes an essay out of the trash, to the top level when its folder is gone. */
export const restoreEssay = (id: string) =>
  db.transaction('rw', db.essays, db.folders, async () => {
    const essay = await db.essays.get(id);
    if (!essay) return;
    const folder = essay.folderId && (await db.folders.get(essay.folderId));
    await db.essays.update(id, { trashedAt: null, folderId: folder ? folder.id : null });
  });

/** Deletes for good, with versions, comments and the pictures that nothing else holds. Notes stay and lose their link. */
export const deleteEssay = (id: string) =>
  db.transaction('rw', [db.essays, db.versions, db.comments, db.notes, db.images], async () => {
    const versions = db.versions.where('essayId').equals(id);
    const pictures = imageIds(JSON.stringify([await db.essays.get(id), await versions.toArray()]));
    await versions.delete();
    await db.comments.where('essayId').equals(id).delete();
    await db.notes
      .filter((n) => n.links.some((l) => l.essayId === id))
      .modify((n) => void (n.links = n.links.filter((l) => l.essayId !== id)));
    await db.essays.delete(id);
    dropDrafts((key) => key.startsWith(`${draftPrefix(id)}:`));
    await db.images.bulkDelete(await unusedImages(pictures));
  });

/* Folders */

export const listFolders = () => db.folders.toArray().then((all) => all.sort((a, b) => a.name.localeCompare(b.name)));

export const createFolder = (init: Pick<Folder, 'name'> & Partial<Pick<Folder, 'parentId' | 'color'>>) =>
  db.folders.add({ id: newId(), parentId: null, color: 'slate', createdAt: Date.now(), ...init });

/** Ids of a folder and every folder inside it. */
export function folderTreeIds(folders: Folder[], id: string): string[] {
  return [id, ...folders.filter((f) => f.parentId === id).flatMap((f) => folderTreeIds(folders, f.id))];
}

export const updateFolder = (id: string, patch: Partial<Pick<Folder, 'name' | 'parentId' | 'color'>>) =>
  db.transaction('rw', db.folders, async () => {
    if (patch.parentId && folderTreeIds(await db.folders.toArray(), id).includes(patch.parentId)) {
      throw new Error('A folder cannot be moved into itself.');
    }
    await db.folders.update(id, patch);
  });

/** Deletes a folder and its subfolders. Their essays go up to the parent folder, or to the trash. */
export const deleteFolder = (id: string, essays: 'keep' | 'trash') =>
  db.transaction('rw', db.folders, db.essays, async () => {
    const folder = await db.folders.get(id);
    if (!folder) return;
    const ids = folderTreeIds(await db.folders.toArray(), id);
    await db.essays
      .where('folderId')
      .anyOf(ids)
      .modify((e) => {
        e.folderId = folder.parentId;
        if (essays === 'trash') e.trashedAt ??= Date.now();
      });
    await db.folders.bulkDelete(ids);
  });

/* Notes */

/** Pinned first, then most recently changed. */
export const listNotes = () =>
  db.notes
    .orderBy('updatedAt')
    .reverse()
    .toArray()
    .then((notes) => notes.sort((a, b) => Number(b.pinned) - Number(a.pinned)));

export async function createNote(init: Partial<Omit<Note, 'id' | 'createdAt' | 'updatedAt'>> = {}): Promise<string> {
  const now = Date.now();
  return db.notes.add({
    id: newId(),
    title: '',
    body: emptyDoc(),
    tags: [],
    links: [],
    pinned: false,
    kind: 'note',
    createdAt: now,
    updatedAt: now,
    ...init,
  });
}

export async function updateNote(id: string, patch: Partial<Omit<Note, 'id' | 'createdAt' | 'updatedAt'>>): Promise<void> {
  const text = 'title' in patch || 'body' in patch;
  await db.notes.update(id, text ? { ...patch, updatedAt: Date.now() } : patch);
}

export const deleteNote = (id: string) => db.notes.delete(id);

/* Versions */

/** Newest first. */
export const listVersions = (essayId: string) =>
  db.versions
    .where('essayId')
    .equals(essayId)
    .toArray()
    .then((all) => all.sort((a, b) => b.createdAt - a.createdAt));

export const createVersion = (essayId: string, doc: DocJSON, reason: string, name: string | null = null) =>
  db.versions.add({ id: newId(), essayId, name, reason, doc, createdAt: Date.now() });

export const updateVersion = (id: string, patch: Partial<Pick<Version, 'name' | 'doc'>>) => db.versions.update(id, patch);
export const deleteVersion = (id: string) => db.versions.delete(id);

/* Comments */

export const listComments = (essayId: string) => db.comments.where('essayId').equals(essayId).sortBy('createdAt');

/** `id` must be the id of the comment mark put on the text. */
export const createComment = (init: Omit<EssayComment, 'resolvedAt' | 'createdAt'>) =>
  db.comments.add({ ...init, resolvedAt: null, createdAt: Date.now() });

export const updateComment = (id: string, patch: Partial<Pick<EssayComment, 'kind' | 'category' | 'body' | 'resolvedAt'>>) =>
  db.comments.update(id, patch);
export const deleteComment = (id: string) => db.comments.delete(id);

/* References */

export const listReferences = () => db.references.toArray();
export const createReference = (init: Omit<Reference, 'id'>) => db.references.add({ ...init, id: newId() });
export const updateReference = (id: string, patch: Partial<Omit<Reference, 'id'>>) => db.references.update(id, patch);
export const deleteReference = (id: string) => db.references.delete(id);

/* Saved lists */

export const listSavedLists = () => db.lists.toArray().then((all) => all.sort((a, b) => a.name.localeCompare(b.name)));
export const createSavedList = (init: Omit<SavedList, 'id' | 'createdAt'>) => db.lists.add({ ...init, id: newId(), createdAt: Date.now() });
export const updateSavedList = (id: string, patch: Partial<Omit<SavedList, 'id' | 'createdAt'>>) => db.lists.update(id, patch);
export const deleteSavedList = (id: string) => db.lists.delete(id);
