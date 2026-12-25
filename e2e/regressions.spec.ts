import { expect, test, type Page } from '@playwright/test';
import { editor, newEssay, saved, storedDoc, typeText } from './helpers';

/* One test per problem that was once found by using the app. */

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
});

const essayTool = (page: Page, name: string) => page.getByRole('navigation', { name: 'Essay tools' }).getByRole('button', { name }).click();
const panel = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

const text = (text: string, ...marks: object[]) => ({ type: 'text', text, marks });
const block = (type: string, id: string, ...content: object[]) => ({ type, attrs: { id }, content });
const rewrite = (...variants: string[]) => ({
  type: 'rewrite',
  attrs: { id: 'r', selected: 0, variants: variants.map((v) => [text(v)]) },
});

/** Opens a new essay with this text, and with the cursor at the start of it. */
async function openWith(page: Page, ...content: object[]): Promise<void> {
  await newEssay(page);
  await storedDoc(page, { type: 'doc', content });
  await page.reload();
  await expect(editor(page).locator('[data-id]').first()).not.toHaveText('');
  await editor(page).click();
  // ProseMirror puts the cursor back when a key moves it within 200 ms of the editor getting focus.
  await page.waitForTimeout(250);
  await page.keyboard.press('ControlOrMeta+ArrowUp');
}

