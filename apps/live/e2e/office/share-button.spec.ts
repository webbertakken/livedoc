import type { Locator } from '@playwright/test';
import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { dropPdf, pageOneDrawn } from './pdf-document-pages';

// Share as an icon button (docs/specs/004-interface-design/share-button.md): in the office title row it is a round
// icon button the size of Settings beside it, named "Share" with a hover card, and it opens the same share dialog.

test.use({ colorScheme: 'dark', viewport: { width: 1440, height: 900 } });

async function sizeOf(locator: Locator): Promise<{ width: number; height: number }> {
  const box = await locator.boundingBox();
  expect(box).toBeTruthy();
  return { width: Math.round(box!.width), height: Math.round(box!.height) };
}

/** The Editor's line each kind gives (share-roles.md "Share links"). */
const WORDS = {
  'text-document': 'Writes and edits with you in real time.',
  spreadsheet: 'Edits cells, formats and sheets with you in real time.',
} as const;

for (const kind of ['text-document', 'spreadsheet'] as const) {
  test(`Share is an icon button like Settings in a ${kind}`, async ({ page, pageErrors }) => {
    await page.addInitScript(() => localStorage.setItem('livedoc:v2:name-confirmed', '1'));
    await page.goto(`/new?kind=${kind}`);
    await expect(page.locator(`[data-${kind}-surface="ready"]`)).toBeVisible({ timeout: 30_000 });
    const share = page.getByRole('button', { name: 'Share', exact: true });
    const settings = page.getByRole('button', { name: 'Settings', exact: true });

    await expect(share).toBeVisible();
    await expect(share).toHaveText('');
    expect(await sizeOf(share)).toEqual(await sizeOf(settings));
    await page.screenshot({
      path: test.info().outputPath('share-icon.png'),
      clip: { x: 840, y: 0, width: 600, height: 72 },
    });

    // The hover card says the state: a new document is private.
    await expect(share).toHaveAccessibleDescription('Private to you. Invite people with a link.');

    await share.click();
    const dialog = page.getByRole('dialog', { name: /Share/ });
    await expect(dialog).toBeVisible();
    // Each role's line in the kind's own words, never a board's (share-roles.md "Share links").
    await expect(dialog.getByText(WORDS[kind])).toHaveCount(2);
    await expect(dialog.getByText(/stickies|the board/)).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath(`share-words-${kind}.png`) });
    expectNoPageErrors(pageErrors);
  });
}

// A PDF document is shared as every document is (docs/specs/035-pdf-documents/parity-matrix.md "Share documents":
// Share links to PDFs; pdf-document.md "Share roles"): Share opens the share dialog, offering a pass for each role with
// its lifetime, and a Participant pass is made for the PDF.
test('Share opens the share dialog on a PDF, and makes a Participant pass', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Share This Document' });
  await expect(dialog).toBeVisible();
  const roles = dialog.locator('[role="radio"][data-role]');
  await expect(roles).toHaveCount(3);
  expect(await roles.evaluateAll((cards) => cards.map((c) => c.getAttribute('data-role')))).toEqual(
    ['edit', 'participate', 'view'],
  );
  await expect(dialog.getByRole('radio', { name: 'Forever' })).toBeVisible();
  // The role picker unfolds on a press, then Participant is chosen.
  await dialog.getByRole('button', { name: /^Pass role: Editor/ }).click();
  await dialog.getByRole('radio', { name: /Participant/ }).click();
  await dialog.getByRole('button', { name: /Create Pass/ }).click();
  await expect(
    page.getByRole('button', { name: 'Share', exact: true }),
  ).not.toHaveAccessibleDescription('Private to you. Invite people with a link.');
  await page.screenshot({ path: test.info().outputPath('pdf-share-dialog.png') });
  expectNoPageErrors(pageErrors);
});
