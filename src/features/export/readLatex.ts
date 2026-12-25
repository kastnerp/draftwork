import { newId } from '../../core/id';
import { normalizeLink } from '../../core/links';
import type { CitationStyle, Reference } from '../../db/types';
import type { DocJSON } from '../../editor/schema';
import { ACCENTS, closing, LETTERS } from '../references/bibtex';
import { joinText, type ImportedText, type Mark } from './readMarkdown';

/*
 * Reads the parts of LaTeX that are text: headings, styles, lists, quotes, notes, citations and pictures.
 * A command it does not know loses its name and keeps its text. Formulas and program code stay as they were typed.
 */

export interface LatexSurroundings {
  /** The reference behind a key, from the .bib file or the library. */
  source: (key: string) => Pick<Reference, 'id' | 'authors' | 'title' | 'year'> | undefined;
  /** A picture the file refers to by name. */
  picture: (path: string) => File | undefined;
}

export interface LatexText extends ImportedText {
  byline: string;
  titlePage: boolean;
  style: CitationStyle | null;
  /** What could not be brought in, for a message to the writer. */
  missing: { sources: string[]; pictures: string[]; files: string[]; formulas: number };
}

const LEVELS = ['part', 'chapter', 'section', 'subsection', 'subsubsection'];
const STYLES: Record<string, Mark['type']> = { textbf: 'bold', emph: 'italic', textit: 'italic', textsl: 'italic', underline: 'underline', uline: 'underline' };
/** These hold until the end of the group they stand in. */
const SWITCHES: Record<string, Mark['type']> = { bf: 'bold', bfseries: 'bold', it: 'italic', itshape: 'italic', em: 'italic', sl: 'italic', slshape: 'italic' };
const SYMBOLS: Record<string, string> = {
  ...LETTERS,
  textellipsis: '…', textbackslash: '\\', textasciitilde: '~', textasciicircum: '^', textbar: '|', textless: '<', textgreater: '>', textunderscore: '_',
  textquotedbl: '"', textquotesingle: "'", textquotedblleft: '“', textquotedblright: '”', quotedblbase: '„', guillemotleft: '«', guillemotright: '»',
  textbullet: '•', textdegree: '°', degree: '°', textregistered: '®', texttrademark: '™', copyright: '©', textcopyright: '©', S: '§', P: '¶', pounds: '£', textsterling: '£',
  euro: '€', texteuro: '€', dag: '†', ddag: '‡', slash: '/', textrightarrow: '→', textleftarrow: '←', texttimes: '×', textpm: '±', TeX: 'TeX', LaTeX: 'LaTeX', LaTeXe: 'LaTeX2e',
  quad: ' ', qquad: ' ', space: ' ', enspace: ' ', thinspace: ' ', nobreakspace: '\u00a0', newline: '\n', linebreak: '\n',
};
const MATH: Record<string, string> = {
  to: '→', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒', leftrightarrow: '↔', times: '×', cdot: '·', pm: '±', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠',
  approx: '≈', sim: '~', infty: '∞', circ: '°', degree: '°', ldots: '…', dots: '…', cdots: '…', square: '☐', Box: '☐', boxtimes: '☒', checkmark: '✓', bullet: '•', star: '★', percent: '%',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ',
  tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
};
/** Commands about the layout, with the number of arguments that are not text. */
const SILENT: Record<string, number> = {
  documentclass: 1, usepackage: 1, RequirePackage: 1, PassOptionsToPackage: 2, title: 1, author: 1, date: 1, label: 1, vspace: 1, hspace: 1, setlength: 2, addtolength: 2, setcounter: 2, addtocounter: 2, stepcounter: 1,
  pagestyle: 1, thispagestyle: 1, pagenumbering: 1, bibliographystyle: 1, bibliography: 1, addbibresource: 1, nocite: 1, index: 1, addcontentsline: 3, hypersetup: 1, geometry: 1, graphicspath: 1,
  textcolor: 1, color: 1, colorbox: 1, definecolor: 3, fontsize: 2, selectlanguage: 1, foreignlanguage: 1, setstretch: 1, linespread: 1, captionsetup: 1, hyphenation: 1, multicolumn: 2, multirow: 2, cline: 1, cmidrule: 1,
  resizebox: 2, scalebox: 1, parbox: 1, raisebox: 1, rule: 2, markboth: 2, markright: 1, theoremstyle: 1, setmainfont: 1, setsansfont: 1, setmonofont: 1, fontfamily: 1, bibitem: 1, newtheorem: 2, pagecolor: 1, setlist: 1,
};
/** Environments whose arguments are not text, with their number. */
const ENV_ARGS: Record<string, number> = { multicols: 1, minipage: 1, adjustwidth: 2, spacing: 1, wrapfigure: 2, subfigure: 1, subtable: 1, otherlanguage: 1, foreigndisplayquote: 1, list: 2, thebibliography: 1 };
const FORMULAS = /^(?:equation|align|gather|multline|eqnarray|displaymath|math|alignat|flalign)$/;
const CODE = /^(?:verbatim|Verbatim|lstlisting|minted|tikzpicture|pgfpicture|algorithm|algorithmic)$/;
const CITE = /^(?:no)?[a-zA-Z]*cite[a-zA-Z]*$/;

