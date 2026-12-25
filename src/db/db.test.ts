// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import type { Node } from '@tiptap/pm/model';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { p, stateOf } from '../core/__tests__/helpers';
import { parseDoc } from '../editor/schema';
import { Autosave, recoverDraft, type SaveState } from './autosave';
import { db, isStorageFull } from './db';
import * as repo from './repo';
import type { Essay } from './types';

const docOf = (text: string): Node => stateOf(p('a', text)).doc;
const textOf = async (id: string) => parseDoc((await repo.getEssay(id))!.doc).textContent;

async function openEssay(text = 'Start.') {
  const id = await repo.createEssay({ doc: docOf(text).toJSON() });
  return (await repo.getEssay(id))!;
}

/** Stands in for one browser tab with an editor. */
function openTab(essay: Essay, recovered: string | null = null) {
  const states: SaveState[] = [];
  const tab = {
    doc: parseDoc(essay.doc),
    states,
    conflicts: 0,
    type(text: string) {
      tab.doc = docOf(text);
      tab.save.changed(tab.doc);
    },
    save: null as unknown as Autosave,
  };
  tab.save = new Autosave(essay, tab.doc, {
    onState: (s) => states.push(s),
    onConflict: () => tab.conflicts++,
    load: (e) => (tab.doc = parseDoc(e.doc)),
  }, recovered);
  return tab;
}

beforeEach(async () => {
  vi.restoreAllMocks();
  localStorage.clear();
  await Promise.all(db.tables.map((table) => table.clear()));
});

