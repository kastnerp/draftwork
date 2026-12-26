import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { editor, newEssay, saved, storedDoc, typeText } from './helpers';

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
  // Playwright catches choosers only once someone listens, and a key can be faster than that.
  page.on('filechooser', () => {});
});

const tool = (page: Page, name: string) => page.getByRole('navigation', { name: 'Essay tools' }).getByRole('button', { name }).click();
const panel = (page: Page, name: string) => page.getByRole('region', { name });

/** A real picture, drawn by the browser. */
const picture = async (page: Page, name = 'map.png', height = 120) => ({
  name,
  mimeType: 'image/png',
  buffer: Buffer.from(
    await page.evaluate((height) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 300, height });
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#2a6294';
      context.fillRect(0, 0, 300, height);
      return canvas.toDataURL('image/png').split(',')[1];
    }, height),
    'base64',
  ),
});

async function choose(page: Page, open: () => Promise<void>, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  const chooser = page.waitForEvent('filechooser');
  await open();
  await (await chooser).setFiles(files);
}

async function exported(page: Page, button: string) {
  const download = page.waitForEvent('download');
  await panel(page, 'Export').getByRole('button', { name: button }).click();
  const file = await download;
  return { name: file.suggestedFilename(), data: readFileSync((await file.path())!) };
}

async function insertPicture(page: Page, height?: number) {
  await page.keyboard.type('/pict');
  await choose(page, () => page.keyboard.press('Enter'), [await picture(page, 'map.png', height)]);
  await expect(editor(page).locator('figure img')).toBeVisible();
}

test('a picture with its caption is kept, undone and exported', async ({ page }) => {
  await newEssay(page, 'Before.\n');
  await insertPicture(page);
  const figure = editor(page).locator('figure');
  await expect(figure.locator('img')).toHaveJSProperty('naturalWidth', 300);
  await figure.getByRole('textbox', { name: 'Caption' }).fill('The river');
  await figure.getByRole('textbox', { name: /^Description/ }).fill('A blue map');
  await saved(page);
  await page.reload();
  await expect(figure.getByRole('textbox', { name: 'Caption' })).toHaveValue('The river');
  await expect(figure.getByRole('img', { name: 'A blue map' })).toHaveJSProperty('naturalWidth', 300);

  await tool(page, 'Export');
  expect((await exported(page, 'Word')).data.includes('word/media/')).toBe(true);
  expect((await exported(page, 'Markdown')).data.toString()).toMatch(/!\[A blue map\]\(data:image\/png;base64,[^)]+\)\\\n\*The river\*/);
  const latex = await exported(page, 'LaTeX');
  expect(latex.name).toMatch(/\.zip$/);
  expect(latex.data.includes('\\caption*{The river}')).toBe(true);

  await figure.locator('img').click();
  await figure.getByRole('button', { name: 'Remove picture' }).click();
  await expect(figure).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(figure.locator('img')).toBeVisible();
});

