import type { Node } from '@tiptap/pm/model';

/** A word or a sign, with the space before it. Citations, notes and pictures are one token each. */
export interface Token {
  key: string;
  text: string;
  isWord: boolean;
  /** Set for everything that is not plain text. */
  node?: Node;
}

export type Change = 'same' | 'added' | 'removed';
export interface Part {
  change: Change;
  tokens: Token[];
}

/** One paragraph, heading, topic or picture. */
export interface Row {
  type: string;
  /** Whether the paragraph itself is new or gone. With words that stayed, it was split off or joined to the one before. */
  change: Change;
  moved: boolean;
  parts: Part[];
}

export interface Comparison {
  rows: Row[];
  /** Counted as in the word count: without topics, citations and footnotes. */
  added: number;
  removed: number;
  moved: number;
}

const BREAK = '\n';
/**
 * shortcut: beyond this many differences in one passage, all of it counts as replaced; a diff in linear memory would
 * lift that. Passages end at every paragraph that is in both texts, so only a text pasted over in full comes near.
 */
const LIMIT = 2000;

interface Block {
  id: string;
  text: string;
  tokens: Token[];
}

function blocksOf(doc: Node): Block[] {
  const blocks: Block[] = [];
  doc.descendants((node) => {
    const isPicture = node.type.name === 'image';
    if (!node.isTextblock && !isPicture) return true;
    const tokens: Token[] = [{ key: BREAK, text: '', isWord: false, node }];
    const atom = (inline: Node) => tokens.push({ key: JSON.stringify([inline.type.name, { ...inline.attrs, id: null }]), text: '', isWord: false, node: inline });
    if (isPicture) atom(node);
    // Styles and comments cut the text into pieces, also inside a word.
    let run = '';
    const endRun = () => {
      for (const [text, , word] of run.matchAll(/\s*(([\p{L}\p{N}\p{M}]+(?:['’.,-][\p{L}\p{N}\p{M}]+)*)|\S)/gu)) {
        tokens.push({ key: text.trim(), text, isWord: word !== undefined && node.type.name !== 'outlineTopic' });
      }
      run = '';
    };
    node.forEach((inline) => {
      if (inline.isText) run += inline.text;
      else if (inline.type.name === 'hardBreak') run += ' ';
      else {
        endRun();
        atom(inline);
      }
    });
    endRun();
    blocks.push({ id: node.attrs.id, text: tokens.map((t) => t.key).join(' '), tokens });
    return false;
  });
  return blocks;
}

interface Step<T = Token> {
  change: Change;
  item: T;
}

/** The shortest way from one list to the other (Myers). What stayed is taken from `b`. */
function diff<T extends { key: string }>(a: T[], b: T[]): Step<T>[] {
  const out: Step<T>[] = [];
  let start = 0;
  while (start < a.length && start < b.length && a[start].key === b[start].key) start++;
  let [endA, endB] = [a.length, b.length];
  while (endA > start && endB > start && a[endA - 1].key === b[endB - 1].key) [endA, endB] = [endA - 1, endB - 1];
  const [n, m] = [endA - start, endB - start];

  // reach[k]: how far into `a` one gets on diagonal k, where k is the lead of `a` over `b`.
  const max = Math.min(n + m, LIMIT);
  const steps: Int32Array[] = [];
  const reach = new Int32Array(2 * max + 3);
  const at = max + 1;
  let found = n + m === 0;
  for (let d = 0; d <= max && !found; d++) {
    steps.push(reach.slice(at - d - 1, at + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && reach[at + k - 1] < reach[at + k + 1]) ? reach[at + k + 1] : reach[at + k - 1] + 1;
      while (x < n && x - k < m && a[start + x].key === b[start + x - k].key) x++;
      reach[at + k] = x;
      if (x >= n && x - k >= m) {
        found = true;
        break;
      }
    }
  }

  const middle: typeof out = [];
  let [x, y] = [n, m];
  if (found) {
    for (let d = steps.length - 1; d >= 0; d--) {
      const step = (k: number) => steps[d][k + d + 1];
      const k = x - y;
      const down = k === -d || (k !== d && step(k - 1) < step(k + 1));
      const fromK = down ? k + 1 : k - 1;
      const fromX = d ? step(fromK) : 0;
      const stop = d ? (down ? fromX : fromX + 1) : 0;
      while (x > stop) middle.push({ change: 'same', item: b[start + --y] }), x--;
      if (!d) break;
      if (down) middle.push({ change: 'added', item: b[start + --y] });
      else middle.push({ change: 'removed', item: a[start + --x] });
    }
  } else {
    while (y > 0) middle.push({ change: 'added', item: b[start + --y] });
    while (x > 0) middle.push({ change: 'removed', item: a[start + --x] });
  }

  for (let i = 0; i < start; i++) out.push({ change: 'same', item: b[i] });
  out.push(...middle.reverse());
  for (let i = endB; i < b.length; i++) out.push({ change: 'same', item: b[i] });
  return out;
}

const words = (tokens: Token[]) => tokens.filter((t) => t.isWord).length;
const isBreak = (token: Token) => token.key.endsWith(BREAK);

/** The tokens of `block`. Unless most of its words are in `others`, they are made to match nothing: it is another paragraph, not a part of one. */
function alone(block: Block, others: Set<string>, side: string): Token[] {
  const own = block.tokens.filter((t) => t.isWord || (t.node && !isBreak(t)));
  if (own.filter((t) => others.has(t.key)).length * 2 > own.length) return block.tokens;
  return block.tokens.map((t) => ({ ...t, key: `${side}${t.key}` }));
}

/** Of the equally short ways, the one a reader would choose: words stay in their paragraph, and paragraphs come and go whole. */
function settle(steps: Step[]): Step[] {
  const out: Step[] = [];
  for (let from = 0; from < steps.length; ) {
    if (steps[from].change === 'same') {
      out.push(steps[from++]);
      continue;
    }
    let to = from;
    while (to < steps.length && steps[to].change !== 'same') to++;
    const gap = steps.slice(from, to);
    from = to;
    const removed = gap.filter((s) => s.change === 'removed');
    const added = gap.filter((s) => s.change === 'added');
    if (removed.length && added.length) {
      const [r, a] = [removed, added].map((list) => (list.findIndex((s) => isBreak(s.item)) + list.length + 1) % (list.length + 1));
      out.push(...removed.slice(0, r), ...added.slice(0, a), ...removed.slice(r), ...added.slice(a));
      continue;
    }
    // "x ¶ y" + "¶ y" can also be read as "x" + "¶ y ¶ y", which leaves the first paragraph alone.
    let back = 0;
    while (back < gap.length && !isBreak(gap[(gap.length - back) % gap.length].item)) {
      const before = out[out.length - 1 - back];
      if (before?.change !== 'same' || before.item.key !== gap[gap.length - 1 - back].item.key) break;
      back++;
    }
    if (!back || !isBreak(gap[gap.length - back].item)) {
      out.push(...gap);
      continue;
    }
    const { change } = gap[0];
    const shifted = out.splice(out.length - back);
    out.push(...[...shifted, ...gap.slice(0, -back)].map(({ item }) => ({ change, item })), ...gap.slice(-back).map(({ item }) => ({ change: 'same' as const, item })));
  }
  return out;
}

/** Puts what was removed before what was added, and takes stray words between two larger changes into them, because "the" alone says nothing. */
function tidy(items: Step[]): Part[] {
  type Piece = Record<Change, Token[]>;
  const pieces: Piece[] = [];
  for (const { change, item } of items) {
    const last = pieces[pieces.length - 1];
    if (!last || (change === 'same' && (last.added.length || last.removed.length))) pieces.push({ same: [], added: [], removed: [] });
    pieces[pieces.length - 1][change].push(item);
  }
  const size = (piece: Piece) => Math.max(words(piece.added), words(piece.removed));
  for (let i = 1; i < pieces.length; ) {
    const [before, piece] = [pieces[i - 1], pieces[i]];
    if (words(piece.same) >= Math.min(size(before), size(piece))) {
      i++;
      continue;
    }
    before.added.push(...piece.same, ...piece.added);
    before.removed.push(...piece.same, ...piece.removed);
    pieces.splice(i, 1);
    i = Math.max(1, i - 1);
  }
  return pieces.flatMap((piece) => (['same', 'removed', 'added'] as const).map((change) => ({ change, tokens: piece[change] }))).filter((part) => part.tokens.length);
}

/** What changed in the words from one text to the other. Styles, colours and statuses are not compared. */
export function compareDocs(before: Node, after: Node): Comparison {
  const [old, now] = [blocksOf(before), blocksOf(after)];

  // Which block became which: the same id, or the same words if the text was pasted in again.
  const byId = new Map(old.map((block) => [block.id, block]));
  const kept = new Set(now.map((block) => block.id));
  const byText = new Map(old.filter((block) => !kept.has(block.id) && block.tokens.length > 1).map((block) => [block.text, block]));
  const pairs = new Map<Block, Block>();
  for (const block of now) {
    const same = byId.get(block.id) ?? byText.get(block.text);
    if (!same) continue;
    pairs.set(block, same);
    byText.delete(same.text);
  }

  const place = new Map([...pairs].map(([block, was]) => [was, { key: block.id, block }]));
  const order = diff(old.flatMap((block) => place.get(block) ?? []), [...pairs.keys()].map((block) => ({ key: block.id, block })));
  const moved = new Set(order.filter(({ change }) => change === 'added').map(({ item }) => item.block));

  // A passage is a block that is in both texts with what follows it, up to the next such block.
  const passages = new Map<Block | null, { block: Block | null; old: Block[]; now: Block[] }>([[null, { block: null, old: [], now: [] }]]);
  let current: Block | null = null;
  for (const block of now) {
    if (pairs.has(block)) passages.set((current = block), { block, old: [], now: [] });
    passages.get(current)!.now.push(block);
  }
  current = null;
  for (const block of old) {
    current = place.get(block)?.block ?? current;
    passages.get(current)!.old.push(block);
  }

  const rows: Row[] = [];
  for (const passage of passages.values()) {
    const keys = (blocks: Block[]) => new Set(blocks.flatMap((block) => block.tokens.map((t) => t.key)));
    const [oldKeys, nowKeys] = [keys(passage.old), keys(passage.now)];
    const items = settle(
      diff(
        passage.old.flatMap((block) => (place.has(block) ? block.tokens : alone(block, nowKeys, '-'))),
        passage.now.flatMap((block) => (pairs.has(block) ? block.tokens : alone(block, oldKeys, '+'))),
      ),
    );
    for (let from = 0; from < items.length; ) {
      let to = from + 1;
      while (to < items.length && !isBreak(items[to].item)) to++;
      const { change, item } = items[from];
      const parts = tidy(items.slice(from + 1, to));
      if (parts.length) rows.push({ type: item.node!.type.name, change, moved: from === 0 && passage.block !== null && moved.has(passage.block), parts });
      from = to;
    }
  }
  const count = (change: Change) => rows.reduce((sum, row) => sum + row.parts.reduce((n, part) => n + (part.change === change ? words(part.tokens) : 0), 0), 0);
  return { rows, added: count('added'), removed: count('removed'), moved: rows.filter((row) => row.moved).length };
}
