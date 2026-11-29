import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// Format > Borders & lines opens the paragraph's Borders and shading (text-and-paragraphs.md "Borders and shading"); the
// text's context menu's Format options opens Indentation options (editing-surface.md "Context menus"). Both defaults.

test.use({ colorScheme: 'dark' });

const BODY = '[role="textbox"][aria-label="Document body"]';

test('Borders & lines and Format options open what they name', async ({ page, pageErrors }) => {
  test.setTimeout(90_000);
  await page.goto('/new?kind=text-document');
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  const body = page.locator(BODY);
  await body.click();
  await page.keyboard.type('A boxed paragraph');

  await (await officeMenuItem(page, ['Format', 'Borders & lines'])).click();
  const borders = page.getByRole('dialog', { name: 'Borders and shading' });
  await expect(borders).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(borders).toHaveCount(0);

  await body.getByText('boxed').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Format options' }).click();
  const indentation = page.getByRole('dialog', { name: 'Indentation options' });
  await expect(indentation).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(indentation).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});
