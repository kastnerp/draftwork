import { useState } from 'react';
import { href } from '../../app/router';
import { restoreEssay, trashEssay, updateEssay } from '../../db/repo';
import { STATUS_NAMES, type Essay, type EssayStatus, type Folder } from '../../db/types';
import { Icon, IconButton, Menu, toast } from '../../ui';
import { day, plural } from '../../ui/format';
import { Keywords } from '../outline/labels';
import { MoveDialog, NameDialog } from './dialogs';
import { folderPath, type Excerpt } from './library';

/** After the focused row is gone, the page heading is the nearest place to go on from. */
export const focusHeading = () => document.querySelector<HTMLElement>('main h1')?.focus();

export function EssayRow({ essay, folders, excerpt }: { essay: Essay; folders: Folder[]; excerpt?: Excerpt | null }) {
  const [dialog, setDialog] = useState<'rename' | 'move' | null>(null);
  const close = () => setDialog(null);
  const place = folderPath(folders, essay.folderId).map((f) => f.name).join(' / ');

  async function trash() {
    await trashEssay(essay.id);
    focusHeading();
    toast(`“${essay.name}” is in the trash.`, { action: { label: 'Undo', onSelect: () => restoreEssay(essay.id) } });
  }

  return (
    <li className="home-row">
      <IconButton
        icon="star"
        label={`Star ${essay.name}`}
        pressed={essay.starred}
        filled={essay.starred}
        onClick={() => updateEssay(essay.id, { starred: !essay.starred })}
      />
      <div className="home-row-main">
        <a href={href({ page: 'essay', id: essay.id })}>{essay.name}</a>
        <p className="hint home-meta">
          {place && <span>{place}</span>}
          <span>{plural(essay.wordCount, 'word')}</span>
          <span>Edited {day(essay.updatedAt)}</span>
          <Keywords keywords={essay.keywords} />
        </p>
        {excerpt && (
          <p className="home-excerpt">
            {excerpt.before}
            <mark>{excerpt.match}</mark>
            {excerpt.after}
          </p>
        )}
      </div>
      <Menu
        label={`Status of ${essay.name}`}
        className="home-status"
        items={(Object.keys(STATUS_NAMES) as EssayStatus[]).map((status) => ({
          label: STATUS_NAMES[status],
          checked: essay.status === status,
          onSelect: () => updateEssay(essay.id, { status }),
        }))}
      >
        <span className="visually-hidden">Status of {essay.name}: </span>
        {STATUS_NAMES[essay.status]}
        <Icon name="chevronDown" size={14} />
      </Menu>
      <Menu
        label={`Essay actions: ${essay.name}`}
        items={[
          { label: 'Rename', icon: 'pencil', onSelect: () => setDialog('rename') },
          { label: 'Move to folder', icon: 'folder', onSelect: () => setDialog('move') },
          'separator',
          { label: 'Move to trash', icon: 'trash', danger: true, onSelect: trash },
        ]}
      />
      {dialog === 'rename' && (
        <NameDialog title="Rename essay" initial={essay.name} confirmLabel="Rename" onSubmit={(name) => updateEssay(essay.id, { name })} onClose={close} />
      )}
      {dialog === 'move' && (
        <MoveDialog
          name={essay.name}
          folders={folders}
          folderId={essay.folderId}
          onMove={(folderId) => updateEssay(essay.id, { folderId })}
          onClose={close}
        />
      )}
    </li>
  );
}
