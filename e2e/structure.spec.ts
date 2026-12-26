import { expect, test, type Locator, type Page } from '@playwright/test';
import { editor, newEssay, saved } from './helpers';

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
});

const outline = (page: Page) => page.getByRole('region', { name: 'Outline' });
const reorder = (page: Page) => page.getByRole('region', { name: 'Reorder' });
const paragraphs = (page: Page) => editor(page).locator('p, [data-topic]');
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

/** Pastes text, one paragraph per line. */
async function paste(page: Page, text: string): Promise<void> {
  await editor(page).click();
  await editor(page).evaluate((el, text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', text.replaceAll('\n', '\n\n'));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  }, text);
}

/** Reasons of the stored versions, read from the database. */
const versions = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        indexedDB.open('draftwork').onsuccess = (e) => {
          const { result: db } = e.target as IDBOpenDBRequest;
          db.transaction('versions').objectStore('versions').getAll().onsuccess = (r) =>
            resolve((r.target as IDBRequest<{ reason: string }[]>).result.map((v) => v.reason));
        };
      }),
  );

const middle = async (target: Locator) => {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, top: box.y, bottom: box.y + box.height };
};

/** Picks a row up with the mouse and holds it at a height. */
async function hold(page: Page, row: Locator, y: number): Promise<void> {
  const from = await middle(row);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 8);
  await page.mouse.move(from.x, y, { steps: 5 });
}

async function drag(page: Page, row: Locator, y: number): Promise<void> {
  await hold(page, row, y);
  await expect(page.locator('[data-over]')).toHaveCount(1);
  await page.mouse.up();
}

test.describe('Outline', () => {
  const topic = (page: Page, name: string) => outline(page).getByRole('button', { name, exact: true });
  const menu = async (page: Page, name: string, item: string) => {
    await outline(page).getByRole('button', { name: `Topic “${name}”`, exact: true }).click();
    await page.getByRole('menuitem', { name: item }).or(page.getByRole('menuitemradio', { name: item })).click();
  };

  test('plans topics, then renames, colours, collapses and deletes them', async ({ page }) => {
    await newEssay(page);
    const field = outline(page).getByRole('textbox', { name: 'New topic' });
    await field.fill('One');
    await field.press('Enter');
    await field.pressSequentially('Two');
    await field.press('Enter');
    await expect(editor(page).locator('[data-topic]')).toHaveText(['One', 'Two']);

    await topic(page, 'Two').dblclick();
    await page.keyboard.type('Second');
    await page.keyboard.press('Enter');
    await expect(editor(page).locator('[data-topic]')).toHaveText(['One', 'Second']);
    await expect(topic(page, 'Second')).toBeFocused();
    await topic(page, 'Second').dblclick();
    await page.keyboard.type('Not this');
    await page.keyboard.press('Escape');
    await expect(topic(page, 'Second')).toBeVisible();

    await menu(page, 'Second', 'Colour: green');
    await expect(editor(page).locator('[data-topic]').last()).toHaveAttribute('data-color', 'green');

    await topic(page, 'Second').click();
    await editor(page).press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Under it.');
    const item = outline(page).getByRole('button', { name: 'Under it.', exact: true });
    await expect(item).toBeVisible();
    await outline(page).getByRole('button', { name: 'Collapse “Second”' }).click();
    await expect(item).toBeHidden();
    await outline(page).getByRole('button', { name: 'Collapse all' }).click();
    await outline(page).getByRole('button', { name: 'Expand all' }).click();
    await expect(item).toBeVisible();

    await menu(page, 'Second', 'Delete topic');
    await page.getByRole('button', { name: 'Delete topic, keep text' }).click();
    await expect(paragraphs(page)).toHaveText(['One', '', 'Under it.']);

    await menu(page, 'One', 'Delete topic');
    await page.getByRole('button', { name: 'Delete topic and text' }).click();
    await expect(paragraphs(page)).toHaveText(['']);
    await expect.poll(() => versions(page)).toEqual(['Before deleting topic “One”']);
  });

  test('section colours are shown and hidden everywhere at once', async ({ page }) => {
    await newEssay(page);
    await outline(page).getByRole('textbox', { name: 'New topic' }).fill('Rivers');
    await page.keyboard.press('Enter');
    await menu(page, 'Rivers', 'Colour: green');
    await page.getByRole('navigation', { name: 'Essay tools' }).getByRole('button', { name: 'Settings' }).click();
    const colour = (place: Locator) => place.evaluate((el) => getComputedStyle(el).color);
    const colours = async () => {
      const inText = await colour(editor(page).locator('[data-topic]'));
      const inOutline = await colour(topic(page, 'Rivers'));
      await page.keyboard.press('Control+Alt+r');
      const inReorder = await colour(reorder(page).getByRole('heading', { name: 'Rivers' }));
      await page.keyboard.press('Control+Alt+l');
      return [inText, inOutline, inReorder];
    };
    const [green, ...others] = await colours();
    expect(others).toEqual([green, green]);
    await page.getByRole('checkbox', { name: 'Show section colours' }).uncheck();
    await expect.poll(() => colour(editor(page).locator('[data-topic]'))).not.toBe(green);
    const [plain, ...rest] = await colours();
    expect(rest).toEqual([plain, plain]);
  });

  test('drags paragraphs between sections and whole sections', async ({ page }) => {
    await newEssay(page);
    await paste(page, 'Alpha.\nBeta.');
    const field = outline(page).getByRole('textbox', { name: 'New topic' });
    for (const name of ['One', 'Two']) {
      await field.fill(name);
      await field.press('Enter');
    }
    const row = (name: string) => outline(page).getByRole('button', { name, exact: true });
    await drag(page, row('Alpha.'), (await middle(row('Two'))).bottom + 2);
    await expect(paragraphs(page)).toHaveText(['Beta.', 'One', 'Two', 'Alpha.']);
    await drag(page, row('Two'), (await middle(row('One'))).top);
    await expect(paragraphs(page)).toHaveText(['Beta.', 'Two', 'Alpha.', 'One']);
    await undo(page);
    await undo(page);
    await expect(paragraphs(page)).toHaveText(['Alpha.', 'Beta.', 'One', 'Two']);

    // The same section move without dragging.
    await menu(page, 'Two', 'Move to…');
    await page.getByRole('combobox', { name: 'New place' }).selectOption({ label: 'Before “One”' });
    await page.getByRole('button', { name: 'Move', exact: true }).click();
    await expect(paragraphs(page)).toHaveText(['Alpha.', 'Beta.', 'Two', 'One']);
    await expect(outline(page).getByRole('button', { name: 'Drag topic “Two”' })).toBeFocused();
  });

  test('saves a selected item for later and adds a note to one', async ({ page }) => {
    await newEssay(page);
    await paste(page, 'Alpha.\nBeta.\nGamma.');
    const save = outline(page).getByRole('button', { name: 'Save selection for later' });
    await expect(save).toBeDisabled();
    await outline(page).getByRole('button', { name: 'Alpha.', exact: true }).click();
    await outline(page).getByRole('button', { name: 'Gamma.', exact: true }).click({ modifiers: ['ControlOrMeta'] });
    await save.click();
    await expect(paragraphs(page)).toHaveText(['Beta.']);
    await expect(save).toBeDisabled();
    await outline(page).getByRole('button', { name: 'Beta.', exact: true }).click();
    await outline(page).getByRole('button', { name: 'Add a note to the selection' }).click();
    await expect(page.getByRole('region', { name: 'Notes' })).toBeVisible();
  });
});

