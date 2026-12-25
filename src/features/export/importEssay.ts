import { navigate } from '../../app/router';
import { newId } from '../../core/id';
import { docStats } from '../../core/stats';
import { db } from '../../db/db';
import { createEssay, listReferences } from '../../db/repo';
import type { Reference } from '../../db/types';
import { parseDoc } from '../../editor/schema';
import { toast } from '../../ui';
import { plural } from '../../ui/format';
import { storeImage } from '../images/files';
import { citedIds } from '../references/atoms';
import { parseBibtex, sameWork } from '../references/bibtex';
import { bibInside, readLatex, type LatexText } from './readLatex';
import { readMarkdown, type ImportedText } from './readMarkdown';
import { decode, readText } from './readText';

/** With LaTeX, the .bib file and the pictures can be chosen together with the text. */
export const ESSAY_FILES = '.md,.markdown,.mdown,.txt,.tex,.ltx,.latex,.bib,.png,.jpg,.jpeg,.gif,.webp,text/markdown,text/plain';

const isBib = (file: File) => /\.bib$/i.test(file.name);
const isPicture = (file: File) => /\.(?:png|jpe?g|gif|webp)$/i.test(file.name);

/** Makes an essay from each Markdown, LaTeX or plain-text file and opens the last. */
export async function importEssays(files: File[], folderId: string | null = null): Promise<void> {
  const texts = files.filter((file) => !isBib(file) && !isPicture(file));
  if (!texts.length) return toast('Choose the text itself too: a Markdown, LaTeX or plain-text file.', { tone: 'error' });
  for (const file of texts) await importEssay(file, files, folderId);
}

async function importEssay(file: File, files: File[], folderId: string | null): Promise<void> {
  try {
    const text = await decode(file);
    if (text.includes('\0')) throw new Error('it is not a text file. Save it as Markdown, LaTeX or plain text first');
    const latex = /\.(?:tex|ltx|latex)$/i.test(file.name) ? await withSources(text, files) : null;
    const read: ImportedText = latex?.text ?? (/\.(?:md|markdown|mdown)$/i.test(file.name) ? readMarkdown(text) : { title: null, doc: readText(text), pictures: new Map() });
    const doc = parseDoc(read.doc);
    const placed = new Set<string>();
    doc.descendants((node) => void (node.type.name === 'image' && placed.add(node.attrs.imageId)));
    let unread = 0;
    for (const [id, picture] of read.pictures) {
      // A footnote, for example, cannot hold a picture.
      if (!placed.has(id)) {
        unread++;
        continue;
      }
      const blob = typeof picture === 'string' ? await fetch(picture).then((r) => r.blob()) : picture;
      await storeImage(blob, id).catch(() => unread++);
    }
    const cited = new Set(citedIds(doc));
    await db.references.bulkAdd(latex?.fresh.filter((ref) => cited.has(ref.id)) ?? []);
    const id = await createEssay({
      name: read.title || file.name.replace(/\.[^.]+$/, '') || 'Imported essay',
      folderId,
      doc: doc.toJSON(),
      wordCount: docStats(doc).words,
      ...(latex?.text.style && { citationStyle: latex.text.style }),
      ...(latex && (latex.text.byline || latex.text.titlePage) && { format: { byline: latex.text.byline, ...(latex.text.titlePage && { titlePage: true }) } }),
    });
    navigate({ page: 'essay', id });
    const problems = [unread > 0 && `${plural(unread, 'picture')} could not be read.`, latex && gaps(latex.text.missing)].filter(Boolean);
    if (problems.length) toast(`“${file.name}” is imported. ${problems.join(' ')}`);
  } catch (error) {
    toast(`“${file.name}” was not imported: ${(error as Error).message}.`, { tone: 'error' });
  }
}

/** Reads LaTeX with the references and pictures it names, from the files chosen with it and from the library. */
async function withSources(tex: string, files: File[]): Promise<{ text: LatexText; fresh: Reference[] }> {
  const library = await listReferences();
  const fresh: Reference[] = [];
  const byKey = new Map<string, Reference>();
  const bibs = [bibInside(tex), ...(await Promise.all(files.filter(isBib).map(decode)))];
  for (const { references, keys } of bibs.map(parseBibtex)) {
    references.forEach((reference, i) => {
      let known = [...library, ...fresh].find((r) => sameWork(r, reference));
      if (!known) fresh.push((known = { ...reference, id: newId() }));
      byKey.set(keys[i], known);
    });
  }
  const name = (path: string) => path.split(/[\\/]/).pop()!.toLowerCase();
  const picture = (path: string) => files.filter(isPicture).find((f) => name(f.name) === name(path) || name(f.name).replace(/\.\w+$/, '') === name(path));
  return { text: readLatex(tex, { source: (key) => byKey.get(key), picture }), fresh };
}

/** What the writer has to look after, in words. */
function gaps({ sources, pictures, files, formulas }: LatexText['missing']): string {
  const list = (names: string[]) => names.slice(0, 3).join(', ') + (names.length > 3 ? ` and ${names.length - 3} more` : '');
  return [
    sources.length && `Sources not found: ${list(sources)}. They stand in the text as [key].`,
    pictures.length && `Pictures not found: ${list(pictures)}.`,
    (sources.length || pictures.length) && 'Choose the .bib file and the pictures together with the .tex file to bring them in.',
    files.length && `Not included: ${list(files)}. Import such files on their own.`,
    formulas > 0 && `${plural(formulas, 'formula')} stayed as LaTeX code.`,
  ]
    .filter(Boolean)
    .join(' ');
}
