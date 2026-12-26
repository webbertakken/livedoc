import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { signIn } from './sign-in';

// Report a Bug signed in (docs/specs/016-platform/bug-reports.md "Entries", "Filing";
// docs/specs/004-interface-design/report-a-bug-entries.md "Beside the account"): on every page with an account control
// Report a Bug stands immediately before it and opens the one form; the report goes with the session, not a guest id,
// and focus returns to the entry.

test.use({ colorScheme: 'dark', viewport: { width: 1440, height: 900 } });

const ENTRY = '[data-bug-report-entry][aria-label="Report a Bug"]';
// The gap between two neighbours in a bar, at most: the bars draw their controls flush or a few pixels apart.
const NEIGHBOUR_GAP_PX = 12;

// The entry on screen: a place may hold a hidden editor of its own (the Explorer's in-place editor).
const entryOf = (page: Page) => page.locator(ENTRY).filter({ visible: true });

// The entry is the account control's left-hand neighbour: on the same row, nothing between them.
async function expectBesideTheAccount(page: Page): Promise<void> {
  const entry = entryOf(page);
  const account = page.getByRole('button', { name: 'Account menu' });
  await expect(entry).toHaveCount(1);
  await expect(entry).toBeVisible();
  await expect(account).toBeVisible();
  const [e, a] = [await entry.boundingBox(), await account.boundingBox()];
  expect(e && a).toBeTruthy();
  const gap = a!.x - (e!.x + e!.width);
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(NEIGHBOUR_GAP_PX);
  expect(Math.abs(e!.y + e!.height / 2 - (a!.y + a!.height / 2))).toBeLessThanOrEqual(2);
}

async function expectOpensTheForm(page: Page): Promise<void> {
  await entryOf(page).click();
  const dialog = page.getByRole('dialog', { name: 'Report a Bug' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
}

const PAGES: { name: string; path: string; ready: string }[] = [
  { name: 'the Explorer', path: '/explorer/home', ready: 'header' },
  { name: 'Classic', path: '/explorer/home?design=classic', ready: 'header' },
  { name: 'Daybook', path: '/explorer/home?design=daybook', ready: 'header' },
  { name: 'Index', path: '/explorer/home?design=index', ready: 'header' },
  { name: 'Lightbox', path: '/explorer/home?design=lightbox', ready: 'header' },
  { name: 'a canvas document', path: '/new?blank=1', ready: '[data-canvas-a11y-root]' },
  {
    name: 'a text document',
    path: '/new?kind=text-document',
    ready: '[data-text-document-surface="ready"]',
  },
  {
    name: 'a spreadsheet',
    path: '/new?kind=spreadsheet',
    ready: '[data-spreadsheet-surface="ready"]',
  },
  { name: 'a PDF', path: '/new?kind=pdf-document', ready: '[data-pdf-surface="ready"]' },
];

for (const { name, path, ready } of PAGES) {
  test(`Report a Bug stands beside the account in ${name}`, async ({
    page,
    baseURL,
    pageErrors,
  }) => {
    test.setTimeout(60_000);
    await page.addInitScript(() => localStorage.setItem('livedoc:v2:name-confirmed', '1'));
    await signIn(page.context(), { baseURL: baseURL!, name: 'Rae Bugg' });
    await page.goto(path);
    await page.locator(ready).first().waitFor({ timeout: 30_000 });
    await expectBesideTheAccount(page);
    await page.screenshot({ path: test.info().outputPath('beside-the-account.png') });
    await expectOpensTheForm(page);
    // One entry on the page: the bottom bar keeps none beside an account control.
    await expect(entryOf(page)).toHaveCount(1);
    expectNoPageErrors(pageErrors);
  });
}

test('a signed-in person reports a bug from beside the account', async ({
  page,
  context,
  baseURL,
  pageErrors,
}) => {
  await signIn(context, { baseURL: baseURL!, name: 'Rae Bugg' });
  const headers: Record<string, string>[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/bug-reports')) headers.push(r.headers());
  });
  await page.goto('/explorer/recent');
  const entry = entryOf(page);
  await entry.click();

  const dialog = page.getByRole('dialog', { name: 'Report a Bug' });
  await dialog.getByText("What's Attached").click();
  await expect(dialog.getByText('Your account id')).toBeVisible();
  await dialog
    .getByRole('textbox', { name: 'What went wrong?' })
    .fill('The Explorer list flickers');
  await dialog.getByRole('button', { name: 'Send Report' }).click();
  await expect(dialog.getByText('Saved; we will file it shortly.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Done' }).click();

  await expect(entry).toBeFocused();
  expect(headers[0]?.authorization).toMatch(/^Bearer /);
  expect(headers[0]?.['x-owner-id']).toBeUndefined();
  expectNoPageErrors(pageErrors);
});
