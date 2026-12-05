import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { formPdf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { dropPdf, PAGE_ONE, pageOneDrawn } from './pdf-document-pages';

// Drawn signatures end to end (docs/specs/035-pdf-documents/signing.md "Drawn signatures": Insert > Signature > Drawn
// signature opens Add signature, Draw first; a signature drawn with the pointer, kept, Place takes the Sign tool; a
// press places it, the page draws its picture; the Sign control's grid holds it under Signatures, then Add
// signature… and Add initials…; initials typed and not kept are placed once, Select in hand after; "In the file": a
// stamp annotation with its picture).

async function pressAt(page: Page, first: Locator, [x, y]: [number, number]) {
  const box = (await first.boundingBox())!;
  await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
}

/** Draws a looping signature across the pad with the mouse, in two strokes. */
async function drawOn(page: Page, pad: Locator) {
  const box = (await pad.boundingBox())!;
  const at = (x: number, y: number) => [box.x + box.width * x, box.y + box.height * y] as const;
  await page.mouse.move(...at(0.1, 0.6));
  await page.mouse.down();
  for (let step = 1; step <= 24; step += 1) {
    const t = step / 24;
    await page.mouse.move(...at(0.1 + t * 0.6, 0.6 - Math.sin(t * Math.PI * 3) * 0.3));
  }
  await page.mouse.up();
  await page.mouse.move(...at(0.65, 0.75));
  await page.mouse.down();
  await page.mouse.move(...at(0.9, 0.7), { steps: 6 });
  await page.mouse.up();
}

const settled = (page: Page) =>
  page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running'),
  );

