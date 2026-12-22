import { FIXTURE_LINE, labelledPdf, taggedPdf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { dropPdf, pageOneDrawn } from './pdf-document-pages';

// A PDF's pages for assistive technology (docs/specs/035-pdf-documents/accessibility.md "The accessible tree"): one
// landmark a page, named with the file's label where it gives one; a page near view reads the file's tags where they
// cover it, else its text as paragraphs.

test('a PDF’s page reads its text as paragraphs to assistive technology', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Field guide.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  const first = page.getByRole('region', { name: 'Page 1 of 2', exact: true });
  await expect(first).toMatchAriaSnapshot(`
    - region "Page 1 of 2":
      - paragraph: ${FIXTURE_LINE}
      - paragraph: Page 1
  `);

  expectNoPageErrors(pageErrors);
});

test('a PDF’s page landmark carries the label the file gives it', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Labelled.pdf', labelledPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await expect(page.getByRole('region', { name: 'Page 1 of 3 (i)', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Page 3 of 3 (A-1)', exact: true })).toBeAttached();

  expectNoPageErrors(pageErrors);
});

test('a tagged PDF’s page reads its headings, list, table and figure from the file’s tags', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 1800 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Annual report.pdf', taggedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  // The tags' order, not the order the page draws them in; the page number, an artifact, is not read.
  await expect(page.getByRole('region', { name: 'Page 1 of 2', exact: true })).toMatchAriaSnapshot(`
    - region "Page 1 of 2":
      - heading "Annual report" [level=1]
      - paragraph: The year began quietly and ended with a record.
      - list:
        - listitem: 1. Plant more trees
      - table:
        - row:
          - columnheader "Name"
          - columnheader "Score"
        - row:
          - cell "Ada"
          - cell "9"
      - img "A red square"
  `);
  // A line no tag reaches: the page reads from geometry, so nothing is left out.
  await expect(page.getByRole('region', { name: 'Page 2 of 2', exact: true })).toMatchAriaSnapshot(`
    - region "Page 2 of 2":
      - paragraph: Tagged words
      - paragraph: Words no tag reaches
  `);

  expectNoPageErrors(pageErrors);
});

// opening.md "Refusals": one page the engine cannot draw is refused in its own frame while the rest read on, and Try
// again draws it once more. The engine's answers for page two's pictures are made empty while `__pdfFailPageTwo` holds.
test('a PDF’s page that cannot be drawn is refused alone, and Try again draws it', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const flags = window as unknown as { __pdfFailPageTwo: boolean };
    flags.__pdfFailPageTwo = true;
    const Real = window.Worker;
    window.Worker = class extends Real {
      private failing = new Set<number>();
      override postMessage(message: unknown, transfer?: unknown) {
        const asked = message as { id?: number; method?: string; args?: unknown[] };
        if (flags.__pdfFailPageTwo && asked.method === 'drawPage' && asked.args?.[0] === 1)
          this.failing.add(asked.id!);
        super.postMessage(message, transfer as Transferable[]);
      }
      override set onmessage(handler: ((event: MessageEvent) => void) | null) {
        super.onmessage = handler
          ? (event: MessageEvent) => {
              const id = (event.data as { id?: number }).id;
              if (id === undefined || !this.failing.delete(id)) return handler(event);
              handler({ data: { id, ok: true, value: null, held: 0 } } as MessageEvent);
            }
          : null;
      }
      override get onmessage() {
        return super.onmessage;
      }
    };
  });
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Field guide.pdf', await textPdf(3));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  const second = page.getByRole('region', { name: 'Page 2 of 3', exact: true });
  await second.scrollIntoViewIfNeeded();
  await expect(second.getByText('This page couldn’t be drawn.')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-pdf-page="1"]')).toHaveAttribute('data-pdf-page-drawn', 'true');
  await page.screenshot({ path: test.info().outputPath('pdf-page-refused-dark.png') });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.screenshot({ path: test.info().outputPath('pdf-page-refused-light.png') });
  await page.emulateMedia({ colorScheme: 'dark' });

  await page.evaluate(() => {
    (window as unknown as { __pdfFailPageTwo: boolean }).__pdfFailPageTwo = false;
  });
  await second.getByRole('button', { name: 'Try again' }).click();
  await expect(second.getByText('This page couldn’t be drawn.')).toHaveCount(0);
  await expect(page.locator('[data-pdf-page="2"]')).toHaveAttribute('data-pdf-page-drawn', 'true');

  expectNoPageErrors(pageErrors);
});
