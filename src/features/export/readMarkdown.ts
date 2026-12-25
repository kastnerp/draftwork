import { newId } from '../../core/id';
import { normalizeLink } from '../../core/links';
import type { DocJSON } from '../../editor/schema';

export interface ImportedText {
  /** From a leading level-one heading, or null. */
  title: string | null;
  doc: DocJSON;
  /** Data URLs or files, by the id the text gives them. One that found no place in the text is here too. */
  pictures: Map<string, string | File>;
}

export type Mark = NonNullable<DocJSON['marks']>[number];

/* Blocks. HTML, tables and code have no place in the document model: their text is kept as it stands. */

const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+|$)/;
const QUOTE = /^ {0,3}> ?/;
const QUOTES = /^(?: {0,3}> ?)+/;
const NOTE = /^ {0,3}\[\^([^\]\s]+)\]:[ \t]*/;
/** A picture inside the text. Not every one is in base64: drawings are often written out, up to the sign that closes them. */
const WRITTEN = 'data:image/(?![\\w.+;=-]*;base64,)[\\w.+;=-]+,';
const UNTIL = (stop: string) => `(?:[^\\s"\`()<>[\\]\\\\${stop}]|\\([^\\s"\`()<>[\\]\\\\${stop}]*\\))+`;
const DATA = new RegExp(`data:image/[\\w.+;=-]+;base64,[\\w+/=]+|"${WRITTEN}[^"<>\\\\\\n]+|[(<]${WRITTEN}${UNTIL('')}|${WRITTEN}${UNTIL("'")}`, 'gi');
/** Stands for a data address while the text is read. */
const PICTURE = 'draftwork-picture:([\\da-f-]{36})';
/** "[image1]: <data:...>" at the end of the file, which "![][image1]" in the text refers to. */
const NAMED_PICTURE = new RegExp(`^ {0,3}\\[(?!\\^)([^\\]]+)\\]:\\s*<?${PICTURE}>?(?:\\s+["'(].*)?\\s*$`);
/** A ">" inside quotes does not end it, unless a quote is left open. */
const HTML_PICTURES = [/^<img\s(?:"[^"]*"|'[^']*'|[^>"'])*>/i, new RegExp(`^<img\\s[^>]*${PICTURE}[^>]*>`, 'i')];
const htmlPicture = (text: string) =>
  /^<img\s/i.test(text) && text.includes('draftwork-picture:') ? (HTML_PICTURES.map((form) => text.match(form)).find((hit) => hit?.[0].match(PICTURE)) ?? null) : null;
/** In code an address is text, however long. */
const inCode = (code: string) => code.replaceAll('draftwork-picture:', 'draftwork-address:');
/** Longer addresses outside of code are pictures that could not be placed, not something to read. */
const READABLE = 200;
/** Square brackets keep these names apart from those of footnotes. */
const pictureName = (name: string) => `[${name.trim().toLowerCase()}]`;
const blank = (line: string) => !line.trim();
const indentOf = (line: string) => line.match(/^ */)![0].length;

export function readMarkdown(text: string): ImportedText {
  const pictures = new Map<string, string>();
  // Taken out first: a picture can be millions of characters long.
  const light = text.replace(DATA, (hit) => {
    const id = newId();
    const src = hit.replace(/^["(<]/, '');
    pictures.set(id, src);
    return `${hit.slice(0, hit.length - src.length)}draftwork-picture:${id}`;
  });
  const lines = light.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
  const notes = new Map<string, string>();
  const body = takeNotes(lines, notes);
  const shown = new Set<string>();
  const json = JSON.stringify(readBlocks(body, notes)).replace(/draftwork-(picture|address):([\da-f-]{36})/g, (all, kind, id) => {
    const src = pictures.get(id);
    if (src === undefined) return all;
    if (kind === 'picture' && src.length > READABLE) return '';
    shown.add(id);
    return JSON.stringify(src).slice(1, -1);
  });
  for (const id of shown) pictures.delete(id);
  // Where an address was taken out, an empty text may be left, which the document cannot hold.
  const content: DocJSON[] = joinTexts(JSON.parse(json, (key, value) => (key === 'content' ? joinTexts(value) : value)));
  // A picture may stand above the title, or at the start of it.
  const at = content.findIndex((node) => node.type !== 'image');
  const title = content[at]?.type === 'heading' && content[at].attrs!.level === 1 ? textOf(content[at]) : null;
  if (title) content.splice(at, 1);
  return { title, doc: { type: 'doc', content: content.length ? content : [paragraph([])] }, pictures };
}

const joinTexts = (nodes: DocJSON[]) => joinText(nodes.map((node) => ({ node, marks: node.marks ?? [] })));
const textOf = (node: DocJSON): string => node.text ?? node.attrs?.alt ?? (node.content ?? []).map(textOf).join('');
const paragraph = (content: DocJSON[]): DocJSON => ({ type: 'paragraph', attrs: { id: newId() }, content });

/**
 * Collects "[^1]: text" definitions, with indented lines that go on, and named pictures, and returns the
 * other lines. A footnote nothing refers to stays in the text, so its words are not lost.
 */
function takeNotes(lines: string[], notes: Map<string, string>): string[] {
  const used = new Set(lines.flatMap((line) => [...line.matchAll(/\[\^([^\]\s]+)\](?!:)/g)].map((m) => m[1])));
  const rest: string[] = [];
  const texts: [string, string][] = [];
  let fenced = false;
  for (let i = 0; i < lines.length; i++) {
    const plain = (at: number) => (lines[at] ?? '').replace(QUOTES, '');
    if (FENCE.test(plain(i))) fenced = !fenced;
    let picture = !fenced && plain(i).match(NAMED_PICTURE);
    // The address may stand on the next line.
    if (!fenced && !picture && /\]:\s*$/.test(plain(i)) && (picture = `${plain(i)} ${plain(i + 1)}`.match(NAMED_PICTURE))) i++;
    if (picture) {
      const name = pictureName(picture[1]);
      if (!notes.has(name)) notes.set(name, picture[2]);
      continue;
    }
    const hit = !fenced && lines[i].match(NOTE);
    if (!hit || !used.has(hit[1])) {
      rest.push(lines[i]);
      continue;
    }
    const parts = [lines[i].slice(hit[0].length)];
    while (i + 1 < lines.length && (/^ {2,}\S/.test(lines[i + 1]) || (blank(lines[i + 1]) && /^ {4}\S/.test(lines[i + 2] ?? '')))) parts.push(lines[++i].trim());
    texts.push([hit[1], parts.join(' ')]);
  }
  // Footnotes hold plain text here. Read last, because a picture may get its name further down.
  const pictures = new Map(notes);
  for (const [name, text] of texts) notes.set(name, textOf({ content: readInline(text, pictures) }).replace(/\s+/g, ' ').trim());
  return rest;
}

function readBlocks(lines: string[], notes: Map<string, string>): DocJSON[] {
  const out: DocJSON[] = [];
  const inline = (text: string) => readInline(text, notes);
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (blank(line) || RULE.test(line)) {
      i++;
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      out.push(...withPictures(inline(heading[2] ?? ''), (content) => ({ type: 'heading', attrs: { id: newId(), level: Math.min(heading[1].length, 3) }, content })));
      i++;
      continue;
    }

    const fence = line.match(FENCE)?.[1];
    if (fence) {
      const code: string[] = [];
      for (i++; i < lines.length && !(lines[i].trim().startsWith(fence) && !lines[i].trim().slice(fence.length).replaceAll(fence[0], '')); i++) code.push(inCode(lines[i]));
      i++;
      if (code.some((l) => l.trim())) out.push(paragraph(withBreaks(code.map((l) => (l ? [{ type: 'text', text: l }] : [])))));
      continue;
    }

    if (QUOTE.test(line)) {
      const inner: string[] = [];
      // A line without ">" goes on with the quoted paragraph, unless it starts something else.
      for (; i < lines.length && (QUOTE.test(lines[i]) || (!blank(lines[i]) && !startsBlock(lines[i]) && !blank(inner[inner.length - 1]))); i++) inner.push(lines[i].replace(QUOTE, ''));
      const content = readBlocks(inner, notes);
      if (content.length) out.push({ type: 'blockquote', attrs: { id: newId() }, content });
      continue;
    }

    if (ITEM.test(line)) {
      const kind = markerKind(line);
      const items: string[][] = [];
      while (i < lines.length && ITEM.test(lines[i]) && !RULE.test(lines[i]) && markerKind(lines[i]) === kind) {
        const [marker, , , gap] = lines[i].match(ITEM)!;
        // More than four spaces behind the marker are code in Markdown; here they are just spaces.
        const width = marker.length - gap.length + Math.min(gap.length || 1, 4);
        const item = [lines[i++].slice(marker.length)];
        while (i < lines.length) {
          if (blank(lines[i])) {
            const next = lines.findIndex((l, at) => at > i && !blank(l));
            if (next < 0 || indentOf(lines[next]) < width) break;
          } else if (indentOf(lines[i]) < width && (startsBlock(lines[i]) || blank(item[item.length - 1]))) break;
          item.push(lines[i].slice(Math.min(indentOf(lines[i]), width)));
          i++;
        }
        items.push(item);
        // Blank lines between two items of one list.
        const next = lines.findIndex((l, at) => at >= i && !blank(l));
        if (next > i && ITEM.test(lines[next]) && !RULE.test(lines[next]) && markerKind(lines[next]) === kind) i = next;
      }
      out.push(readList(items, line, notes));
      continue;
    }

    const text = [line.trimStart()];
    for (i++; i < lines.length && !blank(lines[i]) && !interrupts(lines[i]); i++) {
      if (/^ {0,3}(=+|-+)\s*$/.test(lines[i])) break;
      text.push(lines[i].trimStart());
    }
    const underline = lines[i]?.match(/^ {0,3}(=+|-+)\s*$/)?.[1];
    const content = inline(text.join('\n').trimEnd());
    if (underline) i++;
    out.push(...withPictures(content, underline ? (text) => ({ type: 'heading', attrs: { id: newId(), level: underline[0] === '=' ? 1 : 2 }, content: text }) : paragraph));
  }
  return out;
}

