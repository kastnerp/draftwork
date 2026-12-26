import { HomePage } from '../features/home/HomePage';
import { ListPage } from '../features/lists/ListPage';
import { NotesPage } from '../features/notes-page/NotesPage';
import { ReferencesPage } from '../features/references/ReferencesPage';
import { TrashPage } from '../features/trash/TrashPage';
import { ConfirmHost } from '../ui/Dialog';
import { ToastHost } from '../ui/Toast';
import { TooltipHost } from '../ui/Tooltip';
import { WorkspacePage } from '../workspace/WorkspacePage';
import { LibraryLayout } from './LibraryLayout';
import { useRoute, type Route } from './router';
import { ShortcutsHost } from './ShortcutsDialog';

function page(route: Exclude<Route, { page: 'essay' }>) {
  switch (route.page) {
    case 'home':
    case 'folder':
      return <HomePage route={route} />;
    case 'list':
      return <ListPage id={route.id} />;
    case 'notes':
      return <NotesPage />;
    case 'references':
      return <ReferencesPage />;
    case 'trash':
      return <TrashPage />;
  }
}

export function App() {
  const route = useRoute();
  return (
    <>
      {route.page === 'essay' ? (
        <WorkspacePage key={route.id} id={route.id} blockId={route.blockId} />
      ) : (
        <LibraryLayout>{page(route)}</LibraryLayout>
      )}
      <ConfirmHost />
      <ShortcutsHost />
      <ToastHost />
      <TooltipHost />
    </>
  );
}
