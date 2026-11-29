import type { Page } from '@playwright/test';
import {
  createInMode,
  expect,
  expectNoPageErrors,
  pageOwnerHeaders,
  switchToTab,
  test,
} from '../fixtures';

// A companion template's sheet is a spreadsheet of its own (docs/specs/029-sheets/templates.md "A companion template in
// the editor and New Document", D524): the drawing is made on its tab, then its spreadsheet is made and linked from a
// Dashboard tab straight after it, the drawing staying open. No tab holds a Plan Sheet.

test.use({ colorScheme: 'dark', launchOptions: { args: ['--mute-audio'] } });

const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';
const segment = (page: Page) => page.locator('[data-document-group] [data-active-tab-segment]');

// The companion is linked, the drawing still open: the tab list holds both, in order.
async function expectLinked(page: Page, drawing: string, sheet: string): Promise<void> {
  await expect(segment(page)).toContainText(drawing);
  await page.locator('[data-document-group] [data-tab-stack]').click();
  const list = page.getByRole('dialog', { name: 'Tabs' });
  await expect(list.getByRole('button', { name: sheet, exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await page.keyboard.press('Escape');
  await expect(segment(page)).toContainText(drawing);
  // Saved: the api holds both tabs, in order.
  const headers = await pageOwnerHeaders(page);
  await expect
    .poll(
      () =>
        page.evaluate(
          async ({ base, headers }) => {
            const id = location.pathname.split('/').filter(Boolean).pop()!;
            const got = (await (await fetch(`${base}/documents/${id}`, { headers })).json()) as {
              document?: { tabs?: { name: string }[] };
            };
            return got.document?.tabs?.map((t) => t.name) ?? [];
          },
          { base: apiBase, headers },
        ),
      { timeout: 20_000 },
    )
    .toEqual([drawing, sheet]);
  await expect
    .poll(async () => {
      const list = await page.request.get(`${apiBase}/documents`, { headers });
      const { documents } = (await list.json()) as { documents: { name: string }[] };
      return documents.filter((d) => d.name === sheet).length;
    })
    .toBe(1);
}

test('/new?template=threat-model makes the drawing and links its Threat Register spreadsheet', async ({
  page,
  pageErrors,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?template=threat-model');
  await page.waitForURL(/\/document\//);
  await expectLinked(page, 'Threat Model', 'Threat Register');
  await page.screenshot({
    path: testInfo.outputPath('companion-drawing.png'),
    animations: 'disabled',
  });

  // The Dashboard after it shows the spreadsheet; a reload makes no second one.
  await switchToTab(page, 'Threat Register');
  const slot = page.getByRole('region', { name: 'Threat Register · Threat Register' });
  await expect(slot).toBeVisible({ timeout: 30_000 });
  await page.screenshot({
    path: testInfo.outputPath('companion-dashboard.png'),
    animations: 'disabled',
  });
  // A reload opens the document on its drawing again and takes no second ask.
  await page.reload();
  await expect(segment(page)).toContainText('Threat Model', { timeout: 30_000 });
  await switchToTab(page, 'Threat Register');
  await expect(slot).toBeVisible({ timeout: 30_000 });
  const headers = await pageOwnerHeaders(page);
  const list = await page.request.get(`${apiBase}/documents`, { headers });
  const { documents } = (await list.json()) as { documents: { name: string }[] };
  expect(documents.filter((d) => d.name === 'Threat Register')).toHaveLength(1);
  expectNoPageErrors(pageErrors);
});

test('a companion template picked on a start lands its drawing and links its spreadsheet', async ({
  page,
  pageErrors,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await createInMode(page, 'diagram');
  await page.getByRole('textbox', { name: 'Find a template' }).fill('Metric Tree');
  await page
    .getByRole('button', { name: /^Metric Tree/ })
    .first()
    .click();
  await expectLinked(page, 'Metric Tree', 'Driver Model');
  await page.screenshot({
    path: testInfo.outputPath('companion-picker.png'),
    animations: 'disabled',
  });
  expectNoPageErrors(pageErrors);
});
