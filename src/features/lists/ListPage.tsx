import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { href, navigate } from '../../app/router';
import { deleteSavedList, listEssays, listSavedLists, updateSavedList } from '../../db/repo';
import { Button, confirm, IconButton } from '../../ui';
import { Keywords, StageLabel } from '../outline/labels';
import { countListed, describe, essayStage, findListed } from './find';
import { ListDialog } from './ListDialog';
import './lists.css';

export function ListPage({ id }: { id: string }) {
  const lists = useLiveQuery(listSavedLists);
  const essays = useLiveQuery(listEssays);
  const [editing, setEditing] = useState(false);
  if (!lists || !essays) return null;
  const list = lists.find((l) => l.id === id);
  if (!list) {
    return (
      <div>
        <header className="page-head">
          <h1 tabIndex={-1}>This list does not exist</h1>
        </header>
        <p className="empty">It may have been deleted. The essays that were on it are still there.</p>
      </div>
    );
  }
  const found = findListed(list, essays);

  async function remove() {
    const sure = await confirm({
      title: `Delete the list “${list!.name}”?`,
      body: 'The essays and sections on it stay as they are.',
      confirmLabel: 'Delete list',
      danger: true,
    });
    if (!sure) return;
    await deleteSavedList(id);
    navigate({ page: 'home', view: 'recent' });
  }

  return (
    <div>
      <header className="page-head">
        <h1 tabIndex={-1}>{list.name}</h1>
        <div className="home-actions">
          <Button icon="pencil" onClick={() => setEditing(true)}>
            Edit list
          </Button>
          <IconButton icon="trash" label="Delete list" onClick={remove} />
        </div>
      </header>
      <p className="hint">{describe(list)}</p>
      <p className="hint list-count" role="status">
        {found.length ? `${countListed(found)} now.` : 'Nothing fits this list right now.'}
      </p>
      <ul className="rows">
        {found.map(({ essay, whole, sections }) => (
          <li key={essay.id} className="list-row">
            <div className="list-line">
              <a href={href({ page: 'essay', id: essay.id })}>{essay.name}</a>
              {whole && <StageLabel stage={essayStage(essay)} />}
              {whole && <Keywords keywords={essay.keywords} />}
            </div>
            {sections.length > 0 && (
              <ul aria-label={`Sections of ${essay.name}`}>
                {sections.map(({ topicId, title, summary, stage, keywords }) => (
                  <li key={topicId}>
                    <div className="list-line">
                      <a href={href({ page: 'essay', id: essay.id, blockId: topicId })}>{title || 'Untitled topic'}</a>
                      {stage && <StageLabel stage={stage} />}
                      <Keywords keywords={keywords} />
                    </div>
                    {summary && <p>{summary}</p>}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {editing && <ListDialog list={list} onSubmit={(fields) => updateSavedList(id, fields)} onClose={() => setEditing(false)} />}
    </div>
  );
}
