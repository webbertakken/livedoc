import { fillablePdf } from '@livedoc/pdf-documents/testing';
import type { Locator, Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { dropPdf, PAGE_ONE, pageOneDrawn } from './pdf-document-pages';

// File > Version history (docs/specs/035-pdf-documents/version-history.md "The mode", "Restoring a version"): the
// current version named, then changed; the mode lists the named one and draws it read-only as it stood; restoring it
// brings the PDF back to it on everyone's pages. The save status's last edit opens the mode; Show changes tints what
// the chosen version changed, and the keys go to it ("Show changes").

const RECTANGLES = '[data-pdf-mark-kind="rectangle"]';

/** A rectangle drawn on page one between points given as fractions of its box. */
async function rectangle(page: Page, first: Locator, from: [number, number], to: [number, number]) {
  await (await officeMenuItem(page, ['Insert', 'Shape', 'Rectangle'])).click();
  const box = (await first.boundingBox())!;
  const point = ([x, y]: [number, number]) =>
    [box.x + box.width * x, box.y + box.height * y] as const;
  await page.mouse.move(...point(from));
  await page.mouse.down();
  await page.mouse.move(...point(to), { steps: 6 });
  await page.mouse.up();
}

test('names a PDF’s version, shows it as it stood, and restores it', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Application form.pdf', fillablePdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const saved = page.getByRole('button', { name: 'All changes saved' });
  const drawnHere = page.locator(`${PAGE_ONE} ${RECTANGLES}`);

  await rectangle(page, first, [0.75, 0.1], [0.92, 0.18]);
  await expect(drawnHere).toHaveCount(1);
  await expect(saved).toBeVisible({ timeout: 15_000 });
  await (await officeMenuItem(page, ['File', 'Version history', 'Name current version'])).click();
  await page.getByRole('textbox', { name: 'Version name' }).fill('One shape');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Name current version' })).toBeHidden();

  await rectangle(page, first, [0.75, 0.25], [0.92, 0.33]);
  await expect(drawnHere).toHaveCount(2);
  await expect(saved).toBeVisible({ timeout: 15_000 });

  await saved.click();
  await page.getByRole('button', { name: /^Last edit was .* by / }).click();
  const history = page.getByRole('dialog', { name: 'Version history' });
  await expect(history).toBeVisible();
  const shown = history.locator(RECTANGLES);
  await expect(shown).toHaveCount(2, { timeout: 30_000 });
  await history.getByRole('option', { name: /One shape/ }).click();
  await expect(shown).toHaveCount(1, { timeout: 30_000 });
  const changed = history.locator('[data-pdf-version-change^="mark:"]');
  await expect(changed).toHaveCount(1);
  await history.getByRole('listbox', { name: 'Versions' }).press('Control+Alt+K');
  // The panel says where the keys went; the version's pages have a status of their own.
  await expect(history.getByRole('status').filter({ hasText: /^Change / })).toHaveText(
    'Change 1 of 1, page 1',
  );
  await expect(changed).toHaveAttribute('data-pdf-version-change-current', '');
  await page.screenshot({
    path: test.info().outputPath('pdf-version-history.png'),
    animations: 'disabled',
  });

  // "Comparing with now": the version beside this PDF now, over the mode, which its × returns to.
  await history.getByRole('listbox', { name: 'Versions' }).press('ContextMenu');
  await page.getByRole('menuitem', { name: 'Compare with now' }).click();
  const compared = page.getByRole('dialog', { name: 'Compare' }).filter({ hasText: 'One shape' });
  await expect(compared.getByText('One shape with this PDF now')).toBeVisible({ timeout: 30_000 });
  await expect(compared.getByText(/1 mark added/)).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('pdf-version-compared.png'),
    animations: 'disabled',
  });
  await compared.getByRole('button', { name: 'Close' }).click();
  await expect(compared).toBeHidden();
  await expect(history.getByRole('option', { name: /One shape/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  await history.getByRole('checkbox', { name: 'Show changes' }).uncheck();
  await expect(changed).toHaveCount(0);
  await history.getByRole('listbox', { name: 'Versions' }).press('ContextMenu');
  await page.getByRole('menuitem', { name: 'Restore this version' }).click();
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(history).toBeHidden();
  await expect(drawnHere).toHaveCount(1, { timeout: 30_000 });
  expectNoPageErrors(pageErrors);
});
