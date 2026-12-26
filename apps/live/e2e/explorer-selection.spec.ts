import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { apiBase } from './audit-screens';
import {
  expect,
  expectNoPageErrors,
  guestSigFor,
  mintSignedGuest,
  ownerHeaders,
  test,
  inClassic,
} from './fixtures';

// The Explorer's selection (docs/specs/013-workspace/explorer-selection.md): selecting by check box, Shift-click,
// Space, Shift+arrows and Ctrl/Cmd+A; Escape and Clear; the selection bar's Move to… and Move to Trash, each said once
// for the batch with one Undo; a dragged selection; and an accessibility scan of every view in both schemes.

const NAMES = ['Alpha', 'Bravo', 'Charlie', 'Delta'];
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const VIEW_KEY = 'livedoc:explorer-view';

async function seed(page: Page, owner: string, origin: string): Promise<void> {
  const headers = ownerHeaders(owner, { Origin: origin, 'Content-Type': 'application/json' });
  const post = async (path: string, data: unknown) => {
    const res = await page.request.post(`${apiBase}${path}`, { headers, data });
    expect(res.ok(), `seeding ${path} failed: ${res.status()}`).toBe(true);
  };
  await post('/folders', { id: crypto.randomUUID(), name: 'Archive' });
  for (const name of NAMES) {
    await post('/documents', {
      id: crypto.randomUUID(),
      name,
      folderId: null,
      tabs: [{ id: crypto.randomUUID(), name: 'Tab 1', elements: [] }],
      intent: { mode: 'diagram' },
    });
  }
}

/** The seeded guest arrives on Documents in one view and scheme, kept across the page's own reloads. */
async function arrive(page: Page, view: 'list' | 'card' | 'details', scheme: 'dark' | 'light') {
  await page.emulateMedia({ colorScheme: scheme });
  await page.addInitScript(
    ({ id, sig, key, view, scheme }) => {
      localStorage.setItem('livedoc:v2:self-id', id);
      if (sig) localStorage.setItem('livedoc:v2:self-sig', sig);
      localStorage.setItem('livedoc:v2:name-confirmed', '1');
      localStorage.setItem('livedoc:v2:ui-mode', scheme);
      localStorage.setItem(key, view);
    },
    { id: owner, sig: guestSigFor(owner), key: VIEW_KEY, view, scheme },
  );
  await page.goto('/explorer/all');
  await expect(entries(page)).toHaveCount(NAMES.length, { timeout: 30_000 });
}

const entries = (page: Page) => page.locator('[data-explorer-document]');
const selected = (page: Page) => page.locator('[data-explorer-document][data-selected="true"]');
const link = (entry: Locator) => entry.locator('a[href^="/document/"]').first();
const bar = (page: Page) => page.getByRole('toolbar', { name: 'Selection' });
const toasts = (page: Page) => page.getByRole('region', { name: 'Notifications' });

