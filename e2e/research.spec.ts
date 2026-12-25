import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { editor, newEssay, saved, typeText } from './helpers';

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
});

const BIBTEX = `
@article{lee, author={Lee, Ann and Kim, Bo}, title={Rivers and Roads}, journal={Journal of Maps}, year=2020, volume=12, number=3, pages={45--67}, keywords={maps}}
@book{roe, author={Roe, Cy}, title={The Long Walk}, publisher={North Press}, year=2019}
@book{broken, year=2001}`;

const openPanel = (page: Page, name: string) => page.getByRole('navigation', { name: 'Essay tools' }).getByRole('button', { name }).click();
const panel = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

/** Selects text in an essay of one line the way a person does: cursor to its start, then Shift+arrows. */
async function select(page: Page, offset: number, length: number): Promise<void> {
  // ProseMirror puts the cursor back when a key moves it within 200 ms of the editor getting focus.
  const settle = () => page.waitForTimeout(250);
  await editor(page).click();
  await settle();
  await page.keyboard.press('Home');
  for (let i = 0; i < offset; i++) await page.keyboard.press('ArrowRight');
  for (let i = 0; i < length; i++) await page.keyboard.press('Shift+ArrowRight');
  await settle();
}

async function importBibtex(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Import BibTeX' }).click();
  await page.getByRole('textbox', { name: 'Paste BibTeX entries' }).fill(BIBTEX);
  await page.getByRole('button', { name: 'Add 2 references' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('from sources to a cited, exported essay', async ({ page }) => {
  await page.goto('/#/references');
  await page.getByRole('button', { name: 'Import BibTeX' }).click();
  await page.getByRole('textbox', { name: 'Paste BibTeX entries' }).fill(BIBTEX);
  await expect(page.getByText('“broken”: there is no title.')).toBeVisible();
  await page.getByRole('button', { name: 'Add 2 references' }).click();
  const list = page.getByRole('list', { name: 'References' });
  await expect(list.getByRole('listitem')).toHaveText([/^Lee, A\., & Kim, B\. \(2020\)/, /^Roe, C\. \(2019\)/]);

  await newEssay(page, 'Roads follow rivers');
  await openPanel(page, 'References');
  await page.getByLabel('Page or place in the source, for the next citation').fill('46-7');
  await page.getByRole('button', { name: 'Cite: Rivers and Roads' }).click();
  await page.keyboard.type('.');
  await expect(editor(page)).toHaveText('Roads follow rivers (Lee & Kim, 2020, pp. 46–7).');

  // A second source goes into the citation that is selected.
  await editor(page).locator('.citation').click();
  await page.getByRole('button', { name: 'Add to the citation: The Long Walk' }).click();
  await expect(editor(page).locator('.citation')).toHaveText('(Lee & Kim, 2020, pp. 46–7; Roe, 2019)');
  await page.getByRole('combobox', { name: 'Citation style' }).selectOption('MLA 9');
  await expect(editor(page).locator('.citation')).toHaveText('(Lee and Kim 46–7; Roe)');
  await page.getByRole('combobox', { name: 'Citation style' }).selectOption('Chicago author-date');
  await expect(editor(page).locator('.citation')).toHaveText('(Lee and Kim 2020, 46–7; Roe 2019)');

  // A footnote, typed into its own field.
  await typeText(page, '');
  await page.getByRole('button', { name: 'Insert footnote' }).click();
  await page.getByRole('textbox', { name: 'Footnote text' }).fill('Not all of them.');
  await page.keyboard.press('Escape');
  await page.keyboard.type(' Then on.');
  await expect(editor(page).getByRole('note', { name: 'Footnote: Not all of them.' })).toHaveCount(1);
  await expect(editor(page)).toHaveText('Roads follow rivers (Lee and Kim 2020, 46–7; Roe 2019). Then on.');
  await saved(page);

  await page.getByRole('textbox', { name: 'Essay name' }).fill('On roads');
  await page.keyboard.press('Enter');
  await openPanel(page, 'Export');
  const word = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Word (.docx)' }).click();
  const file = await word;
  expect(file.suggestedFilename()).toBe('On roads.docx');
  const xml = (part: string) =>
    file.path().then((path) => execFileSync('unzip', ['-p', path, `word/${part}.xml`], { encoding: 'utf8' }).replace(/<[^>]+>/g, ''));
  expect(await xml('document')).toContain('Roads follow rivers (Lee and Kim 2020, 46–7; Roe 2019). Then on.');
  expect(await xml('document')).toContain('Roe, Cy. 2019. The Long Walk. North Press.');
  expect(await xml('footnotes')).toContain('Not all of them.');

  const text = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Markdown (.md)' }).click();
  expect(readFileSync(await (await text).path(), 'utf8')).toBe(
    '# On roads\n\nRoads follow rivers (Lee and Kim 2020, 46–7; Roe 2019).[^1] Then on.\n\n## References\n\n' +
      'Lee, Ann, and Bo Kim. 2020. “Rivers and Roads.” *Journal of Maps* 12 (3): 45–67.\n\n' +
      'Roe, Cy. 2019. *The Long Walk*. North Press.\n\n[^1]: Not all of them.\n',
  );

  await page.evaluate(() => (window.print = () => {}));
  await page.getByRole('button', { name: 'Print or save as PDF' }).click();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.print-page')).toBeVisible();
  await expect(editor(page)).toBeHidden();
  await expect(page.locator('.print-page')).toContainText('Notes' + 'Not all of them.');
  await expect(page).toHaveTitle('On roads');
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page.locator('.print-page')).toHaveCount(0);
  await expect(page).toHaveTitle('On roads · Draftwork');
});

test('a reference is added, edited and deleted, and its citations say so', async ({ page }) => {
  await newEssay(page, 'As shown');
  await openPanel(page, 'References');
  await page.getByRole('button', { name: 'Add reference' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a reference' });
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await dialog.getByRole('textbox', { name: 'Title' }).fill('Harbours');
  await dialog.getByRole('textbox', { name: 'First name of author 1' }).fill('Dana');
  await dialog.getByRole('textbox', { name: 'Last name of author 1' }).fill('Fox');
  await dialog.getByRole('textbox', { name: 'Web address' }).fill('javascript:alert(1)');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByText('This is not a web address.')).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Web address' }).fill('example.org/h');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Cite: Harbours' }).click();
  await expect(editor(page)).toHaveText('As shown (Fox, n.d.)');
  await saved(page);

  await page.getByRole('button', { name: 'Actions for Harbours' }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  await page.getByRole('textbox', { name: 'Year' }).fill('1998');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(editor(page)).toHaveText('As shown (Fox, 1998)');

  await page.getByRole('button', { name: 'Actions for Harbours' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(page.getByRole('dialog')).toContainText('It is cited in “Untitled essay”.');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(editor(page)).toHaveText('As shown (missing source)');
});

test('a note links to a sentence, and a saved passage goes back in', async ({ page }) => {
  await newEssay(page, 'Stay here. Move me. End.');
  await select(page, 13, 0);
  await page.keyboard.press('Alt+Shift+n');
  const notes = panel(page, 'Notes');
  await expect(notes.getByRole('textbox', { name: 'Note text' })).toBeFocused();
  await page.keyboard.type('Check this.');
  await notes.getByRole('textbox', { name: 'Note title' }).fill('Idea');
  await notes.getByRole('textbox', { name: 'Tags, separated by commas' }).fill('todo, later');
  await expect(notes.locator('blockquote')).toHaveText('Move me.');
  await notes.getByRole('button', { name: 'Show in the text' }).click();
  await expect(editor(page).locator('.is-flashing')).toHaveText('Move me.');
  await notes.getByRole('button', { name: 'Close note' }).click();
  await expect(notes.getByRole('button', { name: /Idea/ })).toContainText('Check this.');

  await select(page, 13, 0);
  await page.keyboard.press('Alt+Shift+l');
  await expect(editor(page)).toHaveText('Stay here. End.');
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(notes.getByRole('textbox', { name: 'Note text' })).toHaveText('Move me.');
  await typeText(page, '');
  await notes.getByRole('button', { name: 'Insert at the cursor' }).click();
  await expect(editor(page)).toHaveText('Stay here. End. Move me.');
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(editor(page)).toHaveText('Stay here. End.');

  await notes.getByRole('button', { name: 'Note actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete note' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(notes.getByRole('listitem')).toHaveCount(1);
  await page.reload();
  await openPanel(page, 'Notes');
  await expect(notes.getByRole('button', { name: /Idea/ })).toContainText('todo · later');
});

test('comments are made, found, resolved and outlive their text', async ({ page }) => {
  await newEssay(page, 'One bright day. Two rainy days.');
  await openPanel(page, 'Comments');
  const comments = panel(page, 'Comments');
  await expect(comments.getByText('Select text in the essay to comment on it.')).toBeVisible();

  await select(page, 4, 6);
  await comments.getByLabel('Category').first().selectOption('Word choice');
  await comments.getByRole('textbox', { name: 'Comment' }).fill('Too plain?');
  await comments.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(editor(page)).toBeFocused();
  await select(page, 16, 9);
  await comments.getByRole('button', { name: 'Needs work' }).click();
  const items = comments.getByRole('listitem');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText(/Comment\s*Word choice\s*bright\s*Too plain\?/);
  const mark = editor(page).locator('[data-comment]');
  await expect(mark).toHaveText(['bright', 'Two rainy']);
  const colors = () => mark.evaluateAll((all) => all.map((el) => getComputedStyle(el).backgroundColor));
  await expect.poll(async () => new Set(await colors()).size).toBe(2);

  await comments.getByLabel('Kind').selectOption('Comments');
  // The one just added stays in view until another is asked for.
  await mark.first().click();
  await expect(items).toHaveCount(1);
  await expect(items).toHaveAttribute('aria-current', 'true');
  await comments.getByLabel('Kind').selectOption('All kinds');

  await items.nth(1).getByRole('button', { name: 'Resolve' }).click();
  await expect(items).toHaveCount(1);
  await expect.poll(async () => (await colors())[1]).toBe('rgba(0, 0, 0, 0)');
  await comments.getByLabel('Status').selectOption('Resolved');
  await comments.getByRole('listitem').filter({ hasText: 'Two rainy' }).getByRole('button', { name: 'Reopen' }).click();
  await comments.getByLabel('Status').selectOption('Open');
  await expect(items).toHaveCount(2);

  await select(page, 4, 7);
  await page.keyboard.press('Backspace');
  await expect(editor(page)).toHaveText('One day. Two rainy days.');
  await expect(items.last()).toContainText('bright removed');
  await items.last().getByRole('button', { name: 'Delete comment' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(items).toHaveCount(1);
});

test('a click into commented text does not end full screen', async ({ page }) => {
  await newEssay(page, 'One bright day.');
  await openPanel(page, 'Comments');
  await select(page, 4, 6);
  await panel(page, 'Comments').getByRole('button', { name: 'Needs work' }).click();
  await page.getByRole('button', { name: 'Full screen' }).click();
  await editor(page).locator('[data-comment]').click();
  await page.keyboard.type('er');
  await expect(editor(page)).toHaveText(/er/);
  await expect(page.getByRole('button', { name: 'Leave full screen' })).toBeVisible();
  await expect(panel(page, 'Comments')).toBeHidden();
});

test('a Markdown file opens as a new essay', async ({ page }) => {
  await newEssay(page, 'Old.');
  await openPanel(page, 'Export');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose files' }).click();
  await (await chooser).setFiles({ name: 'draft.md', mimeType: 'text/markdown', buffer: Buffer.from('# New title\n\nHello **bold** <img src=x onerror=alert(1)>[^1].\n\n- [x] done\n\n[^1]: Aside.') });
  await expect(page.getByRole('textbox', { name: 'Essay name' })).toHaveValue('New title');
  await expect(editor(page).locator('p').first()).toHaveText('Hello bold <img src=x onerror=alert(1)>.');
  await expect(editor(page).locator('strong')).toHaveText('bold');
  await expect(editor(page).getByRole('note', { name: 'Footnote: Aside.' })).toHaveCount(1);
  await expect(editor(page).getByRole('checkbox')).toBeChecked();
});

test('footnotes open by keyboard, and an empty one is not kept', async ({ page }) => {
  await newEssay(page, 'Text');
  await importFromPanel(page);
  await page.getByRole('button', { name: 'Insert footnote' }).click();
  await expect(page.getByRole('textbox', { name: 'Footnote text' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(editor(page).getByRole('note')).toHaveCount(0);

  await page.getByRole('button', { name: 'Insert footnote' }).click();
  await page.getByRole('textbox', { name: 'Footnote text' }).fill('First');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Footnote text' })).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.type(' and more');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(editor(page).getByRole('note', { name: 'Footnote: First and more' })).toHaveCount(1);
  await expect(editor(page)).toHaveText('Text');
});

async function importFromPanel(page: Page): Promise<void> {
  await openPanel(page, 'References');
  await importBibtex(page);
}
