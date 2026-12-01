import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, openStartBlank, test } from './fixtures';

// docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state": search and the command palette reach the
// canvas's acts only through what the canvas state registers, and only while a canvas tab shows. On a text document
// tab search offered "Add to canvas" and the tool commands: Square armed a draw that the next press on the diagram
// tab dropped, and Hand Tool changed the tool the diagram tab came back with.

async function addTextDocumentTab(page: Page) {
  await page.locator('[data-document-group]').getByRole('button', { name: 'Add tab' }).click();
  await page.getByRole('menuitem', { name: 'Text document' }).click();
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible({
    timeout: 30_000,
  });
}

async function search(page: Page, words: string) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('ControlOrMeta+k');
  const box = page.getByRole('combobox', { name: 'Search' });
  await expect(box).toBeVisible();
  await box.fill(words);
  return page.getByRole('listbox', { name: 'Results' });
}

async function backToTheDiagramTab(page: Page) {
  await page
    .locator('[data-document-group] [data-active-tab-segment]')
    .getByRole('button', { name: /all tabs/ })
    .click();
  await page.getByRole('dialog', { name: 'Tabs' }).getByText('Tab 1', { exact: true }).click();
  await page.locator('[data-canvas-a11y-root]').waitFor();
}

test('a text document tab’s search offers nothing of the canvas’s', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await openStartBlank(page);
  await addTextDocumentTab(page);

  const shapes = await search(page, 'square');
  await expect(shapes.getByRole('group', { name: 'Add to canvas' })).toHaveCount(0);
  const tools = await search(page, 'hand tool');
  await expect(tools.getByRole('option', { name: 'Hand Tool' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // On the diagram tab both are offered, and the canvas is as it was left: nothing armed, Select in hand.
  await backToTheDiagramTab(page);
  const canvas = (await page.locator('[data-canvas-a11y-root]').boundingBox())!;
  await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  await expect(page.locator('[data-element-id]')).toHaveCount(0);
  const there = await search(page, 'hand tool');
  await expect(there.getByRole('option', { name: 'Hand Tool' })).toBeVisible();
  const add = await search(page, 'square');
  await add.getByRole('group', { name: 'Add to canvas' }).getByRole('option').first().click();
  await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  await expect(page.locator('[data-element-id]')).toHaveCount(1);
  expectNoPageErrors(pageErrors);
});