test('deleting at the edge of a topic keeps the text below it whole', async ({ page }) => {
  await openWith(
    page,
    block('outlineTopic', 't', text('Plan')),
    block('paragraph', 'a', text('One.', rewrite('One.', 'Uno.')), text(' Two', { type: 'comment', attrs: { id: 'c' } }), { type: 'footnote', attrs: { text: 'Aside.' } }),
  );
  const whole = async () => {
    await expect(editor(page).locator('[data-topic]')).toHaveText('Plan');
    await expect(editor(page).locator('p [data-rewrite]')).toHaveText('One.');
    await expect(editor(page).locator('p [data-comment]')).toHaveCount(1);
    await expect(editor(page).getByRole('note')).toHaveCount(1);
  };
  const mac = process.platform === 'darwin';
  for (const key of ['Delete', 'Alt+Delete', 'Shift+Delete', ...(mac ? ['Control+k'] : [])]) {
    await page.keyboard.press('End');
    await page.keyboard.press(key);
    await whole();
  }
  await page.keyboard.press('ArrowRight');
  for (const key of ['Backspace', 'Alt+Backspace', 'ControlOrMeta+Backspace']) {
    await page.keyboard.press(key);
    await whole();
  }
  // Also with a selection that runs from one into the other.
  await page.keyboard.press('ControlOrMeta+ArrowUp');
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  for (let i = 0; i < 2; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.type('x');
  await expect(editor(page).locator('[data-rewrite]')).toHaveText('One.');
  await expect(editor(page).getByRole('note')).toHaveCount(1);
});

test('no deleting key takes a topic with details along, and Enter does not copy them', async ({ page }) => {
  const card = (id: string, title: string) => ({ ...block('outlineTopic', id, text(title)), attrs: { id, summary: `About ${title}`, stage: 'todo', keywords: [title] } });
  await openWith(page, card('a', 'Ab'), card('b', 'C'), block('paragraph', 'p', text('Text.')));
  const cards = editor(page).locator('[data-topic][data-summary][data-stage][data-keywords]');
  const press = async (...keys: string[]) => {
    for (const key of keys) await page.keyboard.press(key);
  };
  await press('End', 'Delete', 'Shift+Delete', 'ArrowRight', 'Backspace', 'Alt+Backspace');
  await expect(cards).toHaveText(['Ab', 'C']);
  // Without a title they look like empty lines.
  await press('Delete', 'Delete', 'Backspace', 'ArrowRight', 'Backspace');
  await expect(cards).toHaveText(['Ab', '']);
  await press('ControlOrMeta+ArrowUp', 'Delete', 'Delete', 'Delete', 'Backspace');
  await expect(cards).toHaveText(['', '']);
  await expect(editor(page).locator('p')).toHaveText('Text.');

  await page.keyboard.type('Ab');
  await press('ArrowLeft', 'Enter');
  await expect(editor(page).locator('[data-topic]')).toHaveText(['A', 'b', '']);
  await expect(cards).toHaveText(['A', '']);
  await expect(cards.first()).toHaveAttribute('data-summary', 'About Ab');
  // Cards are still deleted together with what is selected.
  await press('ControlOrMeta+a', 'Backspace');
  await expect(editor(page).locator('[data-topic]')).toHaveCount(0);
});

test('Shift+Delete at the end of a list item does what Delete does', async ({ page }) => {
  const item = (id: string, words: string) => ({ ...block('listItem', `${id}i`), content: [block('paragraph', id, text(words))] });
  await openWith(page, { ...block('bulletList', 'u'), content: [item('a', 'Item'), item('b', 'More')] });
  await page.keyboard.press('End');
  await page.keyboard.press('Shift+Delete');
  await expect(editor(page).locator('li')).toHaveText(['ItemMore']);
  await expect(editor(page).locator('li p')).toHaveCount(1);
  await page.keyboard.press('Shift+Delete');
  await expect(editor(page).locator('li')).toHaveText(['Itemore']);
});

test('typing in a variant takes a few undo steps, not one for each letter', async ({ page }) => {
  await newEssay(page, 'First version. ');
  await page.waitForTimeout(600);
  await page.keyboard.type('Second.');
  await page.keyboard.press('Control+Alt+w');
  const rewriting = panel(page, 'Rewrite');
  await rewriting.getByRole('button', { name: 'Second.' }).click();
  await page.keyboard.press('Enter');
  await page.keyboard.type(' More words than the history has room for.'.repeat(4));
  await expect(rewriting.getByRole('textbox', { name: 'Variant 2' })).toHaveText(/for\.$/);
  await editor(page).click();
  // Other pauses may split the typing on a slow machine; the undo history holds 100 steps.
  for (let i = 0; i < 20 && (await editor(page).innerText()).includes('Second.'); i++) await page.keyboard.press('ControlOrMeta+z');
  await expect(editor(page)).toHaveText('First version.');
});

/** Makes every write fail, as a full disk does, or lets them through again. */
const breakStore = (page: Page, broken: boolean) =>
  page.evaluate((broken) => {
    const proto = IDBObjectStore.prototype as IDBObjectStore & { real?: IDBObjectStore['put'] };
    proto.real ??= proto.put;
    proto.put = broken
      ? () => {
          throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        }
      : proto.real;
  }, broken);

test('a note that could not be saved is kept, shown as not saved, and saved later', async ({ page }) => {
  await newEssay(page, 'Text.');
  await saved(page);
  await essayTool(page, 'Notes');
  const notes = panel(page, 'Notes');
  await notes.getByRole('button', { name: 'New note' }).click();
  await breakStore(page, true);
  await notes.getByRole('textbox', { name: 'Note title' }).fill('Idea');
  await notes.getByRole('textbox', { name: 'Note text' }).click();
  await page.keyboard.type('Precious words.');
  await expect(page.getByRole('status').filter({ hasText: 'Not saved' })).toBeVisible();

  // Closing it, or leaving for the library, does not lose the text.
  await notes.getByRole('button', { name: 'Close note' }).click();
  await expect(notes.getByRole('button', { name: /Idea/ })).toContainText('Precious words.');
  await page.getByRole('link', { name: 'Draftwork, all essays' }).click();
  await page.getByRole('navigation', { name: 'Library' }).getByRole('link', { name: 'Notes' }).click();
  await expect(page.getByRole('button', { name: /Idea/ })).toContainText('Precious words.');
  await breakStore(page, false);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Not saved.')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: /Idea/ })).toContainText('Precious words.');
});

test('a full storage is named, and removing unused pictures makes room for the text', async ({ page }) => {
  await newEssay(page);
  await storedDoc(page, { type: 'doc', content: [block('paragraph', 'p', text('Text.')), { type: 'image', attrs: { id: 'g', imageId: 'picture' } }] });
  await page.reload();
  await expect(editor(page)).toBeFocused();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const proto = IDBObjectStore.prototype as IDBObjectStore & { real?: IDBObjectStore['put'] };
        const { delete: remove } = proto;
        // Only a picture that goes makes room.
        proto.delete = function (key) {
          if (this.name === 'images') proto.put = proto.real!;
          return remove.call(this, key);
        };
        indexedDB.open('draftwork').onsuccess = (e) => {
          const images = (e.target as IDBOpenDBRequest).result.transaction('images', 'readwrite').objectStore('images');
          images.put({ id: 'picture', src: 'data:image/png;base64,aGk=', width: 1, height: 1 }).onsuccess = () => resolve();
        };
      }),
  );
  await breakStore(page, true);
  await page.keyboard.type('More. ');
  const state = page.getByRole('status').filter({ hasText: 'Not saved: storage is full' });
  const makeRoom = page.getByRole('button', { name: 'Remove unused pictures and try again' });
  await expect(state).toBeVisible();
  await makeRoom.click();
  await expect(page.getByText('There are no unused pictures.')).toBeVisible();
  await expect(state).toBeVisible();

  await editor(page).locator('figure').click();
  await page.getByRole('button', { name: 'Remove picture' }).click();
  await makeRoom.click();
  await saved(page);
  expect(JSON.stringify(await storedDoc(page))).toContain('More. Text.');
});

