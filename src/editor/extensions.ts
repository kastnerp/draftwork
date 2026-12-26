import type { Extensions } from '@tiptap/core';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Placeholder } from '@tiptap/extensions';
import { StarterKit } from '@tiptap/starter-kit';
import { isSafeUrl } from '../core/links';
import { FocusRanges } from './focus';
import { Integrity } from './integrity';
import { CommentMark, ReviewMark, RewriteMark } from './marks';
import { Citation, DraftDocument, Footnote, Image, OutlineTopic } from './nodes';

/**
 * The one document schema, shared by essays, notes and saved passages, so text moves between them
 * whole. `inline` limits the document to one paragraph, for editing a single sentence.
 */
export function draftExtensions(placeholder = '', inline = false): Extensions {
  return [
    inline ? DraftDocument.extend({ content: 'paragraph' }) : DraftDocument,
    StarterKit.configure({
      document: false,
      code: false,
      codeBlock: false,
      strike: false,
      horizontalRule: false,
      trailingNode: false,
      heading: { levels: [1, 2, 3] },
      link: {
        openOnClick: false,
        defaultProtocol: 'https',
        isAllowedUri: (url) => isSafeUrl(url),
        HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
      },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    OutlineTopic,
    Image,
    Citation,
    Footnote,
    CommentMark,
    ReviewMark,
    RewriteMark,
    Integrity,
    FocusRanges,
    Placeholder.configure({
      placeholder: ({ node }) => (node.type.name === 'outlineTopic' ? 'Topic' : placeholder),
    }),
  ];
}