/** Each WCAG rule broken, with the elements that break it, so a failure names what to fix. */
async function violations(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page })
    .include('[data-explorer-pane]')
    .withTags(WCAG)
    .analyze();
  return violations.map(
    ({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target.join(' ')).join(', ')}`,
  );
}

let owner = '';
test.beforeEach(async ({ page, baseURL }) => {
  // Classic's three views; ticking in Split is e2e/explorer-designs.spec.ts.
  await inClassic(page);
  await page.setViewportSize({ width: 1280, height: 860 });
  owner = await mintSignedGuest(page.request);
  await seed(page, owner, new URL(baseURL!).origin);
});

test('selects by check box, Shift-click, Space, Shift+arrows and select all, and clears', async ({
  page,
  pageErrors,
}) => {
  await arrive(page, 'list', 'dark');
  const all = entries(page);

  // A check box adds one; a Shift-click on a name extends the range from it, opening nothing.
  await all.nth(0).hover();
  await all.nth(0).getByRole('checkbox').check();
  await expect(selected(page)).toHaveCount(1);
  await expect(bar(page)).toHaveCount(0);
  await link(all.nth(2)).click({ modifiers: ['Shift'] });
  await expect(selected(page)).toHaveCount(3);
  await expect(bar(page)).toContainText('3 selected');
  expect(new URL(page.url()).pathname).toBe('/explorer/all');
  await page.screenshot({ path: test.info().outputPath('explorer-selection-list-dark.png') });

  // Escape clears it.
  await page.keyboard.press('Escape');
  await expect(selected(page)).toHaveCount(0);

  // Space on a name toggles it; Shift+Down extends to the next.
  await link(all.nth(1)).focus();
  await page.keyboard.press('Space');
  await expect(selected(page)).toHaveCount(1);
  await page.keyboard.press('Shift+ArrowDown');
  await expect(selected(page)).toHaveCount(2);
  await expect(bar(page)).toContainText('2 selected');

  // Ctrl/Cmd+A selects every listed document; Clear empties it and keeps the keyboard in the list.
  await page.keyboard.press('ControlOrMeta+a');
  await expect(selected(page)).toHaveCount(NAMES.length);
  await bar(page).getByRole('button', { name: 'Clear' }).click();
  await expect(selected(page)).toHaveCount(0);
  await expect(link(all.nth(0))).toBeFocused();
  expectNoPageErrors(pageErrors);
});

test('moves a selection with one toast and one Undo, and trashes one the same way', async ({
  page,
  pageErrors,
}) => {
  await arrive(page, 'list', 'dark');
  const all = entries(page);
  await all.nth(0).hover();
  await all.nth(0).getByRole('checkbox').check();
  await all.nth(1).getByRole('checkbox').check();
  const moving = await Promise.all([0, 1].map((n) => link(all.nth(n)).textContent()));

  await bar(page).getByRole('button', { name: 'Move to…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Move to folder' });
  await dialog.getByRole('radio', { name: /^Documents/ }).click();
  await dialog.getByRole('radio', { name: /^Archive/ }).click();
  await dialog.getByRole('button', { name: 'Move Here' }).click();
  await expect(toasts(page).getByText('2 documents moved to “Archive”')).toBeVisible();
  await expect(toasts(page).getByText(/moved to/)).toHaveCount(1);
  await expect(entries(page)).toHaveCount(NAMES.length - 2);
  await page.screenshot({ path: test.info().outputPath('explorer-selection-moved-dark.png') });

  await toasts(page).getByRole('button', { name: 'Undo: move 2 documents back' }).click();
  await expect(toasts(page).getByText('2 documents moved back')).toBeVisible();
  await expect(entries(page)).toHaveCount(NAMES.length);
  for (const name of moving) await expect(page.getByRole('link', { name: name! })).toBeVisible();

  // Move to Trash asks nothing; one toast for the batch, whose Undo restores them all.
  await page.keyboard.press('Escape');
  await all.nth(2).hover();
  await all.nth(2).getByRole('checkbox').check();
  await all.nth(3).getByRole('checkbox').check();
  await bar(page).getByRole('button', { name: 'Move to Trash' }).click();
  await expect(toasts(page).getByText('2 documents moved to Trash')).toBeVisible();
  await expect(entries(page)).toHaveCount(NAMES.length - 2);
  await toasts(page).getByRole('button', { name: 'Undo: restore 2 documents' }).click();
  await expect(toasts(page).getByText('2 documents restored')).toBeVisible();
  await expect(entries(page)).toHaveCount(NAMES.length);
  expectNoPageErrors(pageErrors);
});

test('a dragged selection lands in the folder together', async ({ page, pageErrors }) => {
  await arrive(page, 'list', 'dark');
  const all = entries(page);
  await all.nth(0).hover();
  await all.nth(0).getByRole('checkbox').check();
  await all.nth(1).getByRole('checkbox').check();
  const folder = page.locator('[data-explorer-pane]').getByText('Archive', { exact: true }).first();
  await all.nth(1).dragTo(folder);
  await expect(toasts(page).getByText('2 documents moved to “Archive”')).toBeVisible();
  await expect(entries(page)).toHaveCount(NAMES.length - 2);
  expectNoPageErrors(pageErrors);
});

for (const view of ['list', 'card', 'details'] as const) {
  for (const scheme of ['dark', 'light'] as const) {
    test(`the ${view} view with a selection passes WCAG 2.2 AA in ${scheme}`, async ({
      page,
      pageErrors,
    }) => {
      await arrive(page, view, scheme);
      const all = entries(page);
      await all.nth(0).hover();
      await all.nth(0).getByRole('checkbox').check();
      await all.nth(1).getByRole('checkbox').check();
      await expect(bar(page)).toContainText('2 selected');
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: test.info().outputPath(`explorer-selection-${view}-${scheme}.png`),
      });
      expect(await violations(page)).toEqual([]);
      expectNoPageErrors(pageErrors);
    });
  }
}
