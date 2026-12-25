import { readFile } from 'node:fs/promises';
import { expect, test, type FileChooser, type Page } from '@playwright/test';
import { editor, newEssay, saved } from './helpers';

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
});

const home = (page: Page, path = '') => page.goto(`/#/${path}`);
const library = (page: Page) => page.getByRole('navigation', { name: 'Library' });
const row = (page: Page, name: string) => page.getByRole('main').getByRole('listitem').filter({ has: page.getByRole('link', { name, exact: true }) });

/** Picks an entry of the menu that a button opens. */
async function pick(page: Page, button: string, item: string) {
  await page.getByRole('button', { name: button }).click();
  await page.getByRole('menu', { name: button }).getByText(item, { exact: true }).click();
}

async function answer(page: Page, dialog: string | RegExp, button: string) {
  await page.getByRole('dialog', { name: dialog }).getByRole('button', { name: button, exact: true }).click();
}

async function name(page: Page, dialog: string, value: string, button: string) {
  await page.getByRole('dialog', { name: dialog }).getByRole('textbox', { name: 'Name' }).fill(value);
  await answer(page, dialog, button);
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function namedEssay(page: Page, title: string, text: string) {
  await newEssay(page, text);
  await saved(page);
  await page.getByRole('textbox', { name: 'Essay name' }).fill(title);
  await page.keyboard.press('Enter');
  await home(page);
  await expect(row(page, title)).toBeVisible();
}

async function exportBackup(page: Page): Promise<string> {
  const download = page.waitForEvent('download');
  await pick(page, 'Library menu', 'Export a full backup');
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^draftwork-backup-\d{4}-\d\d-\d\d\.json$/);
  return (await file.path())!;
}

async function importBackup(page: Page, file: Parameters<FileChooser['setFiles']>[0]) {
  const chooser = page.waitForEvent('filechooser');
  await pick(page, 'Library menu', 'Import a backup');
  await (await chooser).setFiles(file);
}

test('the first visit offers a sample essay with something for every tool', async ({ page }) => {
  await home(page);
  await expect(page.getByRole('heading', { name: 'An essay in four passes' })).toBeVisible();
  await page.getByRole('button', { name: 'Open the sample essay' }).click();
  await expect(editor(page).locator('[data-topic]')).toHaveCount(4);
  await expect(editor(page).locator('[data-rewrite]')).toHaveCount(1);
  await expect(editor(page).locator('[data-review]')).toHaveCount(1);
  await home(page);
  await expect(row(page, 'Sample: Write in four passes')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'An essay in four passes' })).toHaveCount(0);
});

test('essays are starred, given a status, renamed and searched', async ({ page }) => {
  await namedEssay(page, 'On rivers', 'The path floods in spring.');
  await namedEssay(page, 'On bridges', 'A bridge waits.');

  await page.getByRole('button', { name: 'Star On rivers' }).click();
  await library(page).getByRole('link', { name: 'Starred' }).click();
  await expect(page.getByRole('main').getByRole('link')).toHaveText(['On rivers']);
  await pick(page, 'Status of On rivers', 'Complete');
  await expect(page.getByRole('button', { name: 'Status of On rivers: Complete' })).toBeVisible();
  await pick(page, 'Essay actions: On rivers', 'Rename');
  await name(page, 'Rename essay', 'On floods', 'Rename');
  await expect(row(page, 'On floods')).toBeVisible();

  await library(page).getByRole('link', { name: 'All essays' }).click();
  await expect(page.getByRole('main').getByRole('link')).toHaveText(['On bridges', 'On floods']);
  const search = page.getByRole('searchbox', { name: 'Search all essays' });
  await search.fill('SPRING path');
  await expect(page.getByText('1 essay found')).toBeVisible();
  await expect(row(page, 'On floods').locator('mark')).toHaveText('spring');
  await search.fill('nowhere');
  await expect(page.getByText('No essay contains “nowhere”.')).toBeVisible();

  // Following a link ends the search, also for the next visit.
  await library(page).getByRole('link', { name: 'Recent' }).click();
  await expect(search).toHaveValue('');
  await library(page).getByRole('link', { name: 'All essays' }).click();
  await expect(search).toHaveValue('');
  await expect(page.getByRole('main').getByRole('link')).toHaveText(['On bridges', 'On floods']);
});

