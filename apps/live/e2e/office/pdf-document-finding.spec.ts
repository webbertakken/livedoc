import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import type { ContentSearchDTO } from '@livedoc/api-schema';
import { protectedPdf, textPdf } from '@livedoc/pdf-documents/testing';
import { apiBase } from '../audit-screens';
import {
  expect,
  expectNoPageErrors,
  guestSigFor,
  mintSignedGuest,
  ownerHeaders,
  test,
  withDocumentsOpen,
  showFilters,
} from '../fixtures';
import { sha256 } from './pdf-document-pages';

// Finding a PDF document (docs/specs/035-pdf-documents/starting-and-finding.md "Finding it"): PDFs is a default folder
// of its own, a PDF that arrives naming no intent lands there by its first tab, the Kind chip finds it as PDF document,
// and its card shows the PDF page glyph until a first page is drawn. Dark first, then light.

type Seeded = { owner: string; headers: Record<string, string> };

async function guest(page: Page, origin: string): Promise<Seeded> {
  const owner = await mintSignedGuest(page.request);
  await page.addInitScript(
    ({ id, sig }) => {
      if (!localStorage.getItem('livedoc:v2:ui-mode'))
        localStorage.setItem('livedoc:v2:ui-mode', 'dark');
      localStorage.setItem('livedoc:v2:name-confirmed', '1');
      localStorage.setItem('livedoc:v2:self-id', id);
      if (sig) localStorage.setItem('livedoc:v2:self-sig', sig);
    },
    { id: owner, sig: guestSigFor(owner) },
  );
  return {
    owner,
    headers: ownerHeaders(owner, { Origin: origin, 'Content-Type': 'application/json' }),
  };
}

async function post(page: Page, s: Seeded, path: string, data: unknown): Promise<void> {
  const res = await page.request.post(`${apiBase}${path}`, { headers: s.headers, data });
  expect(res.ok(), `seeding ${path} failed: ${res.status()}`).toBe(true);
}

// A PDF as an agent or a repository sync makes one: its bytes stored, then a document of one PDF tab, no intent sent.
async function arrivingPdf(
  page: Page,
  s: Seeded,
  name: string,
  make: () => Promise<Uint8Array> = () => textPdf(1),
): Promise<{ id: string; bytes: Uint8Array }> {
  const bytes = await make();
  const blob = sha256(bytes);
  const put = await page.request.put(`${apiBase}/files/${blob}`, {
    headers: { ...s.headers, 'Content-Type': 'application/octet-stream' },
    data: Buffer.from(bytes),
  });
  expect(put.status()).toBe(201);
  const id = crypto.randomUUID();
  const tab = {
    id: crypto.randomUUID(),
    name,
    kind: 'pdf',
    elements: [],
    blob,
    size: bytes.byteLength,
  };
  await post(page, s, '/documents', { id, name, tabs: [tab] });
  return { id, bytes };
}

async function folderOf(page: Page, s: Seeded, id: string): Promise<string | null> {
  const res = await page.request.get(`${apiBase}/documents`, { headers: s.headers });
  const body = (await res.json()) as { documents: { id: string; folderId: string | null }[] };
  return body.documents.find((d) => d.id === id)?.folderId ?? null;
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Explorer' }).first();
const filters = (page: Page) => page.getByRole('group', { name: 'Filters' });
const pane = (page: Page) => page.locator('main section');

test('a PDF lands in PDFs, is found by its Kind, and shows its page glyph', async ({
  page,
  pageErrors,
  baseURL,
}) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1280, height: 800 });
  const s = await guest(page, new URL(baseURL!).origin);
  const papers = crypto.randomUUID();
  await post(page, s, '/folders', { id: papers, name: 'Papers' });
  await post(page, s, '/documents', {
    id: crypto.randomUUID(),
    name: 'Roadmap',
    folderId: papers,
    tabs: [{ id: crypto.randomUUID(), name: 'Tab 1', elements: [] }],
    intent: { mode: 'diagram' },
  });

  // PDFs is offered as every kind's default folder is.
  await withDocumentsOpen(page);
  await page.goto('/explorer/all');
  const row = nav(page).getByRole('treeitem', { name: 'Papers' });
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.locator('[data-tree-row]').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Use as Default for' }).click();
  const entry = page.getByRole('menuitemcheckbox', { name: 'PDFs' });
  await entry.click();
  await expect(entry).toHaveAttribute('aria-checked', 'true');
  await page.screenshot({ path: test.info().outputPath('pdfs-default-dark.png') });
  await page.keyboard.press('Escape');
  await expect(row).toHaveAccessibleDescription('Default folder for new PDFs');

  // An arriving PDF names no intent: its first tab is its kind, so it lands in PDFs.
  const { id: contract } = await arrivingPdf(page, s, 'Contract');
  expect(await folderOf(page, s, contract)).toBe(papers);

  // The Kind chip finds it as PDF document, and nothing else in the folder.
  await page.goto('/explorer/all');
  await showFilters(page);
  await filters(page).getByRole('button', { name: 'Kind, any' }).click();
  const kinds = page.getByRole('listbox', { name: 'Kind' });
  await expect(kinds.getByRole('option', { name: 'PDF document' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('kind-chip-dark.png') });
  await kinds.getByRole('option', { name: 'PDF document' }).click();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/q=kind%3Apdf$/);
  await expect(pane(page).getByRole('link', { name: 'Contract', exact: true })).toBeVisible();
  await expect(pane(page).getByRole('link', { name: 'Roadmap', exact: true })).toHaveCount(0);

  // Never opened, so no page has been drawn: its card in Classic shows the PDF page glyph.
  await page.goto('/explorer/all?design=classic&q=kind%3Apdf');
  await page.getByRole('button', { name: 'Card view' }).click();
  const card = page.locator(`[data-explorer-document="${contract}"]`).first();
  const glyph = card.locator('[data-thumbnail-glyph="pdf"]');
  await expect(glyph).toBeVisible({ timeout: 30_000 });
  await expect(glyph).toContainText('PDF');
  await card.screenshot({ path: test.info().outputPath('pdf-card-glyph-dark.png') });

  await page.evaluate(() => localStorage.setItem('livedoc:v2:ui-mode', 'light'));
  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  await expect(glyph).toBeVisible({ timeout: 30_000 });
  await card.screenshot({ path: test.info().outputPath('pdf-card-glyph-light.png') });
  await page.screenshot({ path: test.info().outputPath('kind-pdf-light.png') });
  expectNoPageErrors(pageErrors);
});

