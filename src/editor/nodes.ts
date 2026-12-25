import { commands, createChainableState, isMacOS, mergeAttributes, Node, type Command } from '@tiptap/core';
import { joinBackward, joinForward } from '@tiptap/pm/commands';
import type { Node as DocNode } from '@tiptap/pm/model';
import type { EditorState } from '@tiptap/pm/state';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { STAGES, TOPIC_COLORS } from '../core/outline';
import { ImageView } from '../features/images/ImageView';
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

/** How many topics have a summary, a status or keywords. */
const described = (doc: DocNode) =>
  doc.children.filter(({ type, attrs }) => type.name === 'outlineTopic' && (attrs.summary || attrs.stage || attrs.keywords.length)).length;

/** Does nothing where the command would take such a topic away: the text shows only its title, so the loss would go unseen. */
const keepDescribed = (command: Command): Command => (props) => {
  const { state } = props.editor;
  const { tr } = state;
  if (state.selection.empty) command({ ...props, tr, state: createChainableState({ state, transaction: tr }), dispatch: () => undefined });
  return described(tr.doc) < described(state.doc) || command(props);
};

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
      summary: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-summary') ?? '',
        renderHTML: ({ summary }) => (summary ? { 'data-summary': summary } : {}),
      },
      stage: {
        default: null,
        parseHTML: (el) => STAGES.find((s) => s === el.getAttribute('data-stage')) ?? null,
        renderHTML: ({ stage }) => (stage ? { 'data-stage': stage } : {}),
      },
      keywords: {
        default: [],
        // A keyword cannot hold a comma: commas separate them wherever they are typed.
        parseHTML: (el) => (el.getAttribute('data-keywords') ?? '').split(',').filter(Boolean),
        renderHTML: ({ keywords }) => (keywords.length ? { 'data-keywords': keywords.join(',') } : {}),
      },
    };
  },
  parseHTML: () => [{ tag: 'div[data-topic]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-topic': '' }), 0],
  // The browser would delete by itself for these two. With a selection, Shift+Delete cuts on Windows.
  addKeyboardShortcuts() {
    const joinNext = () =>
      this.editor.state.selection.empty &&
      this.editor.commands.first(({ commands }) => [() => commands.deleteCurrentNode(), () => commands.joinForward(), () => commands.selectNodeForward()]);
    return { 'Shift-Delete': joinNext, ...(isMacOS() && { 'Ctrl-k': joinNext }) };
  },
  // Every deleting key ends in these. A topic holds plain text only, so text that joined it would lose its
  // variants, comments and footnotes, and would no longer be exported.
  addCommands: () => ({
    joinBackward: () => keepDescribed(({ state, dispatch }) => meetsTopic(state, -1) || joinBackward(state, dispatch)),
    joinForward: () => keepDescribed(({ state, dispatch }) => meetsTopic(state, 1) || joinForward(state, dispatch)),
    // In an empty block: Backspace at the start of the essay, and Delete.
    clearNodes: () => keepDescribed(commands.clearNodes()),
    deleteCurrentNode: () => keepDescribed(commands.deleteCurrentNode()),
    splitBlock: (options) => (props) => {
      const { parent, parentOffset } = props.state.selection.$from;
      const done = commands.splitBlock(options)(props);
      const { $from } = props.tr.selection;
      // The lower half is a new topic, and what is said about the old one does not hold for it.
      if (done && props.dispatch && parentOffset && parent.type.name === 'outlineTopic' && $from.parent.type === parent.type) {
        props.tr.setNodeMarkup($from.before(), null, { id: parent.attrs.id, color: parent.attrs.color });
      }
      return done;
    },
  }),
});

/** A picture with its caption. The picture itself is in the `images` table, so saving the text does not write it again. */
export const Image = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  addAttributes() {
    const text = (name: string, html: string) => ({
      default: '',
      parseHTML: (el: HTMLElement) => el.getAttribute(html) ?? '',
      renderHTML: (attrs: Record<string, string>) => ({ [html]: attrs[name] }),
    });
    return { imageId: text('imageId', 'data-image-id'), caption: text('caption', 'data-caption'), alt: text('alt', 'data-alt') };
  },
  parseHTML: () => [{ tag: 'figure[data-image-id]' }],
  renderHTML: ({ HTMLAttributes }) => ['figure', HTMLAttributes],
  addNodeView: () => ReactNodeViewRenderer(ImageView),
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
