import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { href, navigate, type Route } from '../../app/router';
import { createEssay, listEssays, listFolders } from '../../db/repo';
import type { Essay } from '../../db/types';
import { Button, Icon } from '../../ui';
import { plural } from '../../ui/format';
import { EssayRow } from './EssayRow';
import { FolderMenu } from './FolderTree';
import './home.css';
import { childFolders, docText, folderPath, search } from './library';
import { LibraryMenu, openSample } from './LibraryMenu';

const TITLES = { recent: 'Recent', starred: 'Starred', all: 'All essays' };
const RECENT = 10;

type HomeRoute = Extract<Route, { page: 'home' | 'folder' }>;

function inView(route: HomeRoute, essays: Essay[]): Essay[] {
  if (route.page === 'folder') return essays.filter((e) => e.folderId === route.id);
  if (route.view === 'starred') return essays.filter((e) => e.starred);
  if (route.view === 'recent') return essays.slice(0, RECENT);
  return essays.toSorted((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** Keep a button named "New essay" that opens the new essay: e2e/helpers.ts relies on it. */
export function HomePage({ route }: { route: HomeRoute }) {
  const essays = useLiveQuery(listEssays);
  const folders = useLiveQuery(listFolders);
  const here = href(route);
  const [query, setQuery] = useState('');
  const [searchedOn, setSearchedOn] = useState(here);
  // Following a sidebar link ends the search.
  if (searchedOn !== here) {
    setSearchedOn(here);
    setQuery('');
  }

  const texts = useMemo(() => new Map(query ? essays?.map((e) => [e.id, docText(e.doc)]) : []), [essays, !query]);
  const found = query.trim()
    ? essays?.flatMap((essay) => {
        const hit = search(query, [essay.name, ...(essay.keywords ?? [])].join(' '), texts.get(essay.id) ?? '');
        return hit ? [{ essay, excerpt: hit.excerpt }] : [];
      })
    : null;

  const folder = route.page === 'folder' ? folders?.find((f) => f.id === route.id) : undefined;
  const path = folder && folders ? folderPath(folders, folder.parentId) : [];
  const lost = route.page === 'folder' && folders && !folder;
  const title = route.page === 'home' ? TITLES[route.view] : lost ? 'This folder does not exist' : folder?.name;
  const shown = essays && inView(route, essays);

  return (
    <div>
      <header className="page-head">
        <div>
          {path.length > 0 && (
            <nav className="home-path" aria-label="Folder path">
              {path.map((f) => (
                <span key={f.id}>
                  <a href={href({ page: 'folder', id: f.id })}>{f.name}</a> /
                </span>
              ))}
            </nav>
          )}
          <h1 tabIndex={-1}>{title}</h1>
        </div>
        <div className="home-actions">
          <Button
            variant="primary"
            icon="plus"
            onClick={async () => navigate({ page: 'essay', id: await createEssay({ folderId: folder?.id ?? null }) })}
          >
            New essay
          </Button>
          {folder && folders && <FolderMenu folder={folder} folders={folders} />}
          <LibraryMenu folderId={folder?.id ?? null} />
        </div>
      </header>

      {essays && folders && (essays.length > 0 || route.page === 'folder') && (
        <label className="home-search">
          <Icon name="search" />
          <span className="visually-hidden">Search all essays</span>
          <input
            className="input"
            type="search"
            placeholder="Search names, keywords and text of all essays"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      )}

      {essays && folders && found ? (
        <>
          <p className="hint home-count" role="status">
            {found.length ? `${plural(found.length, 'essay')} found` : `No essay contains “${query.trim()}”.`}
          </p>
          <ul className="rows">
            {found.map(({ essay, excerpt }) => (
              <EssayRow key={essay.id} essay={essay} folders={folders} excerpt={excerpt} />
            ))}
          </ul>
        </>
      ) : (
        shown &&
        folders && (
          <>
            {folder && childFolders(folders, folder.id).length > 0 && (
              <ul className="home-subfolders" aria-label="Folders inside">
                {childFolders(folders, folder.id).map((f) => (
                  <li key={f.id} data-color={f.color}>
                    <a href={href({ page: 'folder', id: f.id })}>
                      <Icon name="folder" />
                      {f.name}
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {shown.length > 0 ? (
              <ul className="rows">
                {shown.map((essay) => (
                  <EssayRow key={essay.id} essay={essay} folders={folders} />
                ))}
              </ul>
            ) : route.page === 'folder' ? (
              <p className="empty">{lost ? 'It may have been deleted. Its essays are in the trash or in All essays.' : 'No essays in this folder yet.'}</p>
            ) : essays.length ? (
              <p className="empty">Star an essay to find it here.</p>
            ) : (
              <FirstRun />
            )}
          </>
        )
      )}
    </div>
  );
}

const PASSES = [
  ['Outline', 'Name the ideas and put them in order.'],
  ['Produce', 'Write the draft without stopping to fix it.'],
  ['Rewrite', 'Try several versions of one sentence and keep the best.'],
  ['Reorder', 'Move sentences and paragraphs to where they belong.'],
];

function FirstRun() {
  return (
    <section className="home-first" aria-labelledby="home-first-title">
      <h2 id="home-first-title">An essay in four passes</h2>
      <ol>
        {PASSES.map(([name, what]) => (
          <li key={name}>
            <strong>{name}</strong>
            <span>{what}</span>
          </li>
        ))}
      </ol>
      <p>The sample essay has something to try in each of them.</p>
      <Button onClick={openSample}>Open the sample essay</Button>
      <p className="empty">Your essays are stored in this browser only. Export a full backup from the library menu now and then.</p>
    </section>
  );
}
