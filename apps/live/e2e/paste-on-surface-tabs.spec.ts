import { expect, expectNoPageErrors, openStartBlank, pageOwnerHeaders, test } from './fixtures';

// docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state": the canvas's paste listens only while a
// canvas tab shows. A paste on a text document tab, with the focus outside its editor, is never the canvas's: it must
// not claim the event, nor drop the canvas's copied elements into the text document's tab.

type PasteLog = { __pasteClaimed: boolean[] };

test('a text document tab leaves a paste outside its editor alone', async ({
  page,
  context,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openStartBlank(page);
  const canvas = page.locator('[data-canvas-a11y-root]');
  await canvas.waitFor();
  const box = (await canvas.boundingBox())!;
  // A rectangle, selected and copied.
  await page.keyboard.press('r');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('[data-element-id]')).toHaveCount(1);
  // A drawn rectangle opens for typing: Escape ends that, and a press selects it.
  await page.keyboard.press('Escape');
  await page.locator('[data-element-id]').first().click();
  await page.keyboard.press('ControlOrMeta+c');

  await page.locator('[data-document-group]').getByRole('button', { name: 'Add tab' }).click();
  await page.getByRole('menuitem', { name: 'Text document' }).click();
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible({
    timeout: 30_000,
  });
  // A listener added after the editor's sees whether anyone claimed the paste.
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    const log = window as unknown as PasteLog;
    log.__pasteClaimed = [];
    window.addEventListener('paste', (e) => log.__pasteClaimed.push(e.defaultPrevented));
  });
  await page.keyboard.press('ControlOrMeta+v');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as PasteLog).__pasteClaimed))
    .toEqual([false]);

  // Nothing landed in the text document's tab.
  const headers = await pageOwnerHeaders(page);
  const textTabElements = () =>
    page.evaluate(async (headers) => {
      const id = location.pathname.split('/').filter(Boolean).pop()!;
      const doc = (await (await fetch(`/api/documents/${id}`, { headers })).json()) as {
        document: { tabs: { id: string }[] };
      };
      const tabId = doc.document.tabs[1]!.id;
      const got = (await (
        await fetch(`/api/documents/${id}/tabs/${tabId}`, { headers })
      ).json()) as {
        tab: { elements?: unknown[] };
      };
      return (got.tab.elements ?? []).length;
    }, headers);
  await page.waitForTimeout(2_000);
  expect(await textTabElements()).toBe(0);

  // Back on the diagram tab the canvas's paste works: the same paste drops a copy.
  await page
    .locator('[data-document-group] [data-active-tab-segment]')
    .getByRole('button', { name: /all tabs/ })
    .click();
  await page.getByRole('dialog', { name: 'Tabs' }).getByText('Tab 1', { exact: true }).click();
  await canvas.waitFor();
  await expect(page.locator('[data-element-id]')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.locator('[data-element-id]')).toHaveCount(2);
  expectNoPageErrors(pageErrors);
});
