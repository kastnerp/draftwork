import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { href, navigate, useRoute } from '../../app/router';
import { TOPIC_COLORS } from '../../core/outline';
import { db } from '../../db/db';
import { createFolder, deleteFolder, folderTreeIds, listFolders, updateFolder } from '../../db/repo';
import type { Folder } from '../../db/types';
import { choose, Icon, IconButton, Menu } from '../../ui';
import { plural } from '../../ui/format';
import { MoveDialog, NameDialog } from './dialogs';
import { childFolders } from './library';
import './home.css';

/** Nested folders in the library sidebar, between the essay views and the shelf. */
export function FolderTree() {
  const folders = useLiveQuery(listFolders) ?? [];
  const [adding, setAdding] = useState(false);
  return (
    <section className="home-folders" aria-labelledby="home-folders-title">
      <header>
        <h2 id="home-folders-title">Folders</h2>
        <IconButton icon="plus" label="New folder" onClick={() => setAdding(true)} />
      </header>
      <Branch folders={folders} parentId={null} />
      {adding && (
        <NameDialog title="New folder" confirmLabel="Create folder" onSubmit={(name) => createFolder({ name })} onClose={() => setAdding(false)} />
      )}
    </section>
  );
}

function Branch({ folders, parentId }: { folders: Folder[]; parentId: string | null }) {
  const here = href(useRoute());
  const inside = childFolders(folders, parentId);
  if (!inside.length) return null;
  return (
    <ul>
      {inside.map((folder) => {
        const target = href({ page: 'folder', id: folder.id });
        return (
          <li key={folder.id}>
            <div className="home-folder" data-color={folder.color}>
              <a href={target} aria-current={here === target ? 'page' : undefined}>
                <Icon name="folder" />
                <span>{folder.name}</span>
              </a>
              <FolderMenu folder={folder} folders={folders} />
            </div>
            <Branch folders={folders} parentId={folder.id} />
          </li>
        );
      })}
    </ul>
  );
}

export function FolderMenu({ folder, folders }: { folder: Folder; folders: Folder[] }) {
  const route = useRoute();
  const [dialog, setDialog] = useState<'add' | 'rename' | 'move' | null>(null);
  const close = () => setDialog(null);
  const tree = folderTreeIds(folders, folder.id);

  async function remove() {
    const essays = await db.essays.where('folderId').anyOf(tree).filter((e) => e.trashedAt === null).count();
    const parent = folders.find((f) => f.id === folder.parentId);
    const answer = await choose({
      title: `Delete the folder “${folder.name}”?`,
      body: [
        tree.length > 1 && `${plural(tree.length - 1, 'folder')} inside it will be deleted too.`,
        essays > 0 && `It holds ${plural(essays, 'essay')}. You can keep them ${parent ? `in “${parent.name}”` : 'without a folder'}, or move them to the trash.`,
      ]
        .filter(Boolean)
        .join(' '),
      confirmLabel: essays ? 'Move essays to trash' : 'Delete folder',
      otherLabel: essays ? 'Keep essays' : undefined,
      danger: true,
    });
    if (!answer) return;
    await deleteFolder(folder.id, answer === 'other' ? 'keep' : 'trash');
    if (route.page === 'folder' && tree.includes(route.id)) {
      navigate(parent ? { page: 'folder', id: parent.id } : { page: 'home', view: 'all' });
    }
  }

  return (
    <>
      <Menu
        label={`Folder actions: ${folder.name}`}
        items={[
          { label: 'New folder inside', icon: 'plus', onSelect: () => setDialog('add') },
          { label: 'Rename', icon: 'pencil', onSelect: () => setDialog('rename') },
          { label: 'Move', icon: 'folder', onSelect: () => setDialog('move') },
          'separator',
          ...TOPIC_COLORS.map((color) => ({
            label: `Colour: ${color}`,
            checked: folder.color === color,
            onSelect: () => updateFolder(folder.id, { color }),
          })),
          'separator',
          { label: 'Delete', icon: 'trash', danger: true, onSelect: remove },
        ]}
      />
      {dialog === 'add' && (
        <NameDialog
          title={`New folder in “${folder.name}”`}
          confirmLabel="Create folder"
          onSubmit={(name) => createFolder({ name, parentId: folder.id })}
          onClose={close}
        />
      )}
      {dialog === 'rename' && (
        <NameDialog title="Rename folder" initial={folder.name} confirmLabel="Rename" onSubmit={(name) => updateFolder(folder.id, { name })} onClose={close} />
      )}
      {dialog === 'move' && (
        <MoveDialog
          name={folder.name}
          folders={folders.filter((f) => !tree.includes(f.id))}
          folderId={folder.parentId}
          onMove={(parentId) => updateFolder(folder.id, { parentId })}
          onClose={close}
        />
      )}
    </>
  );
}
