import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from '../office/office-menus';
import { signIn } from './sign-in';

// A spreadsheet's notification rules (docs/specs/029-sheets/settings.md "Notification rules"): signed in, where email
// is configured, Tools › Notification Settings › Notification Rules reads the person's rules for this spreadsheet and
// the address they email, keeps a choice on Save and reads it back after a reload; Cancel keeps nothing; Comment
// Notifications open Settings at Notifications (D569).

const READY = '[data-spreadsheet-surface="ready"]';

test.use({ colorScheme: 'dark', viewport: { width: 1440, height: 900 } });

test('a spreadsheet’s notification rules are chosen and kept', async ({
  page,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem('livedoc:v2:name-confirmed', '1'));
  const { email } = await signIn(page.context(), { baseURL: baseURL!, name: 'Ann Tester' });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible({ timeout: 30_000 });

  // None to start, and the account's address.
  await (
    await officeMenuItem(page, ['Tools', 'Notification Settings', 'Notification Rules'])
  ).click();
  const dialog = page.getByRole('dialog', { name: 'Set Notification Rules' });
  const changes = dialog.getByRole('group', { name: 'When Any Changes Are Made' });
  const form = dialog.getByRole('group', { name: 'When a User Submits a Form' });
  await expect(dialog.getByText(email)).toBeVisible();
  await expect(changes.getByRole('radio', { name: 'Never' })).toBeChecked();
  await expect(form.getByRole('radio', { name: 'Never' })).toBeChecked();

  await changes.getByRole('radio', { name: 'Email Right Away' }).check();
  await form.getByRole('radio', { name: 'Email Daily Digest' }).check();
  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath('notification-rules-dialog.png') });
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);

  // Kept: a reload reads the rules back.
  await page.reload();
  await expect(page.locator(READY)).toBeVisible({ timeout: 30_000 });
  await (
    await officeMenuItem(page, ['Tools', 'Notification Settings', 'Notification Rules'])
  ).click();
  await expect(changes.getByRole('radio', { name: 'Email Right Away' })).toBeChecked();
  await expect(form.getByRole('radio', { name: 'Email Daily Digest' })).toBeChecked();

  // Cancel keeps nothing.
  await changes.getByRole('radio', { name: 'Never' }).check();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await (
    await officeMenuItem(page, ['Tools', 'Notification Settings', 'Notification Rules'])
  ).click();
  await expect(changes.getByRole('radio', { name: 'Email Right Away' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  // Comment Notifications: the account's own switches, in Settings.
  await (
    await officeMenuItem(page, ['Tools', 'Notification Settings', 'Comment Notifications'])
  ).click();
  await expect(page.getByRole('dialog', { name: /Settings/ })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('comment-notifications-settings.png') });
  expectNoPageErrors(pageErrors);
});
