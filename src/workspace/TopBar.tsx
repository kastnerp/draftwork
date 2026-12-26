import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { href, navigate } from '../app/router';
import { openShortcuts } from '../app/ShortcutsDialog';
import { useThemeItems } from '../app/theme';
import { db } from '../db/db';
import { deleteUnusedImages } from '../db/images';
import { trashEssay, updateEssay } from '../db/repo';
import { isNoteStorageFull, retryNotes, useUnsavedNotes } from '../db/saveNote';
import { STATUS_NAMES, type EssayStatus } from '../db/types';
import { Button, Menu, toast, type MenuItem } from '../ui';
import { useWorkspace } from './context';

export function TopBar() {
  const ws = useWorkspace();
  const { essay } = ws;
  const themes = useThemeItems();
  const folder = useLiveQuery(async () => (essay.folderId ? await db.folders.get(essay.folderId) : undefined), [essay.folderId]);

  async function trash() {
    if (!(await ws.flush())) return;
    // Left first, so this tab does not say that the essay is in the trash.
    navigate({ page: 'home', view: 'recent' });
    await trashEssay(essay.id);
    toast('Moved to trash.');
  }

  const items: MenuItem[] = [
    { label: essay.starred ? 'Remove star' : 'Star', icon: 'star', onSelect: () => updateEssay(essay.id, { starred: !essay.starred }) },
    'separator',
    ...(Object.keys(STATUS_NAMES) as EssayStatus[]).map((status) => ({
      label: STATUS_NAMES[status],
      checked: essay.status === status,
      onSelect: () => updateEssay(essay.id, { status }),
    })),
    'separator',
    ...themes,
    'separator',
    { label: 'Keyboard shortcuts', icon: 'keyboard', onSelect: openShortcuts },
    { label: 'Move to trash', icon: 'trash', danger: true, onSelect: trash },
  ];

  return (
    <header className="topbar">
      <a className="wordmark" href={href({ page: 'home', view: 'recent' })} aria-label="Draftwork, all essays">
        Draftwork
      </a>
      <div className="crumbs">
        {folder && (
          <>
            <a href={href({ page: 'folder', id: folder.id })}>{folder.name}</a>
            <span aria-hidden="true">/</span>
          </>
        )}
        <EssayName id={essay.id} name={essay.name} />
      </div>
      <SaveIndicator />
      <Button variant="quiet" icon="download" onClick={() => ws.openRight('export')}>
        Export
      </Button>
      <Menu label="Essay menu" items={items} />
    </header>
  );
}

function EssayName({ id, name }: { id: string; name: string }) {
  /** What is typed, until it is stored and the field is left. The store answers too late for fast typing. */
  const [draft, setDraft] = useState<string | null>(null);
  const before = useRef(name);
  const save = async (next: string) => void (next.trim() && (await updateEssay(id, { name: next.trim() })));
  const commit = (next: string | null) => {
    if (next === null) return;
    save(next).then(
      () => setDraft(null),
      (e) => toast(`The name was not saved: ${e.message}`, { tone: 'error' }),
    );
  };
  useEffect(() => {
    document.title = `${name} · Draftwork`;
    return () => void (document.title = 'Draftwork');
  }, [name]);

  return (
    <input
      className="essay-name"
      aria-label="Essay name"
      value={draft ?? name}
      size={Math.max(8, Math.min((draft ?? name).length + 1, 48))}
      onFocus={() => (before.current = name)}
      onChange={(e) => {
        setDraft(e.target.value);
        // A failure is reported when the field is left, not once for each key.
        save(e.target.value).catch(() => {});
      }}
      onBlur={() => commit(draft?.trim() === '' ? before.current : draft)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') commit(before.current);
      }}
    />
  );
}

export function SaveIndicator() {
  const { essay, editor, saveState, flush } = useWorkspace();
  const notes = useUnsavedNotes();
  const full = (saveState.status === 'error' && saveState.full) || isNoteStorageFull();
  const advice = 'Free some disk space, or delete pictures, versions or essays that you no longer need.';
  const failed = full ? advice : saveState.status === 'error' ? saveState.message : notes && 'A note could not be saved. It is tried again.';

  async function retry() {
    let removed = 0;
    if (full) {
      // The unsaved copy in localStorage must have the text of now, or it holds pictures that are gone from it.
      await flush();
      removed = await deleteUnusedImages(essay.id, saveState.status === 'error' ? saveState.revision : essay.revision, [editor.getJSON(), ...(notes?.values() ?? [])]);
    }
    const [isSaved] = await Promise.all([flush(), retryNotes()]);
    if (full && !removed && (!isSaved || isNoteStorageFull())) toast(`There are no unused pictures. ${advice}`, { tone: 'error' });
  }

  return (
    <div className="save-state" role="status" data-status={failed ? 'error' : saveState.status}>
      {failed ? (
        <>
          <span data-tip={failed}>{full ? 'Not saved: storage is full' : 'Not saved'}</span>
          <Button variant="danger" onClick={retry}>
            {full ? 'Remove unused pictures and try again' : 'Try again'}
          </Button>
        </>
      ) : saveState.status === 'saving' ? (
        'Saving…'
      ) : (
        'Saved'
      )}
    </div>
  );
}