describe('Autosave', () => {
  it('saves after a pause, with the word count and revision', async () => {
    const essay = await openEssay();
    const tab = openTab(essay);
    tab.type('Two words.');
    expect(tab.save.dirty).toBe(true);
    await vi.waitFor(() => expect(tab.states.at(-1)).toEqual({ status: 'saved' }), 2000);
    expect(await repo.getEssay(essay.id)).toMatchObject({ wordCount: 2, revision: 1, status: 'in_progress' });
  });

  it('includes what is typed while a save is running', async () => {
    const essay = await openEssay();
    const tab = openTab(essay);
    tab.type('First.');
    const saving = tab.save.flush();
    tab.type('First. Second.');
    expect(await saving).toBe(true);
    expect(await textOf(essay.id)).toBe('First. Second.');
  });

  it('shows a failed save, keeps the text and succeeds on the next try', async () => {
    const essay = await openEssay();
    const tab = openTab(essay);
    vi.spyOn(db.essays, 'update').mockRejectedValueOnce(new Error('Quota exceeded'));
    tab.type('Precious.');
    expect(await tab.save.flush()).toBe(false);
    expect(tab.states.at(-1)).toEqual({ status: 'error', message: 'Quota exceeded', full: false, revision: 0 });
    expect(tab.save.dirty).toBe(true);
    expect(await tab.save.flush()).toBe(true);
    expect(await textOf(essay.id)).toBe('Precious.');
  });

  it('leaves what it cannot save to the draft once the essay is closed', async () => {
    const essay = await openEssay();
    const tab = openTab(essay);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const update = vi.spyOn(db.essays, 'update').mockRejectedValue(new Error('Broken'));
    tab.type('Precious.');
    const flush = vi.spyOn(tab.save, 'flush');
    const triesAgain = async () => {
      await flush.mock.results.at(-1)!.value;
      flush.mockClear();
      vi.advanceTimersByTime(60_000);
      return flush.mock.calls.length > 0;
    };
    void tab.save.flush();
    expect(await triesAgain()).toBe(true);
    tab.save.leave();
    expect(await triesAgain()).toBe(false);
    expect(Object.values(localStorage).join()).toContain('Precious.');
    update.mockRestore();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('keeps the text of two tabs apart when both go on from one draft', async () => {
    const essay = await openEssay();
    const a = openTab(essay);
    const update = vi.spyOn(db.essays, 'update').mockRejectedValue(new Error('Broken'));
    a.type('From A.');
    await a.save.flush();
    const { key, doc } = (await recoverDraft(essay))!;
    const b = new Autosave(essay, parseDoc(doc), { onState() {}, load: (e) => parseDoc(e.doc), onConflict() {} }, key);
    b.changed(docOf('From B.'));
    await b.flush();
    b.leave();
    await a.save.flush();
    update.mockRestore();
    expect(await a.save.flush()).toBe(true);
    expect(Object.values(localStorage).join()).toContain('From B.');
    localStorage.clear();
  });

  it('promises no copy of an essay that is gone', async () => {
    const essay = await openEssay();
    const tab = openTab(essay);
    await repo.deleteEssay(essay.id);
    tab.type('Orphan.');
    await tab.save.flush();
    expect(tab.save.hasDraft).toBe(false);
  });

  it('says when storage is full, and keeps a copy where other tabs find its pictures', async () => {
    const essay = await openEssay();
    const tab = openTab(essay);
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new DOMException('Disk full', 'QuotaExceededError');
    });
    tab.type('Precious.');
    expect(await tab.save.flush()).toBe(false);
    expect(tab.states.at(-1)).toMatchObject({ status: 'error', full: true });
    expect(Object.values(localStorage).join()).toContain('Precious.');
    // The way a browser says it when only the end of the transaction fails.
    expect(isStorageFull(new Dexie.AbortError(new DOMException('', 'QuotaExceededError') as never))).toBe(true);
    put.mockRestore();
    expect(await tab.save.flush()).toBe(true);
    expect(localStorage).toHaveLength(0);
  });

  it('keeps the losing copy as a version when two tabs edit one essay', async () => {
    const essay = await openEssay();
    const [a, b] = [openTab(essay), openTab(essay)];
    a.type('From A.');
    b.type('From B.');
    await a.save.flush();
    const saving = b.save.flush();
    b.type('From B, still typing.');
    expect(await saving).toBe(true);
    expect(b.conflicts).toBe(1);
    expect(b.doc.textContent).toBe('From A.');
    expect(await textOf(essay.id)).toBe('From A.');
    const versions = await repo.listVersions(essay.id);
    expect(versions.map((v) => parseDoc(v.doc).textContent)).toEqual(['From B, still typing.']);
    b.type('From A. And B.');
    expect(await b.save.flush()).toBe(true);
    expect(await textOf(essay.id)).toBe('From A. And B.');
  });

  it('follows another tab when nothing here is unsaved', async () => {
    const essay = await openEssay();
    const [a, b] = [openTab(essay), openTab(essay)];
    a.type('From A.');
    await a.save.flush();
    b.save.stored((await repo.getEssay(essay.id))!);
    expect(b.doc.textContent).toBe('From A.');
    a.type('Again.');
    await a.save.flush();
    b.type('Mine.');
    b.save.stored((await repo.getEssay(essay.id))!);
    expect(b.doc.textContent).toBe('Mine.');
  });

  it('reports an essay deleted elsewhere instead of dropping the text', async () => {
    const essay = await openEssay();
    const tab = openTab(essay);
    await repo.deleteEssay(essay.id);
    tab.type('Orphan.');
    expect(await tab.save.flush()).toBe(false);
    expect(tab.states.at(-1)).toMatchObject({ status: 'error' });
  });
});

describe('text left behind by a closing tab', () => {
  const closeTab = async (essay: Essay) => {
    const tab = openTab(essay);
    vi.spyOn(db, 'transaction').mockReturnValue(new Promise(() => {}) as never);
    tab.type('Last words.');
    tab.save.flushOnHide();
    vi.restoreAllMocks();
  };

  it('is recovered on the next visit and then cleared', async () => {
    const essay = await openEssay();
    await closeTab(essay);
    const draft = await recoverDraft(essay);
    expect(parseDoc(draft!.doc).textContent).toBe('Last words.');
    const tab = openTab({ ...essay, doc: draft!.doc }, draft!.key);
    expect(await tab.save.flush()).toBe(true);
    expect(await textOf(essay.id)).toBe('Last words.');
    expect(localStorage).toHaveLength(0);
  });

  it('survives a save in another tab, and so does the text of a second closed tab', async () => {
    const essay = await openEssay();
    const other = openTab(essay);
    await closeTab(essay);
    await closeTab(essay);
    expect(localStorage).toHaveLength(2);
    other.type('From the other tab.');
    expect(await other.save.flush()).toBe(true);
    expect(localStorage).toHaveLength(2);
    expect(await recoverDraft((await repo.getEssay(essay.id))!)).toBeNull();
    expect((await repo.listVersions(essay.id)).map((v) => parseDoc(v.doc).textContent)).toEqual(['Last words.', 'Last words.']);
    expect(await textOf(essay.id)).toBe('From the other tab.');
  });

  it('becomes a version when the essay has changed since', async () => {
    const essay = await openEssay();
    await closeTab(essay);
    await repo.saveEssayDoc(essay.id, docOf('Newer.').toJSON(), 1, 0);
    expect(await recoverDraft((await repo.getEssay(essay.id))!)).toBeNull();
    expect((await repo.listVersions(essay.id)).map((v) => parseDoc(v.doc).textContent)).toEqual(['Last words.']);
    expect(localStorage).toHaveLength(0);
  });
});

