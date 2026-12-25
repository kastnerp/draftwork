import { expect, test, type Page } from '@playwright/test';
import { editor, newEssay, saved, typeText } from './helpers';

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
});

const panel = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const rewrite = (page: Page) => panel(page, 'Rewrite');
const variant = (page: Page, n: number) => rewrite(page).getByRole('textbox', { name: `Variant ${n}` });
const use = (page: Page, n: number) => rewrite(page).getByRole('radio', { name: `Use variant ${n}` });
const row = (page: Page, text: string | RegExp) => rewrite(page).getByRole('button', { name: text });
const lit = (page: Page) => editor(page).locator('.in-spotlight');
const essayTool = (page: Page, name: string) => page.getByRole('navigation', { name: 'Essay tools' }).getByRole('button', { name }).click();

async function openRewrite(page: Page, text: string) {
  await newEssay(page, text);
  await page.keyboard.press('Control+Alt+w');
  await expect(rewrite(page)).toBeVisible();
}

test('rewrite by keyboard: new variant, choose it, go on to the next sentence', async ({ page }) => {
  await openRewrite(page, 'Rivers move. They carve stone.\nThe sea waits.');
  await row(page, 'Rivers move.').click();
  await expect(lit(page)).toHaveText('Rivers move.');
  await expect(editor(page)).toHaveClass(/is-dimmed/);

  await page.keyboard.press('Enter');
  await expect(variant(page, 2)).toBeFocused();
  await expect(variant(page, 2)).toHaveText('Rivers move.');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Rivers never rest. Never.');
  await expect(editor(page).locator('p').first()).toHaveText('Rivers move. They carve stone.');
  await page.keyboard.press('Alt+Enter');
  await expect(use(page, 2)).toBeChecked();
  await expect(editor(page).locator('p').first()).toHaveText('Rivers never rest. Never. They carve stone.');
  await expect(lit(page)).toHaveText('Rivers never rest. Never.');

  // Typing in the chosen variant changes the essay as it happens.
  await page.keyboard.type(' Ever.');
  await expect(editor(page).locator('p').first()).toHaveText('Rivers never rest. Never. Ever. They carve stone.');

  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(row(page, 'They carve stone.')).toBeFocused();
  await expect(lit(page)).toHaveText('They carve stone.');
  await expect(row(page, /Rivers never rest.*2 variants/)).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(row(page, 'The sea waits.')).toBeFocused();
  await page.keyboard.press('ControlOrMeta+Shift+Enter');
  await page.keyboard.press('ControlOrMeta+Shift+Enter');
  await expect(variant(page, 2)).toBeFocused();

  await saved(page);
  await page.reload();
  await expect(editor(page)).toBeVisible();
  await page.keyboard.press('Control+Alt+w');
  await expect(use(page, 2)).toBeChecked();
  await expect(variant(page, 1)).toHaveText('Rivers move.');
});

test('the panel and the editor follow each other', async ({ page }) => {
  await openRewrite(page, 'First here. Second here.\nThird here.');
  await editor(page).locator('p').last().click();
  await expect(row(page, 'Third here.')).toHaveAttribute('aria-expanded', 'true');
  await expect(editor(page)).toBeFocused();

  await row(page, 'Third here.').press('Enter');
  await use(page, 1).check();
  await editor(page).locator('p').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');
  await page.keyboard.type(' now.');
  await expect(variant(page, 1)).toHaveText('Third here now.');
  await expect(variant(page, 2)).toHaveText('Third here.');

  // The shortcut also works from the text, and leaves the cursor there.
  await page.keyboard.press('ControlOrMeta+Shift+Enter');
  await expect(row(page, 'Second here.')).toHaveAttribute('aria-expanded', 'true');
  await expect(editor(page)).toBeFocused();

  // Leaving the step ends the dimming.
  await page.keyboard.press('Control+Alt+p');
  await expect(editor(page)).not.toHaveClass(/is-dimmed/);
});

test('an empty variant is never put into the essay', async ({ page }) => {
  await openRewrite(page, 'Keep me.');
  await essayTool(page, 'Settings');
  await panel(page, 'Settings').getByRole('checkbox', { name: 'Start a new variant from the current text' }).uncheck();
  await row(page, 'Keep me.').click();
  await page.keyboard.press('Enter');
  await expect(variant(page, 2)).toHaveText('');
  await expect(use(page, 2)).toBeDisabled();
  await page.keyboard.press('Alt+Enter');
  await expect(page.getByText('An empty variant cannot be chosen.')).toBeVisible();
  await expect(use(page, 1)).toBeChecked();

  await variant(page, 1).click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await expect(page.getByText('The essay keeps the last text')).toBeVisible();
  await expect(editor(page)).toHaveText('Keep me.');
  await variant(page, 2).click();
  await expect(variant(page, 1)).toHaveText('Keep me.');
});

