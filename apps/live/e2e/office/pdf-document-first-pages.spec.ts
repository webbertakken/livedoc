import { textPdf } from '@livedoc/pdf-documents/testing';
import type { Locator, Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { dropPdf, PAGE_ONE, pageOneDrawn, READY } from './pdf-document-pages';

// A PDF's first pages (docs/specs/035-pdf-documents/performance.md "The first pages"): with the workspace's code held
// back, the document's name and its pages show and scroll; let through, the workspace takes their place without a page
// moving, where the person had scrolled to.

const FIRST_PAGE_ONE = '[data-pdf-first-page="1"][data-pdf-first-page-drawn="true"]';
/** What the workspace alone draws: the chunk that carries it is the one held back. */
const WORKSPACE_MARK = 'data-pdf-snapshot-said';

/** Holds the workspace's code back until it is let through; what else loads is let through at once. Let through, no
 *  route is left: the code the editor fetches ahead would still be in one as the test ends. */
async function holdWorkspace(page: Page): Promise<() => Promise<void>> {
  let letThrough = () => {};
  const held = new Promise<void>((resolve) => (letThrough = resolve));
  await page.route('**/_next/static/chunks/*.js', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (body.includes(WORKSPACE_MARK)) await held;
    await route.fulfill({ response, body });
  });
  return async () => {
    letThrough();
    await page.unrouteAll({ behavior: 'wait' });
  };
}

const boxOf = async (part: Locator) => {
  const box = await part.boundingBox();
  if (!box) throw new Error('not shown');
  return [box.x, box.y, box.width, box.height].map(Math.round);
};

for (const [name, size] of [
  ['a desktop', { width: 1280, height: 860 }],
  ['a phone', { width: 390, height: 844 }],
] as const)
  test(`a PDF is read before its workspace has loaded, and nothing moves as it does, on ${name}`, async ({
    page,
    pageErrors,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto('/explorer/all');
    await dropPdf(page, 'Lease.pdf', await textPdf(3));
    await page.waitForURL(/\/document\//, { timeout: 30_000 });
    await pageOneDrawn(page);

    await page.setViewportSize(size);
    const letThrough = await holdWorkspace(page);
    await page.reload();
    const first = page.locator(FIRST_PAGE_ONE);
    await expect(first).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('heading', { name: 'Lease' })).toBeVisible();
    await expect(page.locator('[data-pdf-surface]')).toHaveCount(0);
    const before = await boxOf(first);
    await page.screenshot({ path: test.info().outputPath('pdf-first-pages.png') });

    await letThrough();
    await expect(page.locator(READY)).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-pdf-first-pages]')).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath('pdf-first-pages-taken-over.png') });
    expect(await boxOf(page.locator(PAGE_ONE))).toEqual(before);

    expectNoPageErrors(pageErrors);
  });

test('the workspace opens where the first pages had been scrolled to', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await dropPdf(page, 'Lease.pdf', await textPdf(4));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  const letThrough = await holdWorkspace(page);
  await page.reload();
  await expect(page.locator(FIRST_PAGE_ONE)).toBeVisible({ timeout: 30_000 });
  // By keyboard: the pages take the focus and scroll before anything else is there.
  await page.getByRole('region', { name: 'Pages' }).focus();
  await page.keyboard.press('End');
  const last = page.locator('[data-pdf-first-page="4"][data-pdf-first-page-drawn="true"]');
  await expect(last).toBeVisible();
  // The browser's own smooth scroll has come to rest.
  await expect
    .poll(async () => {
      const box = await boxOf(last);
      await page.evaluate(() => new Promise(requestAnimationFrame));
      return JSON.stringify(await boxOf(last)) === JSON.stringify(box);
    })
    .toBe(true);
  const before = await boxOf(last);

  await letThrough();
  await expect(page.locator(READY)).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-pdf-first-pages]')).toHaveCount(0);

  expect(await boxOf(page.locator('[data-pdf-page="4"]'))).toEqual(before);
  await expect(page.locator('[data-pdf-pages]')).toBeFocused();
  expectNoPageErrors(pageErrors);
});
