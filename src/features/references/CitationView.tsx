import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { useContext } from 'react';
import { WorkspaceContext } from '../../workspace/context';
import { useEnterOnAtom } from './atoms';
import { CitationLabel } from './CitationLabel';

/** Clicking a citation in the essay, or Enter on it, opens it in the References panel. In a note it is only shown. */
export function CitationView({ node, selected, editor }: NodeViewProps) {
  const ws = useContext(WorkspaceContext);
  const open = () => {
    if (ws?.editor === editor) ws.openRight('references');
  };
  useEnterOnAtom(editor, selected, open);

  return (
    <NodeViewWrapper as="span" className={selected ? 'citation is-selected' : 'citation'} onClick={open}>
      <CitationLabel refIds={node.attrs.refIds} locator={node.attrs.locator} />
    </NodeViewWrapper>
  );
}
