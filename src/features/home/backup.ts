import { normalizeLink } from '../../core/links';
import { STAGES, TOPIC_COLORS } from '../../core/outline';
import { db } from '../../db/db';
import { usedImages } from '../../db/images';
import { createVersion } from '../../db/repo';
import {
  COMMENT_CATEGORIES,
  FONT_SIZES,
  FONTS,
  LINE_SPACINGS,
  PAGE_NUMBERS,
  type Essay,
  type EssayComment,
  type Folder,
  type Note,
  type Reference,
  type SavedList,
  type StoredImage,
  type Version,
} from '../../db/types';
import { parseDoc, type DocJSON } from '../../editor/schema';

/** Format 1 had no pictures and no lists. */
const FORMAT = 2;
const SINCE_2 = ['images', 'lists'];

/** In import order: what an item points at comes before it. */
const TABLES = ['folders', 'images', 'essays', 'notes', 'versions', 'comments', 'references', 'lists'] as const;
type TableName = (typeof TABLES)[number];

export interface Records {
  folders: Folder[];
  images: StoredImage[];
  essays: Essay[];
  notes: Note[];
  versions: Version[];
  comments: EssayComment[];
  references: Reference[];
  lists: SavedList[];
}

/** Made in pieces, because with many pictures it is too long for one string. `readLines` relies on one row per line. */
export const createBackup = (): Promise<Blob> =>
  db.transaction('r', db.tables, async () => {
    const used = await usedImages();
    const parts: BlobPart[] = [JSON.stringify({ app: 'draftwork', format: FORMAT, exportedAt: Date.now() }).slice(0, -1)];
    for (const name of TABLES) {
      let before = '';
      parts.push(`,\n"${name}":[\n`);
      await db.table(name).each((row) => {
        if (name === 'images' && !used.has(row.id)) return;
        // A Blob for each row, which the browser may keep on disk.
        parts.push(new Blob([before, JSON.stringify(row)]));
        before = ',\n';
      });
      parts.push('\n]');
    }
    return new Blob([...parts, '}'], { type: 'application/json' });
  });

/* Reading. A backup is a file from outside, so every field is checked and unknown ones are dropped. */

type Read = (value: unknown) => unknown;

const when =
  (test: (value: unknown) => boolean): Read =>
  (value) => {
    if (!test(value)) throw new TypeError(`Unexpected value: ${JSON.stringify(value)?.slice(0, 60)}`);
    return value;
  };
const text = when((v) => typeof v === 'string');
const id = when((v) => typeof v === 'string' && v !== '');
const flag = when((v) => typeof v === 'boolean');
/** Up to the last moment a Date can hold: most numbers here are times. */
const number = when((v) => Number.isFinite(v) && (v as number) >= 0 && (v as number) <= 8.64e15);
const oneOf = (...values: readonly unknown[]) => when((v) => values.includes(v));
const orNull = (read: Read): Read => (v) => (v === null ? null : read(v));
const optional = (read: Read): Read => (v) => (v === undefined ? undefined : read(v));
const isList = when(Array.isArray);
const listOf = (read: Read): Read => (v) => (isList(v) as unknown[]).map(read);
const object =
  (fields: Record<string, Read>): Read =>
  (value) => {
    when((v) => typeof v === 'object' && v !== null)(value);
    const found = Object.entries(fields).map(([key, read]) => [key, read((value as Record<string, unknown>)[key])]);
    return Object.fromEntries(found.filter(([, v]) => v !== undefined));
  };
/** Only a picture, never a page: SVG could hold a script. */
const picture = when((v) => typeof v === 'string' && /^data:image\/(png|jpeg);base64,[a-z\d+/]+=*$/i.test(v));
const link: Read = (v) => (text(v) && normalizeLink(v as string) ? v : '');

/** `parseDoc` checks the structure and the marks, but not what is inside citations, which the panels rely on. */
const doc: Read = (value) => {
  const node = parseDoc(value as DocJSON);
  node.descendants((child) => {
    if ('id' in child.attrs) id(child.attrs.id);
    if (child.type.name === 'citation') object({ refIds: listOf(id), locator: text })(child.attrs);
    if (child.type.name === 'footnote') text(child.attrs.text);
    if (child.type.name === 'outlineTopic') object({ color: oneOf(...TOPIC_COLORS), summary: text, stage: orNull(oneOf(...STAGES)), keywords: listOf(text) })(child.attrs);
    if (child.type.name === 'image') object({ imageId: text, caption: text, alt: text })(child.attrs);
  });
  return node.toJSON();
};