test.describe('while pictures are prepared', () => {
  /** Chooses two pictures that stay in preparation until `ready` is called. */
  async function slowPictures(page: Page) {
    await page.evaluate(() => {
      const { decode } = Image.prototype;
      const ready = new Promise<void>((resolve) => Object.assign(window, { ready: resolve }));
      Image.prototype.decode = function () {
        return ready.then(() => decode.call(this));
      };
    });
    await page.keyboard.type('/pict');
    await choose(page, () => page.keyboard.press('Enter'), [await picture(page), await picture(page)]);
  }
  const ready = (page: Page) => page.evaluate(() => (window as unknown as { ready(): void }).ready());
  const figures = (page: Page) => editor(page).locator('figure');

  test('the cursor waits and goes below the last one', async ({ page }) => {
    await newEssay(page, 'Above.\n');
    await slowPictures(page);
    await ready(page);
    await expect(figures(page)).toHaveCount(2);
    await page.keyboard.type('Below.');
    await expect(editor(page).locator('p')).toHaveText(['Above.', 'Below.']);
    await expect(figures(page)).toHaveCount(2);
  });

  test('a writer who goes on is left alone', async ({ page }) => {
    await newEssay(page, 'Above.\n');
    await slowPictures(page);
    await page.keyboard.type('One wo');
    await ready(page);
    await expect(figures(page)).toHaveCount(2);
    await page.keyboard.type('rd.');
    await expect(editor(page).locator('p').nth(1)).toHaveText('One word.');
  });

  test('a writer in another field stays there', async ({ page }) => {
    await newEssay(page, 'Above.\n');
    await slowPictures(page);
    const name = page.getByRole('textbox', { name: 'Essay name' });
    await name.fill('On ri');
    await ready(page);
    await expect(figures(page)).toHaveCount(2);
    await page.keyboard.type('vers');
    await expect(name).toHaveValue('On rivers');
  });

  test('leaving waits for them', async ({ page }) => {
    await newEssay(page, 'Above.\n');
    await slowPictures(page);
    await page.getByRole('link', { name: 'Draftwork, all essays' }).click();
    await page.waitForTimeout(200);
    await ready(page);
    await page.getByRole('link', { name: 'Untitled essay' }).click();
    await expect(figures(page)).toHaveCount(2);
  });
});

test('the page format is kept and used for Word, print and LaTeX', async ({ page }) => {
  await newEssay(page, 'Some text.');
  await tool(page, 'Export');
  const format = panel(page, 'Export');
  await format.getByLabel('Font').selectOption('Georgia');
  await format.getByLabel('Size').selectOption('14 pt');
  await format.getByLabel('Line spacing').selectOption('Double');
  await format.getByLabel('Page numbers').selectOption('Bottom centre');
  await format.getByLabel('Title page').click();
  await format.getByLabel('Under the title').fill('Ann Lee\nCourse');
  const { data } = await exported(page, 'LaTeX');
  expect(data.toString()).toMatch(/titlepage[\s\S]*Ann Lee\\\\/);

  // Kept from closing, so that the pages can be looked at.
  await page.evaluate(() => (window.print = () => void document.body.setAttribute('data-printed', '')));
  await format.getByRole('button', { name: /^Print/ }).click();
  await expect(page.locator('body[data-printed]')).toHaveCount(1);

  await page.reload();
  await tool(page, 'Export');
  await expect(format.getByLabel('Font')).toHaveValue('Georgia');
  await expect(format.getByLabel('Line spacing')).toHaveValue('2');
  await expect(format.getByLabel('Under the title')).toHaveValue('Ann Lee\nCourse');
});

test('print is dark on white and fits the page, whatever the theme', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('draftwork:theme', 'dark'));
  await newEssay(page, 'Some text.\n');
  await insertPicture(page, 2000);
  await tool(page, 'Export');
  const format = panel(page, 'Export');
  await format.getByLabel('Font').selectOption('Arial');
  await format.getByLabel('Size').selectOption('10 pt');
  await format.getByLabel('Page numbers').selectOption('Top right');
  await format.getByLabel('Title page').click();
  await format.getByLabel('Under the title').fill(`https://docs.google.com/${'x'.repeat(400)}`);
  await page.evaluate(() => (window.print = () => void document.body.setAttribute('data-printed', '')));
  await format.getByRole('button', { name: /^Print/ }).click();
  await expect(page.locator('body[data-printed]')).toHaveCount(1);
  await page.emulateMedia({ media: 'print' });

  // Page numbers take their colour from the root element. What is too wide makes the browser shrink every page.
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');
  expect(await page.locator('.print-page style').textContent()).toContain('font: 10pt Arial');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.locator('.print-page img').evaluate((img) => img.clientHeight / innerHeight)).toBeCloseTo(0.85);
});

