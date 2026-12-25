import type { ReactNode } from 'react';
import { version } from '../../package.json';
import { FolderTree } from '../features/home/FolderTree';
import { SavedLists } from '../features/lists/SavedLists';
import { Icon, Menu, type IconName } from '../ui';
import { href, useRoute, type Route } from './router';
import { openShortcuts } from './ShortcutsDialog';
import { useThemeItems } from './theme';

const LINKS: { label: string; icon: IconName; route: Route }[] = [
  { label: 'Recent', icon: 'clock', route: { page: 'home', view: 'recent' } },
  { label: 'Starred', icon: 'star', route: { page: 'home', view: 'starred' } },
  { label: 'All essays', icon: 'stack', route: { page: 'home', view: 'all' } },
];
const SHELF: typeof LINKS = [
  { label: 'Notes', icon: 'note', route: { page: 'notes' } },
  { label: 'References', icon: 'book', route: { page: 'references' } },
  { label: 'Trash', icon: 'trash', route: { page: 'trash' } },
];

/** Sidebar and frame for every page outside an essay. */
export function LibraryLayout({ children }: { children: ReactNode }) {
  const here = href(useRoute());
  const themes = useThemeItems();
  const links = (list: typeof LINKS) =>
    list.map(({ label, icon, route }) => (
      <li key={label}>
        <a href={href(route)} aria-current={here === href(route) ? 'page' : undefined}>
          <Icon name={icon} />
          {label}
        </a>
      </li>
    ));

  return (
    <div className="library">
      <nav className="library-nav" aria-label="Library">
        <a className="wordmark" href={href({ page: 'home', view: 'recent' })}>
          Draftwork
        </a>
        <ul>{links(LINKS)}</ul>
        <FolderTree />
        <SavedLists />
        <ul>{links(SHELF)}</ul>
        <Menu
          className="library-help"
          icon="settings"
          label="Theme and shortcuts"
          items={[...themes, 'separator', { label: 'Keyboard shortcuts', icon: 'keyboard', onSelect: openShortcuts }]}
        />
        <a className="library-version" href={`https://github.com/kastnerp/draftwork/releases/tag/v${version}`} target="_blank" rel="noreferrer" aria-label={`Version ${version}, what is new`}>
          v{version}
        </a>
      </nav>
      <main className="library-main">{children}</main>
    </div>
  );
}
