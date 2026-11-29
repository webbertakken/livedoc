import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// Compact mode and full screen (docs/specs/034-text-documents/editing-surface.md "Compact and full screen"): Ctrl+Shift+F
// or the toolbar's chevron folds the title row and the menu bar away, the toolbar staying, kept in this browser; View >
// Full screen folds away the toolbar and the ruler too, for the page, until Escape or Exit full screen.

const BODY = '[role="textbox"][aria-label="Document body"]';

test.use({ colorScheme: 'dark' });

test('the menus are hidden and shown, and full screen is left by Escape and its button', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.goto('/new?kind=text-document');
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  const body = page.locator(BODY);
  await body.click();
  await page.keyboard.type('Quiet writing');
  const menuBar = page.getByRole('menubar', { name: 'Menu bar' });
  const toolbar = page.getByRole('toolbar', { name: 'Toolbar' });
  const chevron = toolbar.getByRole('button', { name: 'Hide the menus' });
  const ruler = page.locator('[data-text-document-ruler]');
  await expect(ruler).toBeVisible();

  // Ctrl+Shift+F: the name and the menu bar fold away; the toolbar stays, its chevron pressed.
  await page.keyboard.press('Control+Shift+F');
  await expect(menuBar).toBeHidden();
  await expect(page.getByRole('textbox', { name: 'Rename' })).toBeHidden();
  await expect(toolbar).toBeVisible();
  await expect(chevron).toHaveAttribute('aria-pressed', 'true');
  await expect(body).toHaveText('Quiet writing');
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('compact.png') });

  // Kept in this browser.
  await page.reload();
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  await expect(menuBar).toBeHidden();
  await chevron.click();
  await expect(menuBar).toBeVisible();
  await expect(chevron).toHaveAttribute('aria-pressed', 'false');

  // View > Full screen: the toolbar and the ruler go too; Escape brings everything back to the writing.
  await (await officeMenuItem(page, ['View', 'Full screen'])).click();
  await expect(toolbar).toBeHidden();
  await expect(menuBar).toBeHidden();
  await expect(ruler).toHaveCount(0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('full-screen.png') });
  await body.click();
  await page.keyboard.press('Escape');
  await expect(toolbar).toBeVisible();
  await expect(menuBar).toBeVisible();
  await expect(ruler).toBeVisible();
  await expect(body).toBeFocused();

  // Its button leaves it too; a reload opens the document with its chrome.
  await (await officeMenuItem(page, ['View', 'Full screen'])).click();
  await page.getByRole('button', { name: 'Exit full screen' }).click();
  await expect(toolbar).toBeVisible();
  await (await officeMenuItem(page, ['View', 'Full screen'])).click();
  await expect(toolbar).toBeHidden();
  await page.reload();
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  await expect(page.getByRole('toolbar', { name: 'Toolbar' })).toBeVisible();
  expectNoPageErrors(pageErrors);
});
