import type { Locator, Page } from '@playwright/test';
import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { dropPdf, PAGE_ONE, pageOneDrawn } from './pdf-document-pages';

// A PDF document's journey in every engine and on every device it works on (docs/specs/035-pdf-documents/
// pdf-document.md "Browsers and devices"): opened, its text found, highlighted, undone and redone, downloaded and
// opened again from the file, the highlight with it. Chromium runs it in `office` on every push; Firefox, Safari, a
// phone and a tablet in their own projects (E2E_ENGINES=1) before each quality gate.

const highlights = (page: Page) => page.locator(`${PAGE_ONE} [data-pdf-mark-kind="highlight"]`);

/** A menu's item as the device shows it: on the menu bar, or under More on a phone. */
async function menuItem(page: Page, path: readonly string[]): Promise<Locator> {
  const bar = page.getByRole('menubar', { name: 'Menu bar' });
  if (await bar.isVisible())
    await bar.getByRole('menuitem', { name: path[0], exact: true }).click();
  else {
    await page.locator('[data-region="header"]').getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: path[0], exact: true }).click();
  }
  for (const submenu of path.slice(1, -1))
    await page.getByRole('menuitem', { name: submenu, exact: true }).click();
  return page.getByRole('menuitem', { name: path[path.length - 1], exact: true });
}

test('is opened, found in, highlighted, undone, downloaded and opened again', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Journey.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  // Its text found.
  await (await menuItem(page, ['Edit', 'Find'])).click();
  const find = page.getByRole('search', { name: 'Find in this PDF' });
  await find.getByRole('searchbox').fill('the');
  await expect(find.getByRole('status')).toHaveText(/[1-9]/);
  await page.keyboard.press('Escape');

  // Page one's text selected and highlighted with the keyboard, undone and redone.
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await expect(page.locator(`${PAGE_ONE} [data-pdf-text-selection]`)).toHaveCount(1);
  await page.keyboard.press('u');
  await expect(highlights(page)).toHaveCount(1);
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(highlights(page)).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(highlights(page)).toHaveCount(1);

  // Downloaded, and that file opened again: the highlight is the file's own now.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    (await menuItem(page, ['File', 'Download', 'PDF'])).click(),
  ]);
  const file = test.info().outputPath('Journey.pdf');
  await download.saveAs(file);
  const before = page.url();
  const open = await menuItem(page, ['File', 'Open']);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), open.click()]);
  await chooser.setFiles(file);
  await page.waitForURL((url) => url.href !== before, { timeout: 60_000 });
  await pageOneDrawn(page);
  await expect(highlights(page)).toHaveCount(1);
  expectNoPageErrors(pageErrors);
});
