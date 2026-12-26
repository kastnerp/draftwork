import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useRef } from 'react';
import { setImageText } from '../../core/images';
import { getImage } from '../../db/images';
import { IconButton, useDraft } from '../../ui';
import './images.css';

/** A picture in the text, with its caption under it. The description shows while the picture is in use. */
export function ImageView({ node, selected, editor, getPos, deleteNode }: NodeViewProps) {
  const { imageId, caption, alt } = node.attrs as { imageId: string; caption: string; alt: string };
  /** Null while it loads. */
  const image = useLiveQuery(() => getImage(imageId), [imageId], null);
  /** Everything typed in one visit to a field is one undo step. */
  const step = useRef(0);

  function save(text: { caption?: string; alt?: string }) {
    const pos = getPos();
    const tr = pos === undefined ? null : setImageText(editor.state, pos, text);
    if (tr) editor.view.dispatch(tr.setMeta('composition', step.current));
  }
  const oneLine = (text: string) => text.replace(/\s*\n\s*/g, ' ');
  const captionField = useDraft(caption, (text) => save({ caption: oneLine(text) }));
  const altField = useDraft(alt, (text) => save({ alt: oneLine(text) }));

  return (
    <NodeViewWrapper as="figure" className={selected ? 'image is-selected' : 'image'} onFocus={() => (step.current = Date.now())}>
      {image ? (
        <img src={image.src} width={image.width} height={image.height} alt={alt || caption} draggable={false} />
      ) : (
        image === undefined && <p className="image-missing">This picture is not in this browser.</p>
      )}
      {editor.isEditable ? (
        <>
          <textarea className="image-caption" rows={1} aria-label="Caption" placeholder="Add a caption" {...captionField} />
          <div className="image-more">
            <label className="field">
              Description for people who cannot see the picture
              <input className="input" {...altField} />
            </label>
            <IconButton icon="trash" label="Remove picture" onClick={deleteNode} />
          </div>
        </>
      ) : (
        caption && <figcaption>{caption}</figcaption>
      )}
    </NodeViewWrapper>
  );
}
