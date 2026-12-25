import { useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { deleteTopic, sectionWords, setTopic, STAGE_NAMES, STAGES, TOPIC_COLORS, type Section, type Stage } from '../../core/outline';
import { Button, choose, Dialog, Menu, type MenuItem } from '../../ui';
import { plural } from '../../ui/format';
import { addNote, saveForLater } from '../../workspace/actions';
import { useWorkspace } from '../../workspace/context';
import { parseTags } from '../references/tags';
import { focusActiveRow } from '../reorder/drag';
import { topicName, type Moving } from '../reorder/places';

export const movingSection = (section: Section): Moving => ({
  kind: 'section',
  topicId: section.topicId!,
  label: `topic ${topicName(section.title)}`,
});

/** Everything that can be done with a section, in the outline and on the corkboard. */
export function TopicMenu({ section, first, onMove }: { section: Section; first: MenuItem[]; onMove: () => void }) {
  const ws = useWorkspace();
  const { title, color, items } = section;
  const topicId = section.topicId!;
  const name = topicName(title);
  const passage = { blockIds: [topicId, ...items.map((i) => i.id)] };

  function removeNow(withText: boolean) {
    flushSync(() => ws.apply((s) => deleteTopic(s, topicId, withText)));
    focusActiveRow();
  }

  async function remove() {
    if (!items.length) return removeNow(false);
    const answer = await choose({
      title: `Delete topic ${name}?`,
      body: 'Its text can stay in the essay, as part of the section above.',
      confirmLabel: 'Delete topic and text',
      otherLabel: 'Delete topic, keep text',
      danger: true,
    });
    if (!answer) return;
    if (answer === 'confirm') await ws.snapshot(`Before deleting topic ${name}`);
    removeNow(answer === 'confirm');
  }

  return (
    <Menu
      label={`Topic ${name}`}
      items={[
        ...first,
        { label: 'Move to…', icon: 'arrowDown', onSelect: onMove },
        { label: 'Add note', icon: 'note', onSelect: () => void addNote(ws, passage) },
        { label: 'Save section for later', icon: 'save', onSelect: () => void saveForLater(ws, passage).then(focusActiveRow) },
        'separator',
        ...(ws.essay.settings.outlineColors
          ? [
              ...TOPIC_COLORS.map((c) => ({
                label: `Colour: ${c}`,
                checked: c === color,
                onSelect: () => void ws.apply((s) => setTopic(s, topicId, { color: c })),
              })),
              'separator' as const,
            ]
          : []),
        { label: 'Delete topic', icon: 'trash', danger: true, onSelect: remove },
      ]}
    />
  );
}

/** Filled further the further a section is, so it does not depend on colour. */
const SIGNS: Record<Stage, string> = { todo: '○', draft: '◐', done: '●' };

export function StageLabel({ stage }: { stage: Stage }) {
  return (
    <span className="stage" data-stage={stage}>
      <span aria-hidden="true">{SIGNS[stage]}</span> {STAGE_NAMES[stage]}
    </span>
  );
}

export function Keywords({ keywords }: { keywords: string[] }) {
  return keywords.map((keyword) => (
    <span key={keyword} className="keyword">
      {keyword}
    </span>
  ));
}

export function StageOptions() {
  return (
    <>
      <option value="">No status</option>
      {STAGES.map((stage) => (
        <option key={stage} value={stage}>
          {STAGE_NAMES[stage]}
        </option>
      ))}
    </>
  );
}

/** Status, length, keywords and summary under a topic. Opens the form to change them. */
export function SectionDetails({ section }: { section: Section }) {
  const [editing, setEditing] = useState(false);
  const { stage, keywords, summary, title } = section;
  return (
    <>
      <button type="button" className="outline-details" data-tip="Edit section details" onClick={() => setEditing(true)}>
        <span className="outline-facts">
          {stage && <StageLabel stage={stage} />}
          <span>{plural(sectionWords(section), 'word')}</span>
          <Keywords keywords={keywords} />
        </span>
        {summary && <span className="outline-summary">{summary}</span>}
        <span className="visually-hidden">Edit details of {topicName(title)}</span>
      </button>
      {editing && <SectionDialog section={section} onClose={() => setEditing(false)} />}
    </>
  );
}

function SectionDialog({ section, onClose }: { section: Section; onClose: () => void }) {
  const ws = useWorkspace();
  const { title, summary, stage, keywords } = section;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const get = (name: string) => (data.get(name) as string).trim();
    ws.apply((s) => setTopic(s, section.topicId!, { summary: get('summary'), stage: (get('stage') || null) as Stage | null, keywords: parseTags(get('keywords')) }));
    onClose();
  }

  return (
    <Dialog
      title={title || 'Untitled topic'}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="section-details">
            Save
          </Button>
        </>
      }
    >
      <form id="section-details" className="section-form" onSubmit={save}>
        <label className="field">
          Summary
          <textarea className="input" name="summary" rows={4} defaultValue={summary} placeholder="What this section has to say" />
        </label>
        <label className="field">
          Status
          <select className="input" name="stage" defaultValue={stage ?? ''}>
            <StageOptions />
          </select>
        </label>
        <label className="field">
          Keywords, separated by commas
          <input className="input" name="keywords" defaultValue={keywords.join(', ')} autoComplete="off" />
        </label>
      </form>
    </Dialog>
  );
}
