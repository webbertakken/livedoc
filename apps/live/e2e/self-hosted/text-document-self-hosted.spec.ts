import { readFileSync } from 'node:fs';
import { Pictures, readTextDocumentFile } from '@livedoc/text-documents';
import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';
import { officeMenuItem } from '../office/office-menus';
import { solidPng } from '../office/office-pictures';

// A self-host with every optional service off (docs/specs/003-system-architecture/e2e-smoke.md "Self-hosted"): no R2
// bucket, rate limiter, email, AI key, telemetry or sign-in. A text document still works whole there
// (docs/specs/034-text-documents/objects.md "Where the bytes live", "Inserting"): its pictures keep their bytes in the
// state, Search the web and LiveDoc gallery are dimmed, and a download carries every picture.

const BODY = '[role="textbox"][aria-label="Document body"]';

// Every api answer of 500 or more the page received, as `<status> <path>`.
function serverFailures(page: Page): string[] {
  const failures: string[] = [];
  page.on('response', (res) => {
    const url = new URL(res.url());
    if (url.pathname.startsWith('/api/') && res.status() >= 500)
      failures.push(`${res.status()} ${url.pathname}`);
  });
  return failures;
}

test('the stack has every optional service off', async ({ page }) => {
  await page.goto('/new?kind=text-document');
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  const headers = await pageOwnerHeaders(page);
  const answers = await page.evaluate(async (headers) => {
    const read = async (path: string, init?: RequestInit) => {
      const res = await fetch(path, init);
      return { status: res.status, body: await res.json().catch(() => null) };
    };
    return {
      capabilities: await read('/api/capabilities'),
      images: await read('/api/images', { headers }),
      files: await read('/api/files', { headers }),
      telemetry: await read('/api/telemetry/summary'),
    };
  }, headers);
  expect(answers.capabilities.body).toMatchObject({
    aiEnabled: false,
    emailEnabled: false,
    driveMode: 'off',
    filesEnabled: false,
    authEnabled: false,
  });
  expect(answers.images).toEqual({ status: 503, body: { error: 'images_unavailable' } });
  expect(answers.files.status).toBe(503);
  expect(answers.files.body).toMatchObject({ error: 'files_unavailable' });
  expect(answers.telemetry.body).toEqual({ enabled: false });
});

test('a text document works whole, its pictures kept in the document', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  const failures = serverFailures(page);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?kind=text-document');
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  const body = page.locator(BODY);
  await body.click();
  await page.keyboard.type('Kept at home');
  await page.keyboard.press('Shift+Home');
  await page.keyboard.press('ControlOrMeta+B');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('A picture: ');

  // Search the web and LiveDoc gallery store in the gallery: dimmed, with why.
  for (const item of ['Search the web', 'LiveDoc gallery']) {
    const dimmed = await officeMenuItem(page, ['Insert', 'Image', item]);
    await expect(dimmed).toHaveAttribute('aria-disabled', 'true');
    await expect(dimmed).toContainText('Unavailable');
    if (item === 'Search the web') {
      await page.waitForTimeout(400);
      await page.screenshot({ path: test.info().outputPath('insert-image-self-hosted.png') });
    }
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  }
  await body.click();
  await page.keyboard.press('ControlOrMeta+End');

  // Upload from computer: placed, its bytes in the document.
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    (await officeMenuItem(page, ['Insert', 'Image', 'Upload from computer'])).click(),
  ]);
  await chooser.setFiles({
    name: 'teal.png',
    mimeType: 'image/png',
    buffer: solidPng(240, 120, [0, 128, 128]),
  });
  const pictures = body.locator('.text-document-picture img');
  await expect(pictures).toHaveCount(1);
  await page.keyboard.press('ArrowRight');

  // Pasted and dropped picture files: placed the same way.
  const send = async (event: 'paste' | 'drop', rgb: [number, number, number]) => {
    const base64 = solidPng(60, 60, rgb).toString('base64');
    // Dropped at the end of the last line, where the caret already is.
    await body.evaluate(
      (target, { base64, event }) => {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const data = new DataTransfer();
        data.items.add(new File([bytes], `${event}.png`, { type: 'image/png' }));
        const box = target.querySelector('p:last-of-type')!.getBoundingClientRect();
        target.dispatchEvent(
          event === 'paste'
            ? new ClipboardEvent('paste', { clipboardData: data, bubbles: true })
            : new DragEvent('drop', {
                dataTransfer: data,
                bubbles: true,
                cancelable: true,
                clientX: box.right - 2,
                clientY: box.bottom - 4,
              }),
        );
      },
      { base64, event },
    );
  };
  await send('paste', [200, 80, 0]);
  await expect(pictures).toHaveCount(2);
  await send('drop', [80, 0, 200]);
  await expect(pictures).toHaveCount(3);
  await expect(page.getByRole('status').filter({ hasText: /picture/i })).toHaveCount(0);

  // Saved and read back: the text, its bold and the three pictures, drawn from the document's own bytes.
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  const heading = body.getByText('Kept at home', { exact: true });
  await expect(heading).toBeVisible();
  expect(await heading.evaluate((el) => getComputedStyle(el).fontWeight)).toBe('700');
  await expect(body.locator('p').last()).toContainText('A picture:');
  await expect(pictures).toHaveCount(3);
  for (const img of await pictures.all())
    await expect
      .poll(() => img.evaluate((e) => (e as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('text-document-self-hosted.png') });

  // Downloaded as Word, after the dialog a new (OpenDocument) document asks: every picture in the file, none left out.
  await (await officeMenuItem(page, ['File', 'Download', 'Microsoft Word (.docx)'])).click();
  const asking = page.getByRole('dialog', { name: 'Download as Word?' });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    asking.getByRole('button', { name: 'Download' }).click(),
  ]);
  const saved = test.info().outputPath('kept.docx');
  await download.saveAs(saved);
  const read = await readTextDocumentFile(new Uint8Array(readFileSync(saved)));
  expect(read.ok).toBe(true);
  if (read.ok) expect(Pictures.ofDocument(read.document)).toHaveLength(3);
  await expect(page.getByText(/left out/i)).toHaveCount(0);

  // The only failing api answers are the gallery's own "not on this deployment".
  expect(failures.filter((f) => !/^503 \/api\/images(\/|$)/.test(f))).toEqual([]);
  expectNoPageErrors(pageErrors);
});
