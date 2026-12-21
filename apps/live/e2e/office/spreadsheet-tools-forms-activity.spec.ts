import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// Tools › Create a New Form and Tools › Activity Dashboard (plan 0020 Phase 12 box 5; docs/specs/029-sheets/
// settings.md "Create a New Form", "Activity Dashboard"): the person who typed is listed by their last edit, and a new
// form is made in its own document, its sheet "Form Responses 1" added after the last and wearing the form mark, the
// two connected, and the form opened in a new browser tab.

const READY = '[data-spreadsheet-surface="ready"]';
const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';

test.use({ colorScheme: 'dark', launchOptions: { args: ['--mute-audio'] } });

async function typeAt(page: Page, ref: string, text: string) {
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill(ref);
  await nameBox.press('Enter');
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
}

async function api(page: Page, path: string): Promise<unknown> {
  const headers = await pageOwnerHeaders(page, { Origin: new URL(page.url()).origin });
  const res = await page.request.get(`${apiBase}${path}`, { headers });
  expect(res.ok()).toBe(true);
  return res.json();
}

test('lists who edited, then makes a form whose responses land in a new sheet', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  const id = new URL(page.url()).pathname.split('/')[2]!;
  await typeAt(page, 'A1', 'pear');
  await expect
    .poll(async () => JSON.stringify(await api(page, `/documents/${id}/sheets`)))
    .toContain('pear');

  // Tools › Activity Dashboard: the editor, by their last edit; nothing of views.
  await (await officeMenuItem(page, ['Tools', 'Activity Dashboard'])).click();
  const dashboard = page.getByRole('dialog', { name: 'Activity Dashboard' });
  await expect(dashboard.getByRole('heading', { name: 'Editors' })).toBeVisible();
  const editors = dashboard.getByRole('listitem');
  await expect(editors).toHaveCount(1);
  await expect(editors.first()).toContainText(/Last edited (just now|1 minute ago)/);
  await expect(dashboard).not.toContainText(/view/i);
  await page.screenshot({ path: test.info().outputPath('spreadsheet-activity-dashboard.png') });
  await page.keyboard.press('Escape');
  await expect(dashboard).toHaveCount(0);

  // Tools › Create a New Form: the form opens in a new browser tab, the sheet shows here.
  const opened = page.context().waitForEvent('page');
  await (await officeMenuItem(page, ['Tools', 'Create a New Form'])).click();
  const formTab = await opened;
  await formTab.waitForURL(/\/document\//, { timeout: 60_000 });
  const formId = new URL(formTab.url()).pathname.split('/')[2]!;
  const sheetTab = page.getByRole('tab', { name: 'Form Responses 1, takes responses from a form' });
  await expect(sheetTab).toBeVisible();
  await expect(sheetTab).toHaveAttribute('aria-selected', 'true');

  // The form's document answers into that sheet, and the spreadsheet lists the connection.
  const { document } = (await api(formTab, `/documents/${formId}`)) as {
    document: { name: string; tabs: { id: string; kind: string }[] };
  };
  expect(document.name).toBe('Untitled Form');
  expect(document.tabs[0]!.kind).toBe('form');
  const { tab } = (await api(formTab, `/documents/${formId}/tabs/${document.tabs[0]!.id}`)) as {
    tab: { form?: { sheet?: { documentId: string } } };
  };
  expect(tab.form?.sheet?.documentId).toBe(id);
  const sheets = (await api(page, `/documents/${id}/sheets`)) as {
    sheets: { id: string; title: string }[];
    workbook: { forms?: { documentId: string; sheetId: string }[] };
  };
  const made = sheets.sheets.find((s) => s.title === 'Form Responses 1')!;
  expect(sheets.workbook.forms).toEqual(
    expect.arrayContaining([expect.objectContaining({ documentId: formId, sheetId: made.id })]),
  );
  await page.screenshot({ path: test.info().outputPath('spreadsheet-new-form-sheet.png') });
  await formTab.close();

  // Tools › Manage Form (settings.md "Manage Form", D821), on the open sheet's form: Edit Form opens its document at
  // its Form tab; Send Form says an unpublished form has no link yet.
  const editing = page.context().waitForEvent('page');
  await (await officeMenuItem(page, ['Tools', 'Manage Form', 'Edit Form'])).click();
  const edited = await editing;
  await edited.waitForURL(new RegExp(`/document/${formId}`), { timeout: 60_000 });
  await edited.close();
  await (await officeMenuItem(page, ['Tools', 'Manage Form', 'Send Form'])).click();
  await expect(page.getByText('This form isn’t published yet.')).toBeVisible();
  expectNoPageErrors(pageErrors);
});
