import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Node } from '@tiptap/pm/model';
import { describe, expect, it } from 'vitest';
import { bold, br, h, image, li, note, p, quote, stateOf, t, ul } from '../../core/__tests__/helpers';
import type { PageFormat, Reference, StoredImage } from '../../db/types';
import { parseDoc, schema, type DocJSON } from '../../editor/schema';
import { parseBibtex, writeBibtex } from '../references/bibtex';
import { manuscript } from './manuscript';
import { bibInside, readLatex } from './readLatex';
import { latexFile, texName, writeLatex } from './writeLatex';
import { zip } from './zip';

const { nodes, marks } = schema;
const italic = marks.italic.create();
const underline = marks.underline.create();
const link = (href: string) => marks.link.create({ href });
const cite = (refIds: string[], locator = '') => nodes.citation.create({ refIds, locator });
const ordered = (id: string, start: number, ...items: Node[]) => nodes.orderedList.create({ id, start }, items);

const blank = { container: '', publisher: '', volume: '', issue: '', pages: '', doi: '', url: '', accessed: '', tags: [] };
const lee: Reference = { ...blank, id: 'lee', type: 'book', title: 'Paths & {roads}', authors: [{ given: 'Ann', family: 'Lee' }], year: '2019', publisher: 'North' };
const muller: Reference = { ...blank, id: 'mul', type: 'article', title: 'Flüsse', authors: [{ given: 'Jörg, Jr.', family: 'Müller' }, { given: '', family: 'Institute of Rivers and Roads' }], year: '2020', container: 'Water', volume: '3', issue: '2', pages: '10–12', doi: '10.1000/a_b', tags: ['rivers'] };
const web: Reference = { ...blank, id: 'web', type: 'website', title: 'Maps', authors: [{ given: 'Ann', family: 'Lee' }], year: '2019', container: 'Atlas', url: 'https://a.b/x%20y?q=1&r=2#top', accessed: '2024-05-06' };
const library = [lee, muller, web];

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const pictures: StoredImage[] = [{ id: 'file-pic', src: PNG, width: 1200, height: 800 }];

const make = (content: Node[], essay: { format?: Partial<PageFormat>; citationStyle?: 'apa' | 'mla' | 'chicago' } = {}) =>
  manuscript({ name: 'My essay', citationStyle: 'apa', ...essay }, stateOf(...content).doc, library, pictures);
const write = (content: Node[], ...more: [Parameters<typeof make>[1]?]) => writeLatex(make(content, ...more), 'my-essay').tex;
const body = (...content: Node[]) => write(content).split('\\maketitle\n')[1].replace('\\thispagestyle{empty}\n', '').split('\n\\clearpage')[0].replace('\\end{document}', '').trim();

const tasks = nodes.taskList.create({ id: 'k' }, [nodes.taskItem.create({ id: 'k1', checked: true }, p('k2', 'Done')), nodes.taskItem.create({ id: 'k3' }, p('k4', 'Open'))]);
let deep: Node = ul('d', li('d0', p('d00', 'Deepest')));
for (let i = 1; i < 7; i++) deep = ul(`d${i}l`, li(`d${i}i`, p(`d${i}p`, `Level ${i}`), deep));

/** Everything the editor can hold, with the characters that mean something to LaTeX. */
const EVERYTHING = [
  h('h', 'Part & parcel'),
  p('a', '100% of #1 {a} \\ $5_x ^ ~ -- ``x\'\' “q” <<z>> ', t('bold ', bold), t('both', bold, italic), t(' low', underline), br(), '[sic]', br(), '*', t('site', link('https://a.b/c_(d)?x=1%20&y#z')), '.', note('A 50% note_')),
  nodes.heading.create({ id: 'h3', level: 3 }, [t('Deeper'), note('In a heading')]),
  p('b', 'One ', cite(['lee'], 'p. 12-14'), ' two ', cite(['mul', 'lee'], 'ch. 3'), ' three ', cite(['mul', 'web']), '.'),
  quote('q', p('q1', 'Said.'), p('q2', 'Twice.')),
  ordered('o', 3, li('o1', p('o2', '[Third]'), ul('u', li('u1', p('u2', 'Inner'), image('pic', 'Caption 5%'))))),
  tasks,
  deep,
  image('pic', 'A river & a road'),
];

