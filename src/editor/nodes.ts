import { mergeAttributes, Node } from '@tiptap/core';
import { joinBackward, joinForward } from '@tiptap/pm/commands';
import type { EditorState } from '@tiptap/pm/state';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { TOPIC_COLORS } from '../core/outline';
import { CitationView } from '../features/references/CitationView';
import { FootnoteView } from '../features/references/FootnoteView';

export interface CitationAttrs {
  refIds: string[];
  locator: string;
}

export const DraftDocument = Node.create({
  name: 'doc',
  topNode: true,
  content: '(block | outlineTopic)+',
  // Tables have no place here. As blocks, the words of neighbouring cells do not run together.
  transformPastedHTML: (html) => html.replace(/<t[dh]\b[^>]*>/gi, '$&<div>').replace(/<\/t[dh]>/gi, '</div>$&'),
});

/** Whether the cursor stands where one more Backspace (-1) or Delete (1) would join a topic with text below it. */
function meetsTopic({ selection, doc }: EditorState, dir: 1 | -1): boolean {
  const { $from, empty } = selection;
  if (!empty || $from.depth !== 1 || $from.parentOffset !== (dir < 0 ? 0 : $from.parent.content.size)) return false;
  const [above, below] = dir < 0 ? [doc.resolve($from.before()).nodeBefore, $from.parent] : [$from.parent, doc.resolve($from.after()).nodeAfter];
  return above?.type.name === 'outlineTopic' && below?.type.name !== 'outlineTopic' && above.content.size > 0 && !!below?.content.size;
}

/** Planning scaffolding: starts a section, never counted or exported. Only allowed at the top level. */
export const OutlineTopic = Node.create({
  name: 'outlineTopic',
  content: 'text*',
  marks: '',
  defining: true,
  addAttributes() {
    return {
      color: {
        default: 'slate',
        parseHTML: (el) => TOPIC_COLORS.find((c) => c === el.getAttribute('data-color')) ?? 'slate',
        renderHTML: ({ color }) => ({ 'data-color': color }),
      },
    };
  },
  parseHTML: () => [{ tag: 'div[data-topic]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-topic': '' }), 0],
  // Every deleting key ends in these. A topic holds plain text only, so text that joined it would lose its
  // variants, comments and footnotes, and would no longer be exported.
  addCommands: () => ({
    joinBackward: () => ({ state, dispatch }) => meetsTopic(state, -1) || joinBackward(state, dispatch),
    joinForward: () => ({ state, dispatch }) => meetsTopic(state, 1) || joinForward(state, dispatch),
  }),
});

export const Citation = Node.create({
  name: 'citation',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return {
      refIds: {
        default: [],
        parseHTML: (el) => (el.getAttribute('data-citation') ?? '').split(' ').filter(Boolean),
        renderHTML: ({ refIds }) => ({ 'data-citation': (refIds as string[]).join(' ') }),
      },
      locator: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-locator') ?? '',
        renderHTML: ({ locator }) => ({ 'data-locator': locator }),
      },
    };
  },
  parseHTML: () => [{ tag: 'span[data-citation]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes],
  addNodeView: () => ReactNodeViewRenderer(CitationView, { as: 'span' }),
});

export const Footnote = Node.create({
  name: 'footnote',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return {
      text: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-footnote') ?? '',
        renderHTML: ({ text }) => ({ 'data-footnote': text }),
      },
    };
  },
  parseHTML: () => [{ tag: 'span[data-footnote]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes],
  addNodeView: () => ReactNodeViewRenderer(FootnoteView, { as: 'span' }),
});
