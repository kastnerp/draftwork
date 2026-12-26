import { useEditorState } from '@tiptap/react';
import { useContext } from 'react';
import { useCitationStyle, WorkspaceContext } from '../../workspace/context';
import { citedIds } from './atoms';
import { Runs } from './Runs';
import { formatCitation } from './styles';
import { useReferences } from './useReferences';

const sameIds = (a: string[], b: string[] | null) => a === b || a.join() === b?.join();

/** In-text form of a citation. Also used outside the editor, so take the style from `useCitationStyle`. */
export function CitationLabel({ refIds, locator }: { refIds: string[]; locator: string }) {
  const style = useCitationStyle();
  const editor = useContext(WorkspaceContext)?.editor ?? null;
  const references = useReferences();
  const inEssay = useEditorState({ editor, selector: (s) => (s.editor ? citedIds(s.editor.state.doc) : []), equalityFn: sameIds });

  if (!references) return '(…)';
  const byId = new Map(references.map((r) => [r.id, r]));
  const find = (ids: string[]) => ids.map((id) => byId.get(id));
  return <Runs runs={formatCitation(style, find(refIds), locator, find(inEssay ?? []).filter((r) => r !== undefined))} />;
}
