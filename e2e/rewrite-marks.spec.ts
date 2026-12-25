import { expect, test, type Page } from '@playwright/test';
import { editor, newEssay, saved, storedDoc } from './helpers';

/*
 * Rewrite marks under real keyboard and clipboard input. The rules are unit-tested in src/core;
 * this checks that Chrome's own editing reaches them the same way.
 */

const VARIANTS = [[{ type: 'text', text: 'Two is here.' }], [{ type: 'text', text: 'Second.' }]];

/** An essay reading "One. Two is here. Three." where the middle sentence has two variants. */
async function open(page: Page): Promise<void> {
  await newEssay(page);
  const rewrite = { type: 'rewrite', attrs: { id: 'r', variants: VARIANTS, selected: 0 } };
  await storedDoc(page, {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { id: 'a' },
        content: [
          { type: 'text', text: 'One. ' },
          { type: 'text', text: 'Two is here.', marks: [rewrite] },
          { type: 'text', text: ' Three.' },
        ],
      },
    ],
  });
  await page.reload();
  await expect(passage(page)).toHaveText('Two is here.');
  await editor(page).click();
}

const passage = (page: Page) => editor(page).locator('[data-rewrite]');
const variants = (page: Page) =>
  passage(page).first().evaluate((el) => JSON.parse(el.getAttribute('data-rewrite')!).variants.length);

/** Puts the cursor a number of characters into the essay, optionally selecting onwards. */
async function caret(page: Page, offset: number, length = 0): Promise<void> {
  await page.keyboard.press('ControlOrMeta+ArrowUp');
  await page.keyboard.press('Home');
  for (let i = 0; i < offset; i++) await page.keyboard.press('ArrowRight');
  for (let i = 0; i < length; i++) await page.keyboard.press('Shift+ArrowRight');
}

test('typing over the whole sentence keeps its variants', async ({ page }) => {
  await open(page);
  await caret(page, 5, 12);
  await page.keyboard.type('Brand new text.');
  await expect(passage(page)).toHaveText('Brand new text.');
  expect(await variants(page)).toBe(2);
  await expect(editor(page)).toHaveText('One. Brand new text. Three.');
});

test('deleting it letter by letter and typing again keeps its variants', async ({ page }) => {
  await open(page);
  await caret(page, 17);
  for (let i = 0; i < 12; i++) await page.keyboard.press('Backspace');
  await expect(passage(page)).toHaveCount(0);
  await page.keyboard.type('Again.');
  await expect(passage(page)).toHaveText('Again.');
  expect(await variants(page)).toBe(2);
  await expect(editor(page)).toHaveText('One. Again. Three.');
});

test('a new ending belongs to it, a new sentence does not', async ({ page }) => {
  await open(page);
  await caret(page, 17);
  await page.keyboard.press('Backspace');
  await page.keyboard.type(' and there! New one.');
  await expect(passage(page)).toHaveText('Two is here and there!');
  await expect(editor(page)).toHaveText('One. Two is here and there! New one. Three.');
});

test('Enter splits it and Backspace makes it whole', async ({ page }) => {
  await open(page);
  await caret(page, 11);
  await page.keyboard.press('Enter');
  await expect(passage(page)).toHaveText(['Two is', 'here.']);
  await page.keyboard.press('Backspace');
  await expect(passage(page)).toHaveText(['Two is here.']);
  expect(await variants(page)).toBe(2);
});

test('cut and paste keeps its variants, and a copy gets its own', async ({ page }) => {
  await open(page);
  await caret(page, 5, 12);
  await page.keyboard.press('ControlOrMeta+x');
  await expect(passage(page)).toHaveCount(0);
  await caret(page, 0);
  await page.keyboard.press('ControlOrMeta+v');
  await expect(passage(page)).toHaveText('Two is here.');
  expect(await variants(page)).toBe(2);

  await page.keyboard.type(' ');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(passage(page)).toHaveCount(2);
  const ids = await passage(page).evaluateAll((all) => all.map((el) => JSON.parse(el.getAttribute('data-rewrite')!).id));
  expect(new Set(ids).size).toBe(2);
});

test('edits survive saving, reload and undo', async ({ page }) => {
  await open(page);
  await caret(page, 8);
  await page.keyboard.type(' really');
  await saved(page);
  await page.reload();
  await expect(passage(page)).toHaveText('Two really is here.');
  await editor(page).click();
  await caret(page, 8);
  await page.keyboard.press('Enter');
  await expect(editor(page).locator('p')).toHaveCount(2);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(editor(page).locator('p')).toHaveCount(1);
  await expect(passage(page)).toHaveText('Two really is here.');
});

test('a link to a block scrolls to it', async ({ page }) => {
  await newEssay(page);
  const text = 'Many words to fill the line. '.repeat(20);
  await storedDoc(page, {
    type: 'doc',
    content: Array.from({ length: 30 }, (_, i) => ({ type: 'paragraph', attrs: { id: `p${i}` }, content: [{ type: 'text', text: `${i}. ${text}` }] })),
  });
  await page.goto(`${page.url()}/p25`);
  await page.reload();
  await expect(editor(page).locator('[data-id=p25]')).toBeInViewport();
});

test('suggested wordings become variants, and a missing helper is explained', async ({ page }) => {
  test.skip(process.platform !== 'darwin', 'Only a Mac has the model');
  await newEssay(page, 'Rivers are a thing that matters. End.');
  await page.keyboard.press('Control+Alt+w');
  await page.getByRole('button', { name: 'Rivers are a thing that matters.' }).click();
  const suggest = page.getByRole('button', { name: 'Suggest' });

  await page.route('http://127.0.0.1:4319/reword', (route) => route.abort());
  await suggest.click();
  await expect(page.getByText('npm run reword')).toBeVisible();
  await page.unroute('http://127.0.0.1:4319/reword');

  await page.route('http://127.0.0.1:4319/reword', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ sentence: 'Rivers are a thing that matters.' });
    await route.fulfill({ json: { sentences: ['Rivers matter.', 'Rivers count.', 'Rivers are important.'] }, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await suggest.click();
  await expect(page.getByRole('radio')).toHaveCount(4);
  await expect(editor(page)).toHaveText('Rivers are a thing that matters. End.');
  await page.getByRole('radio', { name: 'Use variant 2' }).check();
  await expect(editor(page)).toHaveText('Rivers matter. End.');
  await page.getByRole('button', { name: 'Undo' }).first().click();
  await expect(editor(page)).toHaveText('Rivers are a thing that matters. End.');
});
