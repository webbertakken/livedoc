import AxeBuilder from '@axe-core/playwright';
import type { Page, Request } from '@playwright/test';
import { giveOwnClientAddress } from '../account/sign-in';
import { expect, expectNoPageErrors, test } from '../fixtures';

// Help > Report abuse (docs/specs/016-platform/abuse-reports.md), end to end on a stack that takes abuse reports but has
// no such board, so every report is stored and the receipt says so: the notice sent with the selection's positions and
// never its words, a child sexual abuse material report without a name or email, and a refused send keeping the form.
// WCAG 2.2 AA in the dialog.

const BODY = '[role="textbox"][aria-label="Document body"]';
const EXPLANATION = 'This document publishes my home address and phone number without my consent.';

test.use({ colorScheme: 'dark' });

type Sent = Record<string, unknown>;

function watchReports(page: Page): Sent[] {
  const sent: Sent[] = [];
  page.on('request', (r: Request) => {
    if (r.method() === 'POST' && r.url().endsWith('/abuse-reports'))
      sent.push(JSON.parse(r.postData() ?? '{}') as Sent);
  });
  return sent;
}

// Help names both the menu and its first item: an item is pressed by its id, in the open menu.
async function openReportAbuse(page: Page) {
  await page
    .getByRole('menubar', { name: 'Menu bar' })
    .getByRole('menuitem', { name: 'Help' })
    .click();
  await page.locator('[data-office-item="report-abuse"]').click();
  const dialog = page.getByRole('dialog', { name: 'Report abuse' });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function newDocumentWith(page: Page, words: string) {
  await page.goto('/new?kind=text-document');
  await page.waitForURL(/\/document\//);
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  await page.locator(BODY).click();
  await page.keyboard.type(words);
}

test('a guest reports a selection of a text document, never its words', async ({
  page,
  context,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  // Reports are limited per network: each test reports from an address of its own.
  await giveOwnClientAddress(context, baseURL!);
  const sent = watchReports(page);
  await newDocumentWith(page, 'Ada lives at 12 Example Street');
  await page.keyboard.press('Shift+Home');

  const dialog = await openReportAbuse(page);
  await expect(dialog.getByLabel('This document')).toHaveValue(page.url());
  await expect(dialog.getByRole('checkbox', { name: /Only this tab/ })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: 'The selected text' })).toBeChecked();

  // Nothing filled: each field says what it needs, and nothing is sent.
  await dialog.getByRole('button', { name: 'Send report' }).click();
  await expect(dialog.getByText('Choose a reason.')).toBeVisible();
  await expect(dialog.getByText('Confirm the statement to send the report.')).toBeVisible();
  expect(sent).toEqual([]);

  await dialog.getByLabel('Reason').selectOption({ label: 'Privacy or personal data' });
  await dialog.getByLabel('Why is it illegal?').fill(EXPLANATION);
  await dialog.getByLabel('Your name').fill('Ada Lovelace');
  await dialog.getByLabel('Your email').fill('ada@example.com');
  await dialog.getByRole('checkbox', { name: /good faith/ }).check();
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running'),
  );
  await page.screenshot({ path: test.info().outputPath('report-abuse-form.png') });
  const axe = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);

  await dialog.getByRole('button', { name: 'Send report' }).click();
  const receipt = dialog.getByRole('status');
  await expect(receipt).toContainText('Report received');
  // No Abuse Reports board on this stack: stored, never lost.
  await expect(receipt).toContainText('Your report is saved and will be reviewed.');
  await expect(receipt).toBeFocused();
  await page.screenshot({ path: test.info().outputPath('report-abuse-receipt.png') });

  const id = new URL(page.url()).pathname.split('/').filter(Boolean).pop();
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    documentId: id,
    reason: 'privacy',
    explanation: EXPLANATION,
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    goodFaith: true,
  });
  expect(sent[0]?.tabId).toEqual(expect.any(String));
  expect(sent[0]?.selection).toEqual({ from: expect.any(Number), to: expect.any(Number) });
  expect(JSON.stringify(sent[0])).not.toContain('Example Street');

  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});

test('a child sexual abuse material report goes without a name or email', async ({
  page,
  context,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await giveOwnClientAddress(context, baseURL!);
  const sent = watchReports(page);
  await newDocumentWith(page, 'Some writing');

  const dialog = await openReportAbuse(page);
  await expect(dialog.getByRole('checkbox', { name: 'The selected text' })).toHaveCount(0);
  await dialog.getByLabel('Reason').selectOption({ label: 'Child sexual abuse material' });
  await expect(dialog.getByText('You may report this anonymously.')).toBeVisible();
  await dialog.getByLabel('Why is it illegal?').fill(EXPLANATION);
  await dialog.getByRole('checkbox', { name: /good faith/ }).check();
  await dialog.getByRole('button', { name: 'Send report' }).click();
  await expect(dialog.getByRole('status')).toContainText('Report received');
  expect(sent[0]).not.toHaveProperty('name');
  expect(sent[0]).not.toHaveProperty('email');
  expectNoPageErrors(pageErrors);
});

test('a refused send keeps every field', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await page.route('**/abuse-reports', (route) =>
    route.fulfill({
      status: 429,
      contentType: 'application/json',
      headers: { 'Retry-After': '60' },
      body: JSON.stringify({ error: 'rate_limited' }),
    }),
  );
  await newDocumentWith(page, 'Some writing');

  const dialog = await openReportAbuse(page);
  await dialog.getByLabel('Reason').selectOption({ label: 'Scam or fraud' });
  await dialog.getByLabel('Why is it illegal?').fill(EXPLANATION);
  await dialog.getByLabel('Your name').fill('Ada Lovelace');
  await dialog.getByLabel('Your email').fill('ada@example.com');
  await dialog.getByRole('checkbox', { name: /good faith/ }).check();
  await dialog.getByRole('button', { name: 'Send report' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(
    'You have sent several reports just now. Try again later.',
  );
  await expect(dialog.getByLabel('Why is it illegal?')).toHaveValue(EXPLANATION);
  await expect(dialog.getByLabel('Your email')).toHaveValue('ada@example.com');
  await expect(dialog.getByRole('checkbox', { name: /good faith/ })).toBeChecked();
  // The failed send is the page's own 429, logged by the app, not an error of the page.
  expectNoPageErrors(pageErrors);
});
