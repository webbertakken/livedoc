import { readFileSync } from 'node:fs';
import { listZip } from '@livedoc/office-packages';
import {
  commentedPdf,
  fileAnnotationsOf,
  pageTextsOf,
  textPdf,
} from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { dropPdf, pageOneDrawn } from './pdf-document-pages';
import type { Page } from '@playwright/test';

// files-print-and-sync.md "Downloading": File > Download's PDF without comments, PDF, pages…, Pages as pictures… and
// Text, each made in the browser from the pages as they stand and saved under the document's name.

const PNG = [0x89, 0x50, 0x4e, 0x47];
const JPEG = [0xff, 0xd8, 0xff];

async function downloaded(page: Page, run: () => Promise<unknown>) {
  const [download] = await Promise.all([page.waitForEvent('download'), run()]);
  return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) };
}

const startsWith = (bytes: Uint8Array, magic: readonly number[]) =>
  magic.every((byte, at) => bytes[at] === byte);

async function opened(page: Page, name: string, bytes: Uint8Array) {
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, name, bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
}

test('downloads the text, some pages, and the pages as pictures', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await opened(page, 'Figures.pdf', await textPdf(3));

  // "Text": every page under its number, as Find reads it.
  const text = await downloaded(page, async () =>
    (await officeMenuItem(page, ['File', 'Download', 'Text'])).click(),
  );
  expect(text.name).toBe('Figures.txt');
  const read = text.bytes.toString('utf8');
  for (const n of [1, 2, 3]) expect(read).toContain(`Page ${n}\n`);

  // "PDF, pages": the pages typed, as a new PDF.
  await (await officeMenuItem(page, ['File', 'Download', 'PDF, pages…'])).click();
  const pagesDialog = page.getByRole('dialog', { name: 'Download pages as PDF' });
  await pagesDialog.getByRole('textbox', { name: 'Pages to download' }).fill('2-3');
  const kept = await downloaded(page, () =>
    pagesDialog.getByRole('button', { name: 'Download' }).click(),
  );
  expect(kept.name).toBe('Figures.pdf');
  const keptTexts = await pageTextsOf(kept.bytes);
  expect(keptTexts).toHaveLength(2);
  expect(keptTexts[0]).toContain('Page 2');

  // "Pages as pictures": the current page as one PNG; every page as JPEGs in one zip.
  await (await officeMenuItem(page, ['File', 'Download', 'Pages as pictures…'])).click();
  const pictures = page.getByRole('dialog', { name: 'Download pages as pictures' });
  await pictures.getByRole('radio', { name: 'Current page' }).check();
  const one = await downloaded(page, () =>
    pictures.getByRole('button', { name: 'Download' }).click(),
  );
  expect(one.name).toBe('Figures.png');
  expect(startsWith(one.bytes, PNG)).toBe(true);

  await (await officeMenuItem(page, ['File', 'Download', 'Pages as pictures…'])).click();
  await pictures.getByRole('radio', { name: 'JPEG' }).check();
  await pictures.getByRole('spinbutton', { name: 'Resolution' }).fill('72');
  const all = await downloaded(page, () =>
    pictures.getByRole('button', { name: 'Download' }).click(),
  );
  expect(all.name).toBe('Figures.zip');
  const listed = listZip(all.bytes);
  if (!listed.ok) throw new Error('not a zip');
  expect(listed.entries.map((entry) => entry.name)).toEqual([
    'Figures page 1.jpg',
    'Figures page 2.jpg',
    'Figures page 3.jpg',
  ]);
  // Stored entries: each picture's own bytes, a JPEG's start among them.
  expect(all.bytes.indexOf(Buffer.from(JPEG))).toBeGreaterThan(0);
  expectNoPageErrors(pageErrors);
});

test('downloads a PDF without its comments, its marks kept', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await opened(page, 'Reviewed.pdf', commentedPdf());

  const left = await downloaded(page, async () =>
    (await officeMenuItem(page, ['File', 'Download', 'PDF without comments'])).click(),
  );
  expect(left.name).toBe('Reviewed.pdf');
  expect(await fileAnnotationsOf(left.bytes)).toEqual([
    expect.objectContaining({ name: 'box', kind: 'Square', contents: undefined }),
  ]);
  expectNoPageErrors(pageErrors);
});