test('essays move into nested folders, and deleting a folder can keep them', async ({ page }) => {
  await namedEssay(page, 'On floods', 'The path floods in spring.');
  await library(page).getByRole('button', { name: 'New folder' }).click();
  await name(page, 'New folder', 'Water', 'Create folder');
  await pick(page, 'Folder actions: Water', 'New folder inside');
  await name(page, 'New folder in “Water”', 'Rivers', 'Create folder');
  await pick(page, 'Essay actions: On floods', 'Move to folder');
  await page.getByRole('combobox', { name: 'Folder' }).selectOption({ label: '\u2003Rivers' });
  await answer(page, 'Move “On floods”', 'Move');
  await expect(row(page, 'On floods')).toContainText('Water / Rivers');
  await library(page).getByRole('link', { name: 'Rivers' }).click();
  await expect(page.getByRole('heading', { name: 'Rivers' })).toBeVisible();
  await expect(row(page, 'On floods')).toBeVisible();

  // Deleting the outer folder keeps the essay when asked to.
  await library(page).getByRole('button', { name: 'Folder actions: Water' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await answer(page, 'Delete the folder “Water”?', 'Keep essays');
  await expect(page.getByRole('heading', { name: 'All essays' })).toBeVisible();
  await expect(row(page, 'On floods')).toBeVisible();
  await expect(library(page).getByRole('link', { name: 'Water' })).toHaveCount(0);
});

test('a new essay made in a folder belongs to it', async ({ page }) => {
  await home(page);
  await library(page).getByRole('button', { name: 'New folder' }).click();
  await name(page, 'New folder', 'School', 'Create folder');
  await library(page).getByRole('link', { name: 'School' }).click();
  await expect(page.getByText('No essays in this folder yet.')).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: 'New essay' }).click();
  await expect(editor(page)).toBeVisible();
  await page.getByRole('link', { name: 'School' }).click();
  await expect(row(page, 'Untitled essay')).toBeVisible();
});

test('a Markdown file is imported into the folder that is open', async ({ page }) => {
  await home(page);
  await page.getByRole('button', { name: 'New folder' }).click();
  await name(page, 'New folder', 'Drafts', 'Create folder');
  await library(page).getByRole('link', { name: 'Drafts' }).click();
  await expect(page.getByRole('heading', { name: 'Drafts', level: 1 })).toBeVisible();
  const chooser = page.waitForEvent('filechooser');
  await pick(page, 'Library menu', 'Import Markdown, LaTeX or text');
  await (await chooser).setFiles({ name: 'rivers.md', mimeType: 'text/markdown', buffer: Buffer.from('# On rivers\n\nWater runs down.') });
  await expect(editor(page)).toHaveText('Water runs down.');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Drafts' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Essay name' })).toHaveValue('On rivers');
});

test('trash can be undone and restored from, and deleting for good asks first', async ({ page }) => {
  await namedEssay(page, 'Old draft', 'Some words.');
  await pick(page, 'Essay actions: Old draft', 'Move to trash');
  await expect(row(page, 'Old draft')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(row(page, 'Old draft')).toBeVisible();

  await pick(page, 'Essay actions: Old draft', 'Move to trash');
  await library(page).getByRole('link', { name: 'Trash' }).click();
  await page.getByRole('button', { name: 'Delete Old draft for good' }).click();
  await answer(page, 'Delete “Old draft” for good?', 'Cancel');
  await page.getByRole('button', { name: 'Restore Old draft' }).click();
  await expect(page.getByText('The trash is empty.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Trash' })).toBeFocused();

  await home(page);
  await pick(page, 'Essay actions: Old draft', 'Move to trash');
  await library(page).getByRole('link', { name: 'Trash' }).click();
  await page.getByRole('button', { name: 'Delete Old draft for good' }).click();
  await answer(page, 'Delete “Old draft” for good?', 'Delete for good');
  await expect(page.getByText('The trash is empty.')).toBeVisible();
  await home(page);
  await expect(page.getByRole('heading', { name: 'An essay in four passes' })).toBeVisible();
});

test('a backup restores an empty browser and never replaces newer text without asking', async ({ page, browser }) => {
  await namedEssay(page, 'Precious', 'First text.');
  const file = await exportBackup(page);

  const other = await (await browser.newContext()).newPage();
  await home(other);
  await importBackup(other, file);
  await expect(other.getByText('Imported 1 item, 1 essay among them.')).toBeVisible();
  await row(other, 'Precious').getByRole('link').click();
  await expect(editor(other)).toHaveText('First text.');
  await other.context().close();

  await row(page, 'Precious').getByRole('link').click();
  await editor(page).press('ControlOrMeta+a');
  await page.keyboard.type('Newer text.');
  await saved(page);
  await home(page);
  const question = 'Some of your work may be newer than the backup';
  for (const [button, text] of [['Cancel', 'Newer text.'], ['Keep mine', 'Newer text.'], ['Replace mine', 'First text.']]) {
    await importBackup(page, file);
    await expect(page.getByRole('dialog', { name: question })).toContainText('Precious');
    await answer(page, question, button);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('searchbox', { name: 'Search all essays' }).fill(text);
    await expect(row(page, 'Precious')).toBeVisible();
    await page.getByRole('searchbox', { name: 'Search all essays' }).fill('');
  }
});

