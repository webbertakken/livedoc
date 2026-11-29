import { createInMode, expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';

// Plan's starts make a spreadsheet (plan 0020 Phase 14 box 4; docs/specs/029-sheets/plan-links.md "Starts and tours",
// D515): Start Planning's Budget makes a spreadsheet filled from the template and turns the tab into a Dashboard
// whose Spreadsheet slot shows it; a slot's New Spreadsheet makes a blank one in that slot, adding no tab; undo takes
// the link back and the spreadsheet stays.

test.use({ colorScheme: 'dark', launchOptions: { args: ['--mute-audio'] } });

const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';

test('Start Planning’s Budget makes a spreadsheet the tab shows as a Dashboard', async ({
  page,
  pageErrors,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await createInMode(page, 'plan');
  const start = page.getByRole('region', { name: 'Start Planning' });
  await start
    .getByRole('navigation', { name: 'Categories' })
    .getByRole('button', { name: /^Spreadsheets/ })
    .click();
  await start.getByRole('button', { name: /^Budget:/ }).click();

  // The slot shows the spreadsheet's one sheet, named after the template, with its chart.
  const slot = page.getByRole('region', { name: 'Budget · Budget' });
  await expect(slot).toBeVisible({ timeout: 30_000 });
  await expect(slot.getByRole('img', { name: 'Budget · Budget' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open', exact: true })).toBeVisible();
  await expect(start).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath('start-budget.png'), animations: 'disabled' });

  // Undo takes the Dashboard back to Start Planning; the spreadsheet stays in the person's documents.
  await page.keyboard.press('Control+z');
  await expect(page.getByRole('region', { name: 'Start Planning' })).toBeVisible();
  const headers = await pageOwnerHeaders(page);
  const list = await page.request.get(`${apiBase}/documents`, { headers });
  const { documents } = (await list.json()) as { documents: { name: string }[] };
  expect(documents.map((d) => d.name)).toContain('Budget');
  expectNoPageErrors(pageErrors);
});

// docs/specs/029-sheets/templates.md "Where they show": a spreadsheet template picked in the editor's template picker
// makes its spreadsheet and links it from the tab, which holds no Sheet.
test('a spreadsheet template picked on a start makes a spreadsheet the tab shows', async ({
  page,
  pageErrors,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await createInMode(page, 'diagram');
  const search = page.getByRole('textbox', { name: 'Find a template' });
  await search.fill('Budget Planner');
  await page
    .getByRole('button', { name: /^Budget Planner/ })
    .first()
    .click();

  const slot = page.getByRole('region', { name: 'Budget · Budget' });
  await expect(slot).toBeVisible({ timeout: 30_000 });
  await expect(slot.getByRole('img', { name: 'Budget · Budget' })).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('picker-budget.png'),
    animations: 'disabled',
  });
  expectNoPageErrors(pageErrors);
});

test('a slot’s New Spreadsheet makes a blank one in that slot, adding no tab', async ({
  page,
  baseURL,
  pageErrors,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  // A signed owner first (a document made as a person makes one): the Plan document is made through the api.
  await createInMode(page, 'plan');
  const headers = await pageOwnerHeaders(page, { Origin: new URL(baseURL!).origin });
  const planId = `starts-${Date.now()}`;
  const created = await page.request.post(`${apiBase}/documents`, {
    headers,
    data: {
      id: planId,
      name: 'Household',
      tabs: [
        {
          id: `${planId}-t`,
          name: 'Overview',
          kind: 'dashboard',
          opensIn: 'plan',
          elements: [],
          dashboard: { rows: [{ id: 'row1', height: 380, slots: [{ id: 'slot1', span: 12 }] }] },
        },
      ],
    },
  });
  expect(created.status()).toBeLessThan(300);
  await page.goto(`/document/${planId}`);

  await page.getByRole('button', { name: 'Add to Slot' }).click();
  await page.getByRole('button', { name: /^New Spreadsheet/ }).click();
  await page.getByRole('button', { name: 'Add Spreadsheet' }).click();

  const slot = page.getByRole('region', { name: 'Sheet1 · Untitled spreadsheet' });
  await expect(slot).toBeVisible({ timeout: 30_000 });
  // The dashboard stays the open tab (the slot's link adds none: usePlanTabActions' unit test).
  await expect(page.locator('[data-active-tab-segment]')).toContainText('Overview');
  await page.screenshot({ path: testInfo.outputPath('slot-new.png'), animations: 'disabled' });
  expectNoPageErrors(pageErrors);
});
