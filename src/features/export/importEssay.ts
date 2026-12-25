import { navigate } from '../../app/router';
import { docStats } from '../../core/stats';
import { createEssay } from '../../db/repo';
import { parseDoc } from '../../editor/schema';
import { toast } from '../../ui';
import { readMarkdown } from './readMarkdown';
import { decode, readText } from './readText';

export const ESSAY_FILES = '.md,.markdown,.mdown,.txt,text/markdown,text/plain';

/** Makes a new essay from a Markdown or plain-text file and opens it. */
export async function importEssay(file: File, folderId: string | null = null): Promise<void> {
  try {
    const text = await decode(file);
    if (text.includes('\0')) throw new Error('it is not a text file. Save it as Markdown or plain text first');
    const { title, doc: json } = /\.(md|markdown|mdown)$/i.test(file.name) ? readMarkdown(text) : { title: null, doc: readText(text) };
    const doc = parseDoc(json);
    const id = await createEssay({
      name: title || file.name.replace(/\.[^.]+$/, '') || 'Imported essay',
      folderId,
      doc: doc.toJSON(),
      wordCount: docStats(doc).words,
    });
    navigate({ page: 'essay', id });
  } catch (error) {
    toast(`“${file.name}” was not imported: ${(error as Error).message}.`, { tone: 'error' });
  }
}
