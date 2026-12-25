import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { apiBase } from './audit-screens';
import {
  expect,
  expectNoPageErrors,
  guestSigFor,
  mintSignedGuest,
  ownerHeaders,
  test,
  withDocumentsOpen,
} from './fixtures';

// Folders that sync to a reMarkable tablet, for a guest, in dark mode (docs/specs/020-import-export/remarkable-import.md
// "Folders that sync to the tablet", R38 to R40): set from the folder menu, stored by the api, shown by the marker, read
// back through the listing a sync program reads, covering the folders inside it, and left unavailable there.

type Seeded = { owner: string; headers: Record<string, string> };

async function guest(page: Page, baseURL: string): Promise<Seeded> {
  const owner = await mintSignedGuest(page.request);
  await page.addInitScript(
    ({ id, sig }) => {
      localStorage.setItem('livedoc:v2:ui-mode', 'dark');
      localStorage.setItem('livedoc:v2:name-confirmed', '1');
      localStorage.setItem('livedoc:v2:self-id', id);
      if (sig) localStorage.setItem('livedoc:v2:self-sig', sig);
    },
    { id: owner, sig: guestSigFor(owner) },
  );
  return {
    owner,
    headers: ownerHeaders(owner, {
      Origin: new URL(baseURL).origin,
      'Content-Type': 'application/json',
    }),
  };
}

async function folder(page: Page, s: Seeded, name: string, parentId: string | null = null) {
  const id = crypto.randomUUID();
  const res = await page.request.post(`${apiBase}/folders`, {
    headers: s.headers,
    data: { id, name, parentId },
  });
  expect(res.ok(), `seeding ${name} failed: ${res.status()}`).toBe(true);
  return id;
}

async function document(page: Page, s: Seeded, name: string, folderId: string) {
  const id = crypto.randomUUID();
  const res = await page.request.post(`${apiBase}/documents`, {
    headers: s.headers,
    data: { id, name, folderId, tabs: [{ id: crypto.randomUUID(), name: 'Page 1', elements: [] }] },
  });
  expect(res.ok(), `seeding ${name} failed: ${res.status()}`).toBe(true);
  return id;
}

async function stored(page: Page, s: Seeded): Promise<Record<string, boolean>> {
  const res = await page.request.get(`${apiBase}/folders`, { headers: s.headers });
  const body = (await res.json()) as { folders: { id: string; remarkableSync: boolean }[] };
  return Object.fromEntries(body.folders.map((f) => [f.id, f.remarkableSync]));
}

async function synced(page: Page, s: Seeded): Promise<string[]> {
  const res = await page.request.get(`${apiBase}/documents?remarkable=synced`, {
    headers: s.headers,
  });
  const body = (await res.json()) as { synced: { documentId: string }[] };
  return body.synced.map((d) => d.documentId).sort();
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Explorer' }).first();
const treeRow = (page: Page, name: string) => nav(page).getByRole('treeitem', { name });

async function openMenu(page: Page, name: string) {
  await treeRow(page, name).locator('[data-tree-row]').first().click({ button: 'right' });
}

test.describe('folders that sync to a reMarkable tablet', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('a folder is set from its menu, covers the folders inside, and its documents are listed', async ({
    page,
    pageErrors,
    baseURL,
  }) => {
    const s = await guest(page, baseURL!);
    const games = await folder(page, s, 'Games');
    const levels = await folder(page, s, 'Levels', games);
    const notes = await folder(page, s, 'Notes');
    const inGames = await document(page, s, 'Roadmap', games);
    const inLevels = await document(page, s, 'Level one', levels);
    await document(page, s, 'Shopping', notes);

    await withDocumentsOpen(page);
    await page.goto('/explorer/all');
    await expect(treeRow(page, 'Games')).toBeVisible({ timeout: 30_000 });
    expect(await synced(page, s)).toEqual([]);

    // Off for every folder until it is set.
    await openMenu(page, 'Games');
    const row = page.getByRole('menuitemcheckbox', { name: /Sync to reMarkable/ });
    await expect(row).toHaveAttribute('aria-checked', 'false');
    await page.screenshot({ path: test.info().outputPath('menu-off.png') });
    await row.click();

    // The api holds it, the listing reads it for the folder and the one inside, and Notes stays out.
    await expect.poll(() => stored(page, s)).toMatchObject({ [games]: true, [levels]: false });
    await expect.poll(() => synced(page, s)).toEqual([inGames, inLevels].sort());

    // The marker, and its words as the row's description.
    await expect(treeRow(page, 'Games').locator('[data-sync-marker="own"]').first()).toBeVisible();
    await expect(treeRow(page, 'Games')).toHaveAccessibleDescription('Syncs to reMarkable');
    await expect(treeRow(page, 'Notes').locator('[data-sync-marker]')).toHaveCount(0);

    // Inside it, in the folder's own page: a fainter marker, the setting on and unavailable, naming where it
    // syncs through.
    await page.keyboard.press('Escape');
    await withDocumentsOpen(page);
    await page.goto(`/explorer/folder?id=${games}`);
    const inner = page.getByRole('button', { name: /^Menu for (folder )?Levels$/ }).last();
    await expect(inner).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-sync-marker="inside"]').first()).toBeVisible();
    await inner.click();
    const inside = page.getByRole('menuitemcheckbox', { name: /Sync to reMarkable/ });
    await expect(inside).toHaveAttribute('aria-checked', 'true');
    await expect(inside).toHaveAttribute('aria-disabled', 'true');
    await expect(inside).toContainText('Synced through Games');
    await page.screenshot({ path: test.info().outputPath('menu-inside.png') });

    // Colour and keyboard: the open menu meets WCAG 2.2 AA.
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .include('[role="menu"]')
      .analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
    await page.keyboard.press('Escape');

    // Setting it off stops the sync of both.
    await withDocumentsOpen(page);
    await page.goto('/explorer/all');
    await expect(treeRow(page, 'Games')).toBeVisible({ timeout: 30_000 });
    await openMenu(page, 'Games');
    await page.getByRole('menuitemcheckbox', { name: /Sync to reMarkable/ }).click();
    await expect.poll(() => stored(page, s)).toMatchObject({ [games]: false });
    await expect.poll(() => synced(page, s)).toEqual([]);
    await expect(treeRow(page, 'Games').locator('[data-sync-marker]')).toHaveCount(0);
    expectNoPageErrors(pageErrors);
  });

  test('a refused change is put back, with a message', async ({ page, pageErrors, baseURL }) => {
    const s = await guest(page, baseURL!);
    await folder(page, s, 'Plans');
    await page.route('**/api/folders/*', (route) =>
      route.request().method() === 'PUT'
        ? route.fulfill({ status: 500, body: '{}' })
        : route.fallback(),
    );
    await withDocumentsOpen(page);
    await page.goto('/explorer/all');
    await expect(treeRow(page, 'Plans')).toBeVisible({ timeout: 30_000 });

    await openMenu(page, 'Plans');
    await page.getByRole('menuitemcheckbox', { name: /Sync to reMarkable/ }).click();

    await expect(page.getByText('Could not change “Plans”. Try again.')).toBeVisible();
    await expect(treeRow(page, 'Plans').locator('[data-sync-marker]')).toHaveCount(0);
    // The failed PUT is the one request this test expects to be refused.
    expect(pageErrors.filter((e) => !/500/.test(e))).toEqual([]);
  });
});
