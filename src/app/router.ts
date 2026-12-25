import { useSyncExternalStore } from 'react';

export type Route =
  | { page: 'home'; view: 'recent' | 'starred' | 'all' }
  | { page: 'folder'; id: string }
  | { page: 'list'; id: string }
  | { page: 'notes' }
  | { page: 'references' }
  | { page: 'trash' }
  /** `blockId` scrolls to a block on arrival, for links from notes. */
  | { page: 'essay'; id: string; blockId?: string };

export function href(route: Route): string {
  switch (route.page) {
    case 'home':
      return route.view === 'recent' ? '#/' : `#/${route.view}`;
    case 'folder':
    case 'list':
      return `#/${route.page}/${encodeURIComponent(route.id)}`;
    case 'essay':
      return `#/essay/${encodeURIComponent(route.id)}${route.blockId ? `/${encodeURIComponent(route.blockId)}` : ''}`;
    default:
      return `#/${route.page}`;
  }
}

export function parseRoute(hash: string): Route {
  let parts: string[];
  try {
    parts = hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  } catch {
    parts = [];
  }
  const [page, id, blockId] = parts;
  if (page === 'starred' || page === 'all') return { page: 'home', view: page };
  if (page === 'notes' || page === 'references' || page === 'trash') return { page };
  if ((page === 'folder' || page === 'list') && id) return { page, id };
  if (page === 'essay' && id) return blockId ? { page, id, blockId } : { page, id };
  return { page: 'home', view: 'recent' };
}

let current = parseRoute(location.hash);
let currentHash = location.hash;
let guard: (() => Promise<boolean>) | null = null;
const listeners = new Set<() => void>();

/** Asked before the page changes. Resolve to false to stay. */
export function setLeaveGuard(next: (() => Promise<boolean>) | null): void {
  guard = next;
}

window.addEventListener('hashchange', async () => {
  const wanted = location.hash;
  if (wanted === currentHash) return;
  const next = parseRoute(wanted);
  const leaving = !(current.page === 'essay' && next.page === 'essay' && next.id === current.id);
  if (leaving && guard && !(await guard())) {
    history.replaceState(null, '', currentHash || '#/');
    return;
  }
  // Another change arrived while the guard was working; that one has its own event.
  if (location.hash !== wanted) return;
  current = next;
  currentHash = wanted;
  listeners.forEach((notify) => notify());
});

export function navigate(route: Route): void {
  location.hash = href(route);
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => current,
  );
}
