import AxeBuilder from '@axe-core/playwright';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// Extensions > Agents (editing-surface.md "Extensions holds Agents"): the document's id and the command that reads it,
// to copy, and the guides to the MCP server and the command line. WCAG 2.2 AA in the dialog.

test.use({ colorScheme: 'dark' });

test('Extensions > Agents names how agents reach the document', async ({ page, pageErrors }) => {
  test.setTimeout(90_000);
  await page.goto('/new?kind=text-document');
  await page.waitForURL(/\/document\//);
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  const id = new URL(page.url()).pathname.split('/').filter(Boolean).pop()!;

  await (await officeMenuItem(page, ['Extensions', 'Agents'])).click();
  const dialog = page.getByRole('dialog', { name: 'Agents' });
  await expect(dialog.getByLabel('Document id')).toHaveValue(id);
  await expect(dialog.getByLabel('Read it from the command line')).toHaveValue(
    `livedoc text view ${id}`,
  );
  await expect(dialog.getByRole('link', { name: /Connect an AI tool/ })).toHaveAttribute(
    'target',
    '_blank',
  );
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running'),
  );
  await page.screenshot({ path: test.info().outputPath('agents-dialog.png') });
  const axe = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});
