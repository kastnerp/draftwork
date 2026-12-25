import { useRef } from 'react';
import { navigate } from '../../app/router';
import { choose, confirm, FileInput, Menu, toast } from '../../ui';
import { plural } from '../../ui/format';
import { download } from '../export/files';
import { ESSAY_FILES, importEssays } from '../export/importEssay';
import { createBackup, importBackup, readBackup } from './backup';
import { createSampleEssay } from './sample';

export const openSample = async () => navigate({ page: 'essay', id: await createSampleEssay() });

const listed = (labels: string[]) => labels.slice(0, 5).join(', ') + (labels.length > 5 ? ` and ${labels.length - 5} more` : '');

async function exportFile(): Promise<void> {
  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  download(`draftwork-backup-${day}.json`, new Blob([await createBackup()], { type: 'application/json' }));
}

async function importFile(file: File): Promise<void> {
  const { records, damaged } = readBackup(await file.text());
  if (damaged.length) {
    const goOn = await confirm({
      title: 'Part of this backup cannot be read',
      body: `${plural(damaged.length, 'item')} would be left out: ${listed(damaged)}.`,
      confirmLabel: 'Import the rest',
    });
    if (!goOn) return;
  }
  let { conflicts, written } = await importBackup(records);
  if (!written) {
    const answer = await choose({
      title: 'Some of your work may be newer than the backup',
      body: `${plural(conflicts.length, 'item differs', 'items differ')}: ${listed(conflicts.map((c) => c.label))}. Keep yours and import only the rest, or replace them with the backup. A replaced essay text stays in its Versions; everything else that is replaced is gone.`,
      confirmLabel: 'Keep mine',
      otherLabel: 'Replace mine',
    });
    if (!answer) return;
    ({ written } = await importBackup(records, new Set(answer === 'other' ? conflicts.map((c) => c.key) : [])));
  }
  const total = Object.values(written!).reduce((sum, rows) => sum + rows.length, 0);
  toast(total ? `Imported ${plural(total, 'item')}, ${plural(written!.essays.length, 'essay')} among them.` : 'Nothing else needed importing.');
}

/** `folderId` is where an imported essay goes. */
export function LibraryMenu({ folderId }: { folderId: string | null }) {
  const essay = useRef<HTMLInputElement>(null);
  const backup = useRef<HTMLInputElement>(null);
  return (
    <>
      <Menu
        label="Library menu"
        icon="menu"
        items={[
          { label: 'Import Markdown, LaTeX or text', icon: 'upload', onSelect: () => essay.current!.click() },
          { label: 'Add the sample essay', icon: 'plus', onSelect: openSample },
          'separator',
          { label: 'Export a full backup', icon: 'download', onSelect: exportFile },
          { label: 'Import a backup', icon: 'upload', onSelect: () => backup.current!.click() },
        ]}
      />
      <FileInput ref={essay} accept={ESSAY_FILES} multiple onFiles={(files) => void importEssays(files, folderId)} />
      <FileInput
        ref={backup}
        accept=".json,application/json"
        onFiles={([file]) => importFile(file).catch((error) => toast(`The backup was not imported. ${error.message}`, { tone: 'error' }))}
      />
    </>
  );
}
