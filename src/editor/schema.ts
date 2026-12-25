import { getSchema, type JSONContent } from '@tiptap/core';
import type { Mark, Node } from '@tiptap/pm/model';
import { newId } from '../core/id';
import { withoutUnsafeLinks } from '../core/links';
import { parseInline } from '../core/rewrites';
import { isRewrite } from '../core/sentences';
import { draftExtensions } from './extensions';

export type DocJSON = JSONContent;

export const schema = getSchema(draftExtensions());

export const emptyDoc = (): DocJSON => ({ type: 'doc', content: [{ type: 'paragraph', attrs: { id: newId() } }] });

/** A comment or rewrite that no panel can show is dropped, and a damaged variant is emptied. The text they cover stays. */
function healed(mark: Mark): Mark[] {
  if (mark.type.name === 'comment') return mark.attrs.id && typeof mark.attrs.id === 'string' ? [mark] : [];
  if (mark.type.name !== 'rewrite') return [mark];
  if (!isRewrite(mark.attrs)) return [];
  const variants = mark.attrs.variants.map((v) => (parseInline(schema, v) ? v : []));
  return [mark.type.create({ ...mark.attrs, variants })];
}

/**
 * Reads stored or imported document JSON. Throws when it does not fit the schema, so a damaged
 * document is reported instead of opening empty and being saved over. Drops unsafe links and marks
 * with damaged data, and gives blocks without an id, or with one already used, a new id.
 */
export function parseDoc(json: DocJSON): Node {
  const seen = new Set<string>();
  const withIds = (node: Node): Node => {
    if (node.isInline) return node.mark(node.marks.flatMap(healed));
    let { attrs } = node;
    if ('id' in attrs) {
      if (!attrs.id || seen.has(attrs.id)) attrs = { ...attrs, id: newId() };
      seen.add(attrs.id);
    }
    const children: Node[] = [];
    node.forEach((child) => children.push(withIds(child)));
    return node.type.create(attrs, children, node.marks);
  };
  const doc = schema.nodeFromJSON(json);
  doc.check();
  return withIds(doc.copy(withoutUnsafeLinks(doc.content)));
}
