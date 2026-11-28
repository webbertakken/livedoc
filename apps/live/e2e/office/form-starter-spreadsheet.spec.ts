import { createInMode, expect, expectNoPageErrors, test } from '../fixtures';

// A starter that answers into a sheet (plan 0020 Phase 14 box 4; docs/specs/029-sheets/plan-links.md "Form
// responses"): Start Planning's Feedback makes a spreadsheet "Feedback Responses", connects the form, and the Form
// tab answers into it; no Sheet tab is made.

test.use({ colorScheme: 'dark', launchOptions: { args: ['--mute-audio'] } });

test('Feedback answers into a new spreadsheet of its own', async ({
  page,
  pageErrors,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await createInMode(page, 'plan');
  const start = page.getByRole('region', { name: 'Start Planning' });
  await start
    .getByRole('navigation', { name: 'Categories' })
    .getByRole('button', { name: /^Forms/ })
    .click();
  await start.getByRole('button', { name: /^Feedback:/ }).click();
  await expect(start).toBeHidden({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Form Settings' }).first().click();
  const goesTo = page.getByRole('tabpanel', { name: 'Responses Go To' });
  await expect(goesTo).toContainText(
    'Each response becomes a row on Form Responses 1 · Feedback Responses',
    { timeout: 20_000 },
  );
  await page.screenshot({
    path: testInfo.outputPath('feedback-starter.png'),
    animations: 'disabled',
  });
  await page.keyboard.press('Escape');
  // One tab: the Form tab, no Sheet tab after it.
  await expect(page.locator('[data-active-tab-segment]')).toContainText('Feedback');
  expectNoPageErrors(pageErrors);
});
