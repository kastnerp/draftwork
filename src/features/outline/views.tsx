import { useState, type FormEvent } from 'react';
import { addTopic } from '../../core/outline';
import { IconButton } from '../../ui';
import { useWorkspace } from '../../workspace/context';

const KEY = 'draftwork:outline';
const VIEWS = { list: 'Topics', details: 'Details', board: 'Corkboard' } as const;
export type OutlineView = Exclude<keyof typeof VIEWS, 'board'>;

export const storedView = (): OutlineView => (localStorage.getItem(KEY) === 'list' ? 'list' : 'details');

/** Three ways to look at the same outline. */
export function ViewSwitch({ view, onChange }: { view: keyof typeof VIEWS; onChange?: (view: OutlineView) => void }) {
  const ws = useWorkspace();
  function open(next: keyof typeof VIEWS) {
    if (next !== 'board') {
      localStorage.setItem(KEY, next);
      onChange?.(next);
    }
    ws.setLeft(next === 'board' ? 'board' : 'outline');
  }
  return (
    <div className="switch" role="group" aria-label="How to show the outline">
      {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((v) => (
        // The corkboard replaces the panel its button was in, and the focus with it.
        <button key={v} type="button" aria-pressed={v === view} autoFocus={v === view && v === 'board'} onClick={() => open(v)}>
          {VIEWS[v]}
        </button>
      ))}
    </div>
  );
}

/** Stays focused after Enter, so a whole plan can be typed in one go. */
export function NewTopic() {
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
