import { expect, test } from '@playwright/test';
import { editor, newEssay, saved, typeText } from './helpers';

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
});

test('text survives a reload, leaving and coming back', async ({ page }) => {
  await newEssay(page, 'First one. Second one.\nNext paragraph.');
  await saved(page);
  await page.reload();
  await expect(editor(page).locator('p')).toHaveText(['First one. Second one.', 'Next paragraph.']);

  // Leaves before the autosave delay is over.
  await typeText(page, ' Last words.');
  await page.getByRole('link', { name: 'Draftwork, all essays' }).click();
  await page.getByRole('link', { name: 'Untitled essay' }).click();
  await expect(editor(page).locator('p').last()).toHaveText('Next paragraph. Last words.');
});

test('text typed just before the tab closes is there next time', async ({ page, context }) => {
  await newEssay(page, 'Kept.');
  await saved(page);
  const url = page.url();
  await typeText(page, ' Also kept.');
  await page.close({ runBeforeUnload: true });
  const next = await context.newPage();
  await next.goto(url);
  await expect(editor(next)).toHaveText('Kept. Also kept.');
});

test('a failed save is shown, blocks leaving, and can be tried again', async ({ page }) => {
  await newEssay(page, 'Safe.');
  await saved(page);
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    Object.assign(window, { heal: () => (IDBObjectStore.prototype.put = original) });
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('Disk full', 'QuotaExceededError');
    };
  });
  await typeText(page, ' At risk.');
  await expect(page.getByText('Not saved')).toBeVisible();
  await page.getByRole('link', { name: 'Draftwork, all essays' }).click();
  const leaving = page.getByRole('dialog', { name: 'Leave without saving?' });
  await expect(leaving).toContainText('This browser keeps a copy');
  await leaving.getByRole('button', { name: 'Cancel' }).click();
  await expect(editor(page)).toHaveText('Safe. At risk.');
  await expect(page).toHaveURL(/#\/essay\//);
  await page.evaluate(() => (window as unknown as { heal(): void }).heal());
  await page.getByRole('button', { name: 'Try again' }).click();
  await saved(page);
});

test('two tabs on one essay never overwrite each other silently', async ({ page, context }) => {
  await newEssay(page, 'Start.');
  await saved(page);
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(editor(other)).toHaveText('Start.');

  // An idle tab follows the other one.
  await typeText(page, ' From one.');
  await expect(editor(other)).toHaveText('Start. From one.');

  // Both typing at once: the later save loses, is kept as a version, and says so.
  await Promise.all([typeText(page, ' AAA'), typeText(other, ' BBB')]);
  const notices = async () => {
    const counts = await Promise.all([page, other].map((p) => p.getByText('The text from this tab is kept in Versions.').count()));
    return counts[0] + counts[1];
  };
  await expect.poll(notices).toBeGreaterThan(0);
  await saved(page);
  await saved(other);
  await expect(async () => {
    expect(await editor(page).innerText()).toBe(await editor(other).innerText());
  }).toPass();
  const kept = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        indexedDB.open('draftwork').onsuccess = (e) => {
          const db = (e.target as IDBOpenDBRequest).result;
          db.transaction('versions').objectStore('versions').getAll().onsuccess = (r) =>
            resolve(JSON.stringify((r.target as IDBRequest).result));
        };
      }),
  );
  const everything = (await editor(page).innerText()) + kept;
  expect(everything).toContain('AAA');
  expect(everything).toContain('BBB');
});

test('tools open by click and by shortcut, and Produce hides the panel', async ({ page }) => {
  await newEssay(page);
  for (const [key, name] of [['w', 'Rewrite'], ['r', 'Reorder'], ['l', 'Outline']]) {
    await page.keyboard.press(`Control+Alt+${key}`);
    await expect(page.getByRole('region', { name })).toBeVisible();
    await expect(page.getByRole('button', { name })).toHaveAttribute('aria-current', 'step');
  }
  await page.keyboard.press('Control+Alt+p');
  await expect(page.getByRole('region', { name: 'Outline' })).toBeHidden();

  for (const name of ['Info and goals', 'Notes', 'Comments', 'References', 'Versions', 'Settings']) {
    await page.getByRole('navigation', { name: 'Essay tools' }).getByRole('button', { name }).click();
    await expect(page.getByRole('region', { name })).toBeVisible();
    await expect(page.locator('.right-panel')).toHaveCount(1);
  }
  await page.getByRole('button', { name: 'Close panel' }).click();
  await expect(page.locator('.right-panel')).toHaveCount(0);
});

test('the panel is resized by keyboard and pointer and remembers its width', async ({ page }) => {
  await newEssay(page);
  const handle = page.getByRole('separator', { name: 'Resize panel' });
  await handle.focus();
  await page.keyboard.press('ArrowRight');
  await expect(handle).toHaveAttribute('aria-valuenow', '380');
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + 5, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + 65, box.y + 100, { steps: 4 });
  await page.mouse.up();
  await expect(handle).toHaveAttribute('aria-valuenow', '440');
  await page.reload();
  await expect(handle).toHaveAttribute('aria-valuenow', '440');
});

