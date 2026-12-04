import type { Page, Request } from '@playwright/test';
import { flatFormPdf } from '@livedoc/pdf-documents/testing';
import { giveOwnClientAddress } from '../account/sign-in';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { dropPdf, pageOneDrawn } from './pdf-document-pages';

// Help > Report abuse in a spreadsheet's and a PDF's Help menu (docs/specs/016-platform/abuse-reports.md "Where"): the
// shell's one form, its place the document and its tab, with no selection; sent and stored on a stack with no board.

test.use({ colorScheme: 'dark' });

const EXPLANATION = 'This document publishes my home address and phone number without my consent.';

type Sent = Record<string, unknown>;

function watchReports(page: Page): Sent[] {
  const sent: Sent[] = [];
  page.on('request', (r: Request) => {
    if (r.method() === 'POST' && r.url().endsWith('/abuse-reports'))
      sent.push(JSON.parse(r.postData() ?? '{}') as Sent);
  });
  return sent;
}

/** Help > Report abuse, sent as a privacy notice; answers what was sent. */
async function reportFromHelp(page: Page, sent: Sent[], shot: string): Promise<Sent> {
  await page
    .getByRole('menubar', { name: 'Menu bar' })
    .getByRole('menuitem', { name: 'Help' })
    .click();
  await page.locator('[data-office-item="report-abuse"]').click();
  const dialog = page.getByRole('dialog', { name: 'Report abuse' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('This document')).toHaveValue(page.url());
  await expect(dialog.getByRole('checkbox', { name: /Only this tab/ })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: 'The selected text' })).toHaveCount(0);
  await dialog.getByLabel('Reason').selectOption({ label: 'Privacy or personal data' });
  await dialog.getByLabel('Why is it illegal?').fill(EXPLANATION);
  await dialog.getByLabel('Your name').fill('Ada Lovelace');
  await dialog.getByLabel('Your email').fill('ada@example.com');
  await dialog.getByRole('checkbox', { name: /good faith/ }).check();
  await page.screenshot({ path: test.info().outputPath(shot) });
  await dialog.getByRole('button', { name: 'Send report' }).click();
  await expect(dialog.getByRole('status')).toContainText('Report received');
  expect(sent).toHaveLength(1);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toHaveCount(0);
  return sent[0]!;
}

test('a spreadsheet’s Help reports abuse of its sheet', async ({
  page,
  context,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await giveOwnClientAddress(context, baseURL!);
  const sent = watchReports(page);
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await expect(page.getByRole('textbox', { name: 'Name box' })).toBeVisible();
  const report = await reportFromHelp(page, sent, 'report-abuse-spreadsheet.png');
  const id = new URL(page.url()).pathname.split('/').filter(Boolean).pop();
  expect(report).toMatchObject({ documentId: id, reason: 'privacy', goodFaith: true });
  expect(report.tabId).toEqual(expect.any(String));
  expect(report.selection ?? null).toBeNull();
  expectNoPageErrors(pageErrors);
});

test('a PDF’s Help reports abuse of its tab', async ({ page, context, baseURL, pageErrors }) => {
  test.setTimeout(120_000);
  await giveOwnClientAddress(context, baseURL!);
  const sent = watchReports(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Reported.pdf', flatFormPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  const report = await reportFromHelp(page, sent, 'report-abuse-pdf.png');
  const id = new URL(page.url()).pathname.split('/').filter(Boolean).pop();
  expect(report).toMatchObject({ documentId: id, reason: 'privacy', goodFaith: true });
  expect(report.tabId).toEqual(expect.any(String));
  expect(report.selection ?? null).toBeNull();
  expectNoPageErrors(pageErrors);
});