// The row's menu adds Download: a PDF nobody changed leaves byte for byte as it came (files-print-and-sync.md
// "Downloading").
test("a PDF row's menu downloads the PDF, unchanged byte for byte", async ({
  page,
  pageErrors,
  baseURL,
}) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1280, height: 800 });
  const s = await guest(page, new URL(baseURL!).origin);
  const { id: contract, bytes: sent } = await arrivingPdf(page, s, 'Contract');

  await page.goto('/explorer/all');
  const row = page.locator(`[data-explorer-document="${contract}"]`).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.click({ button: 'right' });
  const download = page.getByRole('menuitem', { name: 'Download' });
  await expect(download).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('row-download-dark.png') });
  const saving = page.waitForEvent('download');
  await download.click();
  const saved = await saving;
  expect(saved.suggestedFilename()).toBe('Contract.pdf');
  const bytes = readFileSync(await saved.path());
  expect(sha256(bytes)).toBe(sha256(sent));
  expectNoPageErrors(pageErrors);
});

// Content search finds a PDF by the text of its pages, once the room has read its stored file, and names the page
// (docs/specs/013-workspace/content-search.md "What is searched", "What it answers").
test('content search finds a PDF by its page text and names the page', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const s = await guest(page, new URL(baseURL!).origin);
  const { id } = await arrivingPdf(page, s, 'Contract');
  const search = async () => {
    const res = await page.request.get(
      `${apiBase}/search/content?q=${encodeURIComponent('brown fox')}`,
      {
        headers: s.headers,
      },
    );
    expect(res.ok()).toBe(true);
    return (await res.json()) as ContentSearchDTO;
  };
  await expect
    .poll(async () => (await search()).matches.map((m) => m.documentId), {
      timeout: 150_000,
      intervals: [5_000],
    })
    .toContain(id);
  const match = (await search()).matches.find((m) => m.documentId === id)!;
  expect(match).toMatchObject({ tabName: 'Contract', page: 1 });
  expect(match.snippet.text).toContain('brown fox');
});

// The Details view shows a PDF's pages, and the glyph a protected PDF's lock, once its room has read its stored file
// (starting-and-finding.md "Finding it").
test("Details counts a PDF's pages, and a protected PDF's glyph has a lock", async ({
  page,
  pageErrors,
  baseURL,
}) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1280, height: 800 });
  const s = await guest(page, new URL(baseURL!).origin);
  const { id: contract } = await arrivingPdf(page, s, 'Contract');
  const { id: locked } = await arrivingPdf(page, s, 'Locked', () =>
    protectedPdf({ userPassword: 'secret', ownerPassword: 'owner' }),
  );
  const summarised = async () => {
    const res = await page.request.get(`${apiBase}/documents`, { headers: s.headers });
    const body = (await res.json()) as {
      documents: { id: string; pdf?: { pages: number; protected?: true } }[];
    };
    return Object.fromEntries(body.documents.map((d) => [d.id, d.pdf ?? null]));
  };
  await expect
    .poll(summarised, { timeout: 150_000, intervals: [5_000] })
    .toEqual({ [contract]: { pages: 1 }, [locked]: { pages: 0, protected: true } });

  // The preview says it too.
  await page.goto('/explorer/all');
  const preview = page.getByRole('complementary', { name: 'Preview' });
  await page.locator('[data-list]').getByRole('link', { name: 'Locked', exact: true }).click();
  await expect(preview).toContainText('Protected by a password');
  await page.locator('[data-list]').getByRole('link', { name: 'Contract', exact: true }).click();
  await expect(preview).toContainText('1 page');

  // Classic's Details view and cards.
  await page.goto('/explorer/all?design=classic');
  await page.getByRole('button', { name: 'Details view' }).click();
  const row = page.getByRole('row').filter({ hasText: 'Contract' });
  await expect(row).toContainText('1 page (');
  await expect(
    page.getByRole('row').filter({ hasText: 'Locked' }).getByText('Protected'),
  ).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('details-pdf-dark.png') });

  await page.getByRole('button', { name: 'Card view' }).click();
  const card = page.locator(`[data-explorer-document="${locked}"]`).first();
  await expect(card.locator('[data-pdf-glyph-mark="lock"]')).toBeVisible({ timeout: 30_000 });
  await expect(card.getByText('Protected')).toBeVisible();
  await card.screenshot({ path: test.info().outputPath('pdf-card-protected-dark.png') });
  await page.evaluate(() => localStorage.setItem('livedoc:v2:ui-mode', 'light'));
  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  await expect(card.locator('[data-pdf-glyph-mark="lock"]')).toBeVisible({ timeout: 30_000 });
  await card.screenshot({ path: test.info().outputPath('pdf-card-protected-light.png') });
  expectNoPageErrors(pageErrors);
});
