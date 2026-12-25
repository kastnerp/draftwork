import { DOMSerializer } from '@tiptap/pm/model';
import { schema } from '../../editor/schema';
import type { PageFormat } from '../../db/types';
import type { Run } from '../references/styles';
import type { Manuscript } from './manuscript';
import './print.css';

function element(tag: string, children: (globalThis.Node | string)[] = [], className = ''): HTMLElement {
  const el = document.createElement(tag);
  el.className = className;
  el.append(...children);
  return el;
}
const styled = (runs: Run[]) => runs.map(({ text, italic }) => (italic ? element('em', [text]) : text));

/** Stand-ins for computers that do not have the font. */
const FAMILIES: Record<PageFormat['font'], string> = {
  'Times New Roman': '"Times New Roman", Times, "Liberation Serif", serif',
  Georgia: 'Georgia, Gelasio, serif',
  Garamond: 'Garamond, "EB Garamond", "Apple Garamond", serif',
  Arial: 'Arial, Helvetica, "Liberation Sans", sans-serif',
  Calibri: 'Calibri, Carlito, sans-serif',
};

/** Page numbers in the margin: Chrome and its relatives print them, other browsers leave them out. */
function pageStyle({ font, size, pageNumbers, titlePage }: PageFormat): string {
  if (pageNumbers === 'none') return '';
  const box = pageNumbers === 'top' ? '@top-right' : '@bottom-center';
  return `@page { ${box} { content: counter(page); font: ${size}pt ${FAMILIES[font]}; } }${titlePage ? ` @page :first { ${box} { content: none; } }` : ''}`;
}

/**
 * The essay as a page to print. Built from the document model, never from HTML text. Browsers cannot
 * place notes at the foot of a printed page, so they follow the text.
 */
export function printPage({ title, blocks, cite, bibliography, format, pictures }: Manuscript): HTMLElement {
  const notes: string[] = [];
  const serializer = new DOMSerializer(
    {
      ...DOMSerializer.nodesFromSchema(schema),
      citation: (node) => element('span', styled(cite(node))),
      footnote: (node) => element('sup', [String(notes.push(node.attrs.text))]),
      image: ({ attrs }) => {
        const image = pictures.get(attrs.imageId);
        const img = image && Object.assign(document.createElement('img'), { src: image.src, alt: attrs.alt, width: image.width });
        return element('figure', [...(img ? [img] : []), ...(attrs.caption ? [element('figcaption', [attrs.caption])] : [])]);
      },
    },
    DOMSerializer.marksFromSchema(schema),
  );
  const heading = element('h1', [title], 'print-title');
  const first = format.titlePage ? element('header', [heading, ...format.byline.split('\n').map((line) => element('p', [line]))], 'print-first') : heading;
  const page = element('article', [element('style', [pageStyle(format)]), first, ...blocks.map((node) => serializer.serializeNode(node))], 'print-page document');
  // Word's single spacing is about 1.15 times the size of the letters.
  Object.assign(page.style, { fontFamily: FAMILIES[format.font], fontSize: `${format.size}pt`, lineHeight: String(+(format.spacing * 1.15).toFixed(3)) });
  if (notes.length) page.append(element('h2', ['Notes']), element('ol', notes.map((text) => element('li', [text]))));
  if (bibliography.entries.length) {
    page.append(element('h2', [bibliography.heading]), ...bibliography.entries.map((runs) => element('p', styled(runs), 'print-entry')));
  }
  return page;
}

/** Opens the browser's print dialog, where the writer can choose to save a PDF. */
export async function print(manuscript: Manuscript): Promise<void> {
  document.querySelector('.print-page')?.remove();
  const page = printPage(manuscript);
  const { title } = document;
  document.body.append(page);
  // Browsers suggest the page title as the file name.
  document.title = manuscript.title;
  window.addEventListener(
    'afterprint',
    () => {
      page.remove();
      document.title = title;
    },
    { once: true },
  );
  // A picture that is still loading would leave a gap on the page.
  await Promise.all([...page.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
  window.print();
}
