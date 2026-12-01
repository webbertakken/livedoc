import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { dragAcrossFirstLine, dropPdf, pageOneDrawn } from '../office/pdf-document-pages';
import { api } from './text-document-team';
import { signIn } from './sign-in';

// A PDF's threads in the Inbox (docs/specs/035-pdf-documents/comments.md "Notifications"; docs/specs/013-workspace/
// inbox.md §2.7, §1.5, §1.8, D707): a comment on a PDF that assigns a teammate reaches their Inbox as an action and the
// thread they are mentioned in, anchored to its mark; the pane offers Open alone, Open lands on the thread's card, and
// a thread the PDF no longer holds says "This comment is gone".

test.use({ colorScheme: 'dark', viewport: { width: 1440, height: 900 } });

test('a comment assigned on a PDF lists in the teammate’s Inbox, and Open lands on its card', async ({
  page,
  browser,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => localStorage.setItem('livedoc:v2:name-confirmed', '1'));
  const ann = await signIn(page.context(), { baseURL: baseURL!, name: 'Ann Tester' });
  const bobContext = await browser.newContext({ baseURL, colorScheme: 'dark' });
  const bob = await signIn(bobContext, { baseURL: baseURL!, name: 'Bob Tester' });
  const team = crypto.randomUUID();
  await api(ann, 'POST', '/teams', { id: team, name: 'Reviewers' });
  const link = (await (await api(ann, 'POST', `/teams/${team}/invite-link`)).json()) as {
    inviteLink: { token: string };
  };
  await api(bob, 'POST', `/teams/invite-link/${link.inviteLink.token}/join`);

  // Ann's PDF, moved into the team's library.
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const id = new URL(page.url()).pathname.split('/')[2]!;
  await api(ann, 'PUT', `/documents/${id}/folder`, { folderId: null, teamId: team });
  await page.reload();
  const first = await pageOneDrawn(page);

  // Ann comments on the first line, assigning Bob.
  await dragAcrossFirstLine(page, first, { from: 2, to: 120 });
  await page.keyboard.press('Control+Alt+M');
  const draft = page.getByRole('group', { name: 'New comment' });
  await expect(draft.getByRole('textbox', { name: 'Add a comment' })).toBeFocused();
  await page.keyboard.type('Please check the totals +bo');
  await expect(draft.getByRole('option', { name: /Bob Tester/ })).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press('Enter');
  await draft.getByRole('checkbox', { name: 'Assign to Bob Tester' }).check();
  await draft.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(page.getByText('Assigned to Bob Tester')).toBeVisible();
  const mark = await page
    .locator('[data-pdf-thread-card]')
    .first()
    .getAttribute('data-pdf-thread-card');

  // The room pushes the tab once it is idle: Bob's Inbox read lists the action and the thread, anchored to the mark.
  await expect
    .poll(
      async () => {
        const res = await bob.request.get('/api/activity', { headers: await bob.apiHeaders() });
        if (!res.ok()) return '';
        const feed = (await res.json()) as {
          actions: { documentId: string; anchor: string; name: string; assignedToMe: boolean }[];
          threads: {
            documentId: string;
            elementId: string;
            anchor: string;
            elementLabel: string;
            mentionsYou: boolean;
          }[];
        };
        const action = feed.actions.find((a) => a.documentId === id);
        const thread = feed.threads.find((t) => t.documentId === id);
        return JSON.stringify({
          // A handle carries the account's own suffix.
          action: action && [
            action.anchor,
            action.name.replace(/@bob-tester\S*/, '@bob-tester'),
            action.assignedToMe,
          ],
          thread: thread && [
            thread.anchor,
            thread.elementId,
            thread.elementLabel !== '',
            thread.mentionsYou,
          ],
        });
      },
      { timeout: 90_000, intervals: [2_000] },
    )
    .toBe(
      JSON.stringify({
        action: ['mark', 'Please check the totals @bob-tester', true],
        thread: ['mark', mark, true, true],
      }),
    );

  // On his Inbox page the assigned comment offers Open alone, and Open lands on the thread's card.
  const inbox = await bobContext.newPage();
  await inbox.goto('/explorer/inbox');
  const row = inbox.getByRole('option', { name: /Please check the totals/ });
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.click();
  const reader = inbox.locator('[data-inbox-reader]');
  const verbs = reader.locator('[data-inbox-verbs]');
  const open = verbs.getByRole('link', { name: /Open/ });
  await expect(open).toBeVisible();
  await expect(verbs.getByRole('button')).toHaveCount(0);
  await inbox.waitForTimeout(300);
  await inbox.screenshot({ path: test.info().outputPath('inbox-pdf-thread.png') });
  const href = (await open.getAttribute('href'))!;
  await open.click();
  await pageOneDrawn(inbox);
  const card = inbox.getByRole('group', { name: /^Comment by Ann Tester on '.+', page 1$/ });
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card.getByText('Assigned to you')).toBeVisible();
  await inbox.waitForTimeout(300);
  await inbox.screenshot({ path: test.info().outputPath('inbox-pdf-open-lands.png') });

  // A row whose thread is gone: the PDF opens and says so (D707).
  const gone = await bobContext.newPage();
  await gone.goto(href.replace(/el=[^&]+/, 'el=no-such-mark'));
  await pageOneDrawn(gone);
  await expect(gone.getByText('This comment is gone')).toBeVisible({ timeout: 15_000 });
  await gone.screenshot({ path: test.info().outputPath('inbox-pdf-thread-gone.png') });

  await bobContext.close();
  expectNoPageErrors(pageErrors);
});
