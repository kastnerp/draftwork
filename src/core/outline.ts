import type { Node } from '@tiptap/pm/model';
import { NodeSelection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { changed, coreTr, findBlock } from './blocks';
import { newId } from './id';
import { insertBlocks, moveBlocks, removeBlocks } from './moves';
import { blockContentText, countWords } from './stats';

export const TOPIC_COLORS = ['slate', 'blue', 'green', 'ochre', 'red', 'violet'] as const;
export type TopicColor = (typeof TOPIC_COLORS)[number];

/** How far a section is. Null when the writer has not said. */
export const STAGES = ['todo', 'draft', 'done'] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_NAMES: Record<Stage, string> = { todo: 'To do', draft: 'Draft', done: 'Done' };

/** What a topic says about its section, besides the title. */
export interface TopicInfo {
  color: TopicColor;
  summary: string;
  stage: Stage | null;
  keywords: string[];
}

export interface OutlineItem {
  id: string;
  pos: number;
  type: string;
  text: string;
  node: Node;
}

export interface Section extends TopicInfo {
  /** Null for the blocks in front of the first topic. */
  topicId: string | null;
  title: string;
  pos: number;
  items: OutlineItem[];
}

/** The paragraphs of a block: itself, or those of a list or quote. */
export function textblocks(node: Node): Node[] {
  return node.isTextblock ? [node] : node.children.flatMap(textblocks);
}

/** Between the paragraphs of a list or quote when they are shown in one line. */
export const BETWEEN = ' · ';

export const plainText = (node: Node): string =>
  node.type.name === 'image' ? node.attrs.caption || node.attrs.alt || 'Picture' : textblocks(node).map(blockContentText).filter(Boolean).join(BETWEEN);

export const sectionWords = (section: Section): number =>
  section.items.reduce((sum, { node }) => sum + textblocks(node).reduce((n, block) => n + countWords(blockContentText(block)), 0), 0);

/** Sections in order. Items are the top-level blocks, so a list or a quote is one item. */
export function getSections(doc: Node): Section[] {
  const sections: Section[] = [];
  doc.forEach((node, pos) => {
    if (node.type.name === 'outlineTopic') {
      const { id, color, summary, stage, keywords } = node.attrs;
      sections.push({ topicId: id, title: node.textContent, color, summary, stage, keywords, pos, items: [] });
      return;
    }
    if (!sections.length) sections.push({ topicId: null, title: '', color: 'slate', summary: '', stage: null, keywords: [], pos, items: [] });
    sections[sections.length - 1].items.push({ id: node.attrs.id, pos, type: node.type.name, text: plainText(node), node });
  });
  return sections;
}

/** Adds a topic after a block, or at the end, and puts the cursor in it. */
export function addTopic(state: EditorState, options: { afterBlockId?: string; title?: string; color?: TopicColor } = {}): Transaction | null {
  const { afterBlockId, title, color = 'slate' } = options;
  const topic = state.schema.nodes.outlineTopic.create({ id: newId(), color }, title ? state.schema.text(title) : null);
  const only = state.doc.childCount === 1 ? state.doc.firstChild! : null;
  if (only?.type.name === 'paragraph' && !only.content.size) return insertBlocks(state, [topic], { blockId: only.attrs.id, side: 'before' });
  return insertBlocks(state, [topic], afterBlockId ? { blockId: afterBlockId, side: 'after' } : null);
}

function findTopic(doc: Node, topicId: string) {
  const found = findBlock(doc, topicId);
  return found?.node.type.name === 'outlineTopic' ? found : null;
}

export function renameTopic(state: EditorState, topicId: string, title: string): Transaction | null {
  const topic = findTopic(state.doc, topicId);
  if (!topic) return null;
  const text = title.replace(/\s+/g, ' ').trim();
  return changed(coreTr(state).replaceWith(topic.pos + 1, topic.pos + 1 + topic.node.content.size, text ? state.schema.text(text) : []));
}

export function setTopic(state: EditorState, topicId: string, info: Partial<TopicInfo>): Transaction | null {
  const topic = findTopic(state.doc, topicId);
  if (!topic) return null;
  const tr = coreTr(state);
  for (const [name, value] of Object.entries(info)) tr.setNodeAttribute(topic.pos, name, value);
  return changed(tr);
}

const sectionIds = (section: Section) => [section.topicId!, ...section.items.map((i) => i.id)];

/** Removes a topic. Its paragraphs join the section above unless `withText` is set. */
export function deleteTopic(state: EditorState, topicId: string, withText: boolean): Transaction | null {
  const section = getSections(state.doc).find((s) => s.topicId === topicId);
  return section ? removeBlocks(state, withText ? sectionIds(section) : [topicId]) : null;
}

/** Moves a topic with everything under it in front of another topic, or to the end. */
export function moveSection(state: EditorState, topicId: string, beforeTopicId: string | null): Transaction | null {
  const section = getSections(state.doc).find((s) => s.topicId === topicId);
  if (!section || topicId === beforeTopicId) return null;
  const target = beforeTopicId
    ? ({ blockId: beforeTopicId, side: 'before' } as const)
    : ({ blockId: state.doc.lastChild!.attrs.id, side: 'after' } as const);
  return moveBlocks(state, sectionIds(section), target);
}

/** The section a document position is in. */
export function sectionAt(doc: Node, pos: number): Section | null {
  return getSections(doc).findLast((s) => s.pos <= pos) ?? null;
}

export function caretInBlock(state: EditorState, id: string): Transaction | null {
  const block = findBlock(state.doc, id);
  if (!block) return null;
  const { pos, node } = block;
  return state.tr.setSelection(node.isAtom ? NodeSelection.create(state.doc, pos) : TextSelection.near(state.doc.resolve(pos + 1)));
}
