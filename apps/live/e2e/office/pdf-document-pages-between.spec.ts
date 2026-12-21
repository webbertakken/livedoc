import type { Page } from '@playwright/test';
import { pageTextsOf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, mintSignedGuest, test } from '../fixtures';
import { asGuest } from '../home-seed';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// Pages between two PDF documents (docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating"): ⌘C on
// a thumbnail of one, open in a tab of this browser, and ⌘V on a thumbnail of another puts a copy there; a cut pasted
// so, or a thumbnail dragged onto another's, moves the page, the document it came from deleting it; the downloaded
// file holds the pages so.

const thumbnails = (page: Page) => page.getByRole('complementary', { name: 'Thumbnails' });
const thumbnail = (page: Page, at: number) =>
  thumbnails(page).locator(`[data-pdf-thumbnail="${at}"]`);
const shownCount = (page: Page) => thumbnails(page).locator('[data-pdf-thumbnail-page]').count();

/** Each page's number as its text says it ("Page 3"), in the downloaded file's order. */
async function downloadedPages(page: Page): Promise<string[]> {
  const texts = await pageTextsOf(new Uint8Array(await downloadedPdf(page)));
  return texts.map((text) => /Page (\d)/.exec(text)?.[1] ?? '-');
}

async function organising(page: Page): Promise<void> {
  await pageOneDrawn(page);
  // The Thumbnails panel stays open from one document to the next: it is opened only where it is shut.
  const panel = page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Thumbnails' });
  if ((await panel.getAttribute('aria-pressed')) !== 'true') await panel.click();
  await expect(thumbnails(page)).toBeVisible();
  await chooseEditing(page);
}

test('a page copied in one PDF document is pasted in another; a cut or a drag moves one between them', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const owner = await mintSignedGuest(page.request);
  await asGuest(page, owner);
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Roadmap.pdf', await textPdf(5), { byAddress: true });
  await pageOneDrawn(page);
  const roadmapAddress = page.url();
  await page.goto('/explorer/all');
  await dropPdf(page, 'Contract.pdf', await textPdf(3), { byAddress: true });
  await organising(page);

  const roadmap = await page.context().newPage();
  await roadmap.setViewportSize({ width: 1280, height: 900 });
  await withEditing(roadmap);
  await roadmap.goto(roadmapAddress);
  await organising(roadmap);

  // Contract's page 3 copied, pasted after Roadmap's page 1.
  await thumbnail(page, 3).focus();
  await page.keyboard.press('ControlOrMeta+C');
  await expect(page.getByText(/^Page 3 copied\./)).toBeVisible();
  await thumbnail(roadmap, 1).focus();
  await roadmap.keyboard.press('ControlOrMeta+V');
  await expect.poll(() => shownCount(roadmap), { timeout: 30_000 }).toBe(6);
  await expect(roadmap.locator('[data-pdf-pages-inserted-said]')).toHaveText(
    '1 page inserted after page 1.',
  );
  await expect(thumbnail(roadmap, 2)).toHaveAttribute('data-pdf-thumbnail-drawn', 'true', {
    timeout: 15_000,
  });
  await roadmap.screenshot({ path: test.info().outputPath('pdf-pages-between-copied.png') });
  expect(await downloadedPages(roadmap)).toEqual(['1', '3', '2', '3', '4', '5']);
  await expect.poll(() => shownCount(page)).toBe(3);

  // Contract's page 1 cut, pasted after Roadmap's last page: it leaves Contract.
  await thumbnail(page, 1).focus();
  await page.keyboard.press('ControlOrMeta+X');
  await thumbnail(roadmap, 6).focus();
  await roadmap.keyboard.press('ControlOrMeta+V');
  await expect.poll(() => shownCount(roadmap), { timeout: 30_000 }).toBe(7);
  await expect.poll(() => shownCount(page), { timeout: 15_000 }).toBe(2);
  expect(await downloadedPages(page)).toEqual(['2', '3']);
  expect(await downloadedPages(roadmap)).toEqual(['1', '3', '2', '3', '4', '5', '1']);
  await page.screenshot({ path: test.info().outputPath('pdf-pages-between-cut.png') });

  // Contract's page 1 (Page 2) dragged before Roadmap's page 1, in another window: it moves there. A drag between two
  // windows is played as the browser plays it: what the drag start carries is what the drop is handed.
  const carried = await thumbnail(page, 1).evaluate((thumb) => {
    const data = new DataTransfer();
    thumb.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: data }));
    const pages = data.getData('application/x-livedoc-pdf-pages');
    thumb.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: data }));
    return pages;
  });
  expect(JSON.parse(carried)).toMatchObject({ op: 'cut', from: { name: 'Contract' } });
  const dragOnto = (kind: 'dragover' | 'drop') =>
    thumbnail(roadmap, 1).evaluate(
      (thumb, [type, pages]) => {
        const data = new DataTransfer();
        data.setData('application/x-livedoc-pdf-pages', pages!);
        const box = thumb.getBoundingClientRect();
        const at = { bubbles: true, cancelable: true, dataTransfer: data };
        thumb.dispatchEvent(
          new DragEvent(type!, { ...at, clientX: box.x + 4, clientY: box.y + 4 }),
        );
      },
      [kind, carried],
    );
  await dragOnto('dragover');
  await expect(thumbnails(roadmap).locator('[data-pdf-thumbnail-gap="0"]')).toBeVisible();
  await dragOnto('drop');
  await expect.poll(() => shownCount(roadmap), { timeout: 30_000 }).toBe(8);
  await expect.poll(() => shownCount(page), { timeout: 15_000 }).toBe(1);
  expect(await downloadedPages(roadmap)).toEqual(['2', '1', '3', '2', '3', '4', '5', '1']);
  await roadmap.screenshot({ path: test.info().outputPath('pdf-pages-between-dragged.png') });
  expectNoPageErrors(pageErrors);
});