test('Cmd/Ctrl+Alt+O adds an outline topic after the current paragraph', async ({ page }) => {
  await newEssay(page, 'Text.');
  await page.keyboard.press('ControlOrMeta+Alt+o');
  await page.keyboard.type('My topic');
  await expect(editor(page).locator('[data-topic]')).toHaveText('My topic');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Under it.');
  await expect(editor(page).locator('p')).toHaveText(['Text.', 'Under it.']);
});

test('sentence shortcuts save for later, mark for review and undo', async ({ page }) => {
  await newEssay(page, 'Stay here. Go away. ');
  await page.keyboard.press('Alt+Shift+m');
  await expect(editor(page).locator('[data-review]')).toHaveText('Go away.');
  await page.keyboard.press('Alt+Shift+l');
  await expect(editor(page)).toHaveText('Stay here.');
  await expect(page.getByText('Saved for later.')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(editor(page)).toHaveText(/Stay here\. Go away\./);
});

test('no shortcut reaches the essay while a dialog or a footnote is open', async ({ page }) => {
  await newEssay(page, 'Stay here. Go away. ');
  const outline = page.getByRole('region', { name: 'Outline' });
  const press = async () => {
    for (const keys of ['Alt+Shift+m', 'Alt+Shift+n', 'Alt+Shift+l', 'ControlOrMeta+Alt+o', 'Control+Alt+p', 'Control+Alt+w', 'Control+Alt+r', 'ControlOrMeta+f']) {
      await page.keyboard.press(keys);
    }
  };
  const untouched = async () => {
    await expect(outline).toBeVisible();
    await expect(page.getByRole('region', { name: 'Notes' })).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Find', exact: true })).toHaveCount(0);
    await expect(editor(page).locator('[data-review], [data-topic]')).toHaveCount(0);
    await expect(editor(page)).toHaveText(/Stay here\. Go away\./);
  };

  await page.getByRole('button', { name: 'Essay menu' }).click();
  await page.getByRole('menuitem', { name: 'Keyboard shortcuts' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await press();
  await untouched();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('navigation', { name: 'Essay tools' }).getByRole('button', { name: 'References' }).click();
  await page.getByRole('button', { name: 'Insert footnote' }).click();
  const footnote = page.getByRole('textbox', { name: 'Footnote text' });
  await expect(footnote).toBeFocused();
  await press();
  await untouched();
  await footnote.press('Escape');
  await expect(footnote).toHaveCount(0);

  await page.keyboard.press('Control+Alt+w');
  await expect(page.getByRole('region', { name: 'Rewrite' })).toBeVisible();
});

test('the name is edited in the top bar', async ({ page }) => {
  await newEssay(page);
  const name = page.getByRole('textbox', { name: 'Essay name' });
  await name.fill('On rivers');
  await name.press('Enter');
  await page.reload();
  await expect(name).toHaveValue('On rivers');
  await expect(page).toHaveTitle('On rivers · Draftwork');
});

test('menus and dialogs work by keyboard and give focus back', async ({ page }) => {
  await newEssay(page);
  const trigger = page.getByRole('button', { name: 'Essay menu' });
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Star' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('menuitem', { name: 'Keyboard shortcuts' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('the theme can be chosen and stays', async ({ page }) => {
  await newEssay(page);
  await page.getByRole('button', { name: 'Essay menu' }).click();
  await page.getByRole('menuitemradio', { name: 'Theme: dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('a damaged essay is reported and left alone', async ({ page }) => {
  await newEssay(page, 'Fine.');
  await saved(page);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        indexedDB.open('draftwork').onsuccess = (e) => {
          const store = (e.target as IDBOpenDBRequest).result.transaction('essays', 'readwrite').objectStore('essays');
          store.getAll().onsuccess = (r) => {
            const [essay] = (r.target as IDBRequest).result;
            store.put({ ...essay, doc: { type: 'doc', content: [{ type: 'mystery' }] } }).onsuccess = () => resolve();
          };
        };
      }),
  );
  await page.reload();
  await expect(page.getByRole('heading', { name: 'This essay could not be read' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Raw data' })).toHaveValue(/mystery/);
});

test('makes no request to another host', async ({ page }) => {
  const foreign: string[] = [];
  page.on('request', (r) => !/^(http:\/\/localhost|data:|blob:)/.test(r.url()) && foreign.push(r.url()));
  await newEssay(page, 'Private.');
  await saved(page);
  expect(foreign).toEqual([]);
});

test('is readable on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await newEssay(page, 'A sentence long enough to wrap on a narrow screen, more than once if possible.');
  const box = (await editor(page).boundingBox())!;
  expect(box.width).toBeGreaterThan(330);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: 'Outline' }).click();
  await expect(page.getByRole('region', { name: 'Outline' })).toBeVisible();
});