/** Pictures are blocks here, so the text before and after one becomes a block of its own. */
function withPictures(content: DocJSON[], block: (content: DocJSON[]) => DocJSON): DocJSON[] {
  if (!content.some((node) => node.type === 'image')) return content.length ? [block(content)] : [];
  const [picture, line, caption] = content;
  // The way captions are exported: a line of their own in italics.
  if (content.length === 3 && picture.type === 'image' && line.type === 'hardBreak' && caption.text && JSON.stringify(caption.marks) === '[{"type":"italic"}]') {
    return [{ type: 'image', attrs: { ...picture.attrs, caption: caption.text } }];
  }
  const at = content.findIndex((node) => node.type === 'image');
  const before = trimmed(content.slice(0, at));
  return [...(before.length ? [block(before)] : []), { type: 'image', attrs: content[at].attrs }, ...withPictures(trimmed(content.slice(at + 1)), block)];
}

/** Without the spaces and line breaks that stood next to a picture. */
function trimmed(content: DocJSON[]): DocJSON[] {
  const isGap = (node: DocJSON) => node.type === 'hardBreak' || (node.type === 'text' && !node.text!.trim());
  const part = content.slice(content.findIndex((node) => !isGap(node)), content.findLastIndex((node) => !isGap(node)) + 1);
  if (part[0]?.text) part[0].text = part[0].text.trimStart();
  const last = part[part.length - 1];
  if (last?.text) last.text = last.text.trimEnd();
  return part;
}