test('a Markdown file brings its pictures in, and says when one has no place', async ({ page }) => {
  await newEssay(page, 'Old.');
  await tool(page, 'Export');
  const src = `data:image/png;base64,${(await picture(page)).buffer.toString('base64')}`;
  const text = `Before ![One](${src}) after[^1].\n\n![][image1]\n\n[^1]: A note ![with a map](${src}).\n\n[image1]: <${src}>\n`;
  await choose(page, () => panel(page, 'Export').getByRole('button', { name: 'Choose files' }).click(), [{ name: 'doc.md', mimeType: 'text/markdown', buffer: Buffer.from(text) }]);
  await expect(page.getByText('1 picture could not be read.')).toBeVisible();
  await expect(editor(page).locator('figure img')).toHaveCount(2);
  await expect(editor(page).getByRole('img', { name: 'One' })).toHaveJSProperty('naturalWidth', 300);
  await expect(editor(page).locator('p').filter({ hasText: /\S/ })).toHaveText(['Before', /^after/]);
});

test('a LaTeX file comes in with its sources and pictures', async ({ page }) => {
  await newEssay(page, 'Old.');
  await tool(page, 'Export');
  const tex = String.raw`\documentclass{article}\title{Rivers}\author{Ann Lee}
\begin{document}\maketitle
\section{Start}
As \textbf{Lee} says \parencite[12]{lee}, and \cite{nobody}.\footnote{See \cite[3]{kim}.}
\begin{figure}\includegraphics{images/map}\caption{A map}\end{figure}
\end{document}`;
  const bib = '@book{lee, author = {Lee, Mina}, title = {Water}, year = {2019}}\n@book{kim, author = {Kim, Bo}, title = {In a note}, year = {2020}}\n@book{other, author = {Other, O.}, title = {Not cited}, year = {2000}}';
  await choose(page, () => panel(page, 'Export').getByRole('button', { name: 'Choose files' }).click(), [
    { name: 'paper.tex', mimeType: 'text/x-tex', buffer: Buffer.from(tex) },
    { name: 'refs.bib', mimeType: 'text/x-bibtex', buffer: Buffer.from(bib) },
    await picture(page, 'map.png'),
  ]);
  await expect(page.getByRole('textbox', { name: 'Essay name' })).toHaveValue('Rivers');
  await expect(page.getByText(/Sources not found: nobody/)).toBeVisible();
  await expect(editor(page).getByRole('heading', { name: 'Start' })).toBeVisible();
  await expect(editor(page).locator('.citation')).toHaveText('(Lee, 2019, p. 12)');
  await expect(editor(page).locator('figure img')).toHaveJSProperty('naturalWidth', 300);
  await expect(editor(page).getByRole('textbox', { name: 'Caption' })).toHaveValue('A map');

  // Only what the essay cites joins the library, and the way back out gives the same essay.
  await page.goto('/#/references');
  await expect(page.getByText('Water')).toBeVisible();
  await expect(page.getByText('In a note')).toBeVisible();
  await expect(page.getByText('Not cited')).toHaveCount(0);
});