test('a failed save is shown in full screen too', async ({ page }) => {
  await newEssay(page, 'Safe.');
  await saved(page);
  await page.getByRole('button', { name: 'Full screen' }).click();
  await breakStore(page, true);
  await page.keyboard.type(' At risk.');
  await expect(page.getByRole('status').filter({ hasText: 'Not saved' })).toBeVisible();
  await breakStore(page, false);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
});

test('a note and an essay name follow another tab, and typing a name saves it', async ({ page, context }) => {
  await newEssay(page, 'Text.');
  await saved(page);
  const name = page.getByRole('textbox', { name: 'Essay name' });
  await name.fill('');
  await name.pressSequentially('On rivers');
  await expect(page).toHaveTitle('On rivers · Draftwork');
  await expect(name).toBeFocused();
  await page.reload();
  await expect(name).toHaveValue('On rivers');

  await page.goto('/#/notes');
  await page.getByRole('button', { name: 'New note' }).click();
  await expect(page.getByRole('textbox', { name: 'Note title' })).toBeFocused();
  await page.keyboard.type('Old');
  const other = await context.newPage();
  await other.goto('/#/notes');
  await other.getByRole('button', { name: /Old/ }).click();
  await other.getByRole('textbox', { name: 'Note title' }).fill('New title');
  await other.getByRole('textbox', { name: 'Tags, separated by commas' }).fill('a, b');
  await page.getByRole('textbox', { name: 'Note text' }).click();
  await expect(page.getByRole('textbox', { name: 'Note title' })).toHaveValue('New title');
  await expect(page.getByRole('textbox', { name: 'Tags, separated by commas' })).toHaveValue('a, b');
});

const dialog = (page: Page) => page.getByRole('dialog');

test('a dialog starts in its first field, and a question on Cancel', async ({ page }) => {
  await page.goto('/#/');
  await page.getByRole('button', { name: 'New folder' }).click();
  await expect(dialog(page).getByRole('textbox', { name: 'Name' })).toBeFocused();
  await page.keyboard.type('A b');
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Folder actions: A b' }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await expect(dialog(page).getByRole('textbox', { name: 'Name' })).toBeFocused();
  await page.keyboard.type('Water works');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'Water works' })).toBeVisible();

  await newEssay(page, 'One here. Two here.');
  await essayTool(page, 'References');
  await page.getByRole('button', { name: 'Import BibTeX' }).click();
  await expect(dialog(page).getByRole('textbox', { name: 'Paste BibTeX entries' })).toBeFocused();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Add reference' }).click();
  await expect(dialog(page).getByRole('combobox').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);

  await page.keyboard.press('Control+Alt+r');
  await panel(page, 'Reorder').getByRole('button', { name: 'Two here.', exact: true }).click({ modifiers: ['ControlOrMeta'] });
  await panel(page, 'Reorder').getByRole('button', { name: 'Move selection to…' }).click();
  await expect(dialog(page).getByRole('combobox', { name: 'New place' })).toBeFocused();
  await page.keyboard.press('Escape');

  await essayTool(page, 'Notes');
  await panel(page, 'Notes').getByRole('button', { name: 'New note' }).click();
  await panel(page, 'Notes').getByRole('button', { name: 'Note actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete note' }).click();
  await expect(dialog(page).getByRole('button', { name: 'Cancel' })).toBeFocused();
});

test('the text keeps a readable width beside open panels', async ({ page }) => {
  await newEssay(page, 'Some text.');
  await page.keyboard.press('Control+Alt+l');
  await essayTool(page, 'Notes');
  const width = async () => (await page.getByRole('main').boundingBox())!.width;
  for (const size of [821, 900, 1024, 1180, 1181, 1280]) {
    await page.setViewportSize({ width: size, height: 800 });
    expect(await width(), `${size}px`).toBeGreaterThanOrEqual(400);
    await expect(panel(page, 'Notes')).toBeInViewport();
  }
  await page.getByRole('separator', { name: 'Resize panel' }).press('End');
  expect(await width()).toBeGreaterThanOrEqual(400);
  await panel(page, 'Notes').getByRole('button', { name: 'New note' }).press('Escape');
  await expect(panel(page, 'Notes')).toHaveCount(0);
  for (const size of [821, 1024]) {
    await page.setViewportSize({ width: size, height: 800 });
    expect(await width(), `${size}px`).toBeGreaterThanOrEqual(400);
    await expect(panel(page, 'Outline')).toBeInViewport();
  }
});

