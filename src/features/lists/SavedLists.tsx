import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { href, navigate, useRoute } from '../../app/router';
import { createSavedList, listSavedLists } from '../../db/repo';
import { Icon, IconButton } from '../../ui';
import { ListDialog } from './ListDialog';
import './lists.css';

/** Saved lists in the library sidebar, below the folders. */
export function SavedLists() {
  const here = href(useRoute());
  const lists = useLiveQuery(listSavedLists) ?? [];
  const [adding, setAdding] = useState(false);
  return (
    <section className="home-folders" aria-labelledby="lists-title">
      <header>
        <h2 id="lists-title">Lists</h2>
        <IconButton icon="plus" label="New list" onClick={() => setAdding(true)} />
      </header>
      <ul>
        {lists.map(({ id, name }) => {
          const target = href({ page: 'list', id });
          return (
            <li key={id}>
              <div className="home-folder">
                <a href={target} aria-current={here === target ? 'page' : undefined}>
                  <Icon name="list" />
                  <span>{name}</span>
                </a>
              </div>
            </li>
          );
        })}
      </ul>
      {adding && (
        <ListDialog onSubmit={async (fields) => navigate({ page: 'list', id: await createSavedList(fields) })} onClose={() => setAdding(false)} />
      )}
    </section>
  );
}