test('a version is compared with the text now', async ({ page }) => {
  await newEssay(page, 'The big cat sat here.\nSecond one.\nThird.\nFourth.\nFifth.');
  await tool(page, 'Versions');
  await panel(page, 'Versions').getByRole('textbox', { name: /^Name/ }).fill('First');
  await panel(page, 'Versions').getByRole('button', { name: 'Save version' }).click();
  const actions = panel(page, 'Versions').getByRole('button', { name: 'Actions for First' });
  await actions.click();
  await page.getByRole('menuitem', { name: 'Compare with the text now' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('The words are the same');
  await dialog.getByRole('button', { name: 'Close' }).last().click();

  const word = await editor(page).evaluate((el) => {
    const range = document.createRange();
    const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()!;
    range.setStart(text, 'The big '.length);
    range.setEnd(text, 'The big cat'.length);
    const { x, y, width, height } = range.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  });
  await page.mouse.dblclick(word.x, word.y);
  await page.keyboard.type('dog');
  await typeText(page, ' More words.');
  await actions.click();
  await page.getByRole('menuitem', { name: 'Compare with the text now' }).click();
  await expect(dialog).toContainText('3 words added, 1 removed');
  await expect(dialog.locator('del')).toHaveText([/cat/]);
  await expect(dialog.locator('ins')).toHaveText([/dog/, /More words\./]);
  await dialog.getByText('3 paragraphs without changes').click();
  await expect(dialog.getByText('Second one.')).toBeVisible();

  await dialog.getByRole('button', { name: 'This version', exact: true }).click();
  await expect(dialog.getByRole('document', { name: 'Text of this version' })).toContainText('The big cat sat here.');
});

test('full screen shows only the text, and can keep the line in the middle', async ({ page }) => {
  await newEssay(page, Array.from({ length: 40 }, (_, i) => `Line ${i}.`).join('\n'));
  await page.getByRole('button', { name: 'Full screen' }).click();
  await expect(page.getByRole('navigation', { name: 'Essay tools' })).toBeHidden();
  await expect(page.getByRole('region', { name: 'Outline' })).toBeHidden();
  await expect(page.getByRole('textbox', { name: 'Essay name' })).toBeHidden();
  await expect(editor(page)).toBeFocused();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);

  /** How far the cursor is from the middle, as a part of the height. */
  const off = () => page.evaluate(() => Math.abs(getSelection()!.getRangeAt(0).getBoundingClientRect().top / innerHeight - 0.5));
  expect(await off()).toBeGreaterThan(0.1);
  await page.getByRole('button', { name: 'Keep the line in the middle' }).click();
  await editor(page).focus();
  await page.keyboard.type(' More');
  await expect.poll(off).toBeLessThan(0.05);
  await page.keyboard.type('\nNext\nand next');
  await expect.poll(off).toBeLessThan(0.05);

  // Opening a tool ends it, and the choice is remembered.
  await page.keyboard.press('Control+Alt+w');
  await expect(page.getByRole('region', { name: 'Rewrite' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
  await editor(page).click();
  await page.keyboard.press('Control+Alt+f');
  await expect(page.getByRole('button', { name: 'Keep the line in the middle' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('navigation', { name: 'Essay tools' })).toBeVisible();
});

test('leaving full screen by its button keeps the line in view', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await newEssay(page);
  const words = 'Rivers carry the cold water of spring down to the sea. '.repeat(8);
  await storedDoc(page, { type: 'doc', content: Array.from({ length: 40 }, (_, i) => ({ type: 'paragraph', attrs: { id: `p${i}` }, content: [{ type: 'text', text: words }] })) });
  await page.reload();
  await page.getByRole('button', { name: 'Full screen' }).click();
  await page.getByRole('button', { name: 'Keep the line in the middle' }).click();
  await editor(page).locator('p').nth(30).click();
  const line = () => page.evaluate(() => getSelection()!.getRangeAt(0).getBoundingClientRect().top / innerHeight);
  await page.getByRole('button', { name: 'Leave full screen' }).click();
  await expect(page.getByRole('region', { name: 'Outline' })).toBeVisible();
  expect(await line()).toBeGreaterThan(0);
  expect(await line()).toBeLessThan(1);
  // The way a window gets its old size back, a moment later.
  await page.setViewportSize({ width: 1000, height: 300 });
  await expect.poll(line).toBeLessThan(1);
  expect(await line()).toBeGreaterThan(0);
});

test('full screen from Rewrite dims nothing', async ({ page }) => {
  await newEssay(page, 'First here. Second here.');
  await page.keyboard.press('Control+Alt+w');
  await expect(editor(page)).toHaveClass(/is-dimmed/);
  await page.keyboard.press('Control+Alt+f');
  await expect(editor(page)).not.toHaveClass(/is-dimmed/);
  await page.keyboard.type(' Third here.');
  await expect(editor(page)).not.toHaveClass(/is-dimmed/);
  await page.keyboard.press('Control+Alt+f');
  await expect(editor(page)).toHaveClass(/is-dimmed/);
});

test('the full screen buttons do not cover the text on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await newEssay(page, 'Text.');
  await page.getByRole('button', { name: 'Full screen' }).click();
  const text = (await page.locator('.sheet-text').boundingBox())!;
  const button = (await page.getByRole('button', { name: 'Leave full screen' }).boundingBox())!;
  expect(text.y + text.height).toBeLessThanOrEqual(button.y);
});
