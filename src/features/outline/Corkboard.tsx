import { useState } from 'react';
import { flushSync } from 'react-dom';
import { caretInBlock, getSections, renameTopic, sectionWords, setTopic, type Section, type Stage, type TopicInfo } from '../../core/outline';
import { Panel, useDraft } from '../../ui';
import { plural } from '../../ui/format';
import { useDoc, useWorkspace } from '../../workspace/context';
import { parseTags } from '../references/tags';
import { useActiveItemId } from '../reorder/BlockList';
import { DragArea, DragRow, EDGE, MoveDialog, Slot, useFollowActive } from '../reorder/drag';
import { sectionPlaces, topicName, type Moving, type Place } from '../reorder/places';
import { useSelection } from '../reorder/selection';
import { StageOptions } from './labels';
import { movingSection, TopicMenu } from './TopicMenu';
import { NewTopic, ViewSwitch } from './views';
import './outline.css';

const startOf = ({ items }: Section) => items.map((i) => i.text).filter(Boolean).join(' ').slice(0, 220);

/** One index card for each section, in the place of the text. Moving a card moves its part of the essay. */
export function Corkboard() {
  const ws = useWorkspace();
  const sections = getSections(useDoc());
  const activeId = useActiveItemId();
  const [moving, setMoving] = useState<Moving | null>(null);
  const places = sectionPlaces(sections);
  const topics = sections.filter((s) => s.topicId !== null);
  const [opening] = sections.filter((s) => s.topicId === null && startOf(s));
  const active = topics.find((s) => s.topicId === activeId || s.items.some((i) => i.id === activeId))?.topicId;
  useFollowActive(active);

  function open(blockId: string) {
    // The text has to be on the page before anything can scroll to it.
    flushSync(() => ws.setLeft('outline'));
    ws.apply((s) => caretInBlock(s, blockId));
    ws.scrollToBlock(blockId);
    ws.editor.view.focus();
  }

  return (
    <main className="board">
      <DragArea selection={useSelection([])}>
        <Panel title="Corkboard">
          <ViewSwitch view="board" />
          {!topics.length && <p className="empty">Each topic gets a card. Add the first one here, then move the cards to plan the essay.</p>}
          <ul className="board-cards">
            {opening && (
              <li className="board-card is-fixed">
                <h3>Before the first topic</h3>
                <p className="board-start">{startOf(opening)}</p>
                <p className="hint">{plural(sectionWords(opening), 'word')}</p>
              </li>
            )}
            {topics.map((section, i) => (
              <li key={section.topicId} className="board-card" data-color={section.color}>
                <Slot place={places[i]} />
                <DragRow id={section.topicId!} moving={movingSection(section)} active={section.topicId === active}>
                  <Card section={section} onOpen={() => open(section.topicId!)} onMove={() => setMoving(movingSection(section))} />
                </DragRow>
                <Slot place={i + 1 < topics.length ? atEdge(places[i + 1]) : places[i + 1]} />
              </li>
            ))}
            <li className="board-new">
              <NewTopic />
            </li>
          </ul>
        </Panel>
        {moving && <MoveDialog moving={moving} places={places} onClose={() => setMoving(null)} />}
      </DragArea>
    </main>
  );
}

const atEdge = (place: Place): Place => ({ ...place, id: place.id + EDGE });

function Card({ section, onOpen, onMove }: { section: Section; onOpen: () => void; onMove: () => void }) {
  const ws = useWorkspace();
  const { title, summary, stage, keywords } = section;
  const topicId = section.topicId!;
  const name = topicName(title);
  const set = (info: Partial<TopicInfo>) => ws.apply((s) => setTopic(s, topicId, info), `${Object.keys(info)[0]}:${topicId}`);
  const titleField = useDraft(title, (value) => ws.apply((s) => renameTopic(s, topicId, value), `title:${topicId}`));
  const summaryField = useDraft(summary, (value) => set({ summary: value }));
  const keywordsField = useDraft(keywords.join(', '), (value) => set({ keywords: parseTags(value) }));

  return (
    <div className="board-body">
      <header>
        <input className="board-title" aria-label={`Title of ${name}`} placeholder="Untitled topic" {...titleField} />
        <TopicMenu section={section} first={[{ label: 'Open in the text', icon: 'pencil', onSelect: onOpen }]} onMove={onMove} />
      </header>
      <textarea className="board-summary" aria-label={`Summary of ${name}`} placeholder={startOf(section) || 'What this section has to say'} {...summaryField} />
      <footer>
        <select aria-label={`Status of ${name}`} value={stage ?? ''} onChange={(e) => set({ stage: (e.target.value || null) as Stage | null })}>
          <StageOptions />
        </select>
        <input aria-label={`Keywords of ${name}`} placeholder="Keywords" {...keywordsField} />
        <span className="hint">{plural(sectionWords(section), 'word')}</span>
      </footer>
    </div>
  );
}
