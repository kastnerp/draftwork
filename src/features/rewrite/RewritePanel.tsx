import type { TiptapEditorHTMLElement } from '@tiptap/core';
import type { Fragment } from '@tiptap/pm/model';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { acceptAllRewrites, addVariant, selectVariant } from '../../core/rewrites';
import { sentenceBlocks, type Sentence } from '../../core/sentences';
import { InlineContent } from '../../editor/InlineContent';
import { Button, confirm, Icon, isDialogOpen, Panel, toast } from '../../ui';
import { useActiveSentence, useDoc, useWorkspace } from '../../workspace/context';
import { filterBlocks, matches, stepFrom, type Filter } from './filter';
import { OpenSentence } from './OpenSentence';
import './rewrite.css';

const EMPTY: Record<Filter, string> = {
  all: 'Nothing to rewrite yet. Write a draft first, then each sentence shows up here.',
  rewritten: 'No sentence has variants yet.',
  review: 'No sentence is marked for review.',
};

export function RewritePanel() {
  const ws = useWorkspace();
  const { editor, essay, activate, spotlight, full } = ws;
  const active = useActiveSentence();
  const [filter, setFilter] = useState<Filter>('all');
  /** A new object each time, so the same place can be asked for twice. */
  const [focus, setFocus] = useState<{ on: 'chosen' | 'last' } | null>(null);
  const root = useRef<HTMLDivElement>(null);

  const blocks = sentenceBlocks(useDoc());
  const sentences = blocks.flatMap((b) => b.sentences);
  const listed = filterBlocks(blocks, filter);
  const count = (f: Filter) => sentences.filter((s) => matches(f, s)).length;
  const rewritten = count('rewritten');

  useEffect(() => spotlight(full.on ? null : active), [active, full.on, spotlight]);
  useEffect(() => () => spotlight(null), [spotlight]);

  const activeKey = active?.key;
  useEffect(() => {
    root.current!.querySelector('[data-open]')?.scrollIntoView({ block: 'nearest' });
  }, [activeKey, filter]);

  useEffect(() => {
    if (!focus) return;
    const open = root.current!.querySelector('[data-open]');
    const row = focus.on === 'last' ? open?.querySelector('[data-variant]:last-child') : open?.querySelector('[data-chosen]');
    const field = row?.querySelector<TiptapEditorHTMLElement>('.is-field');
    if (field?.editor) field.editor.commands.focus('end');
    else (open?.querySelector<HTMLElement>('.rewrite-row') ?? root.current!).focus();
  }, [focus]);

  const open = useCallback(
    (key: string) => {
      const sentence = sentenceBlocks(editor.state.doc).flatMap((b) => b.sentences).find((s) => s.key === key);
      if (!sentence) return;
      activate(sentence);
      setFocus({ on: 'chosen' });
    },
    [activate, editor],
  );

  function add(sentence: Sentence) {
    ws.apply((s) => addVariant(s, sentence, essay.settings.copySelected));
    setFocus({ on: 'last' });
  }

  async function acceptAll() {
    const sure =
      !essay.settings.warnDiscard ||
      (await confirm({
        title: 'Accept all rewrites?',
        body: `Every rewritten sentence keeps its chosen variant and the others are discarded. ${rewritten === 1 ? 'This is 1 sentence.' : `These are ${rewritten} sentences.`} A version with all variants is saved first.`,
        confirmLabel: 'Accept all',
      }));
    if (!sure) return;
    await ws.snapshot('Before accepting all rewrites');
    if (ws.apply(acceptAllRewrites)) toast('All rewrites accepted. The variants are kept in Versions.');
  }

  function step(by: 1 | -1, keepFocus: boolean) {
    const from = active?.from ?? editor.state.selection.head;
    const next = stepFrom(listed.flatMap((b) => b.sentences), from, by);
    if (!next) return;
    activate(next);
    if (!keepFocus) setFocus({ on: 'chosen' });
  }

  // Registered again on every render, so it always sees the current sentence.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (isDialogOpen()) return;
      const target = event.target as HTMLElement;
      const inPanel = root.current!.contains(target);
      const mod = event.metaKey || event.ctrlKey;
      const run = (action: () => unknown) => {
        event.preventDefault();
        event.stopPropagation();
        action();
      };
      if (inPanel && mod && !event.altKey && event.key.toLowerCase() === 'z' && !target.isContentEditable) {
        return run(() => (event.shiftKey ? editor.commands.redo() : editor.commands.undo()));
      }
      // 229: Enter that only confirms a word in an input method.
      if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
      if (mod && !event.altKey && (inPanel || editor.view.dom.contains(target))) {
        return run(() => step(event.shiftKey ? -1 : 1, !inPanel));
      }
      if (!inPanel || !active || mod || event.shiftKey) return;
      if (!target.matches('.is-field, [type=radio], .rewrite-row[aria-expanded=true]')) return;
      // Holding the key down must not pile up variants.
      if (!event.altKey) return run(() => event.repeat || add(active));
      const variant = target.closest<HTMLElement>('[data-variant]');
      if (!variant || 'chosen' in variant.dataset) return;
      run(() => {
        if (!ws.apply((s) => selectVariant(s, active, Number(variant.dataset.variant)))) toast('An empty variant cannot be chosen.');
      });
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  });

  return (
    <Panel
      title="Rewrite"
      actions={
        <Button variant="quiet" icon="check" disabled={!rewritten} onClick={() => void acceptAll()}>
          Accept all
        </Button>
      }
    >
      <div className="switch" role="group" aria-label="Show">
        <FilterButton label="All" count={sentences.length} on={filter === 'all'} onClick={() => setFilter('all')} />
        <FilterButton label="Rewritten" count={rewritten} on={filter === 'rewritten'} onClick={() => setFilter('rewritten')} />
        <FilterButton label="For review" count={count('review')} on={filter === 'review'} onClick={() => setFilter('review')} />
      </div>
      <div ref={root} className="rewrite-list" role="group" aria-label="Sentences by paragraph" tabIndex={-1}>
        {listed.map((block) => (
          <ul key={block.id} className={block.type === 'heading' ? 'is-heading' : undefined}>
            {block.sentences.map((s) => (
              <li key={s.key}>
                {s.key === activeKey ? (
                  <OpenSentence sentence={s} onAddVariant={() => add(s)} onRefocus={() => setFocus({ on: 'chosen' })} />
                ) : (
                  <Row id={s.key} content={s.content} variants={s.rewrite?.variants.length ?? 0} review={s.review} onOpen={open} />
                )}
              </li>
            ))}
          </ul>
        ))}
        {!listed.length && <p className="empty">{EMPTY[sentences.length ? filter : 'all']}</p>}
      </div>
    </Panel>
  );
}

function FilterButton({ label, count, on, onClick }: { label: string; count: number; on: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}>
      {label} <span>{count}</span>
    </button>
  );
}

interface RowProps {
  id: string;
  content: Fragment;
  variants: number;
  review: boolean;
  onOpen: (id: string) => void;
}

/** Memoised: content is the same object until its paragraph changes, so typing re-renders one paragraph and not the whole list. */
const Row = memo(function Row({ id, content, variants, review, onOpen }: RowProps) {
  return (
    <button type="button" className="rewrite-row" aria-expanded="false" onClick={() => onOpen(id)}>
      <span className="rewrite-text">
        <InlineContent content={content} />
      </span>
      {review && (
        <span className="rewrite-review">
          <Icon name="flag" size={15} />
          <span className="visually-hidden">marked for review</span>
        </span>
      )}
      {variants > 0 && (
        <span className="rewrite-badge">
          {variants}
          <span className="visually-hidden"> variants</span>
        </span>
      )}
    </button>
  );
});