test('saving a sentence for later by keyboard leaves undo working in every tool', async ({ page }) => {
  for (const [key, name] of [['w', 'Rewrite'], ['r', 'Reorder'], ['l', 'Outline']]) {
    await newEssay(page, 'Alpha one.\nBeta two.\nGamma three.');
    await page.keyboard.press(`Control+Alt+${key}`);
    const tool = panel(page, name);
    await tool.getByRole('button', { name: 'Beta two.', exact: true }).click();
    await page.keyboard.press('Alt+Shift+l');
    await expect(editor(page).locator('p')).toHaveText(['Alpha one.', 'Gamma three.']);
    expect(await page.evaluate(() => document.activeElement?.closest('.tool-panel') !== null), name).toBe(true);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(editor(page).locator('p')).toHaveText(['Alpha one.', 'Beta two.', 'Gamma three.']);
  }
});

test('holding or repeating the shortcut saves a sentence once', async ({ page }) => {
  await newEssay(page, 'One a. Two b. Three c.');
  await page.keyboard.press('Home');
  // The editor hears of the new cursor a moment after the key.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await page.keyboard.down('Alt');
  await page.keyboard.down('Shift');
  for (let i = 0; i < 4; i++) await page.keyboard.down('L');
  for (const key of ['L', 'Shift', 'Alt']) await page.keyboard.up(key);
  await expect(editor(page)).toHaveText('Two b. Three c.');
  // Two presses before the first note is stored.
  await page.evaluate(() => {
    for (let i = 0; i < 2; i++) document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyL', key: 'L', altKey: true, shiftKey: true, bubbles: true }));
  });
  await expect(editor(page)).toHaveText('Three c.');
  await essayTool(page, 'Notes');
  await expect(panel(page, 'Notes').getByRole('listitem')).toHaveCount(2);
});

test('undo still works after another tab has saved', async ({ page, context }) => {
  await newEssay(page, 'Shared.\nEnd.');
  await saved(page);
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(editor(other)).toHaveText('Shared.End.');
  await page.waitForTimeout(600);
  await page.keyboard.type(' Mine.');
  await expect(editor(other).locator('p').last()).toHaveText('End. Mine.');
  await other.keyboard.press('ControlOrMeta+ArrowUp');
  await other.keyboard.type('Theirs. ');
  await expect(editor(page).locator('p').first()).toHaveText('Theirs. Shared.');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(editor(page).locator('p')).toHaveText(['Theirs. Shared.', 'End.']);
});

test('an essay that another tab moved to the trash says so', async ({ page, context }) => {
  await newEssay(page, 'Text.');
  await saved(page);
  const other = await context.newPage();
  await other.goto('/#/');
  await other.getByRole('button', { name: 'Essay actions: Untitled essay' }).click();
  await other.getByRole('menuitem', { name: 'Move to trash' }).click();
  const notice = page.getByRole('alert').filter({ hasText: 'moved to the trash' });
  await expect(notice).toBeVisible();
  await notice.getByRole('button', { name: 'Restore it' }).click();
  await expect(notice).toHaveCount(0);
  await expect(other.getByRole('link', { name: 'Untitled essay' })).toBeVisible();
});

test('a half-written comment waits while another panel is open', async ({ page }) => {
  await newEssay(page, 'One bright day.');
  await page.keyboard.press('ControlOrMeta+a');
  await essayTool(page, 'Comments');
  const comment = panel(page, 'Comments').getByRole('textbox', { name: 'Comment' });
  await comment.fill('Half a thought');
  await essayTool(page, 'References');
  await essayTool(page, 'Comments');
  await expect(comment).toHaveValue('Half a thought');
});

