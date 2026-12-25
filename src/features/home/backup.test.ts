// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { cite, image, p, rewrite, stateOf, t, topic } from '../../core/__tests__/helpers';
import { variantsOf } from '../../core/rewrites';
import { sentenceBlocks } from '../../core/sentences';
import { db } from '../../db/db';
import { addImage, sweepImages } from '../../db/images';
import * as repo from '../../db/repo';
import { parseDoc, type DocJSON } from '../../editor/schema';
import { createBackup, importBackup, readBackup } from './backup';
import { createSampleEssay } from './sample';

const docOf = (text: string): DocJSON => stateOf(p('a', text)).doc.toJSON();
const textOf = async (id: string) => parseDoc((await repo.getEssay(id))!.doc).textContent;
const clear = () => Promise.all(db.tables.map((table) => table.clear()));
const everything = () => Promise.all(db.tables.map((table) => table.toArray()));
/** Changes the parsed backup file, as another program or a damaged disk might. */
const tamper = async (change: (file: any) => void) => {
  const file = JSON.parse(await createBackup());
  change(file);
  return JSON.stringify(file);
};
const wait = () => new Promise((resolve) => setTimeout(resolve, 2));

/** One item in every table. */
async function fill() {
  const outer = await repo.createFolder({ name: 'Outer' });
  const folderId = await repo.createFolder({ name: 'Inner', parentId: outer });
  const ref = await repo.createReference({
    type: 'book', title: 'Rivers', authors: [{ given: 'A', family: 'B' }], year: '2001', container: '', publisher: '',
    volume: '', issue: '', pages: '', doi: '', url: 'https://a.example', accessed: '', tags: ['x'],
  });
  const imageId = await addImage({ src: 'data:image/png;base64,aGk=', width: 4, height: 3 });
  const doc = stateOf(topic('t', 'Topic'), p('a', t('One.', rewrite('r', ['One.', 'Uno.'])), ' Two', cite(ref), '.'), image('g', 'A map', imageId)).doc.toJSON();
  const id = await repo.createEssay({ name: 'Essay', folderId, doc, wordCount: 2 });
  await repo.updateEssay(id, { keywords: ['rivers'], 'format.font': 'Georgia', 'format.titlePage': true });
  await repo.createSavedList({ name: 'Needs work', scope: 'sections', stages: ['todo'], keywords: ['rivers'] });
  const note = await repo.createNote({ title: 'Note', tags: ['x'], links: [{ essayId: id, anchorId: 'a', quote: 'One.' }, { essayId: id }] });
  await repo.createVersion(id, docOf('Before.'), 'Test', 'Named');
  await repo.createComment({ id: 'c', essayId: id, kind: 'comment', category: 'General', body: 'Hm', quote: 'Two' });
  return { id, note, folderId, outer };
}

beforeEach(clear);

describe('backup round trip', () => {
  it('restores every table exactly', async () => {
    await fill();
    const before = await everything();
    const file = await createBackup();
    await clear();
    const { records, damaged } = readBackup(file);
    expect(damaged).toEqual([]);
    expect((await importBackup(records)).conflicts).toEqual([]);
    expect(await everything()).toEqual(before);
  });

  it('changes nothing when everything is here already', async () => {
    await fill();
    const before = await everything();
    const { conflicts, written } = await importBackup(readBackup(await createBackup()).records);
    expect(conflicts).toEqual([]);
    expect(Object.values(written!).flat()).toEqual([]);
    expect(await everything()).toEqual(before);
  });
});

