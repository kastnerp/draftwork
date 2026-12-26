import type { Node } from '@tiptap/pm/model';
import type { Run } from '../references/styles';
import type { Manuscript } from './manuscript';

/** Outermost first. Markdown has no underline of its own, so it uses the HTML tag that most readers accept. */
const MARKS = ['link', 'bold', 'italic', 'underline'] as const;
type MarkName = (typeof MARKS)[number];
const OPEN: Record<Exclude<MarkName, 'link'>, [string, string]> = { bold: ['**', '**'], italic: ['*', '*'], underline: ['<u>', '</u>'] };

const escape = (text: string) => text.replace(/[\\`*_[\]<~]|&(?=#?\w+;)/g, '\\$&');
/** What would turn a line into a heading, list, quote or rule. */
const escapeStart = (line: string) => line.replace(/^(\s*)([#>+=-])/, '$1\\$2').replace(/^(\s*\d+)([.)])(?=\s|$)/, '$1\\$2');
const target = (url: string) => (/[()\s]/.test(url) ? `<${url.replace(/[<>\s]/g, encodeURIComponent)}>` : url);

interface Piece {
  text: string;
  marks: Partial<Record<MarkName, string>>;
}

/** Marks may not begin or end at a space, so spaces at the edge of a marked stretch lose that mark. */
function tighten(pieces: Piece[]): Piece[] {
  const parts = pieces.flatMap(({ text, marks }) => (text.match(/^\s+|\s+$|\S(?:.*\S)?/gs) ?? []).map((t) => ({ text: t, marks })));
  return parts.map((part, i) => {
    if (part.text.trim()) return part;
    const before = parts.slice(0, i).findLast((p) => p.text.trim())?.marks ?? {};
    const after = parts.slice(i + 1).find((p) => p.text.trim())?.marks ?? {};
    const marks = Object.fromEntries(Object.entries(part.marks).filter(([k, v]) => before[k as MarkName] === v && after[k as MarkName] === v));
    return { text: part.text, marks };
  });
}

interface Part {
  text: string;
  /** Set for asterisks that begin or end emphasis. */
  stars?: 'open' | 'close';
}

/**
 * Asterisks between punctuation and a letter, as in "**Note:**this", point the wrong way for Markdown.
 * With the letter written as an entity, which begins and ends in punctuation, they work both ways.
 */
function freeStars(parts: Part[]): void {
  const entity = (letter: string) => `&#${letter.codePointAt(0)};`;
  parts.forEach(({ stars }, i) => {
    if (!stars) return;
    const before = parts.slice(0, i).findLast((p) => !p.stars);
    const after = parts.slice(i).find((p) => !p.stars);
    if (!before || !after) return;
    if (stars === 'close' && /[\p{P}\p{S}]$/u.test(before.text)) after.text = after.text.replace(/^[^\s\p{P}\p{S}]/u, entity);
    if (stars === 'open' && /^[\p{P}\p{S}]/u.test(after.text)) before.text = before.text.replace(/[^\s\p{P}\p{S}]$/u, entity);
  });
}

function write(pieces: Piece[]): string {
  const out: Part[] = [];
  let open: [MarkName, string][] = [];
  const mark = (name: Exclude<MarkName, 'link'>, stars: 'open' | 'close') =>
    out.push({ text: OPEN[name][stars === 'open' ? 0 : 1], stars: name === 'underline' ? undefined : stars });
  const close = (keep: number) => {
    for (const [name, value] of open.slice(keep).reverse()) {
      if (name === 'link') out.push({ text: `](${target(value)})` });
      else mark(name, 'close');
    }
    open = open.slice(0, keep);
  };
  tighten(pieces).forEach(({ text, marks }, i, all) => {
    let keep = 0;
    while (keep < open.length && marks[open[keep][0]] === open[keep][1]) keep++;
    close(keep);
    const reach = (name: MarkName) => {
      let end = i;
      while (all[end]?.marks[name] === marks[name]) end++;
      return end;
    };
    // Never in front of a space, where it would not count as a mark.
    const missing = MARKS.filter((m) => text.trim() && marks[m] !== undefined && !open.some(([name]) => name === m));
    // The mark that goes on longest opens first, so the others can close inside it.
    for (const name of missing.sort((a, b) => reach(b) - reach(a))) {
      if (name === 'link') out.push({ text: '[' });
      else mark(name, 'open');
      open.push([name, marks[name]!]);
    }
    out.push({ text });
  });
  close(0);
  freeStars(out);
  return out.map((part) => part.text).join('');
}

const runPieces = (runs: Run[], marks: Piece['marks'] = {}): Piece[] =>
  runs.map(({ text, italic }) => ({ text: escape(text), marks: italic ? { ...marks, italic: '' } : marks }));

export function writeMarkdown({ title, blocks, cite, bibliography, pictures }: Manuscript): string {
  const footnotes: string[] = [];

  function inline(block: Node, lineBreak: string): string {
    const pieces: Piece[] = [];
    block.forEach((node) => {
      const marks = Object.fromEntries(node.marks.map((m) => [m.type.name, m.type.name === 'link' ? (m.attrs.href as string) : '']));
      if (node.isText) pieces.push({ text: escape(node.text!), marks });
      else if (node.type.name === 'hardBreak') pieces.push({ text: lineBreak, marks: {} });
      else if (node.type.name === 'citation') pieces.push(...runPieces(cite(node), marks));
      else if (node.type.name === 'footnote') pieces.push({ text: `[^${footnotes.push(node.attrs.text)}]`, marks });
    });
    // A line break with nothing behind it would leave its backslash as text.
    return write(pieces).replace(/(?:\\\n\s*)+$/, '').trim().split('\n').map(escapeStart).join('\n');
  }

  const children = (node: Node) => Array.from({ length: node.childCount }, (_, i) => node.child(i));
  const indent = (text: string, first: string) => {
    const pad = ' '.repeat(first.length);
    return first + text.split('\n').map((line, i) => (i && line ? pad + line : line)).join('\n');
  };

  const listKind = (node?: Node) => (node?.type.name === 'orderedList' ? 'numbers' : /List$/.test(node?.type.name ?? '') ? 'bullets' : null);

  /** Neighbouring lists take turns with two kinds of marker, or they would be read as one list. */
  function writeAll(nodes: Node[]): string[] {
    let other = false;
    return nodes.map((node, i) => {
      other = !other && !!listKind(node) && listKind(node) === listKind(nodes[i - 1]);
      return block(node, other);
    });
  }

  function block(node: Node, other: boolean): string {
    const bullet = other ? '* ' : '- ';
    switch (node.type.name) {
      case 'heading':
        // Without the backslash, a "#" at the end closes the heading and is left out.
        return `${'#'.repeat(node.attrs.level)} ${inline(node, ' ').replace(/(\s)(#+)$/, '$1\\$2')}`;
      case 'image': {
        // The picture itself is in the file, which keeps it one file. The caption is the line below.
        const { imageId, caption, alt } = node.attrs;
        const image = pictures.get(imageId);
        return [image && `![${escape(alt)}](${image.src})`, caption && `*${escape(caption)}*`].filter(Boolean).join('\\\n');
      }
      case 'paragraph':
        return inline(node, '\\\n');
      case 'blockquote':
        return blocksOf(node).split('\n').map((line) => (line ? `> ${line}` : '>')).join('\n');
      case 'bulletList':
        return children(node).map((item) => indent(blocksOf(item), bullet)).join('\n');
      case 'orderedList':
        return children(node).map((item, i) => indent(blocksOf(item), `${(node.attrs.start ?? 1) + i}${other ? ')' : '.'} `)).join('\n');
      case 'taskList':
        return children(node).map((item) => indent(`[${item.attrs.checked ? 'x' : ' '}] ${blocksOf(item)}`, bullet)).join('\n');
      default:
        return inline(node, '\\\n');
    }
  }
  const blocksOf = (node: Node) => writeAll(children(node)).join('\n\n');

  const parts = [`# ${escape(title)}`, ...writeAll(blocks)];
  if (bibliography.entries.length) parts.push(`## ${bibliography.heading}`, ...bibliography.entries.map((e) => escapeStart(write(runPieces(e)))));
  parts.push(...footnotes.map((text, i) => `[^${i + 1}]: ${escape(text)}`));
  return `${parts.join('\n\n')}\n`;
}
