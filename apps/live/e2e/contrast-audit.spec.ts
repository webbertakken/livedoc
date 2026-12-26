import { auditContrast, type ContrastReport } from './contrast';
import {
  CANVAS,
  darkVisitor,
  documentRow,
  freshDarkPage,
  jumpBackIn,
  seedDocument,
  seedOpenedDocument,
  shareLink,
} from './audit-screens';
import { expect, expectNoPageErrors, test, untilHydrated, mintSignedGuest } from './fixtures';

// Contrast audit, dark mode (docs/specs/003-system-architecture/e2e-smoke.md; the palette it guards is
// docs/specs/004-interface-design/color-scheme.md, Dark palette (Steel)). Every visible text node on each
// screen must meet WCAG AA against the background painted under it. There is no allow-list: a failure
// is fixed at its colour. Light mode is out of scope here: its brand ramp (solid fills and brand ink) is held by
// app/light-palette.test.ts, and the editor's light muted text is still being brought in line (color-scheme.md).

test.use({ colorScheme: 'dark', reducedMotion: 'reduce', viewport: { width: 1440, height: 860 } });

function expectAA(report: ContrastReport, screen: string): void {
  test.info().annotations.push({
    type: `contrast: ${screen}`,
    description: `${report.measured} text nodes measured; skipped ${JSON.stringify(report.skipped)}`,
  });
  expect(report.measured, `${screen}: nothing was measured`).toBeGreaterThan(0);
  const lines = report.failures.map(
    (f) => `"${f.text}" ${f.fg} on ${f.bg} = ${f.ratio}:1 (needs ${f.required}) at ${f.where}`,
  );
  expect(lines, `${screen}: text below WCAG AA in dark mode`).toEqual([]);
}

test.describe('Contrast audit, dark mode', () => {
  test('the New Document wizard', async ({ page, pageErrors }) => {
    await darkVisitor(page);
    await page.goto('/new');
    await page.getByText('New Document', { exact: false }).first().waitFor();
    await untilHydrated(page.getByRole('button', { name: /^create$/i }));
    await expect(page.locator('html')).toHaveClass(/dark/);
    expectAA(await auditContrast(page), 'wizard');
    expectNoPageErrors(pageErrors);
  });

  test('the editor, its panels and dialogs', async ({ page, pageErrors, baseURL }) => {
    const owner = await mintSignedGuest(page.request);
    const origin = new URL(baseURL!).origin;
    const id = await seedDocument(page, owner, origin);
    await darkVisitor(page, owner);
    await page.goto(`/document/${id}`);
    await page.locator(CANVAS).waitFor();
    await expect(page.getByRole('img', { name: /Spinner/ }).first()).toBeVisible();
    expectAA(await auditContrast(page), 'editor with its default panels');

    await page
      .getByRole('img', { name: /Spinner/ })
      .first()
      .click();
    expectAA(await auditContrast(page), 'editor, a shape selected');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Application settings' }).click();
    await page.getByRole('dialog').first().waitFor();
    expectAA(await auditContrast(page), 'Settings dialog');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: /^Share$/ }).click();
    const share = page.getByRole('dialog', { name: 'Share This Document' });
    // The copy-out switch is dimmed while its setting is read; the audit measures the settled dialog.
    await expect(share.getByRole('switch', { name: /Can Download, Print and Copy/ })).toBeEnabled();
    expectAA(await auditContrast(page), 'Share dialog');
    await page.keyboard.press('Escape');

    // Report a Bug (docs/specs/004-interface-design/report-a-bug-entries.md), with What's Attached open.
    await page.locator('[data-bug-report-entry][aria-label="Report a Bug"]').click();
    const report = page.getByRole('dialog', { name: 'Report a Bug' });
    await report.getByText("What's Attached").click();
    expectAA(await auditContrast(page), 'Report a Bug dialog');
    await page.keyboard.press('Escape');
    expectNoPageErrors(pageErrors);
  });

  test('the Join dialog a share link opens', async ({ page, browser, baseURL }) => {
    const owner = await mintSignedGuest(page.request);
    const origin = new URL(baseURL!).origin;
    const id = await seedDocument(page, owner, origin);
    const code = await shareLink(page, owner, origin, id);
    const visitor = await freshDarkPage(browser);
    await visitor.goto(`/document/shared?s=${code}`);
    await visitor.getByRole('button', { name: /^join$/i }).waitFor();
    expectAA(await auditContrast(visitor), 'Join dialog');
    await visitor.context().close();
  });

  // Home as a returning owner meets it (the document they opened in Jump Back In), then My
  // documents, which lists it as a row.
  for (const design of ['split', 'classic'] as const) {
    test(`the Explorer in ${design}`, async ({ page, pageErrors, baseURL }) => {
      // Signed, so the identity holds across the two page loads.
      const owner = await mintSignedGuest(page.request);
      await seedOpenedDocument(page, owner, new URL(baseURL!).origin);
      await darkVisitor(page, owner);
      await page.goto(`/explorer/home?design=${design}`);
      const home = { split: documentRow, classic: jumpBackIn }[design];
      await home(page, 'Contrast').first().waitFor();
      expectAA(await auditContrast(page), `Explorer Home, ${design}`);

      await page.goto('/explorer/all');
      await documentRow(page, 'Contrast').first().waitFor();
      expectAA(await auditContrast(page), `Explorer, Documents, ${design}`);
      expectNoPageErrors(pageErrors);
    });
  }
});
