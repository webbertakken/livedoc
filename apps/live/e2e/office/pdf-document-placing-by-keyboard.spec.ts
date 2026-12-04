import { formPdf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { dropPdf, PAGE_ONE, pageOneDrawn } from './pdf-document-pages';

// Placing and signing by keyboard end to end (docs/specs/035-pdf-documents/accessibility.md "Keyboard alone": Placing
// by keyboard, Signing by keyboard; signing.md "Drawn signatures": Placing; keyboard-shortcuts.md "Tools": K, G,
// Enter). Enter on the pages places the tool in hand's mark at the centre of the page in view, selected with Select
// in hand and moved by the arrow keys; a Text opens there for typing; with the Sign tool in hand a signature field is
// a control, Enter on it placing the signature into it.

const settled = (page: import('@playwright/test').Page) =>
  page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running'),
  );

test('a stamp and a Text are placed by Enter at the page’s centre, the stamp moved by keys', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 1400 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Notes.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const tool = page.locator('[data-pdf-tool]');

  // K, then Enter on the pages: the stamp at the page's centre, selected, its control holding the keys.
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('k');
  await expect(tool).toHaveAttribute('data-pdf-tool', 'stamp');
  await page.keyboard.press('Enter');
  const stamp = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="stamp"]`);
  await expect(stamp).toHaveCount(1);
  await expect(tool).toHaveAttribute('data-pdf-tool', 'select');
  const control = page.locator(`${PAGE_ONE} [data-pdf-mark-control]`);
  await expect(control).toBeFocused();
  await expect(control).toHaveAttribute('aria-pressed', 'true');
  const pageBox = (await first.boundingBox())!;
  const placed = (await stamp.boundingBox())!;
  expect(placed.x + placed.width / 2).toBeCloseTo(pageBox.x + pageBox.width / 2, -1);
  expect(placed.y + placed.height / 2).toBeCloseTo(pageBox.y + pageBox.height / 2, -1);
  await settled(page);
  await page.screenshot({ path: test.info().outputPath('pdf-placed-by-key.png') });

  // ⇧→ moves it ten points right.
  await page.keyboard.press('Shift+ArrowRight');
  await expect
    .poll(async () => (await stamp.boundingBox())!.x - placed.x)
    .toBeCloseTo((10 * pageBox.width) / 612, 0);

  // Escape gives the pages the keys; X, then Enter: a Text's box opens at the centre for typing.
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-pdf-pages]')).toBeFocused();
  await page.keyboard.press('x');
  await expect(tool).toHaveAttribute('data-pdf-tool', 'text');
  await page.keyboard.press('Enter');
  const box = page.locator(`${PAGE_ONE} [data-pdf-typing="text"]`);
  await expect(box).toBeFocused();
  await page.keyboard.type('Checked');
  await page.keyboard.press('Escape');
  await expect(page.locator(`${PAGE_ONE} [data-pdf-mark-kind="text"]`)).toHaveCount(1);
  expectNoPageErrors(pageErrors);
});

test('a drawn signature is placed by G and Enter, and into a signature field by its control', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 1400 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Form.pdf', formPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  // G with none kept opens Add signature; a typed one, kept, Place takes the Sign tool.
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('g');
  const dialog = page.getByRole('dialog', { name: 'Add signature' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('tab', { name: 'Type' }).click();
  await dialog.getByLabel('Name').fill('Ada Lovelace');
  await dialog.getByRole('button', { name: 'Place', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'sign');

  // The signature field is a control while the Sign tool is in hand; Enter on it places the signature into it.
  const field = page.getByRole('button', { name: 'Sign in signature', exact: true });
  const fieldBox = (await field.boundingBox())!;
  await field.focus();
  await settled(page);
  await page.screenshot({ path: test.info().outputPath('pdf-sign-field-focused.png') });
  await page.keyboard.press('Enter');
  const stamp = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="stamp"]`);
  await expect(stamp).toHaveCount(1);
  const signed = (await stamp.boundingBox())!;
  expect(signed.y + signed.height / 2).toBeCloseTo(fieldBox.y + fieldBox.height / 2, -1);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-mark-control]`)).toBeFocused();

  // Escape, G holds the kept one; Enter places it at the page's centre.
  await page.keyboard.press('Escape');
  await page.keyboard.press('g');
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'sign');
  await page.keyboard.press('Enter');
  await expect(stamp).toHaveCount(2);
  await settled(page);
  await page.screenshot({ path: test.info().outputPath('pdf-signed-by-key.png') });
  expectNoPageErrors(pageErrors);
});
