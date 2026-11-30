import { expect, expectNoPageErrors, test } from './fixtures';

// Pasting into a text document (docs/specs/016-platform/trusted-types.md, "ProseMirror"): the editor parses the
// clipboard's HTML through its own ProseMirrorClipboard policy. It used to ask the page's `default` policy first, which
// refuses HTML, so a rich paste from anywhere (a web page, another document) pasted nothing and logged a refusal. Only
// a real page with the enforced header shows it, hence an end-to-end test.
const BODY = '[role="textbox"][aria-label="Document body"]';

test('a rich paste into a text document keeps its text and formatting', async ({
  page,
  pageErrors,
}) => {
  await page.goto('/new?kind=text-document');
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible({
    timeout: 30_000,
  });
  const body = page.locator(BODY);
  await body.click();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData(
      'text/html',
      '<meta charset="utf-8"><p>Pasted <strong>in bold</strong> and <em>italic</em></p>',
    );
    data.setData('text/plain', 'Pasted in bold and italic');
    document.activeElement?.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  });
  await expect(body).toContainText('Pasted in bold and italic');
  await expect(body.getByText('in bold', { exact: true })).toHaveCSS('font-weight', '700');
  await expect(body.getByText('italic', { exact: true })).toHaveCSS('font-style', 'italic');
  expectNoPageErrors(pageErrors);
});
