import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';

// Locked tabs (docs/specs/006-document/locked-tabs.md) outside the canvas: a locked text document takes no writing from
// its owner or an Editor by link, who are told why, and takes it again after Unlock Tab; a locked Board offers no card.

const BODY = '[role="textbox"][aria-label="Document body"]';
const READY = '[data-text-document-surface="ready"]';
const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';

const lockTab = async (page: Page) => {
  await page.getByRole('button', { name: 'Tab menu' }).click();
  await page.getByRole('button', { name: 'Lock Tab', exact: true }).click();
  await page.keyboard.press('Escape');
};
const addTab = async (page: Page, kind: string) => {
  await page.getByRole('button', { name: 'Add tab', exact: true }).click();
  await page.getByRole('menuitem', { name: kind, exact: true }).click();
};
const write = async (page: Page, words: string) => {
  await page.locator(BODY).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(words);
};

test('a locked text document changes for nobody until it is unlocked', async ({
  page,
  browser,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/new?kind=text-document');
  await expect(page.locator(READY)).toBeVisible();
  await addTab(page, 'Text document');
  await expect(page.getByRole('button', { name: /all tabs \(2\)/ })).toBeVisible();
  await expect(page.locator(READY)).toBeVisible();
  await write(page, 'Agreed.');
  await expect(page.locator(BODY)).toHaveText('Agreed.');

  const id = new URL(page.url()).pathname.split('/')[2]!;
  const headers = { ...(await pageOwnerHeaders(page)), Origin: baseURL! };
  const share = await page.request.post(`${apiBase}/documents/${id}/share`, {
    headers,
    data: { role: 'edit' },
  });
  const { link } = (await share.json()) as { link: { code: string } };
  const read = await page.request.get(`${apiBase}/documents/${id}`, { headers });
  const { document } = (await read.json()) as { document: { tabs: { id: string }[] } };
  const context = await browser.newContext({ baseURL: baseURL!, colorScheme: 'dark' });
  const editor = await context.newPage();
  await editor.goto(`/document/shared?s=${link.code}&t=${document.tabs[1]!.id}`);
  const enter = editor.getByRole('button', { name: /^join$/i });
  await expect(enter.or(editor.locator(READY)).first()).toBeVisible();
  if (await enter.isVisible()) await enter.click();
  await expect(editor.locator(BODY)).toHaveText('Agreed.');

  await lockTab(page);
  for (const person of [page, editor]) {
    await expect(person.getByRole('button', { name: 'Mode: Locked' })).toBeVisible();
    await write(person, ' Changed.');
    await expect(person.locator(BODY)).toHaveText('Agreed.');
  }

  await page.getByRole('button', { name: 'Mode: Locked' }).click();
  await page.getByRole('menuitem', { name: 'Unlock Tab' }).click();
  await expect(editor.getByRole('button', { name: 'Mode: Editing' })).toBeVisible();
  await write(editor, ' Again.');
  await expect(page.locator(BODY)).toHaveText('Agreed. Again.');
  await context.close();
  expectNoPageErrors(pageErrors);
});

test('a locked Board offers no card, and offers them again unlocked', async ({ page }) => {
  await page.goto('/new?kind=text-document');
  await expect(page.locator(READY)).toBeVisible();
  await addTab(page, 'Board');
  await page.getByText('Kanban', { exact: true }).first().click();
  const add = page.getByRole('button', { name: /^Add (card|your first card)$/ }).first();
  await expect(add).toBeVisible();
  await lockTab(page);
  await expect(add).toBeHidden();
  await page.getByRole('button', { name: 'Tab menu' }).click();
  await page.getByRole('button', { name: 'Unlock Tab', exact: true }).click();
  await expect(add).toBeVisible();
});