describe('repository', () => {
  it('lists, trashes and restores essays', async () => {
    const folder = await repo.createFolder({ name: 'F' });
    const id = await repo.createEssay({ name: 'A', folderId: folder });
    await repo.trashEssay(id);
    expect(await repo.listEssays()).toEqual([]);
    expect(await repo.listTrash()).toHaveLength(1);
    await repo.deleteFolder(folder, 'keep');
    await repo.restoreEssay(id);
    expect(await repo.listEssays()).toMatchObject([{ id, folderId: null, trashedAt: null }]);
  });

  it('changes one setting or goal field and leaves the others', async () => {
    const id = await repo.createEssay();
    await repo.updateEssay(id, { 'settings.warnDiscard': false });
    await repo.updateEssay(id, { 'settings.copySelected': false });
    await repo.updateEssay(id, { 'goal.display': 'count' });
    await repo.updateEssay(id, { 'goal.target': 400 });
    expect(await repo.getEssay(id)).toMatchObject({
      settings: { copySelected: false, warnDiscard: false, outlineColors: true },
      goal: { target: 400, display: 'count' },
    });
  });

  it('deletes an essay with its versions and comments, and keeps notes', async () => {
    const [id, other] = [await repo.createEssay(), await repo.createEssay()];
    await repo.createVersion(id, docOf('x').toJSON(), 'Test');
    await repo.createVersion(other, docOf('x').toJSON(), 'Test');
    await repo.createComment({ id: 'c', essayId: id, kind: 'comment', category: 'General', body: '', quote: '' });
    const note = await repo.createNote({ links: [{ essayId: id }, { essayId: other }] });
    await repo.deleteEssay(id);
    expect(await db.versions.count()).toBe(1);
    expect(await db.comments.count()).toBe(0);
    expect((await db.notes.get(note))!.links).toEqual([{ essayId: other }]);
  });

  it('deletes nested folders, keeping or trashing their essays', async () => {
    for (const mode of ['keep', 'trash'] as const) {
      const top = await repo.createFolder({ name: 'Top' });
      const mid = await repo.createFolder({ name: 'Mid', parentId: top });
      const low = await repo.createFolder({ name: 'Low', parentId: mid });
      const id = await repo.createEssay({ folderId: low });
      await repo.deleteFolder(mid, mode);
      const essay = (await repo.getEssay(id))!;
      expect(essay.folderId).toBe(top);
      expect(essay.trashedAt !== null).toBe(mode === 'trash');
      expect(await db.folders.where('id').anyOf(mid, low).count()).toBe(0);
    }
  });

  it('refuses to move a folder into itself', async () => {
    const top = await repo.createFolder({ name: 'Top' });
    const mid = await repo.createFolder({ name: 'Mid', parentId: top });
    await expect(repo.updateFolder(top, { parentId: mid })).rejects.toThrow('into itself');
    await expect(repo.updateFolder(top, { parentId: top })).rejects.toThrow('into itself');
  });

  it('sorts notes with pinned first', async () => {
    await repo.createNote({ title: 'pinned', pinned: true });
    await repo.createNote({ title: 'later' });
    expect((await repo.listNotes()).map((n) => n.title)).toEqual(['pinned', 'later']);
  });
});
