import { Fragment, type Node } from '@tiptap/pm/model';
import { joinFragments } from '../../core/blocks';
import type { CitationStyle, Reference } from '../../db/types';
import { citedIds } from '../references/atoms';
import { bibliography, formatCitation, STYLES, type Run } from '../references/styles';

/** An essay as its readers get it. Word, Markdown and print are all written from this. */
export interface Manuscript {
  title: string;
  blocks: Node[];
  cite: (citation: Node) => Run[];
  bibliography: { heading: string; entries: Run[][] };
}

const PRIVATE_MARKS = new Set(['comment', 'review', 'rewrite']);

function strip(node: Node): Node {
  if (node.isInline) return node.mark(node.marks.filter((m) => !PRIVATE_MARKS.has(m.type.name)));
  const children: Fragment[] = [];
  node.forEach((child) => children.push(Fragment.from(strip(child))));
  return node.copy(joinFragments(children));
}

/**
 * Leaves out outline topics, blank paragraphs, comments, review marks and unused variants, and a first
 * heading that only repeats the essay's name, which is the title already.
 */
export function manuscript(essay: { name: string; citationStyle: CitationStyle }, doc: Node, references: Reference[]): Manuscript {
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
  };
}
