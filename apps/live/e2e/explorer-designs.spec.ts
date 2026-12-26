import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { apiBase, darkVisitor } from './audit-screens';
import { auditContrast } from './contrast';
import { expect, expectNoPageErrors, mintSignedGuest, ownerHeaders, test } from './fixtures';

// The drawn Explorer designs (docs/specs/013-workspace/explorer-designs.md) for a guest, in dark mode: each is picked
// by its address, lists what was made by hand and what a tool made, splits the two, peeks, moves without a page load
// and reads at AA.

test.use({ colorScheme: 'dark' });

const HAND = ['Garden plan', 'Reading list'];
const TOOL = ['Queue map', 'Release checklist'];

async function seed(page: Page, owner: string, origin: string): Promise<void> {
  const headers = ownerHeaders(owner, { Origin: origin, 'Content-Type': 'application/json' });
  const folder = crypto.randomUUID();
  const post = async (path: string, data: unknown) => {
    const res = await page.request.post(`${apiBase}${path}`, { headers, data });
    expect(res.ok(), `seeding ${path} failed: ${res.status()}`).toBe(true);
  };
  await post('/folders', { id: folder, name: 'Projects' });
  const doc = (name: string, extra: Record<string, unknown>) =>
    post('/documents', {
      id: crypto.randomUUID(),
      name,
      tabs: [{ id: crypto.randomUUID(), name: 'Tab 1', elements: [] }],
      ...extra,
    });
  await doc(HAND[0]!, { folderId: folder });
  await doc(HAND[1]!, { folderId: null });
  await doc(TOOL[0]!, { folderId: null, source: 'mcp' });
  await doc(TOOL[1]!, { folderId: folder, source: 'cli' });
}

const pane = (page: Page) => page.locator('[data-explorer-pane]');
/** A document's own link in the list, never its picture's or At Hand's. */
const entry = (page: Page, name: string) =>
  pane(page)
    .locator('[data-explorer-document]')
    .getByRole('link', { name: new RegExp(`^${name}`) });

for (const design of ['daybook', 'split', 'index', 'lightbox'] as const) {
  test(`the ${design} design lists, splits, peeks and moves`, async ({
    page,
    pageErrors,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const owner = await mintSignedGuest(page.request);
    await darkVisitor(page, owner);
    await seed(page, owner, new URL(baseURL!).origin);
    await page.goto(`/explorer/home?design=${design}`);

    // Everything on the landing, whoever made it, and the address left clean.
    for (const name of [...HAND, ...TOOL])
      await expect(entry(page, name)).toBeVisible({ timeout: 30_000 });
    await expect(page).toHaveURL(/\/explorer\/home$/);
    await expect(page.locator('html')).toHaveAttribute('data-explorer-design', design);

    // Generated: an MCP and a CLI document, and neither made by hand.
    await page.getByRole('radio', { name: /^Generated/ }).click();
    for (const name of TOOL) await expect(entry(page, name)).toBeVisible();
    for (const name of HAND) await expect(entry(page, name)).toHaveCount(0);

    // In Split a press shows a document in the preview, and never opens it.
    if (design === 'split') {
      await entry(page, TOOL[1]!).click();
      await expect(page.getByRole('complementary', { name: 'Preview' })).toContainText(TOOL[1]!);
      await expect(page).toHaveURL(/\/explorer\/home$/);
    }

    // Space peeks, Escape hands the focus back.
    await entry(page, TOOL[0]!).focus();
    await page.keyboard.press('Space');
    const peek = page.getByRole('dialog', { name: new RegExp(TOOL[0]!) });
    await expect(peek).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(peek).toHaveCount(0);
    await expect(entry(page, TOOL[0]!)).toBeFocused();

    const audit = await auditContrast(page);
    expect(audit.failures, `text under AA in ${design}`).toEqual([]);
    // The mark behind the row shown is no ancestor of its text: axe reads what is painted under it.
    const { violations } = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    expect(
      violations.flatMap((v) => v.nodes.map((n) => `${n.target.join(' ')}: ${n.any[0]?.message}`)),
    ).toEqual([]);
    await page.screenshot({ path: test.info().outputPath(`${design}.png`) });

    // Another place, with no page load; the choice outlives one.
    await page.evaluate(() => {
      (window as unknown as { stayed: boolean }).stayed = true;
    });
    if (design === 'daybook') await page.getByRole('button', { name: 'Folders' }).first().click();
    else {
      if (design === 'lightbox') await page.getByRole('button', { name: 'Everything' }).click();
      await page.getByRole('treeitem', { name: 'Documents' }).click({ position: { x: 90, y: 14 } });
    }
    await expect(page).toHaveURL(/\/explorer\/all$/);
    await expect(entry(page, TOOL[0]!)).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(
      true,
    );
    // In Split a folder opens in the list's place, never beside it, and the keyboard finds its way back to it.
    if (design === 'split') {
      const folder = page.locator('[data-folder]').getByRole('button', { name: /^Projects/ });
      await folder.click();
      await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
      await expect(page.locator('[data-list]')).toHaveCount(1);
      await expect(entry(page, TOOL[1]!)).toBeVisible();
      await expect(entry(page, TOOL[0]!)).toHaveCount(0);
      await page.keyboard.press('ArrowLeft');
      await expect(page).toHaveURL(/\/explorer\/all$/);
      await expect(folder).toBeFocused();
    }
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-explorer-design', design);
    await expect(entry(page, TOOL[0]!)).toBeVisible({ timeout: 30_000 });
    expectNoPageErrors(pageErrors);
  });
}

test('everyone gets Split; Classic is a choice, with a way back', async ({
  page,
  pageErrors,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const owner = await mintSignedGuest(page.request);
  await darkVisitor(page, owner);
  await seed(page, owner, new URL(baseURL!).origin);
  const root = page.locator('html');

  // The Explorer's own address leads to Home, whatever draws it.
  await page.goto('/explorer');
  await expect(page).toHaveURL(/\/explorer\/home$/);
  await expect(root).toHaveAttribute('data-explorer-design', 'split');
  await expect(entry(page, HAND[0]!)).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menu').getByText('Design', { exact: true }).click();
  await page.getByRole('menu').getByText('Classic', { exact: true }).click();
  await expect(page.getByRole('region', { name: 'Jump Back In' })).toBeVisible();
  await expect(root).not.toHaveAttribute('data-explorer-design');
  await page.reload();
  await expect(page.getByRole('region', { name: 'Jump Back In' })).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await page.getByRole('menu').getByText('Split', { exact: true }).click();
  await expect(root).toHaveAttribute('data-explorer-design', 'split');
  await expect(entry(page, HAND[0]!)).toBeVisible();
  expectNoPageErrors(pageErrors);
});

test('a retired address is sent on in Split', async ({ page, pageErrors, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const owner = await mintSignedGuest(page.request);
  await darkVisitor(page, owner);
  await seed(page, owner, new URL(baseURL!).origin);
  await page.goto('/explorer/generated');
  await expect(page).toHaveURL(/\/explorer\/search\?q=made-by(:|%3A)ai$/);
  for (const name of TOOL) await expect(entry(page, name)).toBeVisible({ timeout: 30_000 });
  for (const name of HAND) await expect(entry(page, name)).toHaveCount(0);
  await page.goto('/explorer/activity');
  await expect(page).toHaveURL(/\/explorer\/inbox$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
  expectNoPageErrors(pageErrors);
});