test('a signature is drawn, kept, placed, and leaves as a stamp with its picture', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = await textPdf(2);
  await dropPdf(page, 'Contract.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);

  // Insert > Signature > Drawn signature opens Add signature, Draw first; Place waits for ink.
  await (await officeMenuItem(page, ['Insert', 'Signature', 'Drawn signature'])).click();
  const dialog = page.getByRole('dialog', { name: 'Add signature' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('tab', { name: 'Draw' })).toHaveAttribute('aria-selected', 'true');
  const place = dialog.getByRole('button', { name: 'Place', exact: true });
  await expect(place).toBeDisabled();
  await expect(
    dialog.getByText('A drawn signature is a picture. To prove who signed', { exact: false }),
  ).toBeVisible();

  // Drawn with the pointer, kept (ticked by default).
  await drawOn(page, dialog.getByRole('img', { name: 'Draw your signature' }));
  await expect(place).toBeEnabled();
  await expect(dialog.getByRole('checkbox', { name: 'Keep this signature' })).toBeChecked();
  await settled(page);
  await page.screenshot({ path: test.info().outputPath('pdf-drawn-signature-draw.png') });

  // Type shows the four faces.
  await dialog.getByRole('tab', { name: 'Type' }).click();
  await expect(dialog.getByRole('radio', { name: 'Pacifico' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-drawn-signature-type.png') });
  await dialog.getByRole('tab', { name: 'Draw' }).click();
  // Back on Draw the strokes stay.
  await expect(place).toBeEnabled();

  // Place takes the Sign tool holding it; a press places it, the page draws its picture.
  await place.click();
  await expect(dialog).toBeHidden();
  const control = page.getByRole('button', { name: 'Sign: Signature', exact: true });
  await expect(control).toHaveAttribute('aria-pressed', 'true');
  await pressAt(page, first, [0.3, 0.3]);
  const stamp = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="stamp"]`);
  await expect(stamp).toHaveCount(1);
  await expect(stamp.locator('[data-pdf-stamp-picture]')).toHaveCount(1);
  // A kept one stays in hand.
  await expect(control).toHaveAttribute('aria-pressed', 'true');

  // The grid holds it under Signatures, then Add signature… and Add initials….
  await page.getByRole('button', { name: 'Sign: Signature styles' }).click();
  const menu = page.getByRole('menu', { name: 'Sign: Signature styles' });
  await expect(menu.getByRole('group', { name: 'Signatures' })).toBeVisible();
  await expect(menu.getByRole('menuitemradio', { name: 'Signature' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(menu.getByRole('menuitem', { name: 'Add initials…' })).toBeVisible();
  await expect(menu).toHaveCSS('opacity', '1');
  await page.screenshot({ path: test.info().outputPath('pdf-drawn-signature-grid.png') });

  // Add initials…: typed, not kept, placed once, then Select in hand and nothing more kept.
  await menu.getByRole('menuitem', { name: 'Add initials…' }).click();
  const initials = page.getByRole('dialog', { name: 'Add initials' });
  await initials.getByRole('tab', { name: 'Type' }).click();
  await initials.getByLabel('Name').fill('AL');
  await initials.getByRole('radio', { name: 'Blue' }).click();
  await initials.getByRole('checkbox', { name: 'Keep these initials' }).uncheck();
  await initials.getByRole('button', { name: 'Place', exact: true }).click();
  await expect(initials).toBeHidden();
  await pressAt(page, first, [0.7, 0.3]);
  await expect(stamp).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Sign: Signature', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await page.screenshot({ path: test.info().outputPath('pdf-drawn-signature-placed.png') });

  // Downloaded: stamp annotations with image appearances, a valid file.
  const item = await officeMenuItem(page, ['File', 'Download', 'PDF']);
  const [download] = await Promise.all([page.waitForEvent('download'), item.click()]);
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-drawn-signature-')), 'Contract.pdf');
  await download.saveAs(file);
  const added = readFileSync(file).subarray(stored.length).toString('latin1');
  expect(added.match(/\/Subtype \/Stamp/g)).toHaveLength(2);
  expect(added).toContain('/Subtype /Image');
  execFileSync('qpdf', ['--check', file], { stdio: 'pipe' });

  // The Signatures panel lists both under Drawn signatures, each going to its page, the line said once.
  await (await officeMenuItem(page, ['View', 'Signatures'])).click();
  const drawnRows = page.getByRole('region', { name: 'Drawn signatures' });
  await expect(
    drawnRows.getByRole('button', { name: /^A drawn signature by .+, page 1$/ }),
  ).toBeVisible();
  await expect(
    drawnRows.getByRole('button', { name: /^Drawn initials by .+, page 1$/ }),
  ).toBeVisible();
  await settled(page);
  await page.screenshot({ path: test.info().outputPath('pdf-drawn-signature-panel.png') });

  // Manage signatures: the kept one removed after asking, the placed ones staying.
  await page.getByRole('button', { name: 'Sign: Signature styles' }).click();
  await page
    .getByRole('menu', { name: 'Sign: Signature styles' })
    .getByRole('menuitem', { name: 'Manage signatures…' })
    .click();
  const manage = page.getByRole('dialog', { name: 'Manage signatures' });
  await expect(manage.getByRole('region', { name: 'Signatures' })).toBeVisible();
  await settled(page);
  await page.screenshot({ path: test.info().outputPath('pdf-manage-signatures.png') });
  await manage.getByRole('button', { name: 'Remove Signature 1' }).click();
  await manage.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(manage.getByText('You keep no signatures yet.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Sign', exact: true })).toBeVisible();
  await expect(stamp).toHaveCount(2);

  // A placed one is moved, resized and deleted as a mark is ("Placing one"): selected by a press, ⇧→ moves it,
  // ⇧⌥→ widens it, Delete deletes it.
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('v');
  const placed = stamp.first();
  const box = (await placed.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-mark-outline]`)).toHaveCount(1);
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(async () => (await placed.boundingBox())!.x).toBeGreaterThan(box.x + 5);
  await page.keyboard.press('Shift+Alt+ArrowRight');
  await expect.poll(async () => (await placed.boundingBox())!.width).toBeGreaterThan(box.width + 5);
  await page.keyboard.press('Delete');
  await expect(stamp).toHaveCount(1);
  expectNoPageErrors(pageErrors);
});

// signing.md "Drawn signatures": a press inside a signature field fits it to the field's box, its shape kept, centred.
test('a drawn signature pressed into a signature field is fitted to its box', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 1400 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = formPdf();
  await dropPdf(page, 'Form.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);

  await (await officeMenuItem(page, ['Insert', 'Signature', 'Drawn signature'])).click();
  const dialog = page.getByRole('dialog', { name: 'Add signature' });
  await drawOn(page, dialog.getByRole('img', { name: 'Draw your signature' }));
  await dialog.getByRole('button', { name: 'Place', exact: true }).click();
  await expect(dialog).toBeHidden();
  // The field "signature" lies at 72 to 272 across, 340 to 360 up a Letter page.
  await pressAt(page, first, [172 / 612, (792 - 350) / 792]);
  const stamp = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="stamp"]`);
  await expect(stamp).toHaveCount(1);

  const item = await officeMenuItem(page, ['File', 'Download', 'PDF']);
  const [download] = await Promise.all([page.waitForEvent('download'), item.click()]);
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-drawn-signature-field-')), 'Form.pdf');
  await download.saveAs(file);
  const added = readFileSync(file).subarray(stored.length).toString('latin1');
  const annotation = added.split(/\bobj\b/).find((object) => object.includes('/Subtype /Stamp'))!;
  const rect = /\/Rect \[([^\]]+)\]/.exec(annotation);
  const [left, bottom, right, top] = rect![1]!.trim().split(/\s+/).map(Number);
  // Fitted inside the field's box, as tall as it, centred across it.
  expect(bottom).toBeCloseTo(340, 0);
  expect(top).toBeCloseTo(360, 0);
  expect(left! + right!).toBeCloseTo(72 + 272, 0);
  expectNoPageErrors(pageErrors);
});