test('the keyboard is never left without a place', async ({ page }) => {
  await newEssay(page);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type('One here. Two here.');
  await saved(page);
  await page.reload();
  await expect(editor(page)).toBeFocused();

  await page.keyboard.press('Control+Alt+w');
  const rewriting = panel(page, 'Rewrite');
  await rewriting.getByRole('button', { name: 'Two here.' }).click();
  await rewriting.getByRole('button', { name: 'View in Reorder' }).press('Enter');
  await expect(panel(page, 'Reorder').getByRole('button', { name: /^Drag .*Two here/ })).toBeFocused();
  await page.keyboard.press('Control+Alt+e');
  await expect(editor(page)).toBeFocused();
  await panel(page, 'Reorder').getByRole('button', { name: 'Two here.', exact: true }).click();
  await page.keyboard.press('Control+Alt+p');
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press('Control+Alt+l');
  await page.getByRole('button', { name: 'Skip to the text' }).press('Enter');
  await expect(editor(page)).toBeFocused();

  // A right panel takes the focus when it opens and gives it back to its button.
  const rail = page.getByRole('navigation', { name: 'Essay tools' });
  await rail.getByRole('button', { name: 'Notes' }).press('Enter');
  await page.keyboard.press('Tab');
  const notes = panel(page, 'Notes');
  await expect(notes.getByRole('button', { name: 'New note' })).toBeFocused();
  for (const title of ['First', 'Second']) {
    await notes.getByRole('button', { name: 'New note' }).click();
    // Only once the new note is open. Until then, this could still be the one before.
    await expect(notes.getByRole('textbox', { name: 'Note text' })).toBeFocused();
    await notes.getByRole('textbox', { name: 'Note title' }).fill(title);
  }
  await notes.getByRole('button', { name: 'Close note' }).press('Enter');
  await expect(notes.getByRole('button', { name: /Second/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await notes.getByRole('button', { name: 'Note actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete note' }).click();
  await dialog(page).getByRole('button', { name: 'Delete' }).click();
  await expect(notes.getByRole('button', { name: /First/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(notes).toHaveCount(0);
  await expect(rail.getByRole('button', { name: 'Notes' })).toBeFocused();

  // The last item gives it to the panel.
  await editor(page).press('ControlOrMeta+a');
  await rail.getByRole('button', { name: 'Comments' }).click();
  await panel(page, 'Comments').getByRole('button', { name: 'Good work' }).click();
  await panel(page, 'Comments').getByRole('button', { name: 'Delete comment' }).click();
  await dialog(page).getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('complementary', { name: 'Comments' })).toBeFocused();
});

test('saving a version twice in a row keeps one', async ({ page }) => {
  await newEssay(page, 'Text.');
  await essayTool(page, 'Versions');
  const versions = panel(page, 'Versions');
  await versions.getByRole('textbox', { name: 'Name (optional)' }).fill('Draft');
  await versions.getByRole('button', { name: 'Save version' }).dblclick();
  await expect(versions.getByRole('listitem')).toHaveCount(1);
  await versions.getByRole('button', { name: 'Save version' }).click();
  await expect(page.getByText('This text is saved as a version already.')).toBeVisible();
  await expect(versions.getByRole('listitem')).toHaveCount(1);
  await typeText(page, ' More.');
  await versions.getByRole('button', { name: 'Save version' }).click();
  await expect(versions.getByRole('listitem')).toHaveCount(2);
});

test('the find bar stands above the text it searches', async ({ page }) => {
  await openWith(page, block('paragraph', 'a', text('Trees in the first line. '.repeat(12))));
  await page.keyboard.press('ControlOrMeta+f');
  await page.keyboard.type('trees');
  const match = editor(page).locator('.find-current');
  for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    for (let i = 0; i < 12; i++) {
      const covered = await match.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return !el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      });
      expect(covered, `match ${i + 1} at ${size.width}px`).toBe(false);
      await page.keyboard.press('Enter');
    }
  }
});

test('the cells of a pasted table stay apart', async ({ page }) => {
  await newEssay(page);
  await editor(page).click();
  await editor(page).evaluate((el) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/html', '<table><tr><th>c1</th><td><p>c2</p></td></tr><tr><td>c3<td><b>c4</b></table>');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  });
  await expect(editor(page).locator('p')).toHaveText(['c1', 'c2', 'c3', 'c4']);
});

test('the keyboard selects several rows in Reorder', async ({ page }) => {
  await openWith(page, block('paragraph', 'a', text('One. Two. Three. Four.')));
  await page.keyboard.press('Control+Alt+r');
  const row = (name: string) => panel(page, 'Reorder').getByRole('button', { name, exact: true });
  await row('One.').press('Enter');
  await row('Three.').press('ControlOrMeta+Enter');
  await expect(panel(page, 'Reorder').locator('[aria-pressed="true"].reorder-pick')).toHaveText(['One.', 'Three.']);
  await row('Three.').press('ControlOrMeta+Enter');
  await expect(panel(page, 'Reorder').locator('[aria-pressed="true"].reorder-pick')).toHaveText(['One.']);
  await row('One.').press('Enter');
  await row('Three.').press('Shift+Enter');
  await expect(panel(page, 'Reorder').locator('[aria-pressed="true"].reorder-pick')).toHaveText(['One.', 'Two.', 'Three.']);
});

test('the theme can be chosen outside an essay', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Theme and shortcuts' }).click();
  await page.getByRole('menuitemradio', { name: 'Theme: dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