describe('writeLatex', () => {
  it('escapes what LaTeX would read as a command', () => {
    expect(body(p('a', '100% of #1 {a} \\ $5_x ^ ~ -- \'\' é'))).toBe("100\\% of \\#1 \\{a\\} \\textbackslash{} \\$5\\_x \\textasciicircum{} \\textasciitilde{} -{}- '{}' é");
    expect(body(p('a', t('a ', bold), t('b', bold, italic), t('c', underline), br(), '[x]'))).toBe('\\textbf{a \\emph{b}}\\uline{c}\\\\{}\n[x]');
    expect(body(p('a', br(), t('site', link('https://a.b/%20#c')), br()))).toBe('\\href{https://a.b/\\%20\\#c}{site}');
  });

  it('writes citations as commands and brings the sources along', () => {
    const tex = write([p('a', cite(['lee'], 'pp. 12–14'), cite(['mul', 'lee'], 'ch. 3'), cite(['lee', 'gone']))]);
    expect(tex).toContain('\\parencite[{12--14}]{lee2019}\\parencites[{ch. 3}]{muller2020}{lee2019}\\parencite{lee2019} (missing source)');
    expect(tex).toContain('\\begin{filecontents*}[overwrite]{my-essay.bib}\n@book{lee2019,\n  author = {Lee, Ann},\n  title = {{Paths \\& \\{roads\\}}},');
    expect(tex).toContain('\\printbibliography[title={References}]');
    expect(write([p('a', 'No sources.')])).not.toContain('biblatex');
  });

  it('starts at \\section, whatever level the headings of the essay start at', () => {
    expect(body(h('h', 'Two'), nodes.heading.create({ id: 'i', level: 3 }, t('Three')))).toBe('\\section{Two}\n\n\\subsection{Three}');
  });

  it('writes the page format', () => {
    const plain = write([p('a', 'x')]);
    expect(plain).toContain('\\documentclass[12pt,a4paper]{article}');
    expect(plain).toContain('\\setstretch{1.5}');
    expect(plain).toContain('\\thispagestyle{empty}');
    const tex = write([p('a', 'x')], { format: { size: 14, spacing: 2, titlePage: true, byline: 'Ann Lee\nCourse #1', pageNumbers: 'top', font: 'Arial' } });
    expect(tex).toContain('\\documentclass[14pt,a4paper,titlepage]{extarticle}');
    expect(tex).toContain('\\author{Ann Lee\\\\{}\nCourse \\#1}');
    expect(tex).toContain('\\pagestyle{myheadings}');
    expect(tex).toContain('tgheros');
  });

  it('asks for LuaLaTeX only for text that needs it', () => {
    expect(write([p('a', 'Größe – “Œuvre” …')])).not.toContain('lualatex');
    expect(write([p('a', '日本')])).toContain('% !TeX program = lualatex');
  });

  it('puts pictures next to the text in a ZIP file that unzip accepts', async () => {
    const { name, blob } = latexFile(make([image('pic', 'River')]), 'Mÿ Essay: 2');
    expect(name).toBe('my-essay-2.zip');
    const folder = mkdtempSync(join(tmpdir(), 'draftwork-'));
    try {
      const file = join(folder, 'a.zip');
      writeFileSync(file, new Uint8Array(await blob.arrayBuffer()));
      expect(execFileSync('unzip', ['-t', file], { encoding: 'utf8' })).toContain('No errors detected');
      expect(execFileSync('unzip', ['-p', file, 'my-essay-2.tex'], { encoding: 'utf8' })).toContain('{images/picture-1.png}\n\\caption*{River}');
      writeFileSync(file, new Uint8Array(await zip([{ name: 'é.txt', data: new TextEncoder().encode('ü') }]).arrayBuffer()));
      expect(execFileSync('unzip', ['-p', file], { encoding: 'utf8' })).toBe('ü');
    } finally {
      rmSync(folder, { recursive: true });
    }
    expect(latexFile(make([p('a', 'x')]), 'Plan').name).toBe('plan.tex');
    expect(texName('日本')).toBe('essay');
  });
});

describe('writeBibtex', () => {
  it('can be read back', () => {
    const { text, keys } = writeBibtex(library);
    const read = parseBibtex(text);
    expect(read.problems).toEqual([]);
    expect(read.keys).toEqual([...keys.values()]);
    expect(read.keys).toEqual(['lee2019', 'muller2020', 'lee2019-2']);
    expect(read.references).toEqual(library.map(({ id: _, ...ref }) => ref));
  });
});

const file = (name: string) => ({ name }) as File;
const source = (key: string) => ({ lee2019: lee, muller2020: muller, 'lee2019-2': web })[key];
const read = (tex: string) => readLatex(tex, { source, picture: (path) => (path.startsWith('images/') ? file(path) : undefined) });
/** Structure and text, with marks in front of the text and without ids. */
function shape(node: DocJSON): unknown {
  if (node.type === 'text') return [...(node.marks ?? []).map((m) => m.type), node.text].join('|');
  const { id: _, imageId: __, ...attrs } = node.attrs ?? {};
  return [node.type, ...(Object.keys(attrs).length ? [attrs] : []), ...(node.content ?? []).map(shape)];
}
const shapes = (tex: string) => (shape(parseDoc(read(tex).doc).toJSON()) as unknown[]).slice(1);
const para = (tex: string) => (shapes(tex) as unknown[][]).map((block) => block.slice(1).join(''));

