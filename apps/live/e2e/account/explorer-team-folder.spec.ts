import { expect, expectNoPageErrors, test } from '../fixtures';
import { signIn } from './sign-in';

// A team's own page (docs/specs/013-workspace/folders.md "The place's own menu", explorer-selection.md "The model"): the
// column headers of its documents card make a folder, and what is ticked is dragged into it and leaves the list.

test('documents ticked in a team’s card are dragged into a folder made there', async ({
  page,
  pageErrors,
  baseURL,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.addInitScript(() => {
    localStorage.setItem('livedoc:v2:ui-mode', 'dark');
    localStorage.setItem('livedoc:v2:name-confirmed', '1');
    localStorage.setItem('livedoc:v2:explorer-design', 'classic');
    localStorage.setItem('livedoc:explorer-view', 'details');
  });
  const pat = await signIn(page.context(), { baseURL: baseURL!, name: 'Pat Lane' });
  const headers = await pat.apiHeaders();
  const post = async (path: string, data: unknown) => {
    const res = await page.request.post(`/api${path}`, { headers, data });
    expect(res.ok(), `seeding ${path} failed: ${res.status()}`).toBe(true);
  };
  const teamId = crypto.randomUUID();
  await post('/teams', { id: teamId, name: 'Atlas' });
  for (const name of ['Alpha', 'Bravo', 'Charlie', 'Delta'])
    await post('/documents', {
      id: crypto.randomUUID(),
      name,
      teamId,
      folderId: null,
      tabs: [{ id: crypto.randomUUID(), name: 'Tab 1', elements: [] }],
    });

  await page.goto(`/explorer/team?id=${teamId}`);
  const card = page.getByRole('table', { name: 'Folders and documents' });
  const documents = card.locator('[data-explorer-document]');
  await expect(documents).toHaveCount(4, { timeout: 30_000 });
  for (const name of ['Alpha', 'Bravo', 'Charlie']) {
    await documents.filter({ hasText: name }).hover();
    await page.getByRole('checkbox', { name: `Select ${name}` }).check();
  }
  await card.getByRole('button', { name: /^Name/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'New Folder' }).click();
  await card.getByRole('textbox', { name: 'Rename New folder' }).fill('Paid');
  await page.keyboard.press('Enter');
  await documents
    .filter({ hasText: 'Bravo' })
    .dragTo(card.getByRole('row').filter({ hasText: 'Paid' }));
  await expect(page.getByText('3 documents moved to “Paid”')).toBeVisible();
  await expect(documents).toHaveCount(1);
  expectNoPageErrors(pageErrors);
});
