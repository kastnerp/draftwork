import type { Fragment } from '@tiptap/pm/model';
import type { ReactNode } from 'react';
import { CitationLabel } from '../features/references/CitationLabel';

const TAGS = { bold: 'strong', italic: 'em', underline: 'u' } as const;

/** Read-only sentence content with formatting, citations and footnote marks, for lists and previews. */
export function InlineContent({ content }: { content: Fragment }) {
  const parts: ReactNode[] = [];
  content.forEach((node, _offset, i) => {
    if (node.type.name === 'citation') {
      parts.push(<CitationLabel key={i} refIds={node.attrs.refIds} locator={node.attrs.locator} />);
    } else if (node.type.name === 'footnote') {
      parts.push(
        <sup key={i} data-tip={node.attrs.text}>
          *<span className="visually-hidden"> Footnote: {node.attrs.text}</span>
        </sup>,
      );
    } else if (node.isText) {
      const styled = node.marks.reduce<ReactNode>((inner, { type }) => {
        const Tag = TAGS[type.name as keyof typeof TAGS];
        return Tag ? <Tag>{inner}</Tag> : inner;
      }, node.text);
      parts.push(<span key={i}>{styled}</span>);
    } else parts.push(' ');
  });
  return parts;
}
