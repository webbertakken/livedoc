// Throwaway (plan 0019 Phase 19 box 2): each corpus file opened in LiveDoc, its PDF downloaded, for layout-compare.mjs.
import { readdirSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { expect, test } from '../fixtures';
import { officeMenuItem, textDocumentFileChooser } from './office-menus';

const CORPUS = join(import.meta.dirname, '../../../../packages/text-documents/corpus');
const OUT = '/home/webber/Repositories/livedoc/plans/td-tools/layout';
const files = ['libreoffice', 'word', 'google'].flatMap((maker) =>
  readdirSync(join(CORPUS, maker))
    .filter((f) => /\.(odt|fodt|docx)$/.test(f) && !f.startsWith('encrypted') && !/-source\./.test(f))
    .map((f) => join(maker, f)),
);

test.use({ colorScheme: 'light' });
for (const rel of files)
  test(`layout of ${rel}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/new?kind=text-document');
    await page.waitForURL(/\/document\//);
    await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
    const chooser = await textDocumentFileChooser(page);
    await chooser.setFiles(join(CORPUS, rel));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(basename(rel, extname(rel)), { timeout: 30_000 });
    await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
    const ok = page.getByRole('dialog').getByRole('button', { name: 'OK' });
    if (await ok.isVisible().catch(() => false)) await ok.click();
    await page.locator('[data-page-sheet="2"]').scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(OUT, `${rel.replace(/[/.]/g, '_')}.screen.png`) });
    const item = await officeMenuItem(page, ['File', 'Download', 'PDF document (.pdf)']);
    const [download] = await Promise.all([page.waitForEvent('download'), item.click()]);
    await download.saveAs(join(OUT, `${rel.replace(/[/.]/g, '_')}.livedoc.pdf`));
  });
