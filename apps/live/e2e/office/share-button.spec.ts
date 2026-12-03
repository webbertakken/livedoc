import type { Locator } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';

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
