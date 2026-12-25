import type { Node } from '@tiptap/pm/model';
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { changed, coreTr, findBlock } from './blocks';
import { newId } from './id';
import { insertBlocks, moveBlocks, removeBlocks } from './moves';
import { blockContentText } from './stats';

export const TOPIC_COLORS = ['slate', 'blue', 'green', 'ochre', 'red', 'violet'] as const;
export type TopicColor = (typeof TOPIC_COLORS)[number];

export interface OutlineItem {
  id: string;
  pos: number;
  type: string;
  text: string;
  node: Node;
}

export interface Section {
  /** Null for the blocks in front of the first topic. */
  topicId: string | null;
  title: string;
  color: TopicColor;
  pos: number;
  items: OutlineItem[];
}

/** The paragraphs of a block: itself, or those of a list or quote. */
export function textblocks(node: Node): Node[] {
  return node.isTextblock ? [node] : node.children.flatMap(textblocks);
}

/** Between the paragraphs of a list or quote when they are shown in one line. */
export const BETWEEN = ' · ';

export const plainText = (node: Node): string => textblocks(node).map(blockContentText).filter(Boolean).join(BETWEEN);

/** Sections in order. Items are the top-level blocks, so a list or a quote is one item. */
export function getSections(doc: Node): Section[] {
  const sections: Section[] = [];
  doc.forEach((node, pos) => {
    if (node.type.name === 'outlineTopic') {
      sections.push({ topicId: node.attrs.id, title: node.textContent, color: node.attrs.color, pos, items: [] });
      return;
    }
    if (!sections.length) sections.push({ topicId: null, title: '', color: 'slate', pos, items: [] });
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

export function setTopicColor(state: EditorState, topicId: string, color: TopicColor): Transaction | null {
  const topic = findTopic(state.doc, topicId);
  return topic && changed(coreTr(state).setNodeAttribute(topic.pos, 'color', color));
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
  return block && state.tr.setSelection(TextSelection.near(state.doc.resolve(block.pos + 1)));
}
