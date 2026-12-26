import { useMemo, useState } from 'react';
import { newId } from '../../core/id';
import { db } from '../../db/db';
import { Button, Dialog, toast } from '../../ui';
import { plural } from '../../ui/format';
import { parseBibtex, sameWork, type NewReference } from './bibtex';
import { useReferences } from './useReferences';

/** Adds references from pasted BibTeX. Works that are in the library already are left out. */
export function ImportDialog({ onClose }: { onClose: () => void }) {
  const library = useReferences();
  const [text, setText] = useState('');
  const { references, problems } = useMemo(() => parseBibtex(text), [text]);
  const fresh = references.reduce<NewReference[]>(
    (kept, ref) => ([...(library ?? []), ...kept].some((r) => sameWork(r, ref)) ? kept : [...kept, ref]),
    [],
  );
  const known = references.length - fresh.length;

  async function add() {
    try {
      await db.references.bulkAdd(fresh.map((ref) => ({ ...ref, id: newId() })));
      toast(`Added ${plural(fresh.length, 'reference')}.`);
      onClose();
    } catch (error) {
      toast(`The references were not added: ${(error as Error).message}`, { tone: 'error' });
    }
  }

  return (
    <Dialog
      title="Import BibTeX"
      wide
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!library || !fresh.length} onClick={add}>
            {fresh.length ? `Add ${plural(fresh.length, 'reference')}` : 'Add'}
          </Button>
        </>
      }
    >
      <label className="field">
        Paste BibTeX entries
        <textarea className="input reference-bibtex" rows={12} spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div role="status">
        {text.trim() !== '' && (
          <p>
            Found {plural(references.length, 'reference')}
            {known > 0 && `, ${known} already in your library`}.
          </p>
        )}
        {problems.length > 0 && (
          <ul className="reference-problems">
            {problems.map((problem, i) => (
              <li key={i}>{problem}</li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
