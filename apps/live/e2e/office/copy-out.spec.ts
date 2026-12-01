import type { Browser, Page } from '@playwright/test';
import { expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';

// Copy out on an office kind (docs/specs/013-workspace/copy-out.md): with the owner's setting off, a Viewer's text
// document has no Make a copy, Download or Print, its page holds Ctrl+P and copying, and the api refuses its file.

const READY = '[data-text-document-surface="ready"]';
const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';

test.use({ colorScheme: 'dark', viewport: { width: 1280, height: 860 } });

async function viewerOn(browser: Browser, baseURL: string, code: string): Promise<Page> {
  const ctx = await browser.newContext({
    baseURL,
    colorScheme: 'dark',
    viewport: { width: 1280, height: 860 },
  });
  await ctx.addInitScript(() => localStorage.setItem('livedoc:v2:name-confirmed', '1'));
  const viewer = await ctx.newPage();
  await viewer.goto(`/document/shared?s=${code}`);
  await expect(viewer.locator(READY)).toBeVisible({ timeout: 30_000 });
  return viewer;
}

async function fileItems(page: Page, shot: string): Promise<string[]> {
  await page
    .getByRole('menubar', { name: 'Menu bar' })
    .getByRole('menuitem', { name: 'File' })
    .click();
  const names = await page.getByRole('menu').first().getByRole('menuitem').allInnerTexts();
  await page.screenshot({
    path: test.info().outputPath(shot),
    clip: { x: 0, y: 0, width: 420, height: 620 },
  });
  await page.keyboard.press('Escape');
  return names.map((n) => n.split('\n')[0]!.trim());
}

test('a Viewer of a text document loses Make a copy, Download and Print while copy out is off', async ({
  page,
  browser,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem('livedoc:v2:name-confirmed', '1'));
  await page.goto('/new?kind=text-document');
  await expect(page.locator(READY)).toBeVisible({ timeout: 30_000 });
  const id = new URL(page.url()).pathname.split('/')[2]!;
  const headers = await pageOwnerHeaders(page, { Origin: new URL(baseURL!).origin });
  const share = await page.request.post(`${apiBase}/documents/${id}/share`, {
    headers,
    data: { role: 'view' },
  });
  const code = ((await share.json()) as { link: { code: string } }).link.code;

  // On, the default: the Viewer may copy out.
  let viewer = await viewerOn(browser, baseURL!, code);
  expect(await fileItems(viewer, 'file-on.png')).toEqual(
    expect.arrayContaining(['Make a copy', 'Download', 'Print']),
  );
  await expect(viewer.locator('html')).not.toHaveAttribute('data-copy-out', 'off');
  await viewer.context().close();

  // Off: nothing to copy out with, held keys, and the api refuses the file.
  const off = await page.request.put(`${apiBase}/documents/${id}/share-copy-out`, {
    headers,
    data: { open: false },
  });
  expect(off.ok()).toBe(true);
  viewer = await viewerOn(browser, baseURL!, code);
  const items = await fileItems(viewer, 'file-off.png');
  for (const gone of ['Make a copy', 'Download', 'Print', 'Print preview'])
    expect(items).not.toContain(gone);
  await expect(viewer.locator('html')).toHaveAttribute('data-copy-out', 'off');
  await viewer.locator(READY).click();
  const printKey = await viewer.evaluate(() => {
    const e = new KeyboardEvent('keydown', {
      key: 'p',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.activeElement?.dispatchEvent(e);
    return e.defaultPrevented;
  });
  expect(printKey).toBe(true);
  await viewer.screenshot({ path: test.info().outputPath('viewer-copy-out-off.png') });
  const tabId = new URL(viewer.url()).searchParams.get('tab');
  const tabs = (await (
    await page.request.get(`${apiBase}/documents/${id}`, { headers })
  ).json()) as {
    document: { tabs: { id: string }[] };
  };
  const file = await viewer.request.get(
    `${apiBase}/documents/${id}/text-documents/${tabId ?? tabs.document.tabs[0]!.id}/file?type=txt`,
    { headers: { ...(await pageOwnerHeaders(viewer)), 'X-Share-Code': code } },
  );
  expect(file.status(), await file.text()).toBe(403);
  expect(await file.json()).toMatchObject({ error: 'copy_out_closed' });
  expectNoPageErrors(pageErrors);
});
