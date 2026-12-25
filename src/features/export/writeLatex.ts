import type { Node } from '@tiptap/pm/model';
import type { CitationStyle, PageFormat, StoredImage } from '../../db/types';
import { escapeTex, writeBibtex } from '../references/bibtex';
import type { Manuscript } from './manuscript';
import { zip } from './zip';

/** The free fonts of a TeX system that look like each font and take the same room, for pdfLaTeX and for the newer engines. */
const FONT_LINES: Record<PageFormat['font'], [string, string]> = {
  'Times New Roman': ['\\usepackage{tgtermes}', gyre('texgyretermes')],
  Arial: ['\\usepackage{tgheros}\\renewcommand{\\familydefault}{\\sfdefault}', gyre('texgyreheros')],
  Georgia: ['\\usepackage{gelasio}', '\\usepackage{gelasio}'],
  Garamond: ['\\usepackage{ebgaramond}', '\\usepackage{ebgaramond}'],
  Calibri: ['\\usepackage[sfdefault]{carlito}', '\\usepackage[sfdefault]{carlito}'],
};
function gyre(name: string): string {
  return `\\setmainfont{${name}}[Extension=.otf, UprightFont=*-regular, BoldFont=*-bold, ItalicFont=*-italic, BoldItalicFont=*-bolditalic]`;
}

const STYLES: Record<CitationStyle, string> = {
  apa: '\\usepackage[style=apa,backend=biber]{biblatex}',
  mla: '\\usepackage[style=mla,backend=biber]{biblatex}',
  chicago: '\\usepackage[authordate,backend=biber]{biblatex-chicago}',
};

/** Everything pdfLaTeX prints without more packages. Other writing systems and symbols need LuaLaTeX. */
const BEYOND_PDFLATEX = /[^\u0000-\u0125\u0128-\u0137\u0139-\u013e\u0141-\u0148\u014a-\u0165\u0168-\u017e\u0218-\u021b\u2010-\u2015\u2018-\u201a\u201c-\u201e\u2020-\u2022\u2026\u2030\u2039\u203a\u20ac\u2116\u2122\u2190-\u2193\u2212]/;
const HEADINGS = ['section', 'subsection', 'subsubsection'];
/** Text width of the page in pixels, 96 to the inch. */
const PAGE_WIDTH = 605;

/** For the names of files that LaTeX reads: no spaces and no letters it may trip over. */
export const texName = (name: string): string =>
  name.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80).toLowerCase() || 'essay';

