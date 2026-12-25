import { expect, test, type Page } from '@playwright/test';
import { editor, newEssay, saved } from './helpers';

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
});

const outline = (page: Page) => page.getByRole('region', { name: 'Outline' });
const board = (page: Page) => page.getByRole('region', { name: 'Corkboard' });
const cards = (page: Page) => board(page).getByRole('textbox', { name: /^Title of/ });
const titles = (page: Page) => cards(page).evaluateAll((all) => all.map((el) => (el as HTMLInputElement).value));
const lines = (page: Page) => editor(page).locator('p, [data-topic]').allTextContents();

/** Two topics with a paragraph each. */
async function plan(page: Page): Promise<void> {
  await newEssay(page);
  for (const title of ['Rivers', 'Lakes']) {
    await outline(page).getByRole('textbox', { name: 'New topic' }).fill(title);
    await page.keyboard.press('Enter');
  }
  for (const title of ['Rivers', 'Lakes']) {
    await editor(page).getByText(title, { exact: true }).click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type(`About ${title.toLowerCase()} here.`);
  }
  expect((await lines(page)).filter(Boolean)).toEqual(['Rivers', 'About rivers here.', 'Lakes', 'About lakes here.']);
}

test('a card on the corkboard is written on, and moving it moves its text', async ({ page }) => {
  await plan(page);
  await outline(page).getByRole('button', { name: 'Corkboard' }).click();
  await expect(editor(page)).toBeHidden();
  await expect.poll(() => titles(page)).toEqual(['Rivers', 'Lakes']);

  await board(page).getByRole('textbox', { name: 'Summary of “Rivers”' }).fill('Water that moves.');
  await board(page).getByRole('combobox', { name: 'Status of “Rivers”' }).selectOption('Draft');
  await board(page).getByRole('textbox', { name: 'Keywords of “Rivers”' }).fill('water, maps');

  // With the mouse: the second card goes before the first.
  const from = (await board(page).getByRole('button', { name: /^Drag/ }).nth(1).boundingBox())!;
  const to = (await board(page).getByRole('button', { name: /^Drag/ }).first().boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 12);
  await page.mouse.move(to.x - 4, to.y + 20, { steps: 8 });
  await expect(page.locator('[data-over]')).toHaveCount(1);
  await page.mouse.up();
  await expect.poll(() => titles(page)).toEqual(['Lakes', 'Rivers']);

  await board(page).getByRole('button', { name: 'Topic “Lakes”', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Open in the text' }).click();
  await expect(editor(page)).toBeFocused();
  expect((await lines(page)).filter(Boolean)).toEqual(['Lakes', 'About lakes here.', 'Rivers', 'About rivers here.']);

  await saved(page);
  await page.reload();
  await expect(outline(page)).toContainText('Water that moves.');
  await expect(outline(page).locator('[data-stage="draft"]')).toBeVisible();
  await expect(outline(page).getByText('maps', { exact: true })).toBeVisible();
});

test('the sentence shortcuts leave the text behind the corkboard alone', async ({ page }) => {
  await plan(page);
  await outline(page).getByRole('button', { name: 'Corkboard' }).click();
  await board(page).getByRole('textbox', { name: 'Title of “Rivers”' }).click();
  for (const key of ['m', 'n', 'l']) await page.keyboard.press(`Alt+Shift+${key}`);
  await page.keyboard.press('Control+Alt+e');
  await expect(editor(page)).toBeFocused();
  await expect(editor(page).locator('[data-review]')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Notes' })).toHaveCount(0);
  expect((await lines(page)).filter(Boolean)).toEqual(['Rivers', 'About rivers here.', 'Lakes', 'About lakes here.']);
});

test('section details are edited in the outline, and undone', async ({ page }) => {
  await plan(page);
  const details = outline(page).getByRole('button', { name: /Edit details of “Lakes”/ });
  await expect(details).toContainText('3 words');
  await details.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Summary').fill('Water that stays.');
  await dialog.getByLabel('Status').selectOption('Done');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(details).toContainText('Done');
  await expect(details).toContainText('Water that stays.');

  await editor(page).getByText('About lakes here.').click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(details).not.toContainText('Done');

  await outline(page).getByRole('button', { name: 'Topics' }).click();
  await expect(details).toBeHidden();
});

test('a saved list finds the sections and essays that still need work', async ({ page }) => {
  await plan(page);
  await page.getByRole('textbox', { name: 'Essay name' }).fill('Water');
  await page.keyboard.press('Enter');
  await outline(page).getByRole('button', { name: /Edit details of “Rivers”/ }).click();
  await page.getByRole('dialog').getByLabel('Status').selectOption('To do');
  await page.getByRole('dialog').getByLabel('Keywords').fill('maps');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await saved(page);

  await page.goto('/#/');
  await page.getByRole('button', { name: 'New list' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Needs work');
  await dialog.getByLabel('With all of these keywords').fill('Maps');
  await dialog.getByRole('button', { name: 'Create list' }).click();

  await expect(page.getByRole('heading', { name: 'Needs work' })).toBeVisible();
  const sections = page.getByRole('list', { name: 'Sections of Water' });
  await expect(sections.getByRole('link')).toHaveText(['Rivers']);
  await sections.getByRole('link', { name: 'Rivers' }).click();
  await expect(editor(page).getByText('About rivers here.')).toBeVisible();

  // Done is no longer on the list.
  await outline(page).getByRole('button', { name: /Edit details of “Rivers”/ }).click();
  await page.getByRole('dialog').getByLabel('Status').selectOption('Done');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await saved(page);
  await page.goto('/#/');
  await page.getByRole('link', { name: 'Needs work' }).click();
  await expect(page.getByText('Nothing fits this list right now.')).toBeVisible();
});
