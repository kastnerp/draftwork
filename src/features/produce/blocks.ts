import type { ChainedCommands, Editor } from '@tiptap/core';
import type { Transaction } from '@tiptap/pm/state';
import { liftTarget } from '@tiptap/pm/transform';
import type { IconName } from '../../ui';
import { chooseImages } from '../images/files';

export interface BlockType {
  label: string;
  icon: IconName;
  /** More words the slash menu finds it by. */
  words: string;
  isActive(editor: Editor): boolean;
  set(chain: ChainedCommands): ChainedCommands;
}

/** Changes the selected blocks to one text type. Tiptap's own commands drop the block ids that notes link to. */
const retype = (type: string, attrs: object = {}) => ({ tr }: { tr: Transaction }) => {
  const { from, to } = tr.selection;
  tr.setBlockType(from, to, tr.doc.type.schema.nodes[type], (old) => ({ ...attrs, id: old.attrs.id }));
  return true;
};

/** Takes the selected paragraphs out of lists and quotes. */
const lift = ({ tr }: { tr: Transaction }) => {
  const found: number[] = [];
  const start = tr.steps.length;
  tr.doc.nodesBetween(tr.selection.from, tr.selection.to, (node, pos) => {
    if (node.isTextblock) found.push(pos + 1);
  });
  for (const pos of found) {
    for (;;) {
      const range = tr.doc.resolve(tr.mapping.slice(start).map(pos)).blockRange();
      const depth = range && liftTarget(range);
      if (depth === null) break;
      tr.lift(range!, depth);
    }
  }
  return true;
};

const heading = (level: 1 | 2 | 3): BlockType => ({
  label: `Heading ${level}`,
  icon: 'heading',
  words: `h${level} title`,
  isActive: (editor) => editor.isActive('heading', { level }),
  set: (chain) => chain.command(lift).command(retype('heading', { level })),
});

/** From general to specific: text inside a list is also a paragraph, so the last active one is the answer. */
export const BLOCK_TYPES: BlockType[] = [
  {
    label: 'Text',
    icon: 'paragraph',
    words: 'paragraph plain',
    isActive: (editor) => editor.isActive('paragraph'),
    set: (chain) => chain.command(retype('paragraph')).command(lift),
  },
  heading(1),
  heading(2),
  heading(3),
  {
    label: 'Quote',
    icon: 'quote',
    words: 'blockquote',
    isActive: (editor) => editor.isActive('blockquote'),
    set: (chain) => chain.command(retype('paragraph')).toggleBlockquote(),
  },
  {
    label: 'Bulleted list',
    icon: 'bulletList',
    words: 'unordered points',
    isActive: (editor) => editor.isActive('bulletList'),
    set: (chain) => chain.command(retype('paragraph')).toggleBulletList(),
  },
  {
    label: 'Numbered list',
    icon: 'orderedList',
    words: 'ordered',
    isActive: (editor) => editor.isActive('orderedList'),
    set: (chain) => chain.command(retype('paragraph')).toggleOrderedList(),
  },
  {
    label: 'Checklist',
    icon: 'checkList',
    words: 'todo task',
    isActive: (editor) => editor.isActive('taskList'),
    set: (chain) => chain.command(retype('paragraph')).toggleTaskList(),
  },
  {
    label: 'Outline topic',
    icon: 'stack',
    words: 'section',
    isActive: (editor) => editor.isActive('outlineTopic'),
    set: (chain) => chain.command(lift).command(retype('outlineTopic')),
  },
];

/** Not a kind of text, so it is only in the slash menu. */
const PICTURE: BlockType = {
  label: 'Picture',
  icon: 'image',
  words: 'image photo figure',
  isActive: () => false,
  set: (chain) =>
    chain.command(({ editor }) => {
      chooseImages(editor);
      return true;
    }),
};

export const activeBlockType = (editor: Editor): BlockType | undefined => BLOCK_TYPES.findLast((t) => t.isActive(editor));

export function matchBlockTypes(query: string): BlockType[] {
  const wanted = query.toLowerCase();
  return [...BLOCK_TYPES, PICTURE].filter((t) => `${t.label} ${t.words}`.toLowerCase().split(' ').some((w) => w.startsWith(wanted)) ||
    t.label.toLowerCase().replaceAll(' ', '').startsWith(wanted));
}