const address = (url: string) => url.replace(/[{}\\^\s]/g, encodeURIComponent).replace(/[%#&]/g, '\\$&');

/** One LaTeX file that holds its sources too. `pictures` are the files it needs next to it. */
export function writeLatex({ title, blocks, cite, style, cited, format, bibliography, pictures }: Manuscript, name: string): { tex: string; pictures: { name: string; image: StoredImage }[] } {
  const { text: bib, keys } = writeBibtex(cited);
  const files: { name: string; image: StoredImage }[] = [];
  const needs = new Set<string>();
  let deepest = 0;

  function citation(node: Node): string {
    const { refIds, locator } = node.attrs as { refIds: string[]; locator: string };
    const known = refIds.flatMap((id) => keys.get(id) ?? []);
    const missing = known.length < refIds.length;
    if (!known.length) return escapeTex(cite(node).map((r) => r.text).join(''));
    // BibLaTeX writes "p." itself.
    const where = escapeTex(locator.trim().replace(/^pp?(?:\.\s*|\s+)(?=[\divxlcdm])/i, '')).replace(/(\d)\s*[-–—]\s*(?=\d)/g, '$1--');
    const note = where && `[{${where}}]`;
    // The group ends the list of sources: \parencites would take a "[" in the text behind it too.
    const command = !note || known.length === 1 ? `\\parencite${note}{${known.join(',')}}` : `{\\parencites${note}{${known[0]}}{${known.slice(1).join(',')}}}`;
    return command + (missing ? ' (missing source)' : '');
  }

  /** `lineBreak` is null where LaTeX allows none, as in a heading. */
  function inline(block: Node, lineBreak: string | null = '\\\\'): string {
    const all: Node[] = [];
    block.forEach((node) => all.push(node));
    const isText = (node: Node) => node.type.name !== 'hardBreak';
    const nodes = all.slice(all.findIndex(isText), all.findLastIndex(isText) + 1);

    const one = (node: Node, i: number): string => {
      if (node.type.name === 'citation') return citation(node);
      if (node.type.name === 'footnote') return `\\footnote{${escapeTex(node.attrs.text)}}`;
      if (node.type.name === 'hardBreak') {
        // "[" and "*" behind a line break would be read as part of it.
        return lineBreak === null ? ' ' : `${lineBreak}${/^\s*[[*]/.test(nodes[i + 1]?.text ?? '') ? '{}' : ''}\n`;
      }
      let text = escapeTex(node.text ?? '');
      if (node.marks.some((m) => m.type.name === 'underline')) {
        needs.add('\\usepackage[normalem]{ulem}');
        text = `\\uline{${text}}`;
      }
      const link = node.marks.find((m) => m.type.name === 'link');
      return link ? `\\href{${address(link.attrs.href)}}{${text}}` : text;
    };
    const wrap = (from: number, to: number, [mark, ...inner]: [string, string][]): string => {
      if (!mark) return nodes.slice(from, to).map((node, i) => one(node, from + i)).join('');
      const has = (i: number) => nodes[i].marks.some((m) => m.type.name === mark[0]);
      let out = '';
      for (let i = from, end; i < to; i = end) {
        end = i + 1;
        while (end < to && has(end) === has(i)) end++;
        const text = wrap(i, end, inner);
        out += has(i) ? `\\${mark[1]}{${text}}` : text;
      }
      return out;
    };
    return nodes.length ? wrap(0, nodes.length, [['bold', 'textbf'], ['italic', 'emph']]).trim() : '';
  }

  function picture({ attrs }: Node): string {
    const image = pictures.get(attrs.imageId);
    const caption = escapeTex(attrs.caption);
    if (!image) return caption && `\\begin{center}\n${caption}\n\\end{center}`;
    const file = `images/picture-${files.length + 1}.${image.src.startsWith('data:image/png') ? 'png' : 'jpg'}`;
    files.push({ name: file, image });
    needs.add('\\usepackage{graphicx}').add('\\usepackage{float}').add('\\usepackage{caption}');
    const width = Math.min(1, image.width / PAGE_WIDTH);
    const size = `width=${width === 1 ? '' : +width.toFixed(2)}\\linewidth,height=0.8\\textheight,keepaspectratio`;
    const alt = attrs.alt && `,alt={${escapeTex(attrs.alt)}}`;
    // [H] keeps the picture where the writer put it.
    return `\\begin{figure}[H]\n\\centering\n\\includegraphics[${size}${alt}]{${file}}\n${caption && `\\caption*{${caption}}\n`}\\end{figure}`;
  }

  const levels = blocks.flatMap((b) => (b.type.name === 'heading' ? [b.attrs.level as number] : []));
  const top = Math.min(...levels, 3);
  const inside = (node: Node, depth: number) => Array.from({ length: node.childCount }, (_, i) => block(node.child(i), depth)).filter(Boolean).join('\n\n');

  function block(node: Node, depth: number): string {
    deepest = Math.max(deepest, depth);
    const list = (name: string, options: string, label: (item: Node) => string) => {
      const items: string[] = [];
      node.forEach((item) => {
        const text = inside(item, depth + 1);
        items.push(`\\item${label(item)} ${text.startsWith('[') ? '{}' : ''}${text}`);
      });
      return `\\begin{${name}}${options}\n${items.join('\n')}\n\\end{${name}}`;
    };
    switch (node.type.name) {
      case 'heading': {
        const text = inline(node, null);
        // A note must not be repeated in a table of contents.
        const short = /\\(?:footnote|parencites?)\b/.test(text) ? `[{${escapeTex(node.textBetween(0, node.content.size, ' ', '')).trim()}}]` : '';
        return `\\${HEADINGS[Math.max(0, node.attrs.level - top)]}${short}{${text}}`;
      }
      case 'blockquote':
        return `\\begin{quote}\n${inside(node, depth + 1)}\n\\end{quote}`;
      case 'bulletList':
        return list('itemize', '', () => '');
      case 'orderedList': {
        const start = node.attrs.start ?? 1;
        if (start !== 1) needs.add('\\usepackage{enumitem}');
        return list('enumerate', start === 1 ? '' : `[start=${start}]`, () => '');
      }
      case 'taskList':
        needs.add('\\usepackage{amssymb}');
        return list('itemize', '', (item) => (item.attrs.checked ? '[$\\boxtimes$]' : '[$\\square$]'));
      case 'image':
        return picture(node);
      default:
        return inline(node);
    }
  }

  const body = blocks.map((node) => block(node, 0)).filter(Boolean).join('\n\n');
  if (deepest > 4) {
    // LaTeX stops at four lists inside each other unless it is told otherwise.
    needs.add('\\usepackage{enumitem}');
    needs.add('\\setlistdepth{20}\\renewlist{itemize}{itemize}{20}\\setlist[itemize]{label=\\textbullet}\\renewlist{enumerate}{enumerate}{20}\\setlist[enumerate]{label=\\arabic*.}');
  }
  const sources = bibliography.entries.length > 0;
  const unicode = BEYOND_PDFLATEX.test(escapeTex(title + format.byline) + body + bib);
  const { font, size, spacing, titlePage, byline, pageNumbers } = format;
  const [plain, modern] = FONT_LINES[font];
  const lines = [
    ...(unicode ? ['% !TeX program = lualatex', '% This text has characters that pdfLaTeX cannot print. On Overleaf, choose LuaLaTeX in the menu. Any that are still', '% missing in the PDF are not in this font: name one that has them in \\setmainfont below.'] : []),
    `% From Draftwork. Open it in Overleaf, or run: latexmk ${unicode ? '-lualatex' : '-pdf'} ${name}.tex`,
    `\\documentclass[${size}pt,a4paper${titlePage ? ',titlepage' : ''}]{${size > 12 ? 'ext' : ''}article}`,
    '\\usepackage{iftex}',
    `\\ifPDFTeX\n  \\usepackage[T1]{fontenc}\n  \\DeclareUnicodeCharacter{2212}{\\textminus}\n  ${plain}\n\\else\n  \\usepackage{fontspec}\n  ${modern}\n\\fi`,
    '\\usepackage[margin=2.5cm]{geometry}',
    '\\usepackage{parskip}',
    '\\usepackage{setspace}',
    `\\setstretch{${spacing}}`,
    ...needs,
    ...(sources
      ? [
          '\\usepackage[american]{babel}',
          '\\usepackage{csquotes}',
          STYLES[style],
          `% The sources. LaTeX writes them to ${name}.bib.`,
          `\\begin{filecontents*}[overwrite]{${name}.bib}\n${bib}\\end{filecontents*}`,
          `\\addbibresource{${name}.bib}`,
        ]
      : []),
    '\\usepackage[hidelinks]{hyperref}',
    '% Headings without numbers. Delete this line to number them.',
    '\\setcounter{secnumdepth}{0}',
    ...(pageNumbers === 'none' ? ['\\pagestyle{empty}'] : pageNumbers === 'top' ? ['\\pagestyle{myheadings}'] : []),
    '',
    `\\title{${escapeTex(title)}}`,
    `\\author{${titlePage ? byline.split('\n').map((line) => escapeTex(line.trim())).filter(Boolean).join('\\\\{}\n') : ''}}`,
    '\\date{}',
    '',
    '\\begin{document}',
    '\\maketitle',
    ...(titlePage ? ['\\setcounter{page}{2}'] : pageNumbers === 'none' ? ['\\thispagestyle{empty}'] : pageNumbers === 'top' ? ['\\thispagestyle{myheadings}'] : []),
    '',
    body,
    '',
    ...(sources ? ['\\clearpage', `\\printbibliography[title={${bibliography.heading}}]`, ''] : []),
    '\\end{document}',
    '',
  ];
  return { tex: lines.join('\n'), pictures: files };
}

/** The file to download: the text alone, or with its pictures in a ZIP file, which Overleaf opens as a project. */
export function latexFile(manuscript: Manuscript, name: string): { name: string; blob: Blob } {
  const file = texName(name);
  const { tex, pictures } = writeLatex(manuscript, file);
  if (!pictures.length) return { name: `${file}.tex`, blob: new Blob([tex], { type: 'application/x-tex' }) };
  const decode = ({ src }: StoredImage) => Uint8Array.from(atob(src.slice(src.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  const files = [{ name: `${file}.tex`, data: new TextEncoder().encode(tex) }, ...pictures.map((p) => ({ name: p.name, data: decode(p.image) }))];
  return { name: `${file}.zip`, blob: zip(files) };
}
