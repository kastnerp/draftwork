import { newId } from '../../core/id';
import { normalizeLink } from '../../core/links';
import type { CitationStyle, Reference } from '../../db/types';
import type { DocJSON } from '../../editor/schema';
import { ACCENTS, closing, LETTERS, MATH, raise, RAISED } from '../references/bibtex';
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
  /** Ids of all sources, with those that only a note or a name in the text refers to. */
  cited: string[];
  /** What could not be brought in, for a message to the writer. */
  missing: { sources: string[]; pictures: string[]; files: string[]; formulas: number };
}

const LEVELS = ['part', 'chapter', 'section', 'subsection', 'subsubsection'];
const STYLES: Record<string, Mark['type']> = { textbf: 'bold', emph: 'italic', textit: 'italic', textsl: 'italic', underline: 'underline', uline: 'underline' };
/** These hold until the end of the group they stand in. */
const SWITCHES: Record<string, Mark['type']> = { bf: 'bold', bfseries: 'bold', it: 'italic', itshape: 'italic', em: 'italic', sl: 'italic', slshape: 'italic' };
const SYMBOLS: Record<string, string> = {
  ...LETTERS,
  textellipsis: '…', textbar: '|', textless: '<', textgreater: '>', textunderscore: '_',
  textquotedbl: '"', textquotesingle: "'", textquotedblleft: '“', textquotedblright: '”', quotedblbase: '„', guillemotleft: '«', guillemotright: '»',
  quotesinglbase: '‚', guilsinglleft: '‹', guilsinglright: '›', glqq: '„', grqq: '“', glq: '‚', grq: '‘', flqq: '«', frqq: '»', flq: '‹', frq: '›', dq: '"', textelp: '[…]', sep: '· ',
  textdollar: '$', textpercent: '%', textperthousand: '‰', textmu: 'µ', textohm: 'Ω', textcelsius: '°C', textonehalf: '½', textonequarter: '¼', textthreequarters: '¾', textperiodcentered: '·',
  textbullet: '•', textdegree: '°', degree: '°', textregistered: '®', texttrademark: '™', copyright: '©', textcopyright: '©', S: '§', P: '¶', pounds: '£', textsterling: '£',
  euro: '€', texteuro: '€', dag: '†', ddag: '‡', slash: '/', textrightarrow: '→', textleftarrow: '←', texttimes: '×', textpm: '±', TeX: 'TeX', LaTeX: 'LaTeX', LaTeXe: 'LaTeX2e', BibTeX: 'BibTeX',
  quad: ' ', qquad: ' ', space: ' ', enspace: ' ', hfill: ' ', nobreakspace: '\u00a0', newline: '\n', linebreak: '\n',
};
/** What a quotation mark and the sign behind it stand for in German text. */
const GERMAN: Record<string, string> = {
  a: 'ä', o: 'ö', u: 'ü', A: 'Ä', O: 'Ö', U: 'Ü', e: 'ë', i: 'ï', s: 'ß', z: 'ß', S: 'SS', Z: 'SZ', '`': '„', "'": '“', '<': '«', '>': '»', '-': '', '"': '', '|': '', '=': '-', '/': '/', '~': '\u2011',
};
/** Commands that packages define, with the number of their arguments. */
const MACROS: Record<string, [number, string]> = { nicefrac: [2, '#1/#2'], sfrac: [2, '#1/#2'], textins: [1, '[#1]'], tnote: [1, '[#1]'], ensuremath: [1, '$#1$'], epigraph: [2, '#1\\par #2\\par '] };
/** Commands about the layout, with the number of arguments that are not text. */
const SILENT: Record<string, number> = {
  documentclass: 1, usepackage: 1, RequirePackage: 1, PassOptionsToPackage: 2, title: 1, subtitle: 1, author: 1, affil: 1, institute: 1, date: 1, label: 1, vspace: 1, hspace: 1, setlength: 2, addtolength: 2, setcounter: 2, addtocounter: 2, stepcounter: 1,
  pagestyle: 1, thispagestyle: 1, pagenumbering: 1, bibliographystyle: 1, bibliography: 1, addbibresource: 1, nocite: 1, index: 1, addcontentsline: 3, hypersetup: 1, geometry: 1, graphicspath: 1,
  textcolor: 1, color: 1, colorbox: 1, definecolor: 3, fontsize: 2, selectlanguage: 1, foreignlanguage: 1, setstretch: 1, linespread: 1, captionsetup: 1, hyphenation: 1, multicolumn: 2, multirow: 2, cline: 1, cmidrule: 1,
  cellcolor: 1, rowcolor: 1, columncolor: 1, rowcolors: 3, arrayrulecolor: 1, specialrule: 3, hhline: 1, noalign: 1, rotatebox: 1, adjustbox: 1, fcolorbox: 2, phantom: 1, hphantom: 1, vphantom: 1,
  hyperlink: 1, hypertarget: 1, texorpdfstring: 1, pdfbookmark: 2, chaptermark: 1, sectionmark: 1, enlargethispage: 1, sisetup: 1, lettrine: 0, IEEEPARstart: 0, PARstart: 0, dropcap: 0,
  tnoteref: 1, corref: 1, fnref: 1, inst: 1, orcidID: 1,
  resizebox: 2, scalebox: 1, parbox: 1, raisebox: 1, rule: 2, markboth: 2, markright: 1, theoremstyle: 1, setmainfont: 1, setsansfont: 1, setmonofont: 1, fontfamily: 1, fontencoding: 1, fontseries: 1, fontshape: 1, bibitem: 1, newtheorem: 2, pagecolor: 1, setlist: 1,
};
/** Commands that can stand inside a word. */
const JOINED = /^(?:sc|scshape|upshape|mdseries|tt|ttfamily|sf|sffamily|rmfamily|selectfont|normalsize|tiny|scriptsize|footnotesize|small|[lL]arge|LARGE|[hH]uge|allowbreak|nobreak|nolinebreak)$/;
/** Environments whose arguments are not text, with their number. */
const ENV_ARGS: Record<string, number> = { multicols: 1, minipage: 1, adjustwidth: 2, spacing: 1, wrapfigure: 2, subfigure: 1, subtable: 1, otherlanguage: 1, adjustbox: 1, wraptable: 2, list: 2, thebibliography: 1 };
const FORMULAS = /^(?:equation|align|gather|multline|eqnarray|IEEEeqnarray|displaymath|math|alignat|flalign)$/;
const CODE = /^(?:verbatim|Verbatim|lstlisting|minted|tikzpicture|pgfpicture|algorithm|algorithmic)$/;
/** Captions, and what they can belong to. */
const PLACES = /\\(?:((?:sub)?caption(?:of)?(?![a-zA-Z]))|includegraphics|input|include|subfile|begin\s*\{(?:verbatim|Verbatim|lstlisting|minted|tikzpicture|pgfpicture|algorithm))/g;
const CITE = /^(?!citetext)[a-zA-Z]*[cC]ite[a-zA-Z]*$/;
/** Languages of babel, to tell them from the other options of a class. */
const LANGUAGES = /\b(?:acadian|afrikaans|albanian|american|arabic|armenian|australian|n?austrian|azerbaijani|basque|belarusian|bosnian|brazil|brazilian|breton|british|bulgarian|canadian|canadien|catalan|croatian|czech|danish|dutch|english|esperanto|estonian|finnish|francais|french|frenchb|galician|georgian|n?germanb?|greek|hebrew|hindi|hungarian|icelandic|indonesian|interlingua|irish|italian|japanese|kurmanji|latin|latvian|lithuanian|lsorbian|macedonian|magyar|malay|mexican|mongolian|newzealand|norsk|norwegian|nynorsk|occitan|persian|polish|polutonikogreek|portuges|portuguese|romanian|romansh|russian|samin|scottish|serbian|serbianc|slovak|slovene|slovenian|spanish|swedish|n?swissgerman|thai|turkish|UKenglish|ukenglish|ukrainian|USenglish|usenglish|usorbian|vietnamese|welsh)\b/g;
/** Numbers and units of siunitx. */
const AMOUNT = /^(?:(?:SI|qty|num)(?:list|range|product)?|si|unit|ang)$/;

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

/** The "[...]" at `i`, where a "]" inside braces does not count. Without an end nearby it is only a bracket. */
function option(tex: string, i: number): { value: string; end: number } | null {
  const from = i + tex.slice(i).match(/^[ \t]*/)![0].length;
  if (tex[from] !== '[') return null;
  for (let at = from + 1; at < tex.length && at < from + 2000; at++) {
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

/** Index just behind the sign that ends program code in a line, as in \verb|x|, or else `at`, where the code begins. */
const codeEnd = (tex: string, at: number, sign: string): number => at + tex.slice(at, at + 300).split('\n', 1)[0].indexOf(sign) + 1;

/** The start of program code or of an address, where neither a "%" nor a command means anything. */
const RAW = String.raw`\\begin\s*\{(verbatim|Verbatim|lstlisting|minted|comment|filecontents)(\*?)\}|\\(?:verb|lstinline(?:\[[^\]\n]{0,999}\])?)\*?([^a-zA-Z\s*{[\\}])|\\(?:url|href|nolinkurl|path|lstinline(?:\[[^\]\n]{0,999}\])?)\s*\{`;

/** Index just behind what begins with `hit`: all of the code or address, or else only `hit`. */
function rawEnd(tex: string, hit: RegExpExecArray): number {
  const at = hit.index + hit[0].length;
  if (hit[1]) return environment(tex, hit[1] + hit[2], at).end;
  if (hit[3]) return codeEnd(tex, at, hit[3]);
  return hit[0].length > 2 && hit[0].endsWith('{') ? Math.max(at, closing(tex, at - 1)) : at;
}

/** Without comments. A "%" in an address or in program code is not one. */
function withoutComments(tex: string): string {
  const next = new RegExp(String.raw`${RAW}|\\[\s\S]|%[^\n]*(?:\n[ \t]*(\n?))?`, 'g');
  let out = '';
  let at = 0;
  for (let hit; (hit = next.exec(tex)); ) {
    out += tex.slice(at, hit.index);
    at = next.lastIndex = rawEnd(tex, hit);
    if (hit[0][0] === '%') out += hit[4] ? '\n\n' : '';
    else if (!/^(?:comment|filecontents)$/.test(hit[1])) out += tex.slice(hit.index, at);
  }
  const parts = (out + tex.slice(at)).split(/\\fi\b/);
  const last = parts.pop()!;
  return parts.map((part) => (/\\iffalse\b/.test(part) ? part.replace(/\\iffalse\b[\s\S]*/, '') : `${part}\\fi`)).join('') + last;
}

/** The BibTeX that a file brings along in a `filecontents` environment. */
export function bibInside(tex: string): string {
  const start = /\\begin\{(filecontents\*?)\}/g;
  const found: string[] = [];
  for (let hit; (hit = start.exec(tex)); ) {
    const { value, end } = environment(tex, hit[1], start.lastIndex);
    found.push(value.match(/^\s*(?:\[[^\]]*\]\s*)?\{[^}]*\.bib\}([\s\S]*)/)?.[1] ?? '');
    start.lastIndex = end;
  }
  return found.join('\n');
}

interface Item {
  node: DocJSON;
  marks: Mark[];
}

/** Collects text into paragraphs, and paragraphs into blocks. */
class Blocks {
  done: DocJSON[] = [];
  /** The last one, for the caption behind it. */
  picture: DocJSON | null = null;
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
  /** Whether the next word would be glued to the last one. */
  glued(): boolean {
    const last = this.line[this.line.length - 1]?.node;
    return !!last && last.type !== 'hardBreak' && !/[\s([“‘„«"'—–/]$/.test(last.text ?? '');
  }
  block(node: DocJSON) {
    this.end();
    this.done.push(node);
    if (node.type === 'image') this.picture = node;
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
    return joinText(kept.slice(kept.findIndex((item) => !isBreak(item)), kept.findLastIndex((item) => !isBreak(item)) + 1));
  }
}

const surnames = ({ authors, title }: Pick<Reference, 'authors' | 'title'>): string => {
  const names = authors.map((a) => a.family || a.given).filter(Boolean);
  if (!names.length) return title;
  return names.length > 2 ? `${names[0]} et al.` : names.join(' and ');
};

interface Macro {
  count: number;
  first: string | null;
  body: string;
}

class Reader {
  missing: LatexText['missing'] = { sources: [], pictures: [], files: [], formulas: 0 };
  pictures = new Map<string, File>();
  level: (command: string) => number = () => 2;
  german = false;
  /** Name and year by id, for citations in text that has no styles. */
  cited = new Map<string, string>();
  private macros = new Map(Object.entries(MACROS).map(([name, [count, body]]): [string, Macro] => [name, { count, first: null, body }]));
  /** Macros at work, so one that calls itself comes to an end, and how much text all of them made. */
  private active = new Set<string>();
  private expanded = 0;
  /** Quotations around the text at hand. */
  private quotes = 0;
  /** Captions of the figure at hand that no picture stood in front of. */
  private captions: string[] | null = null;
  /** Whether something to look at stood in the figure since its captions began to wait, even if it is missing here. */
  private drawn = false;
  /** Whether each caption of the figure stands above its picture. */
  private above = false;
  private depth = 0;

  constructor(private around: LatexSurroundings) {}

  /** Learns \newcommand and \def, and returns the text without them. */
  takeMacros(tex: string): string {
    const start = new RegExp(String.raw`${RAW}|\\(?:(?:re)?newcommand|providecommand|DeclareRobustCommand)\*?\s*(?:\{\s*\\([a-zA-Z]+)\s*\}|\\([a-zA-Z]+))|\\def\s*\\([a-zA-Z]+)((?:#\d)*)\s*(?=\{)`, 'g');
    let out = '';
    let at = 0;
    for (let hit; (hit = start.exec(tex)); ) {
      let end = (start.lastIndex = rawEnd(tex, hit));
      const name = hit[4] ?? hit[5] ?? hit[6];
      if (!name) continue;
      const count = hit[6] ? null : option(tex, end);
      const first = count && option(tex, count.end);
      end = first?.end ?? count?.end ?? end;
      const body = argument(tex, end);
      // Files that define the logos draw them, with letters moved up and down.
      const logo = name.includes('TeX') && SYMBOLS[name];
      const text = logo ? logo + (/\\xspace\W*$/.test(body.value) ? '\\xspace' : '') : body.value;
      this.macros.set(name, { count: hit[6] ? hit[7].length / 2 : Number(count?.value ?? 0), first: first?.value ?? null, body: text });
      out += tex.slice(at, hit.index);
      at = start.lastIndex = body.end;
    }
    return this.withoutHalves(out + tex.slice(at));
  }

  /** Writes out macros such as \be for \begin{equation}: read on their own, they would lose what they begin or end. */
  private withoutHalves(tex: string): string {
    const count = (body: string, part: RegExp) => body.match(part)?.length ?? 0;
    const halves = () => new Map([...this.macros].filter(([, { body }]) => count(body, /\\begin\s*\{/g) !== count(body, /\\end\s*\{/g)));
    // The bodies of other macros use them too, and are halves themselves or whole after that.
    for (let round = 0; round < 4; round++) {
      const found = halves();
      for (const [name, macro] of this.macros) {
        this.active.add(name);
        macro.body = this.writeOut(macro.body, found);
        this.active.delete(name);
      }
    }
    return this.writeOut(tex, halves());
  }

  private writeOut(tex: string, macros: Map<string, Macro>): string {
    if (!macros.size) return tex;
    const command = new RegExp(String.raw`${RAW}|\\(?:([a-zA-Z@]+)|[\s\S])`, 'g');
    let out = '';
    let at = 0;
    for (let hit; (hit = command.exec(tex)); ) {
      command.lastIndex = rawEnd(tex, hit);
      const macro = macros.get(hit[4]);
      if (!macro || this.active.has(hit[4])) continue;
      const { text, end } = this.fill(macro, tex, command.lastIndex);
      if (this.tooMuch(text)) break;
      out += tex.slice(at, hit.index) + text;
      at = command.lastIndex = end;
    }
    return out + tex.slice(at);
  }

  /** Macros that use each other can grow without end. */
  private tooMuch(text: string): boolean {
    return (this.expanded += text.length + 1) > 2e6;
  }

  /** The text a macro stands for, with the arguments behind it. */
  private fill({ count, first, body }: Macro, tex: string, at: number): { text: string; end: number } {
    const given = first === null ? null : option(tex, at);
    const values = first === null ? [] : [given?.value ?? first];
    let end = given?.end ?? at;
    while (values.length < count) {
      const next = argument(tex, end);
      values.push(next.value);
      end = next.end;
    }
    return { text: body.replace(/#(\d)/g, (_, n) => values[n - 1] ?? ''), end };
  }

  blocks(tex: string): DocJSON[] {
    const out = new Blocks();
    if (this.captions) this.figure(tex, out, []);
    else this.read(tex, out, []);
    out.end();
    return out.done;
  }

  /** The lines of a text as one paragraph. Pictures go to `pictures`, or are missing where there is no place for them. */
  inline(tex: string, pictures?: DocJSON[]): DocJSON[] {
    const lines = (block: DocJSON): DocJSON[][] => {
      if (block.type !== 'image') return /^(?:paragraph|heading)$/.test(block.type!) ? [block.content ?? []] : (block.content ?? []).flatMap(lines);
      if (pictures) pictures.push(block);
      else {
        this.missing.pictures.push(this.pictures.get(block.attrs!.imageId)!.name);
        this.pictures.delete(block.attrs!.imageId);
      }
      return [];
    };
    return this.blocks(tex).flatMap(lines).flatMap((line, i) => [...(i ? [{ type: 'hardBreak' }] : []), ...line]);
  }

  /** Text without styles, for captions, notes and names. */
  plain(tex: string, notes = true): string {
    const text = this.inline(tex).map((node) => {
      if (node.type === 'hardBreak') return '\n';
      if (node.type === 'footnote') return notes ? ` (${node.attrs!.text})` : '';
      if (node.type !== 'citation') return node.text ?? '';
      const { refIds, locator } = node.attrs as { refIds: string[]; locator: string };
      return `(${refIds.map((id, i) => this.cited.get(id) + (locator && !i ? `, ${locator}` : '')).join('; ')})`;
    });
    return text.join('').trim();
  }

  /** The same in one line. */
  private line(tex: string): string {
    return this.plain(tex).replace(/[ \t\n]+/g, ' ');
  }

  read(tex: string, out: Blocks, outer: Mark[]): void {
    if (++this.depth > 200) throw new Error('it opens too many braces or environments inside each other');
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
        let text = tex.slice(i).match(/^(?:\n|[^\\{}$&\n]+)/)![0];
        i += text.length;
        if (this.german) text = text.replace(/"([\s\S])/g, (all, sign) => GERMAN[sign] ?? all);
        text = text.replace(/\n/g, ' ').replaceAll('---', '—').replaceAll('--', '–').replaceAll('?`', '¿').replaceAll('!`', '¡').replaceAll('``', '“').replaceAll("''", '”').replaceAll('`', '‘').replaceAll("'", '’');
        out.add(text.replaceAll(',,', '„').replaceAll('<<', '«').replaceAll('>>', '»').replaceAll('~', '\u00a0'), marks);
      }
    }
    this.depth--;
  }

  private formula(source: string, inside: string, out: Blocks, marks: Mark[]) {
    const text = inside.replace(/\^\s*\{?\s*\\(?:circ|degree)\b\s*\}?/g, '°').replace(/\\([a-zA-Z]+)\s?/g, (all, name) => MATH[name] ?? all).replace(/\\,/g, '\u202f').replace(/\\[;: ]/g, ' ').replace(/\\([%$#&])/g, '$1').trim();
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
    if (tex.startsWith('\\mbox{-}', i)) {
      out.add('\u2011', marks);
      return i + '\\mbox{-}'.length;
    }
    const word = tex.slice(i + 1).match(/^@?[a-zA-Z][a-zA-Z@]*/)?.[0];
    if (!word) return this.sign(tex, i, out, marks);
    const macro = this.macros.get(word);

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
    if (word === 'item' || word === 'twocolumn') {
      out.end();
      const label = option(tex, at);
      if (label) this.read(`${label.value} `, out, marks);
      return label?.end ?? after(at);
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
      const text = this.line(value);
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
    if (/^(?:en|(?:text|block)c?|(?:foreign|hyphen)(?:text|block)?c?)quote$/.test(word)) {
      const { source, point, end: from } = this.quoted(tex, at, word);
      const { value, end } = argument(tex, from);
      const [open, close] = (this.german ? '„“‚‘' : '“”‘’').slice(((this.quotes + (tex[at - 1] === '*' ? 1 : 0)) % 2) * 2);
      this.quotes++;
      out.add(open, marks);
      this.read(value + point, out, marks);
      out.add(close, marks);
      this.quotes--;
      if (source) this.read(` ${source}`, out, marks);
      return end;
    }
    if (word === 'verb' || word === 'lstinline') {
      const from = word === 'verb' ? at : skip(0);
      const last = codeEnd(tex, from + 1, tex[from]);
      const { value, end } = tex[from] === '{' ? argument(tex, from) : { value: tex.slice(from + 1, last - 1), end: last };
      out.add(value, marks);
      return end;
    }
    if (word === 'texttt') {
      // Typewriter fonts do not join signs, so "--" stays as it is.
      const { value, end } = argument(tex, at);
      this.read(/\\[a-zA-Z]/.test(value) ? value : value.replace(/([-'`,<>])(?=\1)/g, '$1{}'), out, marks);
      return end;
    }
    if (word in RAISED) {
      const { value, end } = argument(tex, at);
      if (/^[\d+,-]+$/.test(value)) out.add(raise(word, value), marks);
      else this.read(value, out, marks);
      return end;
    }
    if (word === 'ding') {
      // The signs of the font Zapf Dingbats, such as 51 for a tick.
      const { value, end } = argument(tex, at);
      const code = Number(value);
      if (code > 32) out.add(String.fromCharCode(code + (code < 127 ? 0x26e0 : code > 171 && code < 182 ? 0x23b4 : 0x26c0)), marks);
      return end;
    }
    if (AMOUNT.test(word) && !macro) {
      const end = skip((/^(?:SI|qty)/.test(word) ? 2 : 1) + (word.endsWith('range') ? 1 : 0));
      this.formula(tex.slice(i, end), tex.slice(i, end), out, marks);
      return end;
    }
    if (word === 'includegraphics') {
      const options = option(tex, at);
      const { value, end } = argument(tex, skip(0));
      const alt = options?.value.match(/(?:^|,)\s*alt\s*=\s*(\{(?:[^{}\\]|\\.|\{[^{}]*\})*\}|[^,]*)/)?.[1] ?? '';
      const picture = this.picture(value, alt);
      if (picture) out.block(picture);
      return end;
    }
    if (word === 'caption' || word === 'captionof' || word === 'subcaption') {
      const { value, end } = argument(tex, word === 'captionof' ? skip(1) : skip(0));
      if (this.captions?.length && this.drawn && this.above) {
        // This one is for the next picture.
        this.placeCaptions(out, marks);
        this.drawn = false;
      }
      if (this.captions && !this.drawn) this.captions.push(value);
      else this.caption(value, out, marks, this.captions && out.picture);
      return end;
    }
    if (/^sub(?:float|figure|table|captionbox)$/.test(word)) {
      const first = option(tex, at);
      const title = word === 'subcaptionbox' ? argument(tex, first?.end ?? at) : first && (option(tex, first.end) ?? first);
      const { value, end } = argument(tex, skip(0, title?.end));
      this.figure(value + (title ? `\\caption{${title.value}}` : ''), out, marks);
      return end;
    }
    if (word === 'input' || word === 'include' || word === 'subfile') {
      const { value, end } = argument(tex, at);
      this.drawn = true;
      this.missing.files.push(value.trim());
      return end;
    }
    if (/^(?:eq|page|auto|c|C|name|v|sub)?ref$/.test(word) && !macro) {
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
    if (CITE.test(word) && !macro) return this.cite(tex, word, at, out, marks);
    if (word in SYMBOLS && !macro) {
      out.add(SYMBOLS[word], marks);
      return tex.startsWith('{}', at) ? at + 2 : after(at);
    }
    if (word === 'hspace' && !/^\s*\{\s*(?:-|0\s*[a-z}])/.test(tex.slice(at))) out.add(' ', marks);
    if (word in SILENT) return word === 'color' ? after(skip(1)) : skip(SILENT[word]);

    if (macro && !this.active.has(word)) {
      const { text, end } = this.fill(macro, tex, at);
      if (this.tooMuch(text)) {
        out.add(tex.slice(i, end), marks);
        return end;
      }
      this.active.add(word);
      this.read(text, out, marks);
      this.active.delete(word);
      if (/\\xspace\W*$/.test(macro.body)) {
        // As \xspace does it: a space in front of a word, but none in front of most signs.
        if (/^(?![\s{}~,.'/?;:!)&-]|\\(?:footnote|[^a-zA-Z]))./.test(tex.slice(end, end + 20))) out.add(' ', marks);
        return end;
      }
      return macro.count ? end : tex.startsWith('{}', end) ? end + 2 : after(end);
    }
    if (/^(?:[vh]skip|kern|parskip|parindent)$/.test(word)) at += tex.slice(at).match(/^\s*=?\s*(?:-?[\d.]+\s*[a-z]{2}(?:\s*(?:plus|minus)\s*)?)?/)![0].length;
    // Unknown: what follows in braces is read as text. Two such texts are two words.
    if (tex[at] !== '[' && tex[at] !== '{') {
      const end = after(at);
      if (end > at && out.glued() && !JOINED.test(word)) out.add(' ', marks);
      return end;
    }
    const isLine = /^(?:centerline|frametitle|framesubtitle)$/.test(word);
    if (isLine) out.end();
    else if (/^(?:marginpar|marginnote|sidenote)$/.test(word) && out.glued()) out.add(' ', marks);
    for (at = skip(0); tex[at] === '{'; ) {
      const { value, end } = argument(tex, at);
      this.read(value, out, marks);
      if (tex[end] === '{') out.add(' ', marks);
      at = end;
    }
    if (isLine) out.end();
    return at;
  }

  /** What csquotes takes in front of a quotation: its source, as a command, and the sign that ends it. */
  private quoted(tex: string, at: number, word: string): { source: string; point: string; end: number } {
    if (/^(?:foreign|hyphen)/.test(word)) at = argument(tex, at).end;
    const given = option(tex, at);
    let source = given?.value ?? '';
    let end = given?.end ?? at;
    if (/cquote$/.test(word)) {
      end = argument(tex, option(tex, end)?.end ?? end).end;
      source = `\\cite${tex.slice(at, end)}`;
    }
    const point = option(tex, end);
    return { source, point: point?.value ?? '', end: point?.end ?? end };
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
    else if (/[\s,;:]/.test(char)) out.add(char === ',' ? '\u202f' : ' ', marks);
    return i + 2;
  }

  private address(source: string): Mark[] {
    const href = normalizeLink(source.trim().replace(/\\([%#&_~])/g, '$1'));
    return href ? [{ type: 'link', attrs: { href } }] : [];
  }

  private picture(path: string, alt: string): DocJSON | null {
    this.drawn = true;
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
      // The apacite package has <see> for the words in front.
      const lead = tex.slice(at).match(/^<([^<>\n]*)>/);
      at += lead?.[0].length ?? 0;
      const one = option(tex, at);
      const two = one && option(tex, one.end);
      const { value, end } = argument(tex, two?.end ?? one?.end ?? at);
      at = end;
      const [before, where, keys] = [lead ? lead[1] : two ? one!.value : '', (two ?? one)?.value ?? '', value.split(',').map((k) => k.trim()).filter(Boolean)];
      // A place belongs to the first source of a citation, so another place starts another citation.
      if (groups.length && !before && !where) groups[groups.length - 1].keys.push(...keys);
      else groups.push({ before, where, keys });
    } while (/cites$/.test(word) && /^[[{]/.test(tex.slice(at)));
    if (word === 'nocite') return at;

    const name = word.toLowerCase();
    // As a note or a raised number it could stand right behind a word.
    if (!/^paren/.test(name) && out.glued()) out.add(' ', marks);
    groups.forEach(({ before, where, keys }, i) => {
      if (i) out.add(' ', marks);
      const found = keys.flatMap((key) => this.around.source(key) ?? []);
      for (const ref of found) this.cited.set(ref.id, [surnames(ref), ref.year].filter(Boolean).join(', '));
      for (const key of keys) if (!this.around.source(key)) this.missing.sources.push(key);
      const lost = keys.filter((key) => !this.around.source(key));
      const prefix = this.plain(before);
      const locator = this.plain(where);
      const place = locator && `, ${locator}`;
      if (prefix) out.add(`${prefix} `, marks);
      if (/^cite(?:year|date)/.test(name) && !lost.length) {
        const years = found.map((ref) => ref.year).join(', ') + place;
        return out.add(name === 'citeyearpar' ? `(${years})` : years, marks);
      }
      if (/^citetitle/.test(name) && !lost.length) {
        out.add(found.map((ref) => ref.title).join(', '), [...marks, { type: 'italic' }]);
        return place && out.add(place, marks);
      }
      // "As \textcite{lee} says" needs the name in the sentence.
      if (/^(?:textcites?|citet|citea$|citeauthor|citealt|citeasnoun)/.test(name) && found.length) out.add(found.map(surnames).join(', '), marks);
      if (/^citeauthor/.test(name) && !lost.length) return place && out.add(place, marks);
      if (found.length) {
        if (/^(?:textcites?|citet|citea$|citealt|citeasnoun)/.test(name)) out.add(' ', marks);
        out.put({ type: 'citation', attrs: { refIds: found.map((ref) => ref.id), locator } }, marks);
      }
      if (lost.length) out.add(`${found.length ? ' ' : ''}[${lost.join(', ')}${found.length ? '' : place}]`, marks);
    });
    return at;
  }

  private environment(tex: string, i: number, out: Blocks, marks: Mark[]): number {
    const { value: full, end: head } = argument(tex, i);
    const { value: inside, end } = environment(tex, full, head);
    const name = full.replace(/\*$/, '');
    if (CODE.test(name)) {
      this.drawn = true;
      out.end();
      const lines = inside.replace(/^(?:\[[^\]\n]*\]|\{[^}\n]*\})*[ \t]*\n/, '').replace(/\s+$/, '').split('\n');
      const content = lines.flatMap((text, n): DocJSON[] => [...(n ? [{ type: 'hardBreak' }] : []), ...(text ? [{ type: 'text', text }] : [])]);
      if (content.some((node) => node.text?.trim())) out.block({ type: 'paragraph', attrs: { id: newId() }, content });
      const caption = option(inside, 0)?.value.match(/\bcaption\s*=\s*(\{[^{}]*\}|[^,]*)/)?.[1];
      if (caption) this.read(caption, out, marks);
      out.end();
    } else if (FORMULAS.test(name)) {
      out.end();
      this.formula(tex.slice(i - '\\begin'.length, end), inside.replace(/\\label\{[^}]*\}/g, ''), out, marks);
      out.end();
    } else if (name === 'itemize' || name === 'enumerate' || name === 'description') this.list(name, inside, out);
    else if (name === 'quote' || name === 'quotation' || name === 'verse') {
      const content = this.blocks(inside);
      if (content.length) out.block({ type: 'blockquote', attrs: { id: newId() }, content });
    } else if (/^(?:foreign|hyphen)?displayc?quote$/.test(name)) {
      const { source, point, end: from } = this.quoted(inside, 0, name);
      const content = this.blocks(`${inside.slice(from).trimEnd()}${point} ${source}`);
      if (content.length) out.block({ type: 'blockquote', attrs: { id: newId() }, content });
    } else if (/^(?:tabular[xy*]?|xltabular|longtable|array)$/.test(full)) this.table(full, inside, out);
    else {
      let from = 0;
      for (let hit = option(inside, 0); hit && (name in ENV_ARGS || /(?:figure|table)$/.test(name)); hit = option(inside, from)) from = hit.end;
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
      if (/figure$/.test(name)) this.figure(text, out, marks);
      else this.read(text, out, marks);
      out.end();
    }
    return end;
  }

  private figure(text: string, out: Blocks, marks: Mark[]) {
    const [outer, before, drawn, above] = [this.captions, out.picture, this.drawn, this.above];
    // With a caption at both ends, the first is for the whole figure and the others stand below their pictures.
    const order = Array.from(text.matchAll(PLACES), ([, caption]) => !!caption);
    this.above = order[0] && !order[order.length - 1];
    [this.captions, out.picture, this.drawn] = [[], null, false];
    this.read(text, out, marks);
    this.placeCaptions(out, marks);
    this.captions = outer;
    this.above = above;
    out.picture ??= before;
    this.drawn ||= drawn;
  }

  /** The captions that wait belong to the last picture. */
  private placeCaptions(out: Blocks, marks: Mark[]) {
    const captions = this.captions!;
    this.captions = null;
    for (const value of captions) this.caption(value, out, marks, out.picture);
    this.captions = [];
  }

  /** The caption goes into the picture. Without one, or when that has a caption, it is a paragraph. */
  private caption(value: string, out: Blocks, marks: Mark[], picture: DocJSON | null) {
    out.end();
    if (picture && !picture.attrs!.caption) picture.attrs!.caption = this.line(value);
    else this.read(value, out, marks);
    out.end();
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
    for (let n = /tabular[xy*]$|^xl/.test(name) ? 2 : 1; n > 0; n--) from = argument(inside, option(inside, from)?.end ?? from).end;
    const rows = inside.slice(from).replace(/\\(?:hline|endhead|endfirsthead|endfoot|endlastfoot|(?:top|mid|bottom)rule)(?![a-zA-Z])(?:\[[^\]]{0,99}\])?|\\cmidrule(?:\[[^\]]{0,99}\])?(?:\([^)]{0,99}\))?\{[^}]{0,99}\}/g, '');
    out.end();
    for (const { text } of this.split(rows, /^\\(?:\\\*?|tabularnewline(?![a-zA-Z]))(?:[ \t]*\[[^\]]*\])?/)) {
      const pictures: DocJSON[] = [];
      const cells = this.split(text, /^&/).map((cell) => this.inline(cell.text, pictures));
      const content = joinText(cells.flatMap((cell, i) => [...(i ? [{ type: 'text', text: ' | ' }] : []), ...cell]).map(({ marks = [], ...node }) => ({ node, marks })));
      if (cells.some((cell) => cell.length)) out.block({ type: 'paragraph', attrs: { id: newId() }, content });
      pictures.forEach((picture) => out.block(picture));
    }
  }
}

export function readLatex(source: string, around: LatexSurroundings): LatexText {
  const reader = new Reader(around);
  const whole = reader.takeMacros(withoutComments(source.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n')));
  const start = whole.match(/\\begin\s*\{document\}/);
  const named = (command: string, tex = whole) => {
    const next = new RegExp(`\\\\${command}\\s*(?=[[{])`, 'g');
    const found: string[] = [];
    while (next.test(tex)) {
      const { value, end } = argument(tex, option(tex, next.lastIndex)?.end ?? next.lastIndex);
      found.push(value);
      next.lastIndex = end;
    }
    return found;
  };
  // Some classes want the abstract in front of the document.
  const abstract = named('abstract', whole.slice(0, start?.index ?? 0)).map((text) => `\\begin{abstract}${text}\\end{abstract}`).join('');
  const body = abstract + (start ? environment(whole, 'document', start.index! + start[0].length).value : whole);

  const used = LEVELS.filter((level) => new RegExp(`\\\\${level}\\*?\\s*[[{]`).test(body));
  // As in Markdown, the title is the first level, unless the text needs all three for itself.
  const top = used.length > 2 ? 1 : 2;
  reader.level = (command) => Math.min(3, top + Math.max(0, used.indexOf(command)));

  const options = [...whole.slice(0, start?.index).matchAll(/\\(?:documentclass\s*\[([^\]\\]*)|usepackage\s*(?:\[([^\]\\]*)\]\s*\{babel\}|\{(n?german)\}))/g)].map((hit) => hit.slice(1).join('')).join();
  // Without a main language, the last one is that of the text.
  const language = options.match(/\bmain\s*=\s*\w+/g)?.pop() ?? options.match(LANGUAGES)?.pop() ?? '';
  reader.german = /(?:germanb?|austrian)$/.test(language);

  const lines = (tex: string) => reader.plain(tex.replace(/\\(?:and|IEEEauthorblockA)(?![a-zA-Z])/g, '\\\\'), false).split('\n').map((line) => line.trim()).filter(Boolean);
  const title = lines(named('title')[0] ?? '').join(' ') || null;
  const byline = [...named('subtitle'), ...named('(?:author(?:snames|saffiliations)?|affil|institute)'), ...named('date').slice(0, 1)].flatMap(lines).join('\n');
  const content = reader.blocks(body);
  const style = /\{biblatex-chicago\}|style\s*=\s*\{?chicago/.test(whole) ? 'chicago' : (whole.match(/style\s*=\s*\{?(apa|mla)/)?.[1] as CitationStyle | undefined);
  return {
    title,
    byline,
    titlePage: /\\documentclass\s*\[[^\]\\]*\btitlepage\b/.test(whole),
    style: style ?? (/\{apacite\}|\\bibliographystyle\{apa/.test(whole) ? 'apa' : null),
    doc: { type: 'doc', content: content.length ? content : [{ type: 'paragraph', attrs: { id: newId() } }] },
    pictures: reader.pictures,
    cited: [...reader.cited.keys()],
    missing: { ...reader.missing, sources: [...new Set(reader.missing.sources)], pictures: [...new Set(reader.missing.pictures)] },
  };
}
