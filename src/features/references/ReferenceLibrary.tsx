import { useEffect, useRef, useState, type ReactNode } from 'react';
import { db } from '../../db/db';
import { deleteReference } from '../../db/repo';
import type { Reference } from '../../db/types';
import { Button, confirm, Menu, toast } from '../../ui';
import { useCitationStyle } from '../../workspace/context';
import { ImportDialog } from './ImportDialog';
import { ReferenceDialog } from './ReferenceDialog';
import { Runs } from './Runs';
import { bibliography, sortReferences } from './styles';
import { useReferences } from './useReferences';
import './references.css';

const TYPE_NAMES: Record<Reference['type'], string> = { book: 'Book', article: 'Article', website: 'Website' };

function matches(ref: Reference, query: string): boolean {
  const text = [ref.title, ref.container, ref.publisher, ref.year, ...ref.tags, ...ref.authors.flatMap((a) => [a.given, a.family])]
    .join(' ')
    .toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

async function remove(ref: Reference): Promise<void> {
  const essays = await db.essays.filter((e) => JSON.stringify(e.doc).includes(JSON.stringify(ref.id))).toArray();
  const names = essays.slice(0, 3).map((e) => `“${e.name}”`).join(', ') + (essays.length > 3 ? ` and ${essays.length - 3} more` : '');
  const sure = await confirm({
    title: 'Delete this reference?',
    body: essays.length ? `It is cited in ${names}. Those citations will read “missing source”.` : `“${ref.title}” is not cited in any essay.`,
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!sure) return;
  await deleteReference(ref.id).catch((e) => toast(`The reference was not deleted: ${e.message}`, { tone: 'error' }));
}

interface ReferenceLibraryProps {
  /** For a page of its own, where adding a reference is the main action. */
  heading?: ReactNode;
  /** Shows these works only, as the bibliography of an essay. */
  only?: string[];
  /** Goes beside each entry. */
  action?: (ref: Reference) => ReactNode;
  /** Brings this reference into view. */
  itemId?: string | null;
}

/** The list of references with search, tags, adding, importing, editing and deleting. */
export function ReferenceLibrary({ heading, only, action, itemId = null }: ReferenceLibraryProps) {
  const style = useCitationStyle();
  const references = useReferences();
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const [dialog, setDialog] = useState<Reference | 'new' | 'import' | null>(null);
  const item = useRef<HTMLLIElement>(null);
  const loaded = references !== undefined;
  useEffect(() => void item.current?.scrollIntoView({ block: 'nearest' }), [itemId, loaded]);

  const tags = [...new Set(references?.flatMap((r) => r.tags))].sort((a, b) => a.localeCompare(b));
  // The last reference with a tag can lose it while the filter is on.
  const activeTag = tags.includes(tag) ? tag : '';
  const entries = only
    ? bibliography(style, (references ?? []).filter((r) => only.includes(r.id)))
    : sortReferences(style, references ?? []).flatMap((r) => bibliography(style, [r]));
  const shown = entries.filter(({ ref }) => matches(ref, query.trim()) && (!activeTag || ref.tags.includes(activeTag)));

  return (
    <div className="references">
      <header className={heading ? 'page-head' : undefined}>
        {heading}
        <div className="references-tools">
          <Button variant={heading ? 'primary' : 'plain'} icon="plus" onClick={() => setDialog('new')}>
            Add reference
          </Button>
          <Button icon="upload" onClick={() => setDialog('import')}>
            Import BibTeX
          </Button>
        </div>
      </header>
      {loaded && references.length > 0 && (
        <div className="references-filters">
          <input
            className="input"
            type="search"
            aria-label="Search references"
            placeholder="Search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {tags.length > 0 && (
            <select className="input" aria-label="Tag" value={activeTag} onChange={(e) => setTag(e.target.value)}>
              <option value="">All tags</option>
              {tags.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          )}
        </div>
      )}
      <ul className="rows references-list" aria-label="References">
        {shown.map(({ ref, runs }) => (
          <li key={ref.id} ref={ref.id === itemId ? item : undefined} aria-current={ref.id === itemId || undefined}>
            <div className="references-entry">
              <p>
                <Runs runs={runs} />
              </p>
              <small className="hint">{[TYPE_NAMES[ref.type], ...ref.tags].join(' · ')}</small>
            </div>
            <div className="references-actions">
              {action?.(ref)}
              <Menu
                label={`Actions for ${ref.title}`}
                items={[
                  { label: 'Edit', icon: 'pencil', onSelect: () => setDialog(ref) },
                  { label: 'Delete', icon: 'trash', danger: true, onSelect: () => remove(ref) },
                ]}
              />
            </div>
          </li>
        ))}
      </ul>
      {loaded && !shown.length && (
        <p className="empty">
          {!references.length
            ? 'No references yet. Add a book, article or website, or paste BibTeX from your library.'
            : entries.length
              ? 'No reference matches your search.'
              : 'This essay cites nothing yet.'}
        </p>
      )}
      {dialog === 'import' ? (
        <ImportDialog onClose={() => setDialog(null)} />
      ) : (
        dialog && <ReferenceDialog reference={dialog === 'new' ? undefined : dialog} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}
