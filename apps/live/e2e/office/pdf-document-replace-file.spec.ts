import { fillablePdf, labelledPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  PAGE_ONE,
  pageOneDrawn,
  sha256,
} from './pdf-document-pages';

// File > Replace file (docs/specs/035-pdf-documents/files-print-and-sync.md "Replacing"): a file that is not a PDF is
// refused, replacing nothing; a PDF chosen becomes the stored file, LiveDoc's side kept first as a previous version
// where it held changes; the notice says it is done, and Previous versions lists both.

const RECTANGLES = '[data-pdf-mark-kind="rectangle"]';

test('File > Replace file takes another PDF, keeping what LiveDoc held as a version', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Contract.pdf', fillablePdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);

  // A change made here, saved: LiveDoc's side holds something to keep.
  await (await officeMenuItem(page, ['Insert', 'Shape', 'Rectangle'])).click();
  const box = (await first.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.1);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.2, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator(`${PAGE_ONE} ${RECTANGLES}`)).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'All changes saved' })).toBeVisible({
    timeout: 15_000,
  });

  await chooseEditing(page);

  const replaceWith = async (file: { name: string; mimeType: string; buffer: Buffer }) => {
    const chooser = page.waitForEvent('filechooser');
    await (await officeMenuItem(page, ['File', 'Replace file'])).click();
    await (await chooser).setFiles(file);
  };

  // Not a PDF: said, and nothing replaced.
  await replaceWith({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('notes') });
  await expect(page.getByText('Choose a PDF file.')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(`${PAGE_ONE} ${RECTANGLES}`)).toHaveCount(1);

  // A PDF: it becomes the stored file, the rectangle kept in the version before it.
  const chosen = labelledPdf();
  await replaceWith({
    name: 'Contract v2.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(chosen),
  });
  const notice = page.getByRole('status').filter({ hasText: 'Replaced with Contract v2.pdf.' });
  await expect(notice).toHaveText(
    /Replaced with Contract v2\.pdf\. The earlier file is in version history\./,
    { timeout: 60_000 },
  );
  await expect(page.locator(`${PAGE_ONE} ${RECTANGLES}`)).toHaveCount(0, { timeout: 30_000 });
  await expect
    .poll(async () => sha256(Uint8Array.from(await downloadedPdf(page))), { timeout: 30_000 })
    .toBe(sha256(chosen));
  await page.screenshot({ path: test.info().outputPath('pdf-replace-file-done.png') });

  // live-editing-and-storage.md "Undo": the replacement ended the steps before it; a dimmed Undo says where they are.
  const undo = page.getByRole('toolbar', { name: 'Toolbar' }).getByRole('button', { name: 'Undo' });
  await expect(undo).toHaveAttribute('aria-disabled', 'true');
  await expect(undo).toHaveAccessibleDescription(
    'Changes before this point are in version history.',
  );
  await undo.hover();
  await expect(page.getByRole('tooltip')).toContainText(
    'Changes before this point are in version history.',
  );
  await page.screenshot({
    path: test.info().outputPath('pdf-undo-replaced.png'),
    animations: 'disabled',
  });

  // Previous versions: the file replaced, and LiveDoc's side kept before it.
  await notice.getByRole('button', { name: 'Previous versions' }).click();
  const history = page.getByRole('dialog', { name: 'Version history' });
  await expect(history).toBeVisible();
  const versions = history.getByRole('listbox', { name: 'Versions' });
  await expect(versions).toContainText('Replaced with another file', { timeout: 30_000 });
  await expect(versions).toContainText('Changes written into the file');
  // The version kept is LiveDoc's side: the rectangle baked into its page one, a mark of the file's own.
  await versions.getByRole('option', { name: /Changes written into the file/ }).click();
  const kept = history.locator(PAGE_ONE);
  await expect(kept).toHaveAttribute('data-pdf-page-drawn', 'true', { timeout: 30_000 });
  await expect(kept).not.toHaveAttribute('data-pdf-file-marks', '');
  await page.screenshot({ path: test.info().outputPath('pdf-replace-file-versions.png') });
  expectNoPageErrors(pageErrors);
});