test('filters, review, accept one, accept all, and the version it saves', async ({ page }) => {
  await openRewrite(page, 'Alpha one. Beta two. Gamma three.');
  for (const name of ['Alpha one.', 'Beta two.']) {
    await row(page, name).click();
    await page.keyboard.press('Enter');
    await expect(variant(page, 2)).toBeFocused();
    await page.keyboard.type(' More.');
  }
  await row(page, 'Gamma three.').click();
  await rewrite(page).getByRole('button', { name: 'Mark for review' }).click();
  await expect(editor(page).locator('[data-review]')).toHaveText('Gamma three.');

  await rewrite(page).getByRole('button', { name: 'For review 1' }).click();
  await expect(rewrite(page).getByRole('listitem')).toHaveCount(1);
  await rewrite(page).getByRole('button', { name: 'Rewritten 2' }).click();
  await expect(rewrite(page).getByRole('listitem')).toHaveCount(2);

  await row(page, /Alpha one/).click();
  await rewrite(page).getByRole('button', { name: 'Accept the chosen variant' }).click();
  await page.getByRole('dialog', { name: 'Accept this variant?' }).getByRole('button', { name: 'Accept' }).click();
  await expect(rewrite(page).getByRole('button', { name: 'Rewritten 1' })).toBeVisible();

  await rewrite(page).getByRole('button', { name: 'Accept all' }).click();
  await page.getByRole('dialog', { name: 'Accept all rewrites?' }).getByRole('button', { name: 'Accept all' }).click();
  await expect(rewrite(page).getByText('No sentence has variants yet.')).toBeVisible();
  await expect(editor(page).locator('[data-rewrite]')).toHaveCount(0);

  await essayTool(page, 'Versions');
  const versions = panel(page, 'Versions');
  await expect(versions.getByText('Before accepting all rewrites')).toBeVisible();
  await versions.getByRole('button', { name: /Before accepting all rewrites/ }).click();
  await expect(page.getByRole('dialog').getByRole('document', { name: 'Text of this version' })).toHaveText('Alpha one. Beta two. Gamma three.');
  await page.getByRole('dialog').getByRole('button', { name: 'Restore this version' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(editor(page).locator('[data-rewrite]')).toHaveText('Beta two.');
  await expect(versions.getByRole('list', { name: 'Saved versions' }).getByRole('listitem')).toHaveCount(2);
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(editor(page).locator('[data-rewrite]')).toHaveCount(0);
});

test('sentences are deleted, saved for later and brought back from the panel', async ({ page }) => {
  await openRewrite(page, 'Alpha one. Beta two. Gamma three.');
  await row(page, 'Beta two.').click();
  await rewrite(page).getByRole('button', { name: 'Delete sentence' }).click();
  await expect(editor(page)).toHaveText('Alpha one. Gamma three.');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(editor(page)).toHaveText('Alpha one. Beta two. Gamma three.');
  await row(page, 'Alpha one.').click();
  await rewrite(page).getByRole('button', { name: 'Save for later' }).click();
  await expect(editor(page)).toHaveText('Beta two. Gamma three.');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(editor(page)).toHaveText('Alpha one. Beta two. Gamma three.');
  await rewrite(page).getByRole('button', { name: 'View in Reorder' }).click();
  await expect(panel(page, 'Reorder')).toBeVisible();
});

test('versions are named, deleted, and restoring keeps the present text', async ({ page }) => {
  await newEssay(page, 'Old text.');
  await essayTool(page, 'Versions');
  const versions = panel(page, 'Versions');
  await versions.getByRole('textbox', { name: 'Name (optional)' }).fill('First draft');
  await versions.getByRole('button', { name: 'Save version' }).click();
  await expect(versions.getByRole('button', { name: /^First draft/ })).toBeVisible();
  await typeText(page, ' New text.');
  await versions.getByRole('button', { name: 'Actions for First draft' }).click();
  await page.getByRole('menuitem', { name: 'Restore' }).click();
  await expect(editor(page)).toHaveText('Old text.');
  const kept = versions.getByRole('button', { name: /Before restoring “First draft”/ });
  await kept.first().click();
  await expect(page.getByRole('dialog').getByRole('document')).toHaveText('Old text. New text.');
  await page.keyboard.press('Escape');
  await versions.getByRole('button', { name: 'Actions for First draft' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('dialog', { name: 'Delete this version?' }).getByRole('button', { name: 'Delete version' }).click();
  await expect(versions.getByRole('button', { name: /^First draft/ })).toHaveCount(0);
});

test('the slash menu changes the block type', async ({ page }) => {
  await newEssay(page);
  await page.keyboard.press('Control+Alt+p');
  await editor(page).click();
  await page.keyboard.type('/');
  const list = page.getByRole('listbox', { name: 'Block type' });
  await expect(list.getByRole('option')).toHaveCount(10);
  await page.keyboard.type('h1');
  await expect(list.getByRole('option')).toHaveText(['Heading 1']);
  await page.keyboard.press('Enter');
  await page.keyboard.type('My title');
  await expect(editor(page).locator('h1')).toHaveText('My title');
  await page.keyboard.press('Enter');

  await page.keyboard.type('/bul');
  await list.getByRole('option', { name: 'Bulleted list' }).click();
  await page.keyboard.type('Point');
  await expect(editor(page).locator('ul li')).toHaveText('Point');

  // Esc leaves the slash as text, and one inside a sentence opens nothing.
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/');
  await expect(list).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await page.keyboard.type(' yes / no');
  await expect(editor(page).locator('p').last()).toHaveText('/ yes / no');
  await expect(list).toHaveCount(0);
});

test('the text toolbar formats, links and refuses a bad address', async ({ page }) => {
  await newEssay(page, 'Some words');
  await page.keyboard.press('ControlOrMeta+a');
  const bar = page.getByRole('group', { name: 'Format text' });
  await bar.getByRole('button', { name: 'Bold' }).click();
  await expect(editor(page).locator('strong')).toHaveText('Some words');
  // It comes back one frame after the click.
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press('ControlOrMeta+k');
  const field = bar.getByRole('textbox', { name: 'Link address' });
  await expect(field).toBeFocused();
  await field.fill('javascript:alert(1)');
  await field.press('Enter');
  await expect(bar.getByRole('alert')).toBeVisible();
  await field.fill('example.com');
  await field.press('Enter');
  await expect(editor(page).locator('a')).toHaveAttribute('href', 'https://example.com');
  await expect(editor(page)).toBeFocused();
  await bar.getByRole('button', { name: 'Block type' }).or(bar.getByRole('button', { name: 'Text', exact: true })).click();
  await page.getByRole('menuitemradio', { name: 'Heading 2' }).click();
  await expect(editor(page).locator('h2')).toHaveText('Some words');
});

test('find and replace', async ({ page }) => {
  await newEssay(page, 'A cat. Another cat.\nCats sleep.');
  await page.keyboard.press('ControlOrMeta+f');
  const bar = page.getByRole('search', { name: 'Find and replace' });
  await bar.getByRole('textbox', { name: 'Find' }).fill('cat');
  await expect(editor(page).locator('.find-match')).toHaveText(['cat', 'cat', 'Cat']);
  await page.keyboard.press('Enter');
  await expect(bar.getByRole('status')).toHaveText('2 of 3');
  await bar.getByRole('button', { name: 'Match case' }).click();
  await expect(bar.getByRole('status')).toHaveText('2 of 2');
  await bar.getByRole('textbox', { name: 'Replace with' }).fill('dog');
  await page.keyboard.press('Enter');
  await expect(editor(page).locator('p')).toHaveText(['A cat. Another dog.', 'Cats sleep.']);
  await bar.getByRole('button', { name: 'Match case' }).click();
  await bar.getByRole('button', { name: 'Replace all' }).click();
  await expect(editor(page).locator('p')).toHaveText(['A dog. Another dog.', 'dogs sleep.']);
  await expect(page.getByText('Replaced 2 matches.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(bar).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(editor(page).locator('p')).toHaveText(['A cat. Another dog.', 'Cats sleep.']);
});

test('the word goal is set, shown under the text and hidden', async ({ page }) => {
  await newEssay(page, 'One two three.');
  const bar = page.locator('.goal-bar');
  await expect(bar).toHaveText('3 words');
  await bar.getByRole('button').click();
  const info = panel(page, 'Info and goals');
  await info.getByRole('spinbutton', { name: 'Words to reach' }).pressSequentially('5');
  await expect(bar).toHaveText('3 of 5 words');
  await expect(info.getByText('2 words to go.')).toBeVisible();
  await typeText(page, ' Four five six.');
  await expect(info.getByText('Goal reached, 1 word over.')).toBeVisible();
  await info.getByRole('combobox', { name: 'Show under the text' }).selectOption('Nothing');
  await expect(bar.getByRole('button')).toHaveCount(0);
  await page.reload();
  await expect(editor(page)).toBeVisible();
  await expect(bar.getByRole('button')).toHaveCount(0);
});
