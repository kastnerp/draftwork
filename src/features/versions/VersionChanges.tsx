import type { Node } from '@tiptap/pm/model';
import { useMemo, type ReactNode } from 'react';
import { compareDocs, type Part, type Row, type Token } from '../../core/compare';
import { plural } from '../../ui/format';
import { CitationLabel } from '../references/CitationLabel';

const LINES: Record<string, string> = { outlineTopic: 'Topic', heading: 'Heading' };
/** So many unchanged paragraphs in a row are folded away. */
const FOLD = 3;

/** Every word that was added or removed between a version and the text now. */
export function VersionChanges({ before, after }: { before: Node; after: Node }) {
  const { rows, added, removed, moved } = useMemo(() => compareDocs(before, after), [before, after]);
  const changed = (row: Row) => row.moved || row.change !== 'same' || row.parts.some((part) => part.change !== 'same');
  const groups: { same: boolean; rows: Row[] }[] = [];
  for (const row of rows) {
    const same = !changed(row);
    if (groups[groups.length - 1]?.same !== same) groups.push({ same, rows: [] });
    groups[groups.length - 1].rows.push(row);
  }

  if (!rows.some(changed)) return <p>The words are the same as in your text now. Changes to summaries, keywords, styles, statuses and colours are not compared.</p>;
  return (
    <>
      <p>
        <strong>{plural(added, 'word')} added</strong>, <strong>{removed} removed</strong>
        {moved > 0 && `, ${plural(moved, 'paragraph')} moved`}. <span className="hint">Changes to summaries, keywords, styles, statuses and colours are not shown.</span>
      </p>
      <div className="versions-preview changes" role="document" aria-label="Changes since this version" tabIndex={0}>
        {groups.map(({ same, rows }, i) =>
          same && rows.length >= FOLD ? (
            <details key={i}>
              <summary>{rows.length} paragraphs without changes</summary>
              {rows.map((row, j) => (
                <Line key={j} row={row} />
              ))}
            </details>
          ) : (
            rows.map((row, j) => <Line key={`${i}-${j}`} row={row} />)
          ),
        )}
      </div>
    </>
  );
}

function Line({ row: { type, change, moved, parts } }: { row: Row }) {
  const stayed = parts.some((part) => part.change === 'same');
  // The sign for a paragraph of its own is only news when its words are not.
  const sign = stayed && change !== 'same' && (change === 'added' ? <ins title="New paragraph">¶ </ins> : <del title="Joined to the paragraph before">¶ </del>);
  return (
    <p data-type={type} data-moved={moved || undefined}>
      {(LINES[type] || moved) && <span className="changes-label">{[LINES[type], moved && 'Moved here'].filter(Boolean).join(', ')}</span>}
      {sign}
      {parts.map((part, i) => (
        <Words key={i} part={part} />
      ))}
    </p>
  );
}

function Words({ part: { change, tokens } }: { part: Part }) {
  // The space before the first word is not underlined or struck through.
  const space = tokens[0].text.match(/^\s*/)![0];
  const content = tokens.map((token, i): ReactNode => (token.node ? <Atom key={i} token={token} /> : i ? token.text : token.text.trimStart()));
  return (
    <>
      {space}
      {change === 'added' ? <ins>{content}</ins> : change === 'removed' ? <del>{content}</del> : content}
    </>
  );
}

function Atom({ token }: { token: Token }) {
  const { type, attrs } = token.node!;
  if (type.name === 'citation') return <> <CitationLabel refIds={attrs.refIds} locator={attrs.locator} /></>;
  if (type.name === 'footnote') return ` [Footnote: ${attrs.text}]`;
  return `[Picture${attrs.caption && `: ${attrs.caption}`}]`;
}