const ACCENT = /\\([`'^~="]|[uvHcdkr.](?![a-zA-Z]))\s*(?:\{\s*(\\[ij]|[^{}\\])?\s*\}|(\\[ij](?![a-zA-Z])|[a-zA-Z]))/y;
const blankLine = /^[ \t]*\n[ \t]*\n\s*/;

/** Group that starts at `i`, or else the single letter or command there. */
function argument(tex: string, i: number): { value: string; end: number } {
  const from = i + tex.slice(i).match(/^[ \t]*(?:\n(?![ \t]*\n)[ \t]*)?/)![0].length;
  if (tex[from] === '{') {
    const end = closing(tex, from);
    return end < 0 ? { value: tex.slice(from + 1), end: tex.length } : { value: tex.slice(from + 1, end - 1), end };
  }
  const value = tex.slice(from).match(/^(?:\\(?:[a-zA-Z@]+|[\s\S])|[^\s\\}])/)?.[0] ?? '';
  return { value, end: value ? from + value.length : i };
}

/** The "[...]" at `i`, where a "]" inside braces does not count. */
function option(tex: string, i: number): { value: string; end: number } | null {
  const from = i + tex.slice(i).match(/^[ \t]*/)![0].length;
  if (tex[from] !== '[') return null;
  for (let at = from + 1; at < tex.length; at++) {
    if (tex[at] === '\\') at++;
    else if (tex[at] === '{') {
      const end = closing(tex, at);
      if (end < 0) return null;
      at = end - 1;
    } else if (tex[at] === ']') return { value: tex.slice(from + 1, at), end: at + 1 };
  }
  return null;
}

/** What stands between \begin{name} and its \end{name}, from just behind the first. */
function environment(tex: string, name: string, from: number): { value: string; end: number } {
  const mark = new RegExp(`\\\\(begin|end)\\s*\\{${name.replace(/[^\w]/g, '\\$&')}\\}`, 'g');
  mark.lastIndex = from;
  let depth = 1;
  for (let hit; (hit = mark.exec(tex)); ) {
    depth += hit[1] === 'begin' ? 1 : -1;
    if (!depth) return { value: tex.slice(from, hit.index), end: mark.lastIndex };
  }
  return { value: tex.slice(from), end: tex.length };
}

/** Without comments. A "%" in an address or in program code is not one. */
function withoutComments(tex: string): string {
  const next = /\\begin\s*\{(verbatim|Verbatim|lstlisting|minted|comment|filecontents)(\*?)\}|\\(?:url|href|nolinkurl|path)\s*\{|\\[\s\S]|%[^\n]*(?:\n[ \t]*(\n?))?/g;
  let out = '';
  let at = 0;
  for (let hit; (hit = next.exec(tex)); ) {
    out += tex.slice(at, hit.index);
    at = next.lastIndex;
    if (hit[0][0] === '%') out += hit[3] ? '\n\n' : '';
    else if (hit[1]) {
      const { end } = environment(tex, hit[1] + hit[2], at);
      if (!/^(?:comment|filecontents)$/.test(hit[1])) out += tex.slice(hit.index, end);
      at = end;
    } else if (/\{$/.test(hit[0]) && hit[0].length > 2) {
      const end = closing(tex, at - 1);
      at = end < 0 ? at : end;
      out += tex.slice(hit.index, at);
    } else out += hit[0];
    next.lastIndex = at;
  }
  return (out + tex.slice(at)).replace(/\\iffalse\b[\s\S]*?\\fi\b/g, '');
}

/** The BibTeX that a file brings along in a `filecontents` environment. */
export const bibInside = (tex: string): string =>
  [...tex.matchAll(/\\begin\{filecontents(\*?)\}\s*(?:\[[^\]]*\]\s*)?\{[^}]*\.bib\}([\s\S]*?)\\end\{filecontents\1\}/g)].map((m) => m[2]).join('\n');

interface Item {
  node: DocJSON;
  marks: Mark[];
}

/** Collects text into paragraphs, and paragraphs into blocks. */
class Blocks {
  done: DocJSON[] = [];
  private line: Item[] = [];

  add(text: string, marks: Mark[]) {
    text.split('\n').forEach((part, i) => {
      if (i) this.put({ type: 'hardBreak' }, []);
      this.put({ type: 'text', text: part }, marks);
    });
  }
  put(node: DocJSON, marks: Mark[]) {
    this.line.push({ node: { ...node }, marks });
  }
  block(node: DocJSON) {
    this.end();
    this.done.push(node);
  }
  /** Ends the paragraph, if there is one. */
  end() {
    const content = this.take();
    if (content.length) this.done.push({ type: 'paragraph', attrs: { id: newId() }, content });
  }
  /** The text so far, with single spaces, and none at the edges of a line. */
  take(): DocJSON[] {
    const items = this.line;
    this.line = [];
    const isBreak = (item?: Item) => item?.node.type === 'hardBreak';
    let open = true;
    let last: Item | undefined;
    for (const item of items) {
      if (isBreak(item)) {
        if (last) last.node.text = last.node.text!.replace(/ $/, '');
        [open, last] = [true, undefined];
      } else if (item.node.type !== 'text') [open, last] = [false, undefined];
      else {
        const text = item.node.text!.replace(/[ \t\n]+/g, ' ');
        item.node.text = open ? text.replace(/^ /, '') : text;
        if (item.node.text) [open, last] = [item.node.text.endsWith(' '), item];
      }
    }
    if (last) last.node.text = last.node.text!.replace(/ $/, '');
    const kept = items.filter((item) => item.node.type !== 'text' || item.node.text);
    while (isBreak(kept[0])) kept.shift();
    while (isBreak(kept[kept.length - 1])) kept.pop();
    return joinText(kept);
  }
}

const surnames = ({ authors, title }: Pick<Reference, 'authors' | 'title'>): string => {
  const names = authors.map((a) => a.family || a.given).filter(Boolean);
  if (!names.length) return title;
  return names.length > 2 ? `${names[0]} et al.` : names.join(' and ');
};

class Reader {
  missing: LatexText['missing'] = { sources: [], pictures: [], files: [], formulas: 0 };
  pictures = new Map<string, File>();
  level: (command: string) => number = () => 2;
  /** Name and year by id, for citations in text that has no styles. */
  private cited = new Map<string, string>();
  private macros = new Map<string, { count: number; first: string | null; body: string }>();
  /** Macros at work, so one that calls itself comes to an end, and how often any was used. */
  private active = new Set<string>();
  private expansions = 0;

  constructor(private around: LatexSurroundings) {}

  /** Learns \newcommand and \def, and returns the text without them. */
  takeMacros(tex: string): string {
    const start = /\\(?:(?:re)?newcommand|providecommand|DeclareRobustCommand)\*?\s*(?:\{\s*\\([a-zA-Z]+)\s*\}|\\([a-zA-Z]+))|\\def\s*\\([a-zA-Z]+)((?:#\d)*)\s*(?=\{)/g;
    let out = '';
    let at = 0;
    for (let hit; (hit = start.exec(tex)); ) {
      let end = start.lastIndex;
      const count = hit[3] ? null : option(tex, end);
      const first = count && option(tex, count.end);
      end = first?.end ?? count?.end ?? end;
      const body = argument(tex, end);
      this.macros.set(hit[1] ?? hit[2] ?? hit[3], { count: hit[3] ? hit[4].length / 2 : Number(count?.value ?? 0), first: first?.value ?? null, body: body.value });
      out += tex.slice(at, hit.index);
      at = start.lastIndex = body.end;
    }
    return out + tex.slice(at);
  }

  blocks(tex: string): DocJSON[] {
    const out = new Blocks();
    this.read(tex, out, []);
    out.end();
    return out.done;
  }

  inline(tex: string): DocJSON[] {
    return this.blocks(tex).flatMap((block, i) => [...(i ? [{ type: 'hardBreak' }] : []), ...(block.content ?? []).filter((node) => /^(?:text|hardBreak|citation|footnote)$/.test(node.type!))]);
  }

  /** Text without styles, for captions, notes and names. */
  plain(tex: string): string {
    const text = this.inline(tex).map((node) => {
      if (node.type === 'hardBreak') return '\n';
      if (node.type === 'citation') return `(${(node.attrs!.refIds as string[]).map((id) => this.cited.get(id)).join('; ')})`;
      return node.text ?? '';
    });
    return text.join('').trim();
  }

  read(tex: string, out: Blocks, outer: Mark[]): void {
    let marks = outer;
    let i = 0;
    while (i < tex.length) {
      const char = tex[i];
      if (char === '\\') {
        const word = tex.slice(i + 1).match(/^[a-zA-Z@]+/)?.[0];
        const style = word && SWITCHES[word];
        if (style) marks = [...marks, { type: style }];
        else if (word === 'normalfont' || word === 'rm') marks = outer;
        else {
          i = this.command(tex, i, out, marks);
          continue;
        }
        i += word!.length + 1;
        i += tex.slice(i).match(/^[ \t]*\n?(?![ \t]*\n)/)?.[0].length ?? 0;
      } else if (char === '{') {
        const { value, end } = argument(tex, i);
        this.read(value, out, marks);
        i = end;
      } else if (char === '$') {
        const size = tex[i + 1] === '$' ? 2 : 1;
        let end = i + size;
        while (end < tex.length && !tex.startsWith('$'.repeat(size), end)) end += tex[end] === '\\' ? 2 : 1;
        // A dollar sign without a partner in its paragraph is only a dollar sign.
        if (end >= tex.length || /\n[ \t]*\n/.test(tex.slice(i, end))) {
          out.add('$', marks);
          i++;
          continue;
        }
        this.formula(tex.slice(i, end + size), tex.slice(i + size, end), out, marks);
        i = end + size;
      } else if (char === '\n' && blankLine.test(tex.slice(i, i + 200))) {
        out.end();
        i += tex.slice(i).match(/^\s+/)![0].length;
      } else if (char === '}' || char === '&') {
        if (char === '&') out.add(' ', marks);
        i++;
      } else {
        const text = tex.slice(i).match(/^(?:\n|[^\\{}$&\n]+)/)![0];
        i += text.length;
        out.add(
          text.replace(/\n/g, ' ').replaceAll('---', '—').replaceAll('--', '–').replaceAll('``', '“').replaceAll("''", '”').replaceAll('`', '‘').replaceAll("'", '’').replaceAll('~', '\u00a0'),
          marks,
        );
      }
    }
  }

  private formula(source: string, inside: string, out: Blocks, marks: Mark[]) {
    const text = inside.replace(/\^\s*\{?\s*\\(?:circ|degree)\b\s*\}?/g, '°').replace(/\\([a-zA-Z]+)\s?/g, (all, name) => MATH[name] ?? all).replace(/\\([%$#&,; ])/g, '$1').trim();
    if (!/[\\^_{}\n]/.test(text)) return out.add(text, marks);
    this.missing.formulas++;
    out.add(source.trim().replace(/\s*\n\s*/g, ' '), marks);
  }

  /** Reads the command at `i` and returns where to go on. */
  private command(tex: string, i: number, out: Blocks, marks: Mark[]): number {
    ACCENT.lastIndex = i;
    const accent = ACCENT.exec(tex);
    if (accent) {
      out.add(`${(accent[2] ?? accent[3] ?? '').replace('\\', '')}${ACCENTS[accent[1]]}`.normalize('NFC'), marks);
      return ACCENT.lastIndex;
    }
    const word = tex.slice(i + 1).match(/^[a-zA-Z@]+/)?.[0];
    if (!word) return this.sign(tex, i, out, marks);

    let at = i + 1 + word.length;
    if (tex[at] === '*') at++;
    /** Spaces behind a command belong to it, but a blank line still ends the paragraph. */
    const after = (end: number) => end + tex.slice(end).match(/^[ \t]*(?:\n(?![ \t]*\n)[ \t]*)?/)![0].length;
    const skip = (count: number, end = at) => {
      for (let hit = option(tex, end); hit; hit = option(tex, end)) end = hit.end;
      for (; count > 0; count--) {
        end = argument(tex, end).end;
        for (let hit = tex[end] === '[' ? option(tex, end) : null; hit; hit = option(tex, end)) end = hit.end;
      }
      return end;
    };

    if (word === 'begin') return this.environment(tex, at, out, marks);
    if (word === 'end') return argument(tex, at).end;
    if (word === 'par') {
      out.end();
      return after(at);
    }
    if (word === 'item') {
      out.end();
      return option(tex, at)?.end ?? after(at);
    }
    if (LEVELS.includes(word)) {
      const { value, end } = argument(tex, skip(0));
      out.end();
      const content = this.inline(value);
      if (content.length) out.block({ type: 'heading', attrs: { id: newId(), level: this.level(word) }, content });
      return end;
    }
    if (word === 'paragraph' || word === 'subparagraph') {
      const { value, end } = argument(tex, skip(0));
      out.end();
      this.read(value, out, [...marks, { type: 'bold' }]);
      out.add(' ', marks);
      return end;
    }
    if (STYLES[word]) {
      const { value, end } = argument(tex, at);
      this.read(value, out, [...marks, { type: STYLES[word] }]);
      return end;
    }
    if (word === 'footnote' || word === 'footnotetext' || word === 'thanks') {
      const { value, end } = argument(tex, skip(0));
      const text = this.plain(value).replace(/\s+/g, ' ');
      if (text) out.put({ type: 'footnote', attrs: { text } }, marks);
      return end;
    }
    if (word === 'footnotemark') return skip(0);
    if (word === 'url' || word === 'nolinkurl' || word === 'path') {
      const { value, end } = argument(tex, at);
      out.add(value.replace(/\\([%#&_~])/g, '$1').trim(), [...marks, ...this.address(value)]);
      return end;
    }
    if (word === 'href') {
      const target = argument(tex, skip(0));
      const { value, end } = argument(tex, target.end);
      this.read(value, out, [...marks, ...this.address(target.value)]);
      return end;
    }
    if (word === 'enquote' || word === 'textquote') {
      const { value, end } = argument(tex, skip(0));
      out.add('“', marks);
      this.read(value, out, marks);
      out.add('”', marks);
      return end;
    }
    if (word === 'verb') {
      const end = tex.indexOf(tex[at], at + 1);
      out.add(tex.slice(at + 1, end < 0 ? undefined : end), marks);
      return end < 0 ? tex.length : end + 1;
    }
    if (word === 'includegraphics') {
      const options = option(tex, at);
      const { value, end } = argument(tex, skip(0));
      const alt = options?.value.match(/(?:^|,)\s*alt\s*=\s*(\{(?:[^{}\\]|\\.|\{[^{}]*\})*\}|[^,]*)/)?.[1] ?? '';
      const picture = this.picture(value, alt);
      if (picture) out.block(picture);
      return end;
    }
    if (word === 'caption' || word === 'captionof') {
      const { value, end } = argument(tex, word === 'captionof' ? skip(1) : skip(0));
      out.end();
      this.read(value, out, marks);
      out.end();
      return end;
    }
    if (word === 'input' || word === 'include' || word === 'subfile') {
      const { value, end } = argument(tex, at);
      this.missing.files.push(value.trim());
      return end;
    }
    if (/^(?:eq|page|auto|c|C|name|v)?ref$/.test(word)) {
      const { value, end } = argument(tex, at);
      out.add(`[${value}]`, marks);
      return end;
    }
    if (word === 'bibitem') {
      out.end();
      const { value, end } = argument(tex, skip(0));
      out.add(`[${value.trim()}] `, marks);
      return end;
    }
    if (CITE.test(word)) return this.cite(tex, word, at, out, marks);
    if (word in SYMBOLS) {
      out.add(SYMBOLS[word], marks);
      return tex.startsWith('{}', at) ? at + 2 : after(at);
    }
    if (word in SILENT) return after(skip(SILENT[word]));

    const macro = this.macros.get(word);
    if (macro && !this.active.has(word) && ++this.expansions < 5000) {
      const values: string[] = [];
      let end = at;
      if (macro.first !== null) {
        const given = option(tex, end);
        values.push(given?.value ?? macro.first);
        end = given?.end ?? end;
      }
      while (values.length < macro.count) {
        const next = argument(tex, end);
        values.push(next.value);
        end = next.end;
      }
      this.active.add(word);
      this.read(macro.body.replace(/#(\d)/g, (_, n) => values[n - 1] ?? ''), out, marks);
      this.active.delete(word);
      return macro.count ? end : tex.startsWith('{}', end) ? end + 2 : after(end);
    }
    // Unknown: what follows in braces is read as text.
    return tex[at] === '[' ? skip(0) : tex[at] === '{' ? at : after(at);
  }

  /** A backslash with a sign behind it. */
  private sign(tex: string, i: number, out: Blocks, marks: Mark[]): number {
    const char = tex[i + 1] ?? '';
    if (char === '\\') {
      out.put({ type: 'hardBreak' }, []);
      const star = tex[i + 2] === '*' ? i + 3 : i + 2;
      return option(tex, star)?.end ?? star;
    }
    if (char === '(' || char === '[') {
      const close = tex.indexOf(char === '(' ? '\\)' : '\\]', i + 2);
      const end = close < 0 ? tex.length : close;
      this.formula(tex.slice(i, end + 2), tex.slice(i + 2, end), out, marks);
      return end + 2;
    }
    if (/[&%$#_{}]/.test(char)) out.add(char, marks);
    else if (/[\s,;:]/.test(char)) out.add(' ', marks);
    return i + 2;
  }

  private address(source: string): Mark[] {
    const href = normalizeLink(source.trim().replace(/\\([%#&_~])/g, '$1'));
    return href ? [{ type: 'link', attrs: { href } }] : [];
  }

  private picture(path: string, alt: string): DocJSON | null {
    const file = this.around.picture(path.trim());
    if (!file) {
      this.missing.pictures.push(path.trim());
      return null;
    }
    const imageId = newId();
    this.pictures.set(imageId, file);
    return { type: 'image', attrs: { id: newId(), imageId, alt: this.plain(alt) } };
  }

  private cite(tex: string, word: string, at: number, out: Blocks, marks: Mark[]): number {
    const groups: { before: string; where: string; keys: string[] }[] = [];
    do {
      const one = option(tex, at);
      const two = one && option(tex, one.end);
      const { value, end } = argument(tex, two?.end ?? one?.end ?? at);
      at = end;
      const [before, where, keys] = [two ? one!.value : '', (two ?? one)?.value ?? '', value.split(',').map((k) => k.trim()).filter(Boolean)];
      // A place belongs to the first source of a citation, so another place starts another citation.
      if (groups.length && !before && !where) groups[groups.length - 1].keys.push(...keys);
      else groups.push({ before, where, keys });
    } while (/cites$/.test(word) && /^[[{]/.test(tex.slice(at)));
    if (word === 'nocite') return at;

    const name = word.toLowerCase();
    groups.forEach(({ before, where, keys }, i) => {
      if (i) out.add(' ', marks);
      const found = keys.flatMap((key) => this.around.source(key) ?? []);
      for (const ref of found) this.cited.set(ref.id, [surnames(ref), ref.year].filter(Boolean).join(', '));
      for (const key of keys) if (!this.around.source(key)) this.missing.sources.push(key);
      const lost = keys.filter((key) => !this.around.source(key));
      const prefix = this.plain(before);
      if (prefix) out.add(`${prefix} `, marks);
      if (/^cite(?:year|date)/.test(name) && !lost.length) return out.add(found.map((ref) => ref.year).join(', '), marks);
      // "As \textcite{lee} says" needs the name in the sentence.
      if (/^(?:textcites?|citet|citeauthor|citealt|citeasnoun)/.test(name) && found.length) out.add(found.map(surnames).join(', '), marks);
      if (/^citeauthor/.test(name) && !lost.length) return;
      if (found.length) {
        if (/^(?:textcites?|citet|citealt|citeasnoun)/.test(name)) out.add(' ', marks);
        out.put({ type: 'citation', attrs: { refIds: found.map((ref) => ref.id), locator: this.plain(where) } }, marks);
      }
      if (lost.length) out.add(`${found.length ? ' ' : ''}[${lost.join(', ')}${where && !found.length ? `, ${this.plain(where)}` : ''}]`, marks);
    });
    return at;
  }

  private environment(tex: string, i: number, out: Blocks, marks: Mark[]): number {
    const { value: full, end: head } = argument(tex, i);
    const { value: inside, end } = environment(tex, full, head);
    const name = full.replace(/\*$/, '');
    if (CODE.test(name)) {
      out.end();
      const lines = inside.replace(/^(?:\[[^\]\n]*\]|\{[^}\n]*\})*[ \t]*\n/, '').replace(/\s+$/, '').split('\n');
      const content = lines.flatMap((text, n): DocJSON[] => [...(n ? [{ type: 'hardBreak' }] : []), ...(text ? [{ type: 'text', text }] : [])]);
      if (content.some((node) => node.text?.trim())) out.block({ type: 'paragraph', attrs: { id: newId() }, content });
    } else if (FORMULAS.test(name)) {
      out.end();
      this.formula(tex.slice(i - '\\begin'.length, end), inside.replace(/\\label\{[^}]*\}/g, ''), out, marks);
      out.end();
    } else if (name === 'itemize' || name === 'enumerate' || name === 'description') this.list(name, inside, out);
    else if (name === 'quote' || name === 'quotation' || name === 'verse' || name === 'displayquote') {
      const content = this.blocks(inside);
      if (content.length) out.block({ type: 'blockquote', attrs: { id: newId() }, content });
    } else if (/^(?:tabular|tabularx|tabulary|longtable|array)$/.test(name)) this.table(name, inside, out);
    else {
      let from = 0;
      for (let hit = option(inside, 0); hit && (name in ENV_ARGS || /^(?:figure|table|center)$/.test(name)); hit = option(inside, from)) from = hit.end;
      for (let n = ENV_ARGS[name] ?? 0; n > 0; n--) {
        from = argument(inside, from).end;
        for (let hit = option(inside, from); hit; hit = option(inside, from)) from = hit.end;
      }
      const text = inside.slice(from);
      out.end();
      if (name === 'abstract' || name === 'thebibliography') {
        const title = name === 'abstract' ? 'Abstract' : 'References';
        out.block({ type: 'heading', attrs: { id: newId(), level: this.level('section') }, content: [{ type: 'text', text: title }] });
      }
      if (/^(?:figure|wrapfigure|SCfigure)$/.test(name)) this.figure(text, out, marks);
      else this.read(text, out, marks);
      out.end();
    }
    return end;
  }

  /** The caption goes into the picture. Without a picture it is a paragraph. */
  private figure(text: string, out: Blocks, marks: Mark[]) {
    const hit = text.match(/\\caption\*?\s*(?=[[{])/);
    if (!hit) return this.read(text, out, marks);
    const from = hit.index! + hit[0].length;
    const { value, end } = argument(text, option(text, from)?.end ?? from);
    const before = out.done.length;
    this.read(text.slice(0, hit.index) + text.slice(end), out, marks);
    out.end();
    const picture = out.done.findLast((block, i) => i >= before && block.type === 'image');
    if (picture) picture.attrs!.caption = this.plain(value).replace(/\s+/g, ' ');
    else this.read(value, out, marks);
  }

  /** The parts of a text between separators that are not inside braces or environments. */
  private split(tex: string, separator: RegExp): { mark: string; text: string }[] {
    const parts = [{ mark: '', text: '' }];
    const last = () => parts[parts.length - 1];
    for (let i = 0; i < tex.length; ) {
      const hit = tex.slice(i, i + 40).match(separator);
      let end = i + 1;
      if (hit) {
        parts.push({ mark: hit[0], text: '' });
        i += hit[0].length;
        continue;
      }
      const begin = tex.startsWith('\\begin', i) && argument(tex, i + 6);
      if (begin) ({ end } = environment(tex, begin.value, begin.end));
      else if (tex[i] === '{') ({ end } = argument(tex, i));
      else if (tex[i] === '\\') end = i + 2;
      last().text += tex.slice(i, end);
      i = end;
    }
    return parts;
  }

  private list(name: string, inside: string, out: Blocks) {
    const options = option(inside, 0);
    const [, ...parts] = this.split(options ? inside.slice(options.end) : inside, /^\\item(?![a-zA-Z])\s*/);
    const items = parts.map(({ text }) => {
      const label = option(text, 0);
      return { label: label?.value.trim() ?? '', text: label ? text.slice(label.end) : text };
    });
    if (!items.length) return;
    const box = /^\$?\s*\\(square|Box|boxtimes|checkmark|CheckedBox|Square|XBox)\s*\$?$/;
    const tasks = items.every(({ label }) => box.test(label));
    const content = items.map(({ label, text }): DocJSON => {
      const inner = new Blocks();
      if (label && !tasks) {
        this.read(label, inner, [{ type: 'bold' }]);
        inner.add(' ', []);
      }
      this.read(text, inner, []);
      inner.end();
      const blocks = inner.done;
      // An item has to begin with a paragraph.
      if (blocks[0]?.type !== 'paragraph') blocks.unshift({ type: 'paragraph', attrs: { id: newId() } });
      const checked = !/\\(?:square|Box|Square)\b/.test(label);
      return { type: tasks ? 'taskItem' : 'listItem', attrs: { id: newId(), ...(tasks && { checked }) }, content: blocks };
    });
    const start = Number(options?.value.match(/start\s*=\s*(\d+)/)?.[1] ?? inside.match(/^\s*\\setcounter\{enum[iv]+\}\{(\d+)\}/)?.[1] ?? NaN);
    if (name === 'enumerate' && !tasks) out.block({ type: 'orderedList', attrs: { id: newId(), start: Number.isNaN(start) ? 1 : options?.value.includes('start') ? start : start + 1 }, content });
    else out.block({ type: tasks ? 'taskList' : 'bulletList', attrs: { id: newId() }, content });
  }

  /** There are no tables here: every row becomes a paragraph. */
  private table(name: string, inside: string, out: Blocks) {
    let from = option(inside, 0)?.end ?? 0;
    for (let n = /^tabular[xy]$/.test(name) ? 2 : 1; n > 0; n--) from = argument(inside, from).end;
    const rows = inside.slice(from).replace(/\\(?:hline|toprule|midrule|bottomrule|endhead|endfirsthead|endfoot|endlastfoot)(?![a-zA-Z])/g, '');
    out.end();
    for (const { text } of this.split(rows, /^\\\\\*?(?:\[[^\]]*\])?/)) {
      const cells = this.split(text, /^&/).map((cell) => this.inline(cell.text));
      const content = joinText(cells.flatMap((cell, i) => [...(i ? [{ type: 'text', text: ' | ' }] : []), ...cell]).map(({ marks = [], ...node }) => ({ node, marks })));
      if (cells.some((cell) => cell.length)) out.block({ type: 'paragraph', attrs: { id: newId() }, content });
    }
  }
}

export function readLatex(source: string, around: LatexSurroundings): LatexText {
  const reader = new Reader(around);
  const whole = reader.takeMacros(withoutComments(source.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n')));
  const start = whole.match(/\\begin\s*\{document\}/);
  const body = start ? environment(whole, 'document', start.index! + start[0].length).value : whole;

  const used = LEVELS.filter((level) => new RegExp(`\\\\${level}\\*?\\s*[[{]`).test(body));
  // As in Markdown, the title is the first level, unless the text needs all three for itself.
  const top = used.length > 2 ? 1 : 2;
  reader.level = (command) => Math.min(3, top + Math.max(0, used.indexOf(command)));

  const named = (command: string) => {
    const hit = whole.match(new RegExp(`\\\\${command}\\s*(?=[[{])`));
    if (!hit) return '';
    const at = hit.index! + hit[0].length;
    return argument(whole, option(whole, at)?.end ?? at).value;
  };
  const lines = (tex: string) => reader.plain(tex.replace(/\\and(?![a-zA-Z])/g, '\\\\')).split('\n').map((line) => line.trim()).filter(Boolean);
  const title = lines(named('title')).join(' ') || null;
  const byline = [...lines(named('author')), ...lines(named('date'))].join('\n');
  const content = reader.blocks(body);
  const style = /\{biblatex-chicago\}|style\s*=\s*\{?chicago/.test(whole) ? 'chicago' : (whole.match(/style\s*=\s*\{?(apa|mla)/)?.[1] as CitationStyle | undefined);
  return {
    title,
    byline,
    titlePage: /\\documentclass\s*\[[^\]]*\btitlepage\b/.test(whole),
    style: style ?? (/\{apacite\}|\\bibliographystyle\{apa/.test(whole) ? 'apa' : null),
    doc: { type: 'doc', content: content.length ? content : [{ type: 'paragraph', attrs: { id: newId() } }] },
    pictures: reader.pictures,
    missing: { ...reader.missing, sources: [...new Set(reader.missing.sources)], pictures: [...new Set(reader.missing.pictures)] },
  };
}