describe('reading a file', () => {
  it('refuses files that are not backups', async () => {
    expect(() => readBackup('nonsense')).toThrow('not a Draftwork backup');
    expect(() => readBackup('null')).toThrow('not a Draftwork backup');
    expect(() => readBackup('{"essays":[]}')).toThrow('not a Draftwork backup');
    expect(() => readBackup('{"app":"draftwork","format":3}')).toThrow('another version');
    const partial = await tamper((f) => delete f.notes);
    expect(() => readBackup(partial)).toThrow('notes are missing');
  });

  it('reads a backup from before there were pictures and lists', async () => {
    const { id } = await fill();
    const old = await tamper((f) => {
      f.format = 1;
      delete f.images;
      delete f.lists;
      delete f.essays[0].keywords;
      delete f.essays[0].format;
      f.essays[0].doc.content.pop();
      f.essays[0].doc.content[0].attrs = { id: 't', color: 'blue' };
    });
    await clear();
    const { records, damaged } = readBackup(old);
    expect(damaged).toEqual([]);
    await importBackup(records);
    const essay = (await repo.getEssay(id))!;
    expect(essay).not.toHaveProperty('keywords');
    expect(essay.doc.content![0].attrs).toEqual({ id: 't', color: 'blue', summary: '', stage: null, keywords: [] });
  });

  it('leaves out damaged items and keeps the rest', async () => {
    const { id } = await fill();
    const bad: [string, (file: any) => void][] = [
      ['essays', (f) => (f.essays[0].doc = { type: 'doc', content: [{ type: 'mystery' }] })],
      ['essays', (f) => (f.essays[0].status = 'odd')],
      ['essays', (f) => (f.essays[0].updatedAt = 1e300)],
      ['essays', (f) => (f.essays[0] = null)],
      ['essays', (f) => (f.essays[0].doc.content[1].content[2].attrs.refIds = null)],
      ['essays', (f) => (f.essays[0].doc.content[0].attrs.stage = 'odd')],
      ['essays', (f) => (f.essays[0].format.font = 'url(x)')],
      ['images', (f) => (f.images[0].src = 'https://a.example/x.png')],
      ['images', (f) => (f.images[0].src = 'data:image/svg+xml;base64,aGk=')],
      ['lists', (f) => (f.lists[0].stages = ['odd'])],
      ['notes', (f) => (f.notes[0].links[0].quote = 5)],
      ['references', (f) => (f.references[0].authors = [{}])],
      ['comments', (f) => (f.comments[0].category = 'Odd')],
      ['folders', (f) => (f.folders[0].color = 'url(x)')],
    ];
    for (const [table, change] of bad) {
      const { records, damaged } = readBackup(await tamper(change));
      expect(damaged, String(change)).toHaveLength(1);
      expect(records[table as 'essays'], String(change)).toHaveLength(table === 'folders' ? 1 : 0);
    }
    expect(await textOf(id)).toBe('TopicOne. Two.');
  });

  it('names an item that is listed twice instead of dropping one without a word', async () => {
    await fill();
    const { records, damaged } = readBackup(await tamper((f) => f.essays.push({ ...f.essays[0], name: 'Second copy' })));
    expect(records.essays.map((e) => e.name)).toEqual(['Essay']);
    expect(damaged).toEqual(['“Second copy”']);
  });

  it('keeps an essay whose marks are damaged, without those marks', async () => {
    const { id } = await fill();
    const attrs = (f: any) => f.essays[0].doc.content[1].content[0].marks[0].attrs;
    const marksAfter = async (change: (file: any) => void) => {
      const { records, damaged } = readBackup(await tamper(change));
      expect(damaged).toEqual([]);
      expect(parseDoc(records.essays[0].doc).textContent).toBe('TopicOne. Two.');
      return records.essays[0].doc.content![1].content![0].marks;
    };
    expect(await marksAfter((f) => (attrs(f).variants = 'x'))).toBeUndefined();
    expect(await marksAfter((f) => (attrs(f).selected = 7))).toBeUndefined();
    expect(await marksAfter((f) => (attrs(f).selected = '0'))).toBeUndefined();
    expect(await marksAfter((f) => (f.essays[0].doc.content[1].content[0].marks = [{ type: 'comment', attrs: { id: '' } }]))).toBeUndefined();
    const [mark] = (await marksAfter((f) => attrs(f).variants.push([{ type: 'mystery' }])))!;
    expect(mark.attrs!.variants).toEqual([[{ type: 'text', text: 'One.' }], [{ type: 'text', text: 'Uno.' }], []]);
    expect(await textOf(id)).toBe('TopicOne. Two.');
  });

  it('drops unknown fields and unsafe addresses', async () => {
    await fill();
    const { records } = readBackup(
      await tamper((f) => {
        f.references[0].url = 'javascript:alert(1)';
        f.notes[0].extra = 1;
        f.notes[0].body = {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'javascript:1' } }] }] }],
        };
      }),
    );
    expect(records.references[0].url).toBe('');
    expect(records.notes[0]).not.toHaveProperty('extra');
    expect(JSON.stringify(records.notes[0])).not.toContain('javascript');
  });
});

