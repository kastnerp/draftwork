import { DOMSerializer } from '@tiptap/pm/model';
import { schema } from '../../editor/schema';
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

/**
 * The essay as a page to print. Built from the document model, never from HTML text. Browsers cannot
 * place notes at the foot of a printed page, so they follow the text.
 */
export function printPage({ title, blocks, cite, bibliography }: Manuscript): HTMLElement {
  const notes: string[] = [];
  const serializer = new DOMSerializer(
    {
      ...DOMSerializer.nodesFromSchema(schema),
      citation: (node) => element('span', styled(cite(node))),
      footnote: (node) => element('sup', [String(notes.push(node.attrs.text))]),
    },
    DOMSerializer.marksFromSchema(schema),
  );
  const page = element('article', [element('h1', [title], 'print-title'), ...blocks.map((node) => serializer.serializeNode(node))], 'print-page document');
  if (notes.length) page.append(element('h2', ['Notes']), element('ol', notes.map((text) => element('li', [text]))));
  if (bibliography.entries.length) {
    page.append(element('h2', [bibliography.heading]), ...bibliography.entries.map((runs) => element('p', styled(runs), 'print-entry')));
  }
  return page;
}

/** Opens the browser's print dialog, where the writer can choose to save a PDF. */
export function print(manuscript: Manuscript): void {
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
  window.print();
}