test('a file that is not a backup is refused, and damaged items are named', async ({ page }) => {
  await namedEssay(page, 'Fine', 'Text.');
  const file = JSON.parse(await readFile(await exportBackup(page), 'utf8'));
  const asFile = (content: unknown) => ({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(content)) });

  await importBackup(page, asFile({ hello: 1 }));
  await expect(page.getByRole('alert')).toContainText('This file is not a Draftwork backup.');

  const broken = { ...file.essays[0], id: 'broken', name: 'Broken', doc: { type: 'doc', content: [{ type: 'mystery' }] } };
  await importBackup(page, asFile({ ...file, essays: [...file.essays, broken] }));
  await expect(page.getByRole('dialog', { name: 'Part of this backup cannot be read' })).toContainText('1 item would be left out: “Broken”.');
  await answer(page, 'Part of this backup cannot be read', 'Import the rest');
  await expect(page.getByText('Nothing else needed importing.')).toBeVisible();
});

test('notes are written, tagged, found, pinned and deleted', async ({ page }) => {
  await home(page, 'notes');
  await page.getByRole('button', { name: 'New note' }).click();
  await expect(page.getByRole('textbox', { name: 'Note title' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'All notes' })).toBeHidden();
  await page.keyboard.type('Sources');
  await page.getByRole('textbox', { name: 'Note text' }).click();
  await page.keyboard.type('Ask the library.');
  await page.getByRole('textbox', { name: 'Tags, separated by commas' }).fill('todo, reading');
  await page.getByRole('button', { name: 'New note' }).click();
  await page.keyboard.type('Second');

  const list = page.getByRole('region', { name: 'All notes' });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await list.getByRole('combobox', { name: 'Tag' }).selectOption('todo');
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await list.getByRole('combobox', { name: 'Tag' }).selectOption('');
  await list.getByRole('searchbox', { name: 'Search notes' }).fill('LIBRARY');
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await list.getByRole('button', { name: /Sources/ }).click();
  await expect(page.getByRole('textbox', { name: 'Note text' })).toHaveText('Ask the library.');
  await page.getByRole('button', { name: 'Pin note' }).click();
  await list.getByRole('searchbox', { name: 'Search notes' }).fill('');
  await expect(list.getByRole('button').first()).toContainText('Pinned: Sources');

  await page.reload();
  await list.getByRole('button', { name: /Sources/ }).click();
  await expect(page.getByRole('textbox', { name: 'Tags, separated by commas' })).toHaveValue('todo, reading');
  await page.getByRole('button', { name: 'Delete note' }).click();
  await answer(page, 'Delete this note?', 'Delete note');
  await expect(list.getByRole('listitem')).toHaveCount(1);
});

test('a sentence saved for later is listed with a link back to its essay', async ({ page }) => {
  await newEssay(page, 'Stay here. Go away. ');
  await saved(page);
  await page.keyboard.press('Alt+Shift+l');
  await expect(editor(page)).toHaveText('Stay here.');
  await home(page, 'notes');
  await page.getByRole('button', { name: /Go away\..*Saved for later/ }).click();
  await expect(page.getByRole('textbox', { name: 'Note text' })).toHaveText('Go away.');
  await page.getByRole('region', { name: 'Linked essays' }).getByRole('link', { name: 'Untitled essay' }).click();
  await expect(editor(page)).toHaveText('Stay here.');
});

test('the library is usable on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await namedEssay(page, 'A rather long essay name that has to wrap on a phone', 'Text.');
  for (const path of ['', 'notes', 'trash']) {
    await home(page, path);
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
  await library(page).getByRole('link', { name: 'Notes' }).click();
  await page.getByRole('button', { name: 'New note' }).click();
  await expect(page.getByRole('region', { name: 'All notes' })).toBeHidden();
  await page.getByRole('button', { name: 'All notes' }).click();
  await expect(page.getByRole('region', { name: 'All notes' })).toBeVisible();
});

test('the library shows the version', async ({ page }) => {
  await page.goto('/#/');
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  await expect(page.getByRole('link', { name: `Version ${version}` })).toHaveAttribute('href', new RegExp(`/tag/v${version}$`));
});