const markerKind = (line: string) => line.match(ITEM)![2].replace(/\d+/, '1');
const startsBlock = (line: string) => HEADING.test(line) || RULE.test(line) || FENCE.test(line) || QUOTE.test(line) || ITEM.test(line);
/** Only a list that starts at 1 and has text may follow a paragraph without a blank line: "in\n1984. Then" is prose. */
const interrupts = (line: string) => startsBlock(line) && (!ITEM.test(line) || RULE.test(line) || /^ {0,3}(?:[-*+]|1[.)]) +\S/.test(line));

function readList(items: string[][], firstLine: string, notes: Map<string, string>): DocJSON {
  const number = firstLine.trimStart().match(/^\d+/)?.[0];
  const tasks = !number && items.every((item) => /^\[[ xX]\] /.test(item[0]));
  const content = items.map((item): DocJSON => {
    const checked = /^\[[xX]\]/.test(item[0]);
    const blocks = readBlocks(tasks ? [item[0].slice(4), ...item.slice(1)] : item, notes);
    // An item has to begin with a paragraph.
    if (blocks[0]?.type === 'heading') blocks[0] = paragraph(blocks[0].content!);
    else if (blocks[0]?.type !== 'paragraph') blocks.unshift(paragraph([]));
    return { type: tasks ? 'taskItem' : 'listItem', attrs: tasks ? { id: newId(), checked } : { id: newId() }, content: blocks };
  });
  if (number) return { type: 'orderedList', attrs: { id: newId(), start: Number(number) }, content };
  return { type: tasks ? 'taskList' : 'bulletList', attrs: { id: newId() }, content };
}

