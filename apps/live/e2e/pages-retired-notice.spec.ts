import { expect, expectNoPageErrors, seedTab, startBlankDocument, test } from './fixtures';

// docs/specs/034-text-documents/migration.md "What a person sees": a document whose article the Pages migration made a
// text document says so once in this browser, and Open it goes to the text document.

test.use({ colorScheme: 'dark' });

test('a migrated article’s notice shows once, and Open it opens its text document', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.goto('/new?kind=text-document');
  await page.waitForURL(/\/document\//);
  const textId = new URL(page.url()).pathname.split('/').filter(Boolean).pop()!;

  await startBlankDocument(page);
  const sourceUrl = page.url();
  await seedTab(page, [], {
    pagesRetired: { articles: [{ title: 'Launch plan', documentId: textId }], otherPages: 1 },
  });
  const notice = page.getByText("Your article 'Launch plan' is now a text document");
  await expect(notice).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pages-retired-notice.png') });

  await page.getByRole('button', { name: 'Open it' }).click();
  await page.waitForURL(new RegExp(`/document/${textId}`));
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();

  // Once in this browser: back on the source document, it says nothing again.
  await page.goto(sourceUrl);
  await page.locator('[data-canvas-a11y-root]').waitFor();
  await page.waitForTimeout(1_000);
  await expect(notice).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});
