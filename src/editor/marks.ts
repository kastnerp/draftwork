import { Mark } from '@tiptap/core';
import { isRewrite, type RewriteAttrs } from '../core/sentences';

/** Several comments may cover the same text, so the mark does not exclude itself. */
export const CommentMark = Mark.create({
  name: 'comment',
  inclusive: false,
  excludes: '',
  addAttributes: () => ({
    id: {
      default: null,
      parseHTML: (el) => el.getAttribute('data-comment'),
      renderHTML: ({ id }) => ({ 'data-comment': id }),
    },
  }),
  parseHTML: () => [{ tag: 'span[data-comment]:not([data-comment=""])' }],
  renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes, 0],
});

export const ReviewMark = Mark.create({
  name: 'review',
  inclusive: false,
  parseHTML: () => [{ tag: 'span[data-review]' }],
  renderHTML: () => ['span', { 'data-review': '' }, 0],
});

/** Reads the clipboard form. */
function parseRewrite(el: HTMLElement): RewriteAttrs | false {
  try {
    const attrs = JSON.parse(el.getAttribute('data-rewrite') ?? '');
    return isRewrite(attrs) && { id: attrs.id, variants: attrs.variants, selected: attrs.selected };
  } catch {
    return false;
  }
}

/** Written to the DOM in full, so cut and paste keeps every variant. */
export const RewriteMark = Mark.create({
  name: 'rewrite',
  inclusive: false,
  addAttributes: () => ({
    id: { default: null, rendered: false },
    variants: { default: [], rendered: false },
    selected: { default: 0, rendered: false },
  }),
  parseHTML: () => [{ tag: 'span[data-rewrite]', getAttrs: parseRewrite }],
  renderHTML: ({ mark }) => ['span', { 'data-rewrite': JSON.stringify(mark.attrs) }, 0],
});
