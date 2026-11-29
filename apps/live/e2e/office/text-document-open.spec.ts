import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// File > Open's LiveDoc tab (docs/specs/034-text-documents/files-and-print.md "Opening"): the person's other documents,
// searched by name, this one left out; one pressed opens in this browser tab. The dialog meets WCAG 2.2 AA.

test.use({ colorScheme: 'dark' });

async function newTextDocument(page: Page, name: string): Promise<string> {
  await page.goto('/new?kind=text-document');
  await page.waitForURL(/\/document\//);
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  const rename = page.getByRole('textbox', { name: 'Rename' });
  await rename.fill(name);
  await rename.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  return new URL(page.url()).pathname;
}

test('a document of the person’s is found and opened from File > Open', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  const budget = await newTextDocument(page, 'Budget for spring');
  await newTextDocument(page, 'Minutes');

  await (await officeMenuItem(page, ['File', 'Open'])).click();
  const dialog = page.getByRole('dialog', { name: 'Open a file' });
  await expect(dialog.getByRole('tab', { name: 'LiveDoc' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  const list = dialog.getByRole('list', { name: 'Your documents' });
  await expect(list.getByRole('link', { name: /Budget for spring/ })).toBeVisible();
  await expect(list.getByRole('link', { name: /^Minutes/ })).toHaveCount(0);

  await dialog.getByRole('searchbox', { name: 'Search your documents' }).fill('spring');
  await expect(list.getByRole('link')).toHaveCount(1);
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running'),
  );
  await page.screenshot({ path: test.info().outputPath('open-dialog.png') });
  const axe = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);

  await page.keyboard.press('ArrowDown');
  await expect(list.getByRole('link', { name: /Budget for spring/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.waitForURL((url) => url.pathname === budget);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Budget for spring');
  expectNoPageErrors(pageErrors);
});
