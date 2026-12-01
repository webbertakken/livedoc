import { expect, expectNoPageErrors, openStartBlank, test } from './fixtures';

// docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state": the canvas's keys listen only while a
// canvas tab shows. `R` pressed on a text document tab, with the focus outside its editor, armed a draw that the next
// press on the diagram tab dropped as a rectangle. The document's keys (here Zen) still work there.

type ClaimLog = { __claimed: string[] };

test('a text document tab hears the document’s keys and none of the canvas’s', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await openStartBlank(page);
  await page.locator('[data-document-group]').getByRole('button', { name: 'Add tab' }).click();
  await page.getByRole('menuitem', { name: 'Text document' }).click();
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible({
    timeout: 30_000,
  });
  // A listener added after the editor's sees which keys it claimed.
  await page.evaluate(() => {
    (window as unknown as ClaimLog).__claimed = [];
    window.addEventListener('keydown', (e) => {
      if (e.defaultPrevented) (window as unknown as ClaimLog).__claimed.push(e.key);
    });
    (document.activeElement as HTMLElement | null)?.blur();
  });
  for (const key of ['r', 'n', 'k', 'e', 'z', 'z']) await page.keyboard.press(key);
  expect(await page.evaluate(() => (window as unknown as ClaimLog).__claimed)).toEqual(['z', 'z']);

  // Back on the diagram tab nothing was armed: a press on the canvas drops nothing.
  await page
    .locator('[data-document-group] [data-active-tab-segment]')
    .getByRole('button', { name: /all tabs/ })
    .click();
  await page.getByRole('dialog', { name: 'Tabs' }).getByText('Tab 1', { exact: true }).click();
  const canvas = page.locator('[data-canvas-a11y-root]');
  await canvas.waitFor();
  const box = (await canvas.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('[data-element-id]')).toHaveCount(0);

  // There the canvas's keys work: R arms the rectangle, the press drops it.
  await page.keyboard.press('r');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('[data-element-id]')).toHaveCount(1);
  expectNoPageErrors(pageErrors);
});
