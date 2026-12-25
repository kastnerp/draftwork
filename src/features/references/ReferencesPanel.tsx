import { useEditorState } from '@tiptap/react';
import { useState } from 'react';
import type { Op } from '../../core/blocks';
import type { Reference } from '../../db/types';
import { Button, IconButton, Panel, toast } from '../../ui';
import { useDoc, useWorkspace } from '../../workspace/context';
import { citedIds, insertAtom, insertCitation, selectedCitation, updateCitation, type PlacedCitation } from './atoms';
import { CitationLabel } from './CitationLabel';
import { CitationStyleField } from './CitationStyleField';
import { ReferenceLibrary } from './ReferenceLibrary';
import { useReferences } from './useReferences';

export function ReferencesPanel() {
  const ws = useWorkspace();
  const { editor } = ws;
  const cited = citedIds(useDoc());
  const placed = useEditorState({ editor, selector: (s) => selectedCitation(s.editor.state) });
  const [locator, setLocator] = useState('');
  const [onlyCited, setOnlyCited] = useState(false);

  /** Inserts at the cursor and goes on from there. */
  function insert(op: Op): boolean {
    editor.view.focus();
    const done = ws.apply(op);
    if (!done) toast('Put the cursor into a paragraph first. Outline topics hold plain text only.');
    return done;
  }

  function cite(ref: Reference) {
    if (placed) ws.apply(updateCitation({ ...placed, refIds: [...placed.refIds, ref.id] }));
    else if (insert(insertCitation([ref.id], locator.trim()))) setLocator('');
  }

  return (
    <Panel
      title="References"
      actions={
        <IconButton
          icon="footnote"
          label="Insert footnote"
          onClick={() => insert((s) => insertAtom(s, s.schema.nodes.footnote.create()))}
        />
      }
    >
      <CitationStyleField />
      {placed ? (
        <PlacedCitationForm key={placed.pos} placed={placed} />
      ) : (
        <label className="field references-locator">
          Page or place in the source, for the next citation
          <input className="input" placeholder="For example 12–15 or ch. 3" value={locator} onChange={(e) => setLocator(e.target.value)} />
        </label>
      )}
      <label className="references-only">
        <input type="checkbox" checked={onlyCited} onChange={(e) => setOnlyCited(e.target.checked)} />
        Only what this essay cites ({cited.length})
      </label>
      <ReferenceLibrary
        only={onlyCited ? cited : undefined}
        itemId={ws.rightItemId}
        action={(ref) => (
          <Button aria-label={`${placed ? 'Add to the citation' : 'Cite'}: ${ref.title}`} disabled={placed?.refIds.includes(ref.id)} onClick={() => cite(ref)}>
            {placed ? 'Add' : 'Cite'}
          </Button>
        )}
      />
    </Panel>
  );
}

/** The citation that is selected in the text. */
function PlacedCitationForm({ placed }: { placed: PlacedCitation }) {
  const ws = useWorkspace();
  const references = useReferences();
  const [draft, setDraft] = useState(placed.locator);
  const { refIds } = placed;
  const nameOf = (id: string) => references?.find((r) => r.id === id)?.title ?? 'Missing source';
  const change = (patch: Partial<PlacedCitation>, field?: string) => ws.apply(updateCitation({ ...placed, ...patch }), field);

  return (
    <section className="card is-current references-placed" aria-label="Selected citation">
      <p>
        <CitationLabel {...placed} />
      </p>
      <label className="field">
        {refIds.length > 1 ? `Page or place in “${nameOf(refIds[0])}”` : 'Page or place in the source'}
        <input
          className="input"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            change({ locator: e.target.value }, `locator:${placed.pos}`);
          }}
        />
      </label>
      <ul>
        {refIds.map((id, i) => (
          <li key={id}>
            <span>{nameOf(id)}</span>
            <IconButton
              icon="close"
              label={`Remove from the citation: ${nameOf(id)}`}
              onClick={() => {
                // The page belongs to the first source and goes with it.
                if (i === 0) setDraft('');
                change({ refIds: refIds.filter((other) => other !== id), locator: i === 0 ? '' : placed.locator });
              }}
            />
          </li>
        ))}
      </ul>
      <Button onClick={() => ws.editor.chain().focus(placed.pos + 1).run()}>Done</Button>
    </section>
  );
}
