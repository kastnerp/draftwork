import { useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import {
  addTopic,
  caretInBlock,
  deleteTopic,
  getSections,
  renameTopic,
  setTopicColor,
  TOPIC_COLORS,
  type Section,
} from '../../core/outline';
import { addNote, saveForLater } from '../../workspace/actions';
import { useDoc, useWorkspace } from '../../workspace/context';
import { choose, IconButton, Menu, Panel } from '../../ui';
import { BlockList, SelectionActions, useActiveItemId } from '../reorder/BlockList';
import { DragArea, DragRow, focusActiveRow, MoveDialog, Slot, useFollowActive } from '../reorder/drag';
import { blockPlaces, movingBlocks, sectionPlaces, topicName, type Moving, type Place } from '../reorder/places';
import { useSelection } from '../reorder/selection';
import './outline.css';

const movingSection = (section: Section): Moving => ({
  kind: 'section',
  topicId: section.topicId!,
  label: `topic ${topicName(section.title)}`,
});

export function OutlinePanel() {
  const doc = useDoc();
  const activeId = useActiveItemId();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<{ moving: Moving; places: Place[] } | null>(null);

  const sections = getSections(doc);
  const topicIds = sections.flatMap((s) => s.topicId ?? []);
  const isCollapsed = (section: Section) => section.topicId !== null && collapsed.has(section.topicId);
  const allCollapsed = topicIds.length > 0 && topicIds.every((id) => collapsed.has(id));
  const blank = doc.childCount === 1 && !doc.firstChild!.content.size && !topicIds.length;

  const places = blockPlaces(sections);
  const beforeSection = sectionPlaces(sections);
  const items = sections.flatMap((s) => (isCollapsed(s) ? [] : s.items));
  const selection = useSelection(items.map((i) => i.id));
  const selected = items.filter((i) => selection.has(i.id));
  useFollowActive(activeId);

  function toggle(topicId: string) {
    const next = new Set(collapsed);
    if (!next.delete(topicId)) next.add(topicId);
    setCollapsed(next);
  }

  return (
    <DragArea selection={selection}>
      <Panel
        title="Outline"
        actions={
          <>
            <SelectionActions
              passage={selected.length ? { blockIds: selected.map((i) => i.id) } : null}
              onMove={() => setDialog({ moving: movingBlocks(selected), places: [...places.values()] })}
            />
            <IconButton
              icon={allCollapsed ? 'chevronRight' : 'chevronDown'}
              label={allCollapsed ? 'Expand all' : 'Collapse all'}
              disabled={!topicIds.length}
              onClick={() => setCollapsed(new Set(allCollapsed ? [] : topicIds))}
            />
          </>
        }
      >
        {!topicIds.length && <p className="empty">Plan the essay in topics. Text you write under a topic is listed with it.</p>}
        <Slot place={places.get('top')!} />
        {!blank &&
          sections.map((section) => {
            const { topicId, color } = section;
            const closed = isCollapsed(section);
            return (
              <section key={topicId ?? 'opening'} className="outline-section" data-color={color}>
                {topicId && (
                  <>
                    <Slot place={beforeSection.find((p) => p.id === `section:${topicId}`)!} />
                    <TopicRow
                      section={section}
                      collapsed={closed}
                      // The cursor may be in a paragraph that is folded away.
                      active={activeId === topicId || (closed && section.items.some((i) => i.id === activeId))}
                      onToggle={() => toggle(topicId)}
                      onMove={() => setDialog({ moving: movingSection(section), places: beforeSection })}
                    />
                    <Slot place={places.get(`after:${topicId}`)!} />
                  </>
                )}
                {!closed && (
                  <BlockList items={section.items} places={places} selection={selection} selected={selected} activeId={activeId} />
                )}
              </section>
            );
          })}
        <Slot place={beforeSection.at(-1)!} />
        <NewTopic />
      </Panel>
      {dialog && <MoveDialog {...dialog} onClose={() => setDialog(null)} />}
    </DragArea>
  );
}

/** Stays focused after Enter, so a whole plan can be typed in one go. */
function NewTopic() {
  const ws = useWorkspace();
  const [title, setTitle] = useState('');
  function add(event: FormEvent) {
    event.preventDefault();
    const name = title.trim();
    if (!name) return;
    ws.apply((s) => addTopic(s, { title: name }));
    setTitle('');
  }
  return (
    <form className="outline-new" onSubmit={add}>
      <input className="input" aria-label="New topic" placeholder="Add a topic" value={title} onChange={(e) => setTitle(e.target.value)} />
      <IconButton type="submit" icon="plus" label="Add topic" disabled={!title.trim()} />
    </form>
  );
}

interface TopicRowProps {
  section: Section;
  collapsed: boolean;
  active: boolean;
  onToggle: () => void;
  onMove: () => void;
}

function TopicRow({ section, collapsed, active, onToggle, onMove }: TopicRowProps) {
  const ws = useWorkspace();
  const [renaming, setRenaming] = useState(false);
  const [refocus, setRefocus] = useState(false);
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
    <DragRow id={topicId} moving={movingSection(section)} active={active}>
      <IconButton
        className="outline-toggle"
        icon={collapsed ? 'chevronRight' : 'chevronDown'}
        label={`${collapsed ? 'Expand' : 'Collapse'} ${name}`}
        aria-expanded={!collapsed}
        onClick={onToggle}
      />
      <h3 className="outline-title">
        {renaming ? (
          <RenameTopic
            title={title}
            onDone={(next, byKey) => {
              setRenaming(false);
              setRefocus(byKey);
              if (next !== null) ws.apply((s) => renameTopic(s, topicId, next));
            }}
          />
        ) : (
          <button
            type="button"
            autoFocus={refocus}
            aria-current={active || undefined}
            onClick={() => {
              ws.apply((s) => caretInBlock(s, topicId));
              ws.scrollToBlock(topicId);
            }}
            onDoubleClick={() => setRenaming(true)}
          >
            {title || 'Untitled topic'}
          </button>
        )}
      </h3>
      {collapsed && items.length > 0 && <span className="outline-count">{items.length}</span>}
      <Menu
        label={`Topic ${name}`}
        items={[
          { label: 'Rename', icon: 'pencil', onSelect: () => setRenaming(true) },
          { label: 'Move to…', icon: 'arrowDown', onSelect: onMove },
          { label: 'Add note', icon: 'note', onSelect: () => void addNote(ws, passage) },
          { label: 'Save section for later', icon: 'save', onSelect: () => void saveForLater(ws, passage).then(focusActiveRow) },
          'separator',
          ...(ws.essay.settings.outlineColors
            ? [
                ...TOPIC_COLORS.map((c) => ({
                  label: `Colour: ${c}`,
                  checked: c === color,
                  onSelect: () => void ws.apply((s) => setTopicColor(s, topicId, c)),
                })),
                'separator' as const,
              ]
            : []),
          { label: 'Delete topic', icon: 'trash', danger: true, onSelect: remove },
        ]}
      />
    </DragRow>
  );
}

function RenameTopic({ title, onDone }: { title: string; onDone: (title: string | null, byKey: boolean) => void }) {
  const [draft, setDraft] = useState(title);
  return (
    <input
      className="input"
      aria-label="Topic title"
      autoFocus
      value={draft}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => onDone(draft, false)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onDone(draft, true);
        if (e.key === 'Escape') onDone(null, true);
      }}
    />
  );
}
