import { useState } from 'react';

export interface Picked {
  keys: readonly string[];
  /** Where a Shift-click starts from. */
  anchor: string | null;
}

const NOTHING: Picked = { keys: [], anchor: null };

/** The selection after a click on `key`. `order` is everything on show, top to bottom. */
export function pick(order: string[], now: Picked, key: string, how: { toggle: boolean; range: boolean }): Picked {
  const start = now.anchor === null ? -1 : order.indexOf(now.anchor);
  if (how.range && start >= 0) {
    const end = order.indexOf(key);
    return { keys: order.slice(Math.min(start, end), Math.max(start, end) + 1), anchor: now.anchor };
  }
  if (how.toggle && now.keys.includes(key)) return { keys: now.keys.filter((k) => k !== key), anchor: key };
  return { keys: how.toggle ? [...now.keys, key] : [key], anchor: key };
}

export interface Selection {
  has(key: string): boolean;
  /** Applies a click. True for a plain one, without Shift, Cmd or Ctrl. */
  click(key: string, event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }): boolean;
  /** Dragging something outside the selection selects only that. */
  grab(key: string): void;
  clear(): void;
}

/**
 * Which rows are selected for moving. Give the document as `version` when keys only hold for one
 * version of it; the selection then ends with the next change.
 */
export function useSelection(order: string[], version: unknown = null): Selection {
  const [state, setState] = useState({ picked: NOTHING, version });
  const visible = new Set(order);
  const now = state.version === version ? { ...state.picked, keys: state.picked.keys.filter((k) => visible.has(k)) } : NOTHING;
  const selected = new Set(now.keys);
  const set = (picked: Picked) => setState({ picked, version });
  return {
    has: (key) => selected.has(key),
    click(key, { shiftKey, metaKey, ctrlKey }) {
      const toggle = metaKey || ctrlKey;
      set(pick(order, now, key, { toggle, range: shiftKey }));
      return !toggle && !shiftKey;
    },
    grab: (key) => selected.has(key) || set(pick(order, NOTHING, key, { toggle: false, range: false })),
    clear: () => now.keys.length > 0 && set(NOTHING),
  };
}