describe('importing over existing work', () => {
  it('asks before replacing newer text, and writes nothing until then', async () => {
    const { id, note } = await fill();
    const file = await createBackup();
    await wait();
    await repo.saveEssayDoc(id, docOf('Newer.'), 1, 0);
    await repo.updateNote(note, { title: 'Newer note' });
    await repo.createReference({ ...readBackup(file).records.references[0], title: 'Only here' });
    const before = await everything();

    const asked = await importBackup(readBackup(file).records);
    expect(asked.written).toBeNull();
    expect(asked.conflicts.map((c) => c.label)).toEqual(['“Essay”', '“Newer note”']);
    expect(await everything()).toEqual(before);

    await importBackup(readBackup(file).records, new Set());
    expect(await everything()).toEqual(before);

    await importBackup(readBackup(file).records, new Set([`essays:${id}`]));
    expect(await textOf(id)).toBe('TopicOne. Two.');
    expect((await repo.getEssay(id))!.revision).toBe(2);
    const kept = (await repo.listVersions(id)).find((v) => v.reason === 'Before importing a backup')!;
    expect(parseDoc(kept.doc).textContent).toBe('Newer.');
    expect((await db.notes.get(note))!.title).toBe('Newer note');
  });

  it('also asks when only details changed that have no date', async () => {
    const { id, folderId } = await fill();
    const file = await createBackup();
    await repo.updateEssay(id, { status: 'complete' });
    await repo.updateFolder(folderId, { name: 'Renamed' });
    const { conflicts, written } = await importBackup(readBackup(file).records);
    expect(conflicts.map((c) => c.label)).toEqual(['“Renamed”', '“Essay”']);
    expect(written).toBeNull();
  });

  it('replaces older text without asking, but keeps it as a version', async () => {
    const { id } = await fill();
    await wait();
    const older = await repo.getEssay(id);
    await repo.saveEssayDoc(id, docOf('Newer.'), 1, 0);
    const file = await createBackup();
    await db.essays.put(older!);
    expect((await importBackup(readBackup(file).records)).conflicts).toEqual([]);
    expect(await textOf(id)).toBe('Newer.');
    expect((await repo.listVersions(id)).map((v) => parseDoc(v.doc).textContent)).toContain('TopicOne. Two.');
  });

  it('does not bring back a comment that was removed from the text the writer keeps', async () => {
    const { id } = await fill();
    const file = await createBackup();
    await wait();
    await repo.saveEssayDoc(id, docOf('Newer.'), 1, 0);
    await repo.deleteComment('c');
    await importBackup(readBackup(file).records, new Set());
    expect(await db.comments.count()).toBe(0);
  });

  it('repairs folders that are missing or inside each other', async () => {
    const { id, folderId, outer } = await fill();
    const loop = await tamper((f) => (f.folders.find((x: any) => x.id === outer).parentId = folderId));
    const noFolders = await tamper((f) => (f.folders = []));
    await clear();
    await importBackup(readBackup(loop).records);
    expect((await repo.listFolders()).filter((f) => f.parentId === null)).toHaveLength(1);
    await clear();
    await importBackup(readBackup(noFolders).records);
    expect((await repo.getEssay(id))!.folderId).toBeNull();
  });

  it('leaves out versions and comments of an essay that is not there', async () => {
    await fill();
    const file = await tamper((f) => (f.essays = []));
    await clear();
    await importBackup(readBackup(file).records);
    expect([await db.versions.count(), await db.comments.count(), await db.notes.count()]).toEqual([0, 0, 1]);
  });
});

describe('stored pictures', () => {
  it('go when nothing holds them any more, but not while a version still does', async () => {
    const { id } = await fill();
    await addImage({ src: 'data:image/png;base64,aGk=', width: 1, height: 1 }, 'unused');
    await sweepImages();
    expect(await db.images.count()).toBe(1);
    await repo.createVersion(id, (await repo.getEssay(id))!.doc, 'With the picture');
    await repo.saveEssayDoc(id, docOf('No picture.'), 2, 0);
    await sweepImages();
    expect(await db.images.count()).toBe(1);
    await db.versions.clear();
    await sweepImages();
    expect(await db.images.count()).toBe(0);
  });
});

describe('sample essay', () => {
  it('has something for every tool', async () => {
    const essay = (await repo.getEssay(await createSampleEssay()))!;
    const doc = parseDoc(essay.doc);
    const sentences = sentenceBlocks(doc).flatMap((b) => b.sentences);
    expect(sentences.filter((s) => s.rewrite).map((s) => variantsOf(s).length)).toEqual([3]);
    expect(sentences.filter((s) => s.review)).toHaveLength(1);
    expect(essay.doc.content!.filter((b) => b.type === 'outlineTopic')).toHaveLength(4);
    expect(essay.wordCount).toBeGreaterThan(200);
  });
});