describe('readLatex', () => {
  it('reads back what writeLatex writes', () => {
    const essay = make(EVERYTHING, { citationStyle: 'mla', format: { titlePage: true, byline: 'Ann Lee\nCourse #1' } });
    const { tex } = writeLatex(essay, 'my-essay');
    const back = read(tex);
    expect(back).toMatchObject({ title: 'My essay', byline: 'Ann Lee\nCourse #1', titlePage: true, style: 'mla', missing: { sources: [], pictures: [], files: [], formulas: 0 } });
    expect(parseBibtex(bibInside(tex)).keys).toEqual(['lee2019', 'muller2020', 'lee2019-2']);
    // Straight quotation marks become typographic ones, as LaTeX prints them. "p." is written by the citation style.
    const wanted = JSON.stringify(essay.blocks.map((b) => shape(b.toJSON()))).replaceAll('``', '‘‘').replaceAll("''", '’’').replace('p. 12-14', '12–14');
    expect(JSON.stringify(shapes(tex))).toBe(wanted);
    expect(back.pictures.size).toBe(2);
  });

  it('reads a paper written by hand', () => {
    const tex = String.raw`
\documentclass[a4paper]{article} % the class
\usepackage[utf8]{inputenc}
\newcommand{\eg}{e.g.\ }
\newcommand{\term}[2][x]{\textbf{#2} (#1)}
\def\org{Water Board}
\title{On \emph{Rivers}\thanks{With help.}}
\author{Ann Lee \and J\"org M\"uller\\ Oslo}
\begin{document}
\maketitle
\begin{abstract}Short.\end{abstract}
\section[Short]{Start}\label{sec:a}
First line % a comment
goes on, 100\% sure. See Section~\ref{sec:a}.
% a comment between lines
Still the \org{} paragraph\footnote{A \emph{note}, see \cite{lee2019}.}, \eg \term[y]{this} and {\bf bold} text.

As \citet{lee2019} and others \citep[see][12--14]{muller2020,nobody} say, QUOTE'' --- $x$ is $10^{6}$~m\ldots
\begin{enumerate}[start=3]
  \item One
    \begin{itemize} \item Inner \end{itemize}
  \item[] Two
\end{enumerate}
\begin{figure}[ht]\centering
  \includegraphics[width=5cm]{images/map.png}
  \caption[S]{A \textit{map}}\label{f}
\end{figure}
\begin{figure}\includegraphics{lost}\caption{Gone}\end{figure}
\begin{tabular}{l|r} \hline A & B \\ C & \textbf{D} \\ \hline \end{tabular}
\begin{equation} a_1 = b \end{equation}
\begin{verbatim}
50% {raw} \x
\end{verbatim}
\input{more}
\unknown[opt]{kept} \url{https://a.b/x%20y} \href{https://c.d/\#e}{site}
\end{document} ignored`.replace('QUOTE', '``quote');
    const { title, byline, missing } = read(tex);
    expect(title).toBe('On Rivers');
    expect(byline).toBe('Ann Lee\nJörg Müller\nOslo');
    expect(missing).toEqual({ sources: ['nobody'], pictures: ['lost'], files: ['more'], formulas: 2 });
    const text = (value: string) => ['paragraph', value];
    expect(shapes(tex)).toEqual([
      ['heading', { level: 2 }, 'Abstract'],
      text('Short.'),
      ['heading', { level: 2 }, 'Start'],
      ['paragraph', 'First line goes on, 100% sure. See Section\u00a0[sec:a]. Still the Water Board paragraph', ['footnote', { text: 'A note, see (Lee, 2019).' }], ', e.g. ', 'bold|this', ' (y) and ', 'bold|bold', ' text.'],
      ['paragraph', 'As Lee ', ['citation', { refIds: ['lee'], locator: '' }], ' and others see ', ['citation', { refIds: ['mul'], locator: '12–14' }], ' [nobody] say, “quote” — x is $10^{6}$\u00a0m…'],
      ['orderedList', { start: 3, type: null }, ['listItem', text('One'), ['bulletList', ['listItem', text('Inner')]]], ['listItem', text('Two')]],
      ['image', { alt: '', caption: 'A map' }],
      text('Gone'),
      text('A | B'),
      ['paragraph', 'C | ', 'bold|D'],
      text('\\begin{equation} a_1 = b \\end{equation}'),
      text('50% {raw} \\x'),
      ['paragraph', 'kept ', 'link|https://a.b/x%20y', ' ', 'link|site'],
    ]);
  });

  it('keeps the text of files that are broken or play tricks', () => {
    expect(para('One {two \\textbf{three')).toEqual(['One two bold|three']);
    expect(para('\\newcommand{\\a}{x\\b\\a}\\newcommand\\b{y\\a}Go \\a{} on')).toEqual(['Go xy on']);
    expect(para('\\begin{itemize}\\item Open')).toEqual(['listItem,paragraph,Open']);
    expect(para('A $5 bill')).toEqual(['A $5 bill']);
    expect(para('\\begin{nosuch}[Name] Kept \\end{nosuch}')).toEqual(['[Name] Kept']);
    expect(shapes('')).toEqual([['paragraph']]);
    expect(para('a\\\\[2pt]b\\\\')).toEqual(['ahardBreakb']);
  });
});
