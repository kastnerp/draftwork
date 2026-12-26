import { expect, type Page } from '@playwright/test';

/** Creates an essay from Home and waits for the editor. */
export async function newEssay(page: Page, text = ''): Promise<void> {
  await page.goto('/#/');
  await page.getByRole('button', { name: 'New essay' }).first().click();
  await expect(editor(page)).toBeVisible();
  if (text) await typeText(page, text);
}

export const editor = (page: Page) => page.getByRole('textbox', { name: 'Essay text' });

/** Types at the end of the essay. "\n" starts a new paragraph. */
export async function typeText(page: Page, text: string): Promise<void> {
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End');
  await page.keyboard.type(text);
}

export const saved = (page: Page) => expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();

/** Reads the stored text of the only essay, or replaces it. Reload the page to see a replacement. */
export async function storedDoc<T>(page: Page, change?: object): Promise<T> {
  return page.evaluate(
    (doc) =>
      new Promise((resolve) => {
        indexedDB.open('draftwork').onsuccess = (e) => {
          const essays = (e.target as IDBOpenDBRequest).result.transaction('essays', 'readwrite').objectStore('essays');
          essays.getAll().onsuccess = (r) => {
            const [essay] = (r.target as IDBRequest).result;
            if (doc) essays.put({ ...essay, doc }).onsuccess = () => resolve(essay.doc);
            else resolve(essay.doc);
          };
        };
      }) as Promise<T>,
    change,
  );
}
