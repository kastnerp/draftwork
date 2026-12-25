import { Fragment, type Node } from '@tiptap/pm/model';
import { joinFragments } from '../../core/blocks';
import { PAGE_FORMAT, type CitationStyle, type Essay, type PageFormat, type Reference, type StoredImage } from '../../db/types';
import { citedIds } from '../references/atoms';
import { bibliography, formatCitation, STYLES, type Run } from '../references/styles';

/** An essay as its readers get it. Word, print, Markdown and LaTeX are all written from this. */
export interface Manuscript {
  title: string;
  blocks: Node[];
  cite: (citation: Node) => Run[];
  bibliography: { heading: string; entries: Run[][] };
  /** For LaTeX, which formats its own citations. */
  style: CitationStyle;
  cited: Reference[];
  format: PageFormat;
  /** By their id. One that was lost is not here; its caption is still written. */
  pictures: Map<string, StoredImage>;
}

const PRIVATE_MARKS = new Set(['comment', 'review', 'rewrite']);

/** Enter at the end of a caption leaves a space that nobody sees. */
const oneLine = (text: string) => text.replace(/\s*\n\s*/g, ' ').trim();

function strip(node: Node): Node {
  if (node.isInline) return node.mark(node.marks.filter((m) => !PRIVATE_MARKS.has(m.type.name)));
  if (node.type.name === 'image') return node.type.create({ ...node.attrs, caption: oneLine(node.attrs.caption), alt: oneLine(node.attrs.alt) });
  const children: Fragment[] = [];
  node.forEach((child) => children.push(Fragment.from(strip(child))));
  return node.copy(joinFragments(children));
}

/**
 * Leaves out outline topics, blank paragraphs, comments, review marks and unused variants, and a first
 * heading that only repeats the essay's name, which is the title already.
 */
export function manuscript(essay: Pick<Essay, 'name' | 'citationStyle' | 'format'>, doc: Node, references: Reference[], pictures: StoredImage[] = []): Manuscript {
  const { citationStyle: style } = essay;
  const byId = new Map(references.map((r) => [r.id, r]));
  const cited = citedIds(doc).flatMap((id) => byId.get(id) ?? []);
  const blocks: Node[] = [];
  doc.forEach((node) => {
    const blank = node.isTextblock && !node.content.size;
    if (node.type.name !== 'outlineTopic' && !blank) blocks.push(strip(node));
  });
  const [first] = blocks;
  const repeats = first?.type.name === 'heading' && first.textContent.trim() === essay.name.trim() && first.textContent.length === first.content.size;
  return {
    title: essay.name,
    blocks: repeats ? blocks.slice(1) : blocks,
    cite: ({ attrs }) => formatCitation(style, (attrs.refIds as string[]).map((id) => byId.get(id)), attrs.locator, cited),
    bibliography: { heading: STYLES[style].heading, entries: bibliography(style, cited).map((e) => e.runs) },
    style,
    cited,
    format: { ...PAGE_FORMAT, ...essay.format },
    pictures: new Map(pictures.map((p) => [p.id, p])),
  };
}
