import { expect, test } from '../fixtures';

// A text document's undo lives as long as the visit to its document (docs/specs/034-text-documents/
// live-editing-and-storage.md "Kept across tab switches"): a canvas tab shown and the writing shown again, Undo takes
// back the last step, puts the caret where it was made, and Redo brings it back.

const SURFACE_READY = '[data-text-document-surface="ready"]';
const BODY = `${SURFACE_READY} [role="textbox"][aria-label="Document body"]`;
const CANVAS = '[data-canvas-root]';

test.use({ viewport: { width: 1280, height: 860 } });

test('undo and redo outlive a switch to another tab and back', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/new?kind=text-document');
  await page.waitForURL(/\/document\//);
  await page.locator(BODY).click();
  await page.keyboard.type('Hello');
  // Past the typing group (TEXT_DOCUMENT_UNDO_GROUP_MS), so the next words are a step of their own.
  await page.waitForTimeout(800);
  await page.keyboard.type(' world');
  await expect(page.locator(BODY)).toHaveText('Hello world');

  await page.locator('[data-document-group]').getByRole('button', { name: 'Add tab' }).click();
  await page.locator('[data-add-tab-row="tab"]').click();
  await expect(page.locator(CANVAS)).toBeVisible();
  await expect(page.locator(SURFACE_READY)).toHaveCount(0);

  await page.locator('[data-document-group] [data-tab-stack]').click();
  await page.getByRole('dialog', { name: 'Tabs' }).getByText('Untitled document').click();
  await expect(page.locator(SURFACE_READY)).toBeVisible();
  await page.locator(BODY).focus();

  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator(BODY)).toHaveText('Hello');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.locator(BODY)).toHaveText('Hello world');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator(BODY)).toHaveText('Hello');
  // The caret is back where the step was made.
  await page.keyboard.type('!');
  await expect(page.locator(BODY)).toHaveText('Hello!');
  await page.screenshot({ path: test.info().outputPath('undo-after-coming-back.png') });
});
