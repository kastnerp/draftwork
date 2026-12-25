import { useState } from 'react';
import { variantsOf } from '../../core/rewrites';
import type { Sentence } from '../../core/sentences';
import { InlineContent } from '../../editor/InlineContent';
import { useActiveSentence, useDoc, useWorkspace } from '../../workspace/context';
import { Panel } from '../../ui';
import { BlockList, SelectionActions, useActiveItemId } from './BlockList';
import { DragArea, DragRow, MoveDialog, Slot, useFollowActive } from './drag';
import { blockPlaces, cardSections, movingBlocks, movingSentences, type Card } from './places';
import { useSelection, type Selection } from './selection';

export function ReorderPanel() {
  const doc = useDoc();
  const activeKey = useActiveSentence()?.key;
  const activeId = useActiveItemId();
  const [view, setView] = useState<'sentences' | 'paragraphs'>('sentences');
  const [dialog, setDialog] = useState(false);
  const bySentence = view === 'sentences';

  const sections = cardSections(doc);
  const places = blockPlaces(sections);
  const sentences = sections.flatMap((s) => s.cards.flatMap(({ block }) => (block.type === 'heading' ? [] : block.sentences)));
  const items = sections.flatMap((s) => s.items);
  // A sentence key only holds for one version of the text; a paragraph keeps its id.
  const selection = useSelection(bySentence ? sentences.map((s) => s.key) : items.map((i) => i.id), bySentence ? doc : view);
  const selected = { sentences: sentences.filter((s) => selection.has(s.key)), items: items.filter((i) => selection.has(i.id)) };
  const passage = bySentence ? { sentences: selected.sentences } : { blockIds: selected.items.map((i) => i.id) };
  useFollowActive(bySentence ? activeKey : activeId);

  return (
    <DragArea selection={selection}>
      <Panel
        title="Reorder"
        actions={
          <SelectionActions
            passage={selected.sentences.length + selected.items.length ? passage : null}
            onMove={() => setDialog(true)}
          />
        }
      >
        <div className="switch" role="group" aria-label="What to move">
          <button type="button" aria-pressed={bySentence} onClick={() => setView('sentences')}>
            Sentences
          </button>
          <button type="button" aria-pressed={!bySentence} onClick={() => setView('paragraphs')}>
            Paragraphs
          </button>
        </div>
        {doc.childCount === 1 && !doc.firstChild!.content.size ? (
          <p className="empty">Nothing to reorder yet. Write something first, then change its order here.</p>
        ) : (
          <>
            {!bySentence && <Slot place={places.get('top')!} />}
            {sections.map(({ topicId, title, color, lead, cards, items }) => (
              <section key={topicId ?? 'opening'} data-color={color}>
                {topicId && <h3 className="reorder-topic">{title || 'Untitled topic'}</h3>}
                {bySentence ? (
                  <>
                    <Slot place={lead} />
                    {cards.map((card) => (
                      <SentenceCard
                        key={card.block.id}
                        card={card}
                        selection={selection}
                        selected={selected.sentences}
                        activeKey={activeKey}
                      />
                    ))}
                  </>
                ) : (
                  <div className="reorder-paragraphs">
                    {topicId && <Slot place={places.get(`after:${topicId}`)!} />}
                    <BlockList items={items} places={places} selection={selection} selected={selected.items} activeId={activeId} />
                  </div>
                )}
              </section>
            ))}
          </>
        )}
      </Panel>
      {dialog && (
        <MoveDialog
          moving={bySentence ? movingSentences(selected.sentences) : movingBlocks(selected.items)}
          places={bySentence ? sections.flatMap((s) => [s.lead, ...s.cards.flatMap((c) => [...c.inside, c.after])]) : [...places.values()]}
          onClose={() => setDialog(false)}
        />
      )}
    </DragArea>
  );
}

interface SentenceCardProps {
  card: Card;
  selection: Selection;
  selected: Sentence[];
  activeKey: string | undefined;
}

function SentenceCard({ card: { block, inside, after }, selection, selected, activeKey }: SentenceCardProps) {
  const ws = useWorkspace();
  if (block.type === 'heading') {
    return (
      <>
        <h4 className="reorder-heading">{block.sentences[0]?.text}</h4>
        <Slot place={after} />
      </>
    );
  }
  return (
    <>
      <div className="reorder-card">
        <Slot place={inside[0]} />
        {block.sentences.length === 0 && <p className="empty">Empty paragraph</p>}
        <ul aria-label="Paragraph">
          {block.sentences.map((sentence, i) => (
            <li key={sentence.key}>
              <DragRow
                id={sentence.key}
                moving={movingSentences(selection.has(sentence.key) ? selected : [sentence])}
                active={sentence.key === activeKey}
                selected={selection.has(sentence.key)}
              >
                <button
                  type="button"
                  className="reorder-pick"
                  aria-pressed={selection.has(sentence.key)}
                  aria-current={sentence.key === activeKey || undefined}
                  onClick={(event) => selection.click(sentence.key, event) && ws.activate(sentence)}
                >
                  <InlineContent content={sentence.content} />
                  <Marks sentence={sentence} />
                </button>
              </DragRow>
              <Slot place={inside[i + 1]} />
            </li>
          ))}
        </ul>
      </div>
      <Slot place={after} />
    </>
  );
}

function Marks({ sentence }: { sentence: Sentence }) {
  return (
    <>
      {sentence.rewrite && <span className="reorder-mark"> {variantsOf(sentence).length} variants</span>}
      {sentence.review && <span className="reorder-mark is-review"> for review</span>}
    </>
  );
}
