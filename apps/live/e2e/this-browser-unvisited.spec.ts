import { devices, type Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from './fixtures';
import { seedOfflineDocuments } from './offline-seed';

// What a document in This Browser says where the browser deletes it unvisited (docs/specs/006-document/offline-mode.md
// "What WebKit deletes"), told by the user agent. The deletion itself is the browser's own and needs seven days of use:
// no engine Playwright drives does it, so nothing here proves it.
const DELETES = 'Safari also deletes it after seven days without a visit.';

async function openLocalDocument(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('livedoc:v2:name-confirmed', '1'));
  await page.goto('/explorer');
  const id = crypto.randomUUID();
  await seedOfflineDocuments(page, [
    {
      id,
      name: 'Kept here',
      folderId: null,
      createdAt: 1,
      savedAt: 1,
      tabs: [{ id: 't1', name: 'Tab 1', elements: [] }],
    },
  ]);
  await page.goto(`/document/${id}`);
  await page.locator('[data-canvas-a11y-root]').waitFor({ timeout: 30_000 });
}

const badge = (page: Page) =>
  page.getByRole('button', { name: 'This Browser', exact: true }).first();

test.describe('in Safari', () => {
  test.use({ userAgent: devices['Desktop Safari'].userAgent });

  test('the badge says it, and its legend leads to Sync Document', async ({ page, pageErrors }) => {
    await openLocalDocument(page);
    await expect(badge(page)).toHaveAccessibleDescription(new RegExp(DELETES));
    await badge(page).hover();
    const legend = page.locator('[data-visibility-legend]');
    await expect(legend).toContainText(DELETES);
    await page.screenshot({ path: test.info().outputPath('legend.png') });
    await legend.getByText('Sync Document', { exact: true }).click();
    await expect(
      page.getByRole('dialog').getByRole('button', { name: 'Sync Document' }),
    ).toBeVisible();
    expectNoPageErrors(pageErrors);
  });

  test('the Explorer’s list says it', async ({ page }) => {
    await openLocalDocument(page);
    await page.goto('/explorer/offline');
    await expect(
      page.getByText('Safari also deletes them after seven days without a visit.'),
    ).toBeVisible();
  });
});

test.describe('in Chrome', () => {
  test.use({ userAgent: devices['Desktop Chrome'].userAgent });

  test('the badge says nothing of it', async ({ page }) => {
    await openLocalDocument(page);
    await badge(page).hover();
    const legend = page.locator('[data-visibility-legend]');
    await expect(legend).toContainText("Clearing this browser's site data deletes it.");
    await expect(legend).not.toContainText('seven days');
    await expect(legend).toContainText('Change Who Can See This');
  });
});