const READ: { [T in TableName]: Record<keyof Records[T][number], Read> } = {
  folders: { id, name: text, parentId: orNull(id), color: oneOf(...TOPIC_COLORS), createdAt: number },
  images: { id, src: picture, width: number, height: number },
  essays: {
    id,
    name: text,
    folderId: orNull(id),
    status: oneOf('not_started', 'in_progress', 'complete'),
    starred: flag,
    trashedAt: orNull(number),
    createdAt: number,
    updatedAt: number,
    revision: number,
    doc,
    wordCount: number,
    goal: object({ target: number, display: oneOf('both', 'progress', 'count', 'hidden') }),
    settings: object({ copySelected: flag, warnDiscard: flag, outlineColors: flag }),
    citationStyle: oneOf('apa', 'mla', 'chicago'),
    keywords: optional(listOf(text)),
    format: optional(
      object({
        font: optional(oneOf(...FONTS)),
        size: optional(oneOf(...FONT_SIZES)),
        spacing: optional(oneOf(...LINE_SPACINGS)),
        titlePage: optional(flag),
        byline: optional(text),
        pageNumbers: optional(oneOf(...PAGE_NUMBERS)),
      }),
    ),
  },
  notes: {
    id,
    title: text,
    body: doc,
    tags: listOf(text),
    links: listOf(object({ essayId: id, anchorId: optional(id), quote: optional(text) })),
    pinned: flag,
    kind: oneOf('note', 'saved'),
    createdAt: number,
    updatedAt: number,
  },
  versions: { id, essayId: id, name: orNull(text), reason: text, doc, createdAt: number },
  comments: {
    id,
    essayId: id,
    kind: oneOf('comment', 'needs_work', 'good_work'),
    category: oneOf(...COMMENT_CATEGORIES),
    body: text,
    quote: text,
    resolvedAt: orNull(number),
    createdAt: number,
  },
  references: {
    id,
    type: oneOf('book', 'article', 'website'),
    title: text,
    authors: listOf(object({ given: text, family: text })),
    year: text,
    container: text,
    publisher: text,
    volume: text,
    issue: text,
    pages: text,
    doi: text,
    url: link,
    accessed: text,
    tags: listOf(text),
  },
  lists: { id, name: text, scope: oneOf('all', 'essays', 'sections'), stages: listOf(oneOf(...STAGES)), keywords: listOf(text), createdAt: number },
};

/** What to call an item in a message. */
function labelOf(record: unknown): string {
  const r = record as Partial<Record<'name' | 'title' | 'quote' | 'reason' | 'src', unknown>> | null;
  if (r?.src) return 'a picture';
  const name = [r?.name, r?.title, r?.quote, r?.reason].find((v) => typeof v === 'string' && v);
  return typeof name === 'string' ? `“${name.length > 40 ? `${name.slice(0, 40).trimEnd()}…` : name}”` : 'an item without a name';
}

/** The longest string in Chrome. Other browsers allow more. */
const LONGEST = 2 ** 29 - 24;

/** Reads what `createBackup` wrote line by line, for a file that is too long for one string. */
export async function readLines(source: Blob): Promise<Record<string, unknown>> {
  let file: Record<string, unknown> | null = null;
  let table = '';
  let rows: unknown[] = [];
  const take = (line: string) => {
    if (!file) file = JSON.parse(`${line.slice(0, -1)}}`);
    else if (line.startsWith('"')) [table, rows] = [line.split('"')[1], []];
    else if (line.startsWith('{')) rows.push(JSON.parse(line.replace(/,$/, '')));
    // Only here, so that a table is missing when the file was cut off inside it.
    else if (line.startsWith(']')) file[table] = rows;
  };
  const reader = source.stream().pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    const lines = read.value.split('\n');
    lines[0] = rest + lines[0];
    rest = lines.pop()!;
    lines.forEach(take);
  }
  take(rest);
  return file!;
}

/** Throws when the file is not a backup. Items that cannot be read are left out and listed in `damaged`. */
export async function readBackup(source: Blob): Promise<{ records: Records; damaged: string[] }> {
  let file: Record<string, unknown> | null = null;
  try {
    file = source.size > LONGEST ? await readLines(source) : JSON.parse(await source.text());
  } catch (error) {
    // The browser could not read it. Anything else is reported below, like any other file that is not a backup.
    if (error instanceof DOMException) throw error;
  }
  if (file?.app !== 'draftwork') throw new Error('This file is not a Draftwork backup.');
  if (file.format !== 1 && file.format !== FORMAT) throw new Error('This backup was made by another version of Draftwork.');
  const damaged: string[] = [];
  const tables = TABLES.map((table) => {
    const rows = file[table] ?? (file.format === 1 && SINCE_2.includes(table) ? [] : undefined);
    if (!Array.isArray(rows)) throw new Error(`The backup is incomplete: ${table} are missing.`);
    const read = object(READ[table]);
    const seen = new Set<unknown>();
    const good = rows.flatMap((row) => {
      try {
        const record = read(row) as Row;
        // Writing both would keep only the last one, without a word.
        when(() => !seen.has(record.id))(record.id);
        seen.add(record.id);
        return [record];
      } catch {
        damaged.push(labelOf(row));
        return [];
      }
    });
    return [table, good];
  });
  return { records: Object.fromEntries(tables), damaged };
}

