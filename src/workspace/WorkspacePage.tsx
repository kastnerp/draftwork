import { EditorContent, useEditor } from '@tiptap/react';
import { closeHistory } from '@tiptap/pm/history';
import { TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { setLeaveGuard, href } from '../app/router';
import { CORE_OP, findBlock, insideBlock, topBlock, type Op } from '../core/blocks';
import { replaceDifference } from '../core/diff';
import { addTopic } from '../core/outline';
import { sentenceAt } from '../core/sentences';
import { Autosave, recoverDraft, type SaveState } from '../db/autosave';
import { createVersion, getEssay, restoreEssay } from '../db/repo';
import type { Essay } from '../db/types';
import { draftExtensions } from '../editor/extensions';
import { flashRange, setSpotlight } from '../editor/focus';
import { parseDoc, type DocJSON } from '../editor/schema';
import { CommentHighlights } from '../features/comments/CommentHighlights';
import { useFullScreen } from '../features/fullscreen/useFullScreen';
import { GoalIndicator } from '../features/goals/GoalIndicator';
import { picturesInserted } from '../features/images/files';
import { Corkboard } from '../features/outline/Corkboard';
import { produceExtensions } from '../features/produce/extensions';
import { ProduceTools } from '../features/produce/ProduceTools';
import { Button, confirm, isDialogOpen, toast } from '../ui';
import { addNote, saveForLater, toggleReview } from './actions';
import { WorkspaceContext, type LeftTool, type RightTool, type Workspace } from './context';
import { keepFocus } from './focus';
import { LeftRail, RightRail, ToolPanel, RightPanel } from './Rails';
import { TopBar } from './TopBar';

type Loaded = { essay: Essay; doc: DocJSON; recovered: string | null };
type Load = Loaded | { problem: 'missing' | 'trashed' | 'damaged'; essay?: Essay } | null;

async function load(id: string): Promise<Load> {
  const essay = await getEssay(id);
  if (!essay) return { problem: 'missing' };
  if (essay.trashedAt !== null) return { problem: 'trashed', essay };
  try {
    const draft = await recoverDraft(essay);
    return { essay, doc: parseDoc(draft?.doc ?? essay.doc).toJSON(), recovered: draft?.key ?? null };
  } catch (error) {
    console.error(error);
    return { problem: 'damaged', essay };
  }
}

export function WorkspacePage({ id, blockId }: { id: string; blockId?: string }) {
  const [state, setState] = useState<Load>(null);
  const open = useCallback(() => {
    let stale = false;
    load(id).then(
      (next) => !stale && setState(next),
      (error) => toast(`The essay could not be opened: ${error.message}`, { tone: 'error' }),
    );
    return () => void (stale = true);
  }, [id]);
  useEffect(open, [open]);

  if (!state) return <main className="page-message" aria-busy="true" />;
  if ('problem' in state) return <Problem {...state} onRestored={open} />;
  return <OpenEssay key={state.essay.id} {...state} blockId={blockId} />;
}

function Problem({ problem, essay, onRestored }: { problem: string; essay?: Essay; onRestored: () => void }) {
  return (
    <main className="page-message">
      <h1>
        {problem === 'missing' ? 'This essay does not exist' : problem === 'trashed' ? 'This essay is in the trash' : 'This essay could not be read'}
      </h1>
      {problem === 'damaged' && (
        <>
          <p>Its stored text is damaged. Nothing was changed. You can keep the raw data below.</p>
          <textarea className="input" readOnly rows={8} aria-label="Raw data" value={JSON.stringify(essay?.doc, null, 1)} />
        </>
      )}
      <p>
        {problem === 'trashed' && (
          <Button variant="primary" onClick={() => restoreEssay(essay!.id).then(onRestored)}>
            Restore it
          </Button>
        )}
        <a className="button button-quiet" href={href({ page: 'home', view: 'recent' })}>
          Go to your essays
        </a>
      </p>
    </main>
  );
}

function OpenEssay({ essay: initial, doc, recovered, blockId }: Loaded & { blockId?: string }) {
  const essay = useLiveQuery(() => getEssay(initial.id), [initial.id]) ?? initial;
  // On a phone the text comes first; Produce is the step without a panel.
  const [left, setLeft] = useState<LeftTool>(() => (matchMedia('(max-width: 820px)').matches ? 'produce' : 'outline'));
  const [right, setRight] = useState<{ tool: RightTool | null; itemId: string | null }>({ tool: null, itemId: null });
  const [saveState, setSaveState] = useState<SaveState>({ status: 'saved' });
  const autosave = useRef<Autosave>(null);
  const [isFull, setFull] = useState(false);
  const scrollToCursor = useRef<(view: EditorView) => boolean>(null);

  const extensions = useMemo(() => [...draftExtensions('Start writing'), ...produceExtensions], []);
  const editor = useEditor({
    extensions,
    content: doc,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: { 'aria-label': 'Essay text', 'aria-multiline': 'true', role: 'textbox', class: 'document' },
      handleScrollToSelection: (view) => scrollToCursor.current?.(view) ?? false,
    },
    onUpdate: ({ editor }) => autosave.current?.changed(editor.state.doc),
  });

  const actions = useMemo(() => {
    const { view } = editor;
    const scrollTo = (pos: number) => {
      const { node, offset } = view.domAtPos(pos);
      // A picture has no text inside, so its position is one of the page itself.
      const el = node === view.dom ? node.childNodes[offset] : node;
      const target = el instanceof Element ? el : el?.parentElement;
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      target?.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    };
    /** The corkboard hides the text. */
    const showText = () => {
      if (!view.dom.offsetParent) flushSync(() => setLeft('outline'));
    };
    const setDoc = (json: DocJSON, undoable: boolean) => {
      const next = editor.schema.nodeFromJSON(parseDoc(json).toJSON());
      const tr = editor.state.tr.setMeta(CORE_OP, true).setMeta('addToHistory', undoable);
      view.dispatch(replaceDifference(undoable ? closeHistory(tr) : tr, next));
    };
    /** The panel field that is being typed in, and the undo step it belongs to. */
    let typing = { field: '', step: 0, at: 0 };
    return {
      setLeft(tool: LeftTool) {
        setFull(false);
        setLeft(tool);
      },
      openRight(tool: RightTool | null, itemId?: string) {
        if (tool) setFull(false);
        setRight({ tool, itemId: itemId ?? null });
      },
      apply(op: Op, field = '') {
        const tr = op(editor.state);
        if (!tr) return false;
        const goesOn = field !== '' && field === typing.field && tr.time - typing.at < 500;
        typing = { field, step: goesOn ? typing.step : tr.time, at: tr.time };
        // The history joins changes with the same `composition`, also those that only change marks.
        if (field) tr.setMeta('composition', typing.step);
        // Otherwise undo would also take back whatever was typed just before.
        view.dispatch(goesOn ? tr : closeHistory(tr));
        return true;
      },
      activate(sentence: { from: number }) {
        showText();
        const { tr } = editor.state;
        view.dispatch(tr.setSelection(TextSelection.create(tr.doc, sentence.from)));
        scrollTo(sentence.from);
      },
      scrollToBlock(id: string) {
        const block = findBlock(editor.state.doc, id);
        if (block) scrollTo(insideBlock(block).from);
      },
      reveal(range: { from: number; to: number }) {
        showText();
        scrollTo(range.from);
        flashRange(view, range);
      },
      spotlight: (range: { from: number; to: number } | null) => setSpotlight(view, range),
      snapshot: async (reason: string, name?: string) =>
        void (await createVersion(initial.id, editor.getJSON(), reason, name ?? null)),
      replaceDoc: (json: DocJSON) => setDoc(json, true),
      flush: () => autosave.current!.flush(),
      showText,
      /** For text that came from another tab: not something to undo here. */
      follow(json: DocJSON) {
        if (!editor.isDestroyed) setDoc(json, false);
        return editor.state.doc;
      },
    };
  }, [editor, initial.id]);

  useEffect(() => {
    const saver = new Autosave(
      initial,
      editor.state.doc,
      {
        onState: setSaveState,
        load: (latest) => actions.follow(latest.doc),
        onConflict: () =>
          toast('This essay was changed in another tab. The text from this tab is kept in Versions.', {
            tone: 'error',
            action: { label: 'Show versions', onSelect: () => actions.openRight('versions') },
          }),
      },
      recovered,
    );
    autosave.current = saver;
    if (recovered) {
      toast('Recovered text from a tab that closed before saving.');
      void saver.flush();
    }

    setLeaveGuard(async () => {
      await picturesInserted();
      return (
        (await saver.flush()) ||
        confirm({
          title: 'Leave without saving?',
          body: saver.hasDraft
            ? 'The last changes could not be saved. This browser keeps a copy and tries again when you open the essay.'
            : 'The last changes could not be saved. They are lost if you leave now.',
          confirmLabel: 'Leave',
          danger: !saver.hasDraft,
        })
      );
    });
    const onHide = () => document.visibilityState === 'hidden' && saver.flushOnHide();
    const onPageHide = () => saver.flushOnHide();
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (saver.dirty) {
        saver.flushOnHide();
        if (saver.failing) event.preventDefault();
      }
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
      setLeaveGuard(null);
      saver.leave();
    };
  }, [actions, editor, initial, recovered]);

  useEffect(() => autosave.current?.stored(essay), [essay]);

  useEffect(() => {
    // On a phone this would open the keyboard just to read.
    const reading = editor.state.doc.textContent && matchMedia('(max-width: 820px)').matches;
    if (!reading) editor.view.focus();
  }, [editor]);

  useEffect(() => {
    if (!blockId) return;
    const block = findBlock(editor.state.doc, blockId);
    if (block) actions.reveal(insideBlock(block));
    else toast('That passage is no longer in the essay.');
  }, [actions, blockId, editor]);

  const getView = useCallback(() => editor.view, [editor]);
  const leaveFull = useCallback(() => setFull(false), []);
  const { centred, setCentred, scrollToCursor: scroll } = useFullScreen(getView, isFull, leaveFull);
  useEffect(() => void (scrollToCursor.current = scroll));
  function goFull(on: boolean) {
    if (on) actions.showText();
    setFull(on);
  }

  const full = { on: isFull, set: goFull, centred, setCentred };
  const workspace: Workspace = { ...actions, essay, editor, left, right: right.tool, rightItemId: right.itemId, saveState, full };
  useWorkspaceShortcuts(workspace);

  return (
    <WorkspaceContext value={workspace}>
      <div className="workspace" data-tool={left} data-full={isFull ? (centred ? 'centred' : 'plain') : undefined} data-plain-topics={essay.settings.outlineColors ? undefined : ''}>
        <TopBar />
        <LeftRail />
        {left === 'board' ? <Corkboard /> : <ToolPanel />}
        <main className="sheet">
          {essay.trashedAt !== null && (
            <div className="sheet-notice" role="alert">
              This essay was moved to the trash.
              <Button onClick={() => restoreEssay(essay.id)}>Restore it</Button>
            </div>
          )}
          <EditorContent editor={editor} className="sheet-text" />
          <ProduceTools />
          <CommentHighlights />
          <GoalIndicator />
        </main>
        <RightPanel />
        <RightRail />
      </div>
    </WorkspaceContext>
  );
}

