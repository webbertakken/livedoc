import type { Locator, Page } from '@playwright/test';
import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from '../office/office-menus';
import { dropPdf, pageOneDrawn } from '../office/pdf-document-pages';

// What a guest opens or keeps in This Browser stays there (docs/specs/006-document/offline-mode.md "What is made from
// a document"; docs/specs/035-pdf-documents/custom-stamps.md "Where they are kept"): no request carries a file's
// words, its name or a signature's picture, and each is still there after a reload.

test.use({ colorScheme: 'dark' });

const WORDS = 'Salary of Johanna Voorbeeld';
const NAME = 'Employment contract';

/** Every request that could carry what was opened: its words, its name, or anything made or stored by it. */
function carrying(page: Page): string[] {
  const sent: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    const body = request.postDataBuffer()?.toString('utf8') ?? '';
    const makes =
      request.method() !== 'GET' && /\/api\/(documents|files|custom-stamps)\b/.test(pathname);
    if (makes || body.includes(WORDS) || body.includes(NAME))
      sent.push(`${request.method()} ${pathname}`);
  });
  return sent;
}

const inThisBrowser = (page: Page) =>
  expect(page.locator('[data-save-status]').first()).toHaveAttribute(
    'data-save-status',
    'this-browser',
  );

async function choose(page: Page, press: Locator, name: string, body: string): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), press.click()]);
  await chooser.setFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(body) });
}

test('a text document a guest opens from a document of theirs is sent nowhere', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  const sent = carrying(page);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?kind=text-document');
  await page.waitForURL(/\/document\//);
  await inThisBrowser(page);
  const from = page.url();
  await (await officeMenuItem(page, ['File', 'Open'])).click();
  const dialog = page.getByRole('dialog', { name: 'Open a file' });
  await dialog.getByRole('tab', { name: 'Upload' }).click();
  await choose(
    page,
    dialog.getByRole('button', { name: 'Browse' }),
    `${NAME}.md`,
    `# Offer\n\n${WORDS}`,
  );
  await page.waitForURL((url) => url.href !== from && url.pathname.startsWith('/document/'));
  await expect(page.getByText(WORDS).first()).toBeVisible();
  await inThisBrowser(page);
  await page.reload();
  await expect(page.getByText(WORDS).first()).toBeVisible();
  expect(sent).toEqual([]);
  expectNoPageErrors(pageErrors);
});

test('a spreadsheet a guest opens from a spreadsheet of theirs is sent nowhere', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  const sent = carrying(page);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await inThisBrowser(page);
  const from = page.url();
  const open = await officeMenuItem(page, ['File', 'Open']);
  await choose(page, open, `${NAME}.csv`, `name,amount\n${WORDS},5000\n`);
  await page.waitForURL((url) => url.href !== from && url.pathname.startsWith('/document/'));
  const cells = page.locator('[data-sheet-cells]').first();
  await expect(cells).toContainText(WORDS);
  await inThisBrowser(page);
  await page.reload();
  await expect(cells).toContainText(WORDS);
  expect(sent).toEqual([]);
  expectNoPageErrors(pageErrors);
});

test('a signature a guest keeps is kept in their browser alone', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  const sent = carrying(page);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'Documents' }).first()).toBeVisible();
  await dropPdf(page, `${NAME}.pdf`, await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await (await officeMenuItem(page, ['Insert', 'Signature', 'Drawn signature'])).click();
  const dialog = page.getByRole('dialog', { name: 'Add signature' });
  const pad = (await dialog.getByRole('img', { name: 'Draw your signature' }).boundingBox())!;
  await page.mouse.move(pad.x + 30, pad.y + 40);
  await page.mouse.down();
  await page.mouse.move(pad.x + 140, pad.y + 70, { steps: 8 });
  await page.mouse.up();
  await expect(dialog.getByRole('checkbox', { name: 'Keep this signature' })).toBeChecked();
  await expect(
    dialog.getByText('Kept in this browser only. It is not sent to LiveDoc.'),
  ).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('signature-kept-here.png') });
  await dialog.getByRole('button', { name: 'Place', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign: Signature', exact: true })).toBeVisible();
  await page.reload();
  await pageOneDrawn(page);
  await expect(page.getByRole('button', { name: 'Sign: Signature', exact: true })).toBeVisible();
  expect(sent).toEqual([]);
  expectNoPageErrors(pageErrors);
});
