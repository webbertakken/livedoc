import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, openStartBlank, test } from './fixtures';

// docs/specs/009-elements/rich-text-notes.md and kinds-outside-the-canvas.md "The editor's state": an element's note
// is written in a popover the canvas draws, kept as one history step, and the popover closes once its element is no
// longer on the tab shown: it does not come back by itself on returning to the tab.

// The element's menu (right-click) leads with Add Note, Edit Note once it has one.
async function openNoteFromMenu(page: Page, label: string) {
  await page.locator('[data-element-id]').first().click({ button: 'right' });
  await page.getByRole('button', { name: label }).click();
  const note = page.locator('[data-note-surface]');
  await expect(note).toBeVisible();
  return note;
}

test('an element’s note is written, kept, and closed by leaving its tab', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await openStartBlank(page);
  const canvas = page.locator('[data-canvas-a11y-root]');
  await canvas.waitFor();
  const box = (await canvas.boundingBox())!;
  await page.keyboard.press('r');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.press('Escape');

  const note = await openNoteFromMenu(page, 'Add Note');
  await note.click();
  await page.keyboard.type('Ask the warehouse first.');
  // A press outside keeps it (Escape would put it down unkept).
  await page.mouse.click(box.x + box.width / 2 + 250, box.y + box.height / 2 + 150);
  await expect(note).toHaveCount(0);

  // Opened again, it holds what was written.
  const again = await openNoteFromMenu(page, 'Edit Note');
  await expect(again).toHaveText('Ask the warehouse first.');

  // Leaving for a text document tab closes it; it does not reopen on coming back.
  await page.locator('[data-document-group]').getByRole('button', { name: 'Add tab' }).click();
  await page.getByRole('menuitem', { name: 'Text document' }).click();
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('[data-note-surface]')).toHaveCount(0);
  await page
    .locator('[data-document-group] [data-active-tab-segment]')
    .getByRole('button', { name: /all tabs/ })
    .click();
  await page.getByRole('dialog', { name: 'Tabs' }).getByText('Tab 1', { exact: true }).click();
  await canvas.waitFor();
  await expect(page.locator('[data-element-id]')).toHaveCount(1);
  await expect(page.locator('[data-note-surface]')).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});
