import { expect, test } from './fixtures';

// Plan's state is a part loaded on demand (docs/specs/006-document/kinds-outside-the-canvas.md "The Plan part"): a
// document without Plan never loads it; the first Plan tab added loads it and mounts it beside the core.

const SURFACE_READY = '[data-text-document-surface="ready"]';

test('a document loads the Plan part only once it has a Plan tab', async ({ page }) => {
  // The trace lines of a production build, for the Plan part only (lib/debug-log.ts).
  await page.addInitScript(() => localStorage.setItem('livedoc:debug', 'plan-part'));
  const lines: string[] = [];
  page.on('console', (message) => {
    if (message.text().startsWith('[plan-part]')) lines.push(message.text());
  });

  await page.goto('/new?kind=text-document');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(SURFACE_READY)).toBeVisible();
  await page.locator(`${SURFACE_READY} [role="textbox"]`).click();
  await page.keyboard.type('No Plan here');
  await expect(page.getByText('No Plan here')).toBeVisible();
  expect(lines).toEqual([]);

  await page.locator('[data-document-group]').getByRole('button', { name: 'Add tab' }).click();
  await page.locator('[data-add-tab-row="board"]').click();

  await expect.poll(() => lines.some((line) => line.startsWith('[plan-part] mounted'))).toBe(true);
  // Adding a Plan tab loads the part first (the act waits for it), so the press is what loaded it.
  expect(lines.find((line) => line.startsWith('[plan-part] loaded'))).toMatch(/why=add-tab$/);
});

// Adding a Plan tab waits for the part (docs/specs/006-document/kinds-outside-the-canvas.md "The Plan part"): the add
// button shows the press is pending, a second press while it waits adds nothing more, and the tab lands once.
test('a Board added while the Plan part loads lands once, however often it is pressed', async ({
  page,
}) => {
  await page.goto('/new?kind=text-document');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(SURFACE_READY)).toBeVisible();
  // A document of one surface tab shows no tab stack: it appears with the second tab.
  const stack = page.locator('[data-document-group] [data-tab-stack]');
  await expect(stack).toHaveCount(0);

  // Every script asked for from here on waits until released: the Plan part's code among them.
  const held: (() => Promise<void>)[] = [];
  let holding = true;
  await page.route('**/_next/static/chunks/**', async (route) => {
    if (!holding) return route.continue();
    held.push(() => route.continue());
  });

  const add = page.locator('[data-document-group]').getByRole('button', { name: 'Add tab' });
  await add.click();
  await page.locator('[data-add-tab-row="board"]').click();
  await expect(add).toHaveAttribute('aria-busy', 'true');
  await add.click();
  await page.locator('[data-add-tab-row="board"]').click();
  await expect(stack).toHaveCount(0);

  holding = false;
  for (const release of held.splice(0)) await release();

  await expect(stack).toHaveAttribute('aria-label', /all tabs \(2\)$/);
  await expect(add).not.toHaveAttribute('aria-busy');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