/* Writing */

type Row = { id: string; updatedAt?: number; essayId?: string };

function isSame(table: TableName, local: Row, row: Row): boolean {
  try {
    // A revision only counts saves on one computer. It says nothing about the content.
    const plain = (r: unknown) => JSON.stringify({ ...(r as Row), revision: 0 });
    return plain(object(READ[table])(local)) === plain(row);
  } catch {
    return false;
  }
}

/** A backup with the same or a newer text says nothing about details that it does not have. */
function keepDetails(essay: Essay, local: Essay): void {
  if (essay.updatedAt < local.updatedAt) return;
  if (!essay.keywords?.length && local.keywords) essay.keywords = local.keywords;
  if (!essay.format && local.format) essay.format = local.format;
}

export interface ImportResult {
  /** Items here that differ from the backup and are not known to be older. */
  conflicts: { key: string; label: string }[];
  /** What was written, or null when nothing was because the conflicts need an answer first. */
  written: Records | null;
}

/**
 * Adds what is missing and replaces what is older than the backup. Where the local item may be the
 * newer one it writes nothing at all, until it is called again with the keys of the conflicts to
 * replace; the others stay as they are.
 */
export const importBackup = (records: Records, replace?: ReadonlySet<string>): Promise<ImportResult> =>
  db.transaction('rw', db.tables, async () => {
    const conflicts: ImportResult['conflicts'] = [];
    const keptEssays = new Set<string>();
    const write: Record<string, Row[]> = {};
    const localEssays = new Map<string, Essay>();

    for (const table of TABLES) {
      const rows: Row[] = records[table];
      const locals: (Row | undefined)[] = await db.table(table).bulkGet(rows.map((r) => r.id));
      write[table] = rows.filter((row, i) => {
        const local = locals[i];
        // A comment that is gone from the text the writer keeps was removed there on purpose.
        if (!local) return !(table === 'comments' && keptEssays.has(row.essayId!));
        if (table === 'essays') {
          localEssays.set(local.id, local as Essay);
          keepDetails(row as Essay, local as Essay);
        }
        if (isSame(table, local, row)) return false;
        if (row.updatedAt! > local.updatedAt!) return true;
        const key = `${table}:${row.id}`;
        conflicts.push({ key, label: labelOf(local) });
        if (replace?.has(key)) return true;
        if (table === 'essays') keptEssays.add(row.id);
        return false;
      });
    }
    if (conflicts.length && !replace) return { conflicts, written: null };
    const written = write as unknown as Records;

    await db.folders.bulkPut(written.folders);
    const folders = await repairFolders();

    for (const essay of written.essays) {
      const local = localEssays.get(essay.id);
      if (essay.folderId && !folders.has(essay.folderId)) essay.folderId = null;
      if (!local) continue;
      if (JSON.stringify(local.doc) !== JSON.stringify(essay.doc)) await createVersion(essay.id, local.doc, 'Before importing a backup');
      // Tells a tab that has this essay open that its text is no longer the stored one.
      essay.revision = local.revision + 1;
    }
    await db.images.bulkPut(written.images);
    await db.essays.bulkPut(written.essays);

    const essayIds = new Set(await db.essays.toCollection().primaryKeys());
    written.versions = written.versions.filter((v) => essayIds.has(v.essayId));
    written.comments = written.comments.filter((c) => essayIds.has(c.essayId));
    await db.notes.bulkPut(written.notes);
    await db.versions.bulkPut(written.versions);
    await db.comments.bulkPut(written.comments);
    await db.references.bulkPut(written.references);
    await db.lists.bulkPut(written.lists);
    return { conflicts, written };
  });

/** Moves folders to the top level when their parent is missing, or when merging put two inside each other. */
async function repairFolders(): Promise<Map<string, Folder>> {
  const folders = new Map((await db.folders.toArray()).map((f) => [f.id, f]));
  const reachesTop = (folder: Folder) => {
    const seen = new Set<Folder>();
    for (let at: Folder | undefined = folder; at && !seen.has(at); at = folders.get(at.parentId)) {
      if (at.parentId === null) return true;
      seen.add(at);
    }
    return false;
  };
  for (const folder of folders.values()) {
    if (reachesTop(folder)) continue;
    folder.parentId = null;
    await db.folders.put(folder);
  }
  return folders;
}