test.describe('Reorder', () => {
  const sentence = (page: Page, name: string) => reorder(page).getByRole('button', { name, exact: true });
  const selected = (page: Page) => reorder(page).locator('.reorder-pick[aria-pressed="true"]');

  test.beforeEach(async ({ page }) => {
    await newEssay(page);
    await paste(page, 'A1. A2. A3.\nB1. B2.\nC1.');
    await page.keyboard.press('Control+Alt+r');
  });

  test('drags a sentence within, between and out of paragraphs', async ({ page }) => {
    await drag(page, sentence(page, 'A1.'), (await middle(sentence(page, 'A2.'))).bottom);
    await expect(paragraphs(page)).toHaveText(['A2. A1. A3.', 'B1. B2.', 'C1.']);
    await drag(page, sentence(page, 'C1.'), (await middle(sentence(page, 'B1.'))).bottom);
    await expect(paragraphs(page)).toHaveText(['A2. A1. A3.', 'B1. C1. B2.']);
    const gap = ((await middle(sentence(page, 'A3.'))).bottom + (await middle(sentence(page, 'B1.'))).top) / 2;
    await drag(page, sentence(page, 'A2.'), gap);
    await expect(paragraphs(page)).toHaveText(['A1. A3.', 'A2.', 'B1. C1. B2.']);
    for (let i = 0; i < 3; i++) await undo(page);
    await expect(paragraphs(page)).toHaveText(['A1. A2. A3.', 'B1. B2.', 'C1.']);
    await saved(page);
    await page.reload();
    await expect(paragraphs(page)).toHaveText(['A1. A2. A3.', 'B1. B2.', 'C1.']);
  });

  test('moves several at once; Esc cancels the drag first, then clears the selection', async ({ page }) => {
    await sentence(page, 'A1.').click();
    await sentence(page, 'A3.').click({ modifiers: ['Shift'] });
    await expect(selected(page)).toHaveText(['A1.', 'A2.', 'A3.']);
    await sentence(page, 'A2.').click({ modifiers: ['ControlOrMeta'] });
    await expect(selected(page)).toHaveText(['A1.', 'A3.']);

    const end = (await middle(sentence(page, 'C1.'))).bottom;
    await hold(page, sentence(page, 'A3.'), end);
    await expect(page.locator('.reorder-ghost')).toHaveText('2 sentences');
    await page.keyboard.press('Escape');
    await expect(page.locator('.reorder-ghost')).toHaveCount(0);
    await page.mouse.up();
    await expect(paragraphs(page)).toHaveText(['A1. A2. A3.', 'B1. B2.', 'C1.']);
    await expect(selected(page)).toHaveText(['A1.', 'A3.']);

    await drag(page, sentence(page, 'A3.'), end);
    await expect(paragraphs(page)).toHaveText(['A2.', 'B1. B2.', 'C1. A1. A3.']);
    await sentence(page, 'B1.').click();
    await expect(selected(page)).toHaveText(['B1.']);
    await page.keyboard.press('Escape');
    await expect(selected(page)).toHaveCount(0);
  });

  test('works by keyboard alone', async ({ page }) => {
    await reorder(page).getByRole('button', { name: 'Drag “A2.”' }).focus();
    const announced = page.locator('[id^="DndLiveRegion"]');
    await page.keyboard.press('Space');
    await expect(announced).toHaveText('After “A1.”.');
    // Skips the place right behind A2, where nothing would change.
    for (const place of ['After “A3.”.', 'New paragraph after “A1. A2. A3.”.', 'Before “B1.”.']) {
      await page.keyboard.press('ArrowDown');
      await expect(announced).toHaveText(place);
    }
    await page.keyboard.press('Space');
    await expect(paragraphs(page)).toHaveText(['A1. A3.', 'A2. B1. B2.', 'C1.']);
    const handle = reorder(page).getByRole('button', { name: 'Drag “A2.”' });
    await expect(handle).toBeFocused();

    await page.keyboard.press('Space');
    await expect(announced).toHaveText('Before “A2.”.');
    await page.keyboard.press('ArrowUp');
    await expect(announced).toHaveText('New paragraph after “A1. A3.”.');
    await page.keyboard.press('Escape');
    await expect(page.locator('.reorder-ghost')).toHaveCount(0);
    await expect(paragraphs(page)).toHaveText(['A1. A3.', 'A2. B1. B2.', 'C1.']);

    await sentence(page, 'A2.').focus();
    await page.keyboard.press('Enter');
    await sentence(page, 'B2.').focus();
    await page.keyboard.press('Shift+Enter');
    await expect(selected(page)).toHaveText(['A2.', 'B1.', 'B2.']);
    await undo(page);
    await expect(paragraphs(page)).toHaveText(['A1. A2. A3.', 'B1. B2.', 'C1.']);
  });

  test('moves sentences and paragraphs without dragging', async ({ page }) => {
    await sentence(page, 'B1.').click();
    await reorder(page).getByRole('button', { name: 'Move selection to…' }).click();
    const place = page.getByRole('combobox', { name: 'New place' });
    await place.selectOption({ label: 'New paragraph before “A1. A2. A3.”' });
    await page.getByRole('button', { name: 'Move', exact: true }).click();
    await expect(paragraphs(page)).toHaveText(['B1.', 'A1. A2. A3.', 'B2.', 'C1.']);

    const paragraphView = reorder(page).getByRole('button', { name: 'Paragraphs' });
    await paragraphView.press('Enter');
    await expect(paragraphView).toBeFocused();
    await sentence(page, 'C1.').click();
    await reorder(page).getByRole('button', { name: 'Move selection to…' }).click();
    await place.selectOption({ label: 'At the top' });
    await page.getByRole('button', { name: 'Move', exact: true }).click();
    await expect(paragraphs(page)).toHaveText(['C1.', 'B1.', 'A1. A2. A3.', 'B2.']);
    await drag(page, sentence(page, 'C1.'), (await middle(sentence(page, 'A1. A2. A3.'))).bottom + 4);
    await expect(paragraphs(page)).toHaveText(['B1.', 'A1. A2. A3.', 'C1.', 'B2.']);
  });

  test('takes review marks along', async ({ page }) => {
    await sentence(page, 'A1.').click();
    await page.keyboard.press('Alt+Shift+m');
    await drag(page, sentence(page, 'A1. for review'), (await middle(sentence(page, 'C1.'))).bottom);
    await expect(paragraphs(page)).toHaveText(['A2. A3.', 'B1. B2.', 'C1. A1.']);
    await expect(editor(page).locator('[data-review]')).toHaveText('A1.');
  });
});

test('scrolls by itself while dragging in a long essay', async ({ page }) => {
  await newEssay(page);
  await paste(page, Array.from({ length: 20 }, (_, i) => `P${i} one. P${i} two. P${i} three.`).join('\n'));
  await page.keyboard.press('Control+Alt+r');
  const list = reorder(page).locator('.panel-body');
  await list.evaluate((el) => (el.scrollTop = 0));
  const row = reorder(page).getByRole('button', { name: 'P0 one.', exact: true });
  const box = (await list.boundingBox())!;
  await hold(page, row, box.y + box.height - 12);
  const atEnd = () => list.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight < 2);
  await expect.poll(atEnd, { timeout: 20_000 }).toBe(true);
  await page.mouse.move(box.x + 100, box.y + box.height - 40);
  await expect(page.locator('[data-over]')).toHaveCount(1);
  await page.mouse.up();
  await expect(paragraphs(page).first()).toHaveText('P0 two. P0 three.');
  await expect(paragraphs(page).last()).toContainText('P0 one.');
});
