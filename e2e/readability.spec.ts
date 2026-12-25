import { expect, test, type Page } from '@playwright/test';
import { editor, newEssay, saved, storedDoc } from './helpers';

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
});

const HARD =
  'International environmental cooperation demonstrates considerable institutional variation across jurisdictions, administrative traditions, political circumstances and historical relationships.';
const TEXT = `We walked home. The bridge was built quickly.\n${HARD}\nThey utilize a map.`;

const panel = (page: Page) => page.getByRole('region', { name: 'Readability', exact: true });
const here = (page: Page) => panel(page).getByRole('region', { name: 'This sentence' });
const toggle = (page: Page) => panel(page).getByRole('switch', { name: 'Show highlights in the text' });
const lit = (page: Page, kind = '') => editor(page).locator(kind ? `.issue-${kind}` : '.issue');
const openPanel = (page: Page) => page.getByRole('navigation', { name: 'Essay tools' }).getByRole('button', { name: 'Readability' }).click();

test('highlights are off until turned on, can be chosen by kind, and stay that way', async ({ page }) => {
  await newEssay(page, TEXT);
  await openPanel(page);
  await expect(toggle(page)).not.toBeChecked();
  await expect(lit(page)).toHaveCount(0);

  await toggle(page).check();
  await expect(lit(page, 'veryHard').first()).toBeVisible();
  await expect(lit(page, 'weak')).toHaveText(['was built', 'quickly']);
  await expect(lit(page, 'simpler')).toHaveText(['demonstrates', 'utilize']);

  await panel(page).getByRole('checkbox', { name: 'Weak wording' }).uncheck();
  await expect(lit(page, 'weak')).toHaveCount(0);
  await expect(lit(page, 'simpler')).toHaveCount(2);

  await saved(page);
  expect(JSON.stringify(await storedDoc(page))).not.toContain('issue');
  await page.reload();
  await expect(lit(page, 'simpler')).toHaveCount(2);
  await expect(lit(page, 'weak')).toHaveCount(0);
  await openPanel(page);
  await toggle(page).uncheck();
  await expect(lit(page)).toHaveCount(0);
});

test('a target for specialists accepts harder sentences', async ({ page }) => {
  await newEssay(page, 'The committee that met in the old town hall last week agreed that the new road should be closed to cars.');
  await openPanel(page);
  const count = panel(page).getByRole('listitem').filter({ hasText: /^Hard sentences/ }).locator('.readability-count');
  await panel(page).getByLabel('Write for').selectOption({ label: 'Grade 6: everyone' });
  await expect(count).toHaveText('1');
  await panel(page).getByLabel('Write for').selectOption({ label: 'Grade 15: specialists' });
  await expect(count).toHaveText('0');
  await expect(panel(page).getByText('Within your target')).toBeVisible();
});

test('goes through the suggestions and puts in simpler wording as one undo step', async ({ page }) => {
  await newEssay(page, TEXT);
  await openPanel(page);
  await expect(here(page)).toContainText('They utilize a map.');
  await here(page).getByRole('button', { name: 'Use “use”' }).click();
  await expect(editor(page)).toContainText('They use a map.');
  await expect(here(page)).toContainText('No suggestions here.');
  await expect(page.locator('.right-panel')).toBeFocused();
  await editor(page).press('ControlOrMeta+z');
  await expect(editor(page)).toContainText('They utilize a map.');

  await here(page).getByRole('button', { name: 'Previous' }).click();
  await expect(here(page)).toContainText('Very hard to read: 16 words');
  await here(page).getByRole('button', { name: 'Previous' }).click();
  await expect(here(page)).toContainText('Passive voice');
  await expect(here(page)).toContainText('Adverb');
  await expect(here(page).getByRole('button', { name: 'Previous' })).toBeDisabled();
  await here(page).getByRole('button', { name: 'Next' }).click();
  await expect(here(page)).toContainText('Very hard to read');
});

for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 780 }]) {
  test(`opens a hard sentence in Rewrite at ${size.width} pixels`, async ({ page }) => {
    await page.setViewportSize(size);
    await newEssay(page, HARD);
    await openPanel(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
    await here(page).getByRole('button', { name: 'Rewrite' }).click();
    await expect(page.getByRole('region', { name: 'Rewrite', exact: true }).getByRole('button', { name: 'New variant' })).toBeVisible();
    await expect(page.locator('body')).not.toBeFocused();
  });
}
