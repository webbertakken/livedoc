import type { Locator, Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';

// A text document's journey in every engine and on every device it works on (docs/specs/034-text-documents/
// text-document.md "Browsers and devices"): opened, written in, formatted, made into a list and a table, undone and
// redone, downloaded and opened again from the file. Chromium runs it in `office` on every push; Firefox, Safari, a
// phone and a tablet in their own projects (E2E_ENGINES=1) before each quality gate.

const BODY = '[role="textbox"][aria-label="Document body"]';
// A list item: a paragraph drawn with its list marker.
const LIST_ITEM = 'p:has(.text-document-list-marker)';

/** A menu's item as the device shows it: on the menu bar, or under More on a phone. */
async function menuItem(page: Page, path: readonly string[]): Promise<Locator> {
  const bar = page.getByRole('menubar', { name: 'Menu bar' });
  if (await bar.isVisible())
    await bar.getByRole('menuitem', { name: path[0], exact: true }).click();
  else {
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('menuitem', { name: path[0], exact: true }).click();
  }
  for (const submenu of path.slice(1, -1))
    await page.getByRole('menuitem', { name: submenu, exact: true }).click();
  return page.getByRole('menuitem', { name: path[path.length - 1], exact: true });
}

/** The text drawn bold (a computed weight of 700 or more), as people see it. */
const boldText = (body: Locator) =>
  body.evaluate((root) =>
    [...root.querySelectorAll('span, strong, b')]
      .filter((el) => el.children.length === 0 && Number(getComputedStyle(el).fontWeight) >= 700)
      .map((el) => el.textContent)
      .join(''),
  );

test('is opened, written in, formatted, listed, tabled, undone, downloaded and opened again', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.goto('/new?kind=text-document');
  await page.waitForURL(/\/document\//);
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  const body = page.locator(BODY);
  await body.click();

  // Written in, and a word made bold with the keyboard.
  await page.keyboard.type('Hello world');
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('ControlOrMeta+b');
  await expect.poll(() => boldText(body)).toBe('world');
  await page.keyboard.press('End');

  // A bulleted list of two items, from the menu.
  await page.keyboard.press('Enter');
  await page.keyboard.type('First');
  await (await menuItem(page, ['Format', 'Bullets & numbering', 'Bulleted list'])).click();
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second');
  await expect(body.locator(LIST_ITEM)).toHaveText([/First$/, /Second$/]);

  // A table of two columns by two rows, from the grid.
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await (await menuItem(page, ['Insert', 'Table'])).click();
  const grid = page.getByRole('menuitem', { name: /^Table, \d+ columns? by \d+ rows?$/ });
  // Pressed at once, as a tap is, with no pointer passing over the cells first.
  await grid.locator('[data-size-cell="2x2"]').click();
  await expect(body.locator('table')).toHaveCount(1);
  await expect(body.locator('table td, table th')).toHaveCount(4);

  // Undone and redone.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(body.locator('table')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(body.locator('table')).toHaveCount(1);

  // Downloaded as .odt, and that file opened again: its words, its bold, its list and its table come back.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    (await menuItem(page, ['File', 'Download', 'OpenDocument format (.odt)'])).click(),
  ]);
  const file = test.info().outputPath('Journey.odt');
  await download.saveAs(file);
  await (await menuItem(page, ['File', 'Open'])).click();
  const opening = page.getByRole('dialog', { name: 'Open a file' });
  await opening.getByRole('tab', { name: 'Upload' }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    opening.getByRole('button', { name: 'Browse' }).click(),
  ]);
  await chooser.setFiles(file);
  // Opened as a document of its own, named after the file.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Journey', { timeout: 60_000 });
  const opened = page.locator(BODY);
  await expect(opened).toContainText('Hello world');
  await expect.poll(() => boldText(opened)).toBe('world');
  await expect(opened.locator(LIST_ITEM)).toHaveText([/First$/, /Second$/]);
  await expect(opened.locator('table')).toHaveCount(1);
  expectNoPageErrors(pageErrors);
});