const withBreaks = (lines: DocJSON[][]): DocJSON[] => lines.flatMap((line, i) => (i ? [{ type: 'hardBreak' }, ...line] : line));

/* Text inside a block */

interface Token {
  node?: DocJSON;
  marks: Mark[];
  /** A run of "*" or "_" that may open or close emphasis. */
  run?: { char: string; count: number; size: number; opens: boolean; closes: boolean };
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', copy: '©', mdash: '—', ndash: '–', hellip: '…' };

function entity(name: string): string | null {
  if (name[0] !== '#') return ENTITIES[name] ?? null;
  const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : null;
}

export function readInline(text: string, notes: Map<string, string>): DocJSON[] {
  return toNodes(tokenize(text, notes, true));
}

function tokenize(text: string, notes: Map<string, string>, links: boolean): Token[] {
  const tokens: Token[] = [];
  const add = (value: string) => {
    const last = tokens[tokens.length - 1];
    if (last?.node?.type === 'text' && !last.marks.length) last.node.text += value;
    else if (value) tokens.push({ node: { type: 'text', text: value }, marks: [] });
  };
  const addPicture = (imageId: string, label = '') =>
    tokens.push({ node: { type: 'image', attrs: { id: newId(), imageId, alt: textOf({ content: readInline(label, notes) }).trim() } }, marks: [] });
  let underline = -1;
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    let hit: RegExpMatchArray | null;
    let picture: string | undefined;

    if ((hit = rest.match(/^(?: {2,}|\\)\n */))) tokens.push({ node: { type: 'hardBreak' }, marks: [] });
    else if ((hit = rest.match(/^ *\n */))) add(' ');
    else if ((hit = rest.match(/^\\([!-/:-@[-`{-~])/))) add(hit[1]);
    else if ((hit = rest.match(/^&(#\d{1,7}|#[xX][\da-fA-F]{1,6}|[a-zA-Z]+);/)) && entity(hit[1]) !== null) add(entity(hit[1])!);
    else if ((hit = rest.match(/^(`+)(?!`)([\s\S]*?[^`])\1(?!`)/))) add(inCode(hit[2].replace(/\n/g, ' ').replace(/^ (.*\S.*) $/, '$1')));
    else if ((hit = rest.match(/^\[\^([^\]\s]+)\]/)) && notes.has(hit[1])) tokens.push({ node: { type: 'footnote', attrs: { text: notes.get(hit[1]) } }, marks: [] });
    else if (links && (hit = rest.match(/^<([a-z][a-z0-9+.-]*:[^\s<>]*|[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)>/i)) && normalizeLink(hit[1])) {
      tokens.push({ node: { type: 'text', text: hit[1] }, marks: [{ type: 'link', attrs: { href: normalizeLink(hit[1]) } }] });
    } else if ((hit = htmlPicture(rest)) && (picture = hit[0].match(PICTURE)?.[1])) addPicture(picture, hit[0].match(/\salt\s*=\s*(["'])(.*?)\1/is)?.[2]);
    else if ((hit = rest.match(/^<u>/i)) && /<\/u>/i.test(rest)) underline = tokens.push({ marks: [] });
    else if ((hit = rest.match(/^<\/u>/i)) && underline >= 0) {
      for (const token of tokens.slice(underline)) token.marks.push({ type: 'underline' });
      underline = -1;
    } else if ((hit = rest.match(/^[*_]+/))) {
      const char = hit[0][0];
      const size = rest.match(char === '*' ? /^\*+/ : /^_+/)![0].length;
      hit = [char.repeat(size)] as RegExpMatchArray;
      const [before, after] = [text[i - 1] ?? ' ', text[i + size] ?? ' '];
      const space = (c: string) => /\s/.test(c);
      const mark = (c: string) => /[\p{P}\p{S}]/u.test(c);
      const left = !space(after) && (!mark(after) || space(before) || mark(before));
      const right = !space(before) && (!mark(before) || space(after) || mark(after));
      const opens = char === '*' ? left : left && (!right || mark(before));
      const closes = char === '*' ? right : right && (!left || mark(after));
      tokens.push({ marks: [], run: { char, count: size, size, opens, closes } });
    } else {
      const link = readLink(rest, notes);
      if (link?.picture) {
        addPicture(link.picture, link.label);
        i += link.length;
        continue;
      }
      if (link && links) {
        const inner = tokenize(link.label, notes, false);
        emphasize(inner);
        const href = normalizeLink(link.url);
        // An address that is not safe to open is dropped; the words stay.
        for (const token of inner) if (href) token.marks.push({ type: 'link', attrs: { href } });
        tokens.push(...inner.map((t) => (t.run ? { node: { type: 'text', text: t.run.char.repeat(t.run.count) }, marks: t.marks } : t)));
        i += link.length;
        continue;
      }
      hit = rest.match(/^(?:[^\\\n &`[<*_!]+|[\s\S])/)!;
      add(hit[0]);
    }
    i += hit[0].length;
  }
  return tokens;
}

/**
 * "[label](url)", also with a title, and "![label](url)", which leaves its description. A picture held in the
 * file itself, also as "![label][name]" or "![name]", has its id in `picture`.
 */
function readLink(text: string, notes: Map<string, string>): { label: string; url: string; picture?: string; length: number } | null {
  const start = text.startsWith('![') ? 2 : text[0] === '[' ? 1 : 0;
  if (!start) return null;
  let depth = 1;
  let end = start;
  for (; end < text.length; end++) {
    if (text[end] === '\\') end++;
    else if (text[end] === '[') depth++;
    else if (text[end] === ']' && --depth === 0) break;
  }
  const target = text
    .slice(end + 1)
    .match(/^\(\s*(?:<([^<>\n]*)>|((?:\\.|[^\s()\\]|\((?:\\.|[^\s()\\])*\))*))(?:\s+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^()\\])*\)))?(?:\s+=\d*x\d*)?\s*\)/);
  if (depth) return null;
  const label = text.slice(start, end);
  if (!target) {
    const name = text.slice(end + 1).match(/^\[([^\]]*)\]/);
    const picture = start === 2 && notes.get(pictureName(name?.[1] || label));
    return picture ? { label, url: '', picture, length: end + 1 + (name?.[0].length ?? 0) } : null;
  }
  const url = (target[1] ?? target[2]).replace(/\\([!-/:-@[-`{-~])/g, '$1');
  const length = end + 1 + target[0].length;
  return start === 2 ? { label, url: '', picture: url.match(`^${PICTURE}`)?.[1], length } : { label, url, length };
}

/** Pairs runs of "*" and "_" the way CommonMark does and marks what is between them. */
function emphasize(tokens: Token[]): void {
  for (let at = 0; at < tokens.length; at++) {
    const closer = tokens[at].run;
    while (closer?.closes && closer.count) {
      const from = tokens.findLastIndex(({ run }, i) => {
        if (i >= at || !run?.opens || !run.count || run.char !== closer.char) return false;
        const both = run.closes || closer.opens;
        return !both || (run.size + closer.size) % 3 !== 0 || (run.size % 3 === 0 && closer.size % 3 === 0);
      });
      if (from < 0) break;
      const opener = tokens[from].run!;
      const size = opener.count > 1 && closer.count > 1 ? 2 : 1;
      for (const token of tokens.slice(from + 1, at)) {
        // Runs left between a pair are plain characters from now on.
        if (token.run) token.run.opens = token.run.closes = false;
        token.marks.push({ type: size === 2 ? 'bold' : 'italic' });
      }
      opener.count -= size;
      closer.count -= size;
    }
  }
}

function toNodes(tokens: Token[]): DocJSON[] {
  emphasize(tokens);
  return joinText(tokens.map(({ node, marks, run }) => ({ node: run ? { type: 'text', text: run.char.repeat(run.count) } : node, marks })));
}

/** Nodes with their marks, where neighbouring text with the same marks is one node, as the document model wants it. */
export function joinText(items: { node?: DocJSON; marks: Mark[] }[]): DocJSON[] {
  const nodes: DocJSON[] = [];
  for (const { node: next, marks } of items) {
    if (!next || (next.type === 'text' && !next.text)) continue;
    const unique = marks.filter((m, i) => marks.findIndex((other) => other.type === m.type) === i).sort((a, b) => (a.type < b.type ? -1 : 1));
    const last = nodes[nodes.length - 1];
    if (next.type === 'text' && last?.type === 'text' && JSON.stringify(last.marks ?? []) === JSON.stringify(unique)) last.text += next.text!;
    else nodes.push(unique.length ? { ...next, marks: unique } : { ...next });
  }
  return nodes;
}
