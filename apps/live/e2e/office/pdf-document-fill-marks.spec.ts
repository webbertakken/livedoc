import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { flatFormPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { dropPdf, PAGE_ONE, pageOneDrawn } from './pdf-document-pages';

// Fill marks end to end (docs/specs/035-pdf-documents/fields.md "A PDF with no fields", "Placing a fill mark"): the
// toolbar's Fill mark holds the fill marks; the first taken on a PDF with no fields says so once per document; a press
// places a Tick sized to the page's box it lands in, a Circle around one, a Line on the press; undo takes one back;
// the notice's Text takes the Text tool; the download holds each as its kind, named by its subject.

const PAGE_WIDTH_PT = 612;
const PAGE_HEIGHT_PT = 792;

/** A press on page one at a point in page points, from its bottom left as the file has it. */
async function pressAtPoint(page: Page, first: Locator, [x, y]: [number, number]) {
  const box = (await first.boundingBox())!;
  await page.mouse.click(
    box.x + (box.width * x) / PAGE_WIDTH_PT,
    box.y + box.height * (1 - y / PAGE_HEIGHT_PT),
  );
}

test('fill marks are placed on a flat form, sized to its boxes, and leave as their kinds', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = flatFormPdf();
  await dropPdf(page, 'Flat form.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const tool = page.locator('[data-pdf-tool]');
  const notice = page.getByRole('status').filter({ hasText: 'This PDF has no fields.' });
  await expect(notice).toHaveCount(0);

  // The toolbar's Fill mark takes the Tick, and the notice says once that the PDF has no fields; no Colour is offered.
  const control = page.getByRole('button', { name: 'Fill mark: Tick', exact: true });
  await control.click();
  await expect(tool).toHaveAttribute('data-pdf-tool', 'fill-tick');
  await expect(control).toHaveAttribute('aria-pressed', 'true');
  await expect(notice).toHaveText(/This PDF has no fields\. Use Text and Tick to fill it in\./);
  await expect(page.getByRole('button', { name: 'Colour', exact: true })).toHaveCount(0);

  // A press in the 14-point tick box places a Tick inside it, the tool still in hand.
  await pressAtPoint(page, first, [307, 607]);
  const ticks = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="drawing"]`);
  await expect(ticks).toHaveCount(1);
  const tickBox = (await ticks.first().boundingBox())!;
  const pageBox = (await first.boundingBox())!;
  const perPoint = pageBox.width / PAGE_WIDTH_PT;
  expect(tickBox.width / perPoint).toBeLessThan(14);
  await expect(tool).toHaveAttribute('data-pdf-tool', 'fill-tick');

  // The chevron's Circle rings the 20-point box; Insert > Fill marks > Line is placed on a press in no box.
  await page.getByRole('button', { name: 'Fill mark: Tick styles' }).click();
  await page.getByRole('menuitemradio', { name: 'Circle' }).click();
  await expect(tool).toHaveAttribute('data-pdf-tool', 'fill-circle');
  await pressAtPoint(page, first, [310, 460]);
  const circles = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="ellipse"]`);
  await expect(circles).toHaveCount(1);
  await (await officeMenuItem(page, ['Insert', 'Fill marks', 'Line'])).click();
  await expect(tool).toHaveAttribute('data-pdf-tool', 'fill-line');
  await pressAtPoint(page, first, [420, 650]);
  const lines = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="line"]`);
  await expect(lines).toHaveCount(1);
  await page.waitForTimeout(1_500);
  await page.screenshot({ path: test.info().outputPath('pdf-fill-marks.png') });

  // Undo takes the Line back; redo places it again.
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(lines).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(lines).toHaveCount(1);

  // The notice's Text takes the Text tool and goes.
  await notice.getByRole('button', { name: 'Text', exact: true }).click();
  await expect(tool).toHaveAttribute('data-pdf-tool', 'text');
  await expect(notice).toHaveCount(0);

  // Downloaded: a valid PDF holding the Tick as Ink and the Circle as a Circle, each named by its subject.
  const item = await officeMenuItem(page, ['File', 'Download', 'PDF']);
  const [download] = await Promise.all([page.waitForEvent('download'), item.click()]);
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-fill-marks-')), 'Flat form.pdf');
  await download.saveAs(file);
  const added = readFileSync(file).subarray(stored.length).toString('latin1');
  for (const entry of ['/Ink', '/Subj (Tick)', '/Circle', '/Subj (Circle)', '/Line'])
    expect(added).toContain(entry);
  execFileSync('qpdf', ['--check', file], { stdio: 'pipe' });

  // Opened again, the notice is not said a second time for this document.
  await page.reload();
  await pageOneDrawn(page);
  await page.getByRole('button', { name: 'Fill mark: Line', exact: true }).click();
  await expect(tool).toHaveAttribute('data-pdf-tool', 'fill-line');
  await expect(notice).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});
