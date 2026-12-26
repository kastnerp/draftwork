import { useLiveQuery } from 'dexie-react-hooks';
import { deleteEssay, listTrash, restoreEssay } from '../../db/repo';
import type { Essay } from '../../db/types';
import { Button, confirm, toast } from '../../ui';
import { day, plural } from '../../ui/format';
import { focusHeading } from '../home/EssayRow';
import '../home/home.css';

async function restore(essay: Essay) {
  await restoreEssay(essay.id);
  focusHeading();
  toast(`“${essay.name}” is back.`);
}

async function remove(essay: Essay) {
  const sure = await confirm({
    title: `Delete “${essay.name}” for good?`,
    body: 'Its versions and comments are deleted too. Notes stay. This cannot be undone.',
    confirmLabel: 'Delete for good',
    danger: true,
  });
  if (!sure) return;
  await deleteEssay(essay.id);
  focusHeading();
}

export function TrashPage() {
  const essays = useLiveQuery(listTrash);
  return (
    <div>
      <header className="page-head">
        <h1 tabIndex={-1}>Trash</h1>
      </header>
      {essays && (essays.length ? <p className="hint home-count">Essays stay here until you delete them.</p> : <p className="empty">The trash is empty.</p>)}
      <ul className="rows">
        {essays?.map((essay) => (
          <li key={essay.id} className="home-row trash-row">
            <div className="home-row-main">
              <strong>{essay.name}</strong>
              <p className="hint home-meta">
                <span>{plural(essay.wordCount, 'word')}</span>
                <span>Moved here {day(essay.trashedAt!)}</span>
              </p>
            </div>
            <div className="home-row-actions">
              <Button aria-label={`Restore ${essay.name}`} onClick={() => restore(essay)}>
                Restore
              </Button>
              <Button variant="danger" aria-label={`Delete ${essay.name} for good`} onClick={() => remove(essay)}>
                Delete
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
