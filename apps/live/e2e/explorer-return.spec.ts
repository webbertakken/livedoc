import type { Page } from '@playwright/test';
import { apiBase, darkVisitor } from './audit-screens';
import { expect, expectNoPageErrors, mintSignedGuest, ownerHeaders, test } from './fixtures';

// Going back from a document lands on the Explorer place it was opened from (docs/specs/013-workspace/
// explorer-structure.md "Back"): by the editor's Back and the browser's alike, and a document opened directly goes
// back to its own folder.

type Seeded = { folderId: string; inFolder: string; elsewhere: string };

async function seed(page: Page, owner: string, origin: string): Promise<Seeded> {
  const headers = ownerHeaders(owner, { Origin: origin, 'Content-Type': 'application/json' });
  const post = async (path: string, data: unknown) => {
    const res = await page.request.post(`${apiBase}${path}`, { headers, data });
    expect(res.ok(), `seeding ${path} failed: ${res.status()}`).toBe(true);
  };
  const folderId = crypto.randomUUID();
  const otherFolder = crypto.randomUUID();
  await post('/folders', { id: folderId, name: 'Contracts' });
  await post('/folders', { id: otherFolder, name: 'Archive' });
  const doc = async (name: string, folder: string) => {
    const id = crypto.randomUUID();
    await post('/documents', {
      id,
      name,
      folderId: folder,
      tabs: [{ id: crypto.randomUUID(), name: 'Tab 1', elements: [] }],
      intent: { mode: 'diagram' },
    });
    return id;
  };
  return {
    folderId,
    inFolder: await doc('Lease', folderId),
    elsewhere: await doc('Old lease', otherFolder),
  };
}

const back = (page: Page) => page.getByRole('link', { name: 'Back to the Explorer' });
const folderAddress = (id: string) => new RegExp(`/explorer/folder/?\\?id=${id}$`);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
});

test('Back from a document opened in a folder lands on that folder, by the editor and the browser', async ({
  page,
  pageErrors,
  baseURL,
}) => {
  const owner = await mintSignedGuest(page.request);
  await darkVisitor(page, owner);
  const s = await seed(page, owner, new URL(baseURL!).origin);

  await page.goto(`/explorer/folder?id=${s.folderId}`);
  await page.getByRole('link', { name: 'Lease', exact: true }).first().dblclick();
  await expect(page).toHaveURL(new RegExp(`/document/${s.inFolder}`));
  await expect(back(page)).toHaveAttribute('href', folderAddress(s.folderId));
  await page.screenshot({ path: test.info().outputPath('explorer-return-editor-dark.png') });

  // The editor's Back.
  await back(page).click();
  await expect(page).toHaveURL(folderAddress(s.folderId));
  await expect(page.getByRole('heading', { name: 'Contracts' }).first()).toBeVisible();

  // The browser's Back, and a reload, agree.
  await page.getByRole('link', { name: 'Lease', exact: true }).first().dblclick();
  await expect(page).toHaveURL(new RegExp(`/document/${s.inFolder}`));
  await page.goBack();
  await expect(page).toHaveURL(folderAddress(s.folderId));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Contracts' }).first()).toBeVisible();
  expectNoPageErrors(pageErrors);
});

test("Back from a document opened directly lands on the document's own folder", async ({
  page,
  pageErrors,
  baseURL,
}) => {
  const owner = await mintSignedGuest(page.request);
  await darkVisitor(page, owner);
  const s = await seed(page, owner, new URL(baseURL!).origin);

  // A fresh tab: no Explorer place shown in it yet.
  await page.goto(`/document/${s.elsewhere}`);
  const archive = await page.request.get(`${apiBase}/folders`, {
    headers: ownerHeaders(owner, { Origin: new URL(baseURL!).origin }),
  });
  const { folders } = (await archive.json()) as { folders: { id: string; name: string }[] };
  const archiveId = folders.find((f) => f.name === 'Archive')!.id;
  await expect(back(page)).toHaveAttribute('href', folderAddress(archiveId), { timeout: 30_000 });
  await back(page).click();
  await expect(page).toHaveURL(folderAddress(archiveId));
  expectNoPageErrors(pageErrors);
});
