import { liveQuery, type Subscription } from 'dexie';
import { useSyncExternalStore } from 'react';
import { db } from '../../db/db';
import type { Reference } from '../../db/types';

/* One live query for the whole page: an essay can show hundreds of citations. */

let references: Reference[] | undefined;
let subscription: Subscription | null = null;
const listeners = new Set<() => void>();

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  subscription ??= liveQuery(() => db.references.toArray()).subscribe({
    next: (all) => {
      references = all;
      listeners.forEach((listener) => listener());
    },
    error: (error) => console.error('References could not be read', error),
  });
  return () => {
    listeners.delete(notify);
    if (listeners.size) return;
    subscription?.unsubscribe();
    subscription = null;
  };
}

/** The whole library; undefined while it loads. */
export const useReferences = (): Reference[] | undefined => useSyncExternalStore(subscribe, () => references);
