import { newId } from '../../core/id';
import type { TopicInfo } from '../../core/outline';
import { docStats } from '../../core/stats';
import { createEssay, updateEssay } from '../../db/repo';
import { parseDoc, type DocJSON } from '../../editor/schema';

const topic = (text: string, info: Partial<TopicInfo>): DocJSON => ({ type: 'outlineTopic', attrs: info, content: [{ type: 'text', text }] });
const p = (...content: (string | DocJSON)[]): DocJSON => ({
  type: 'paragraph',
  content: content.map((c) => (typeof c === 'string' ? { type: 'text', text: c } : c)),
});
const list = (...items: string[]): DocJSON => ({
  type: 'bulletList',
  content: items.map((item) => ({ type: 'listItem', content: [p(item)] })),
});
const review = (text: string): DocJSON => ({ type: 'text', text, marks: [{ type: 'review' }] });
/** A sentence with several versions; the first one is in the text. */
const rewritten = (...versions: string[]): DocJSON => ({
  type: 'text',
  text: versions[0],
  marks: [{ type: 'rewrite', attrs: { id: newId(), selected: 0, variants: versions.map((text) => [{ type: 'text', text }]) } }],
});

const sampleDoc = (): DocJSON => ({
  type: 'doc',
  content: [
    topic('Outline', { color: 'blue', stage: 'done', summary: 'Decide what goes where before writing any of it.' }),
    p(
      'This short essay is about writing in four passes. It is yours to change: each section is a place to try one of the tools on the left.',
    ),
    p(
      'An outline is a list of promises. Each topic names one idea the reader should leave with, and the paragraphs under it keep that promise. Drag a topic in the Outline panel and its paragraphs come along. Topics are only for you, so they are not counted as words and never appear in an exported file.',
    ),
    topic('Produce', { color: 'green', stage: 'done', summary: 'A first draft only has to exist.' }),
    p(
      'A first draft has one job, which is to exist. Open Produce and the panels step aside. Leave every clumsy sentence where it lands, because three things can wait for a later pass:',
    ),
    list('a better word', 'a missing source', 'a good opening line'),
    topic('Rewrite', { color: 'ochre', stage: 'draft', summary: 'Try several versions of one sentence.', keywords: ['example'] }),
    p(
      'Weak sentences hide well on a full page. ',
      rewritten(
        'It is generally the case that sentences which are long are ones that readers will have more difficulty with.',
        'Long sentences lose readers.',
        'A reader can only hold so much before the full stop arrives.',
      ),
      ' Open Rewrite, click the sentence before this one, and choose another version of it. ',
      review('This sentence is marked for review because it does not say much yet.'),
      ' The versions you pass over stay there until you accept one.',
    ),
    topic('Reorder', { color: 'violet', stage: 'todo', summary: 'Put the steps in the right order.', keywords: ['example'] }),
    p('The steps in the next paragraph are out of order on purpose. Open Reorder and drag them until they make sense.'),
    p(
      'Last, read it aloud once and stop. First, say in one line what the essay is about. After that, cut whatever repeats it. Second, move the strongest reason to the top.',
    ),
  ],
});

export async function createSampleEssay(): Promise<string> {
  const doc = parseDoc(sampleDoc());
  const id = await createEssay({ name: 'Sample: Write in four passes', doc: doc.toJSON(), wordCount: docStats(doc).words });
  await updateEssay(id, { status: 'in_progress' });
  return id;
}