const TOOL_KEYS: Record<string, LeftTool> = { KeyL: 'outline', KeyP: 'produce', KeyW: 'rewrite', KeyR: 'reorder' };

function useWorkspaceShortcuts(ws: Workspace): void {
  const latest = useRef(ws);
  useEffect(() => void (latest.current = ws));

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // AltGr reports Ctrl+Alt on Windows, where it types letters such as "ł".
      if (!event.altKey || event.getModifierState('AltGraph') || isDialogOpen()) return;
      const { current: ws } = latest;
      const run = (action: () => void) => {
        event.preventDefault();
        event.stopPropagation();
        action();
      };
      // `code`, because Alt changes `key` to a special character on a Mac.
      const { code } = event;
      if (event.ctrlKey && !event.shiftKey && TOOL_KEYS[code]) return run(() => ws.setLeft(TOOL_KEYS[code]));
      if (event.ctrlKey && !event.shiftKey && code === 'KeyF') return run(() => !event.repeat && ws.full.set(!ws.full.on));
      if (event.ctrlKey && !event.shiftKey && code === 'KeyE') return run(() => {
        ws.showText();
        ws.editor.view.focus();
      });
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && code === 'KeyO') {
        return run(() => {
          ws.showText();
          ws.apply((s) => addTopic(s, { afterBlockId: topBlock(s.selection)?.attrs.id }));
          ws.editor.commands.focus();
        });
      }
      // The corkboard hides the sentence that these are about.
      if (ws.left !== 'board' && event.shiftKey && !event.ctrlKey && !event.metaKey && ['KeyL', 'KeyN', 'KeyM'].includes(code)) {
        const { doc, selection } = ws.editor.state;
        const sentence = sentenceAt(doc, selection.head);
        if (!sentence) return;
        return run(() => {
          // Held down, it would go on with the next sentence.
          if (event.repeat) return;
          if (code === 'KeyL') void saveForLater(ws, { sentences: [sentence] }).then(() => keepFocus(ws.editor));
          else if (code === 'KeyN') void addNote(ws, { sentences: [sentence] });
          else toggleReview(ws, [sentence]);
        });
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);
}
