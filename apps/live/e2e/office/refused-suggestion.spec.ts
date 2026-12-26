import type { Page, WebSocketRoute } from '@playwright/test';
import { decodeUpdate } from 'yjs';
import { expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';

// A change the room refuses (docs/specs/034-text-documents/live-editing-and-storage.md "Refused edits"): it leaves the
// page of whoever made it, who is told and given their words; what they write after it is saved, and nothing of it
// comes back with a reload. The room stands behind a double that refuses the one change, and whatever still holds it.

const BODY = '[role="textbox"][aria-label="Document body"]';
const READY = '[data-text-document-surface="ready"]';
const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';

type Sent = {
  kind?: string;
  ref?: number;
  op?: { kind?: string; tabId?: string; update?: string };
};

/** The room of this page, refusing the next change once armed, and every later one that carries it along. */
async function roomThatRefuses(page: Page) {
  let armed = false;
  let refused: { client: number; clock: number } | null = null;
  const told: number[] = [];
  const carries = (update: Uint8Array) =>
    refused !== null &&
    decodeUpdate(update).structs.some(
      ({ id, length }) =>
        id.client === refused!.client &&
        id.clock <= refused!.clock &&
        refused!.clock < id.clock + length,
    );
  await page.routeWebSocket(/\/ws(\?|$)/, (ws: WebSocketRoute) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      const sent = JSON.parse(String(message).startsWith('{') ? String(message) : '{}') as Sent;
      if (sent.op?.kind === 'text-document' && sent.op.update) {
        const update = new Uint8Array(Buffer.from(sent.op.update, 'base64'));
        const [first] = decodeUpdate(update).structs;
        if (armed && first) {
          armed = false;
          refused = { client: first.id.client, clock: first.id.clock };
        }
        if (carries(update)) {
          told.push(sent.ref ?? 0);
          const { tabId } = sent.op;
          const op = { kind: 'text-document-refused', tabId, name: 'level_too_low', ref: sent.ref };
          ws.send(JSON.stringify({ kind: 'op', from: 'system', op }));
          return;
        }
      }
      server.send(message);
    });
  });
  return { refuseNext: () => (armed = true), told };
}

test('a refused suggestion leaves the page, and what is written after it is saved', async ({
  page,
  browser,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.goto('/new?kind=text-document');
  await expect(page.locator(READY)).toBeVisible();
  const body = page.locator(BODY);
  await body.click();
  await page.keyboard.type('The board met.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Costs fell.');
  await expect(page.locator('[data-save-status]')).toHaveAttribute('data-save-status', 'saved');

  const id = new URL(page.url()).pathname.split('/')[2]!;
  const share = await page.request.post(`${apiBase}/documents/${id}/share`, {
    headers: await pageOwnerHeaders(page, { Origin: new URL(baseURL!).origin }),
    data: { role: 'participate' },
  });
  const code = ((await share.json()) as { link: { code: string } }).link.code;
  const ctx = await browser.newContext({
    baseURL,
    colorScheme: 'dark',
    viewport: { width: 1440, height: 900 },
  });
  const peer = await ctx.newPage();
  const room = await roomThatRefuses(peer);
  await peer.goto(`/document/shared?s=${code}`);
  const join = peer.getByRole('button', { name: /^join$/i });
  await expect(join.or(peer.locator(READY))).toBeVisible({ timeout: 30_000 });
  if (await join.isVisible()) await join.click();
  await expect(peer.getByRole('button', { name: 'Mode: Suggesting' })).toBeVisible();
  const theirs = peer.locator(BODY);

  // One change refused, and what they write elsewhere before the page has heard of it.
  await theirs.locator('p').first().click();
  await peer.keyboard.press('End');
  room.refuseNext();
  await peer.keyboard.insertText(' Unwelcome words.');
  await theirs.locator('p').nth(1).click();
  await peer.keyboard.press('End');
  await peer.keyboard.type(' Rent rose', { delay: 20 });
  const notice = peer.locator('[data-dropped-changes]');
  await expect(notice.getByRole('status').first()).toHaveText(
    'Something you wrote couldn’t be saved, so it’s no longer in the document. Copy it if you want to keep it.',
  );
  await expect(notice.getByLabel('What you wrote')).toContainText('Unwelcome words.');
  await expect(theirs).not.toContainText('Unwelcome words.');
  // The caret stayed where they were writing, so they write on.
  await expect(theirs).toBeFocused();
  await peer.keyboard.type(' again.', { delay: 20 });
  await expect(theirs).toContainText('Costs fell. Rent rose again.');
  await expect(body).toContainText('Costs fell. Rent rose again.');
  await expect(body).not.toContainText('Unwelcome words.');
  await expect(peer.locator('[data-save-status]')).toHaveAttribute('data-save-status', 'saved');
  await peer.screenshot({ path: test.info().outputPath('refused-dark.png') });
  await peer.emulateMedia({ colorScheme: 'light' });
  await peer.screenshot({ path: test.info().outputPath('refused-light.png') });
  await peer.setViewportSize({ width: 390, height: 844 });
  await peer.screenshot({ path: test.info().outputPath('refused-phone.png') });
  await peer.setViewportSize({ width: 1440, height: 900 });
  const told = room.told.length;

  // Undo takes back what they wrote since, and never brings the refused change back.
  for (let i = 0; i < 4; i += 1) await peer.keyboard.press('Control+z');
  await peer.keyboard.press('Control+Shift+z');
  await expect(theirs).not.toContainText('Unwelcome words.');

  // It is there again after a reload until it is put away, and nothing of it is sent.
  await peer.reload();
  await expect(peer.locator(READY)).toBeVisible();
  await expect(notice.getByLabel('What you wrote')).toContainText('Unwelcome words.');
  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toHaveCount(0);
  await expect(theirs).toBeFocused();
  await expect(theirs).toContainText('Rent rose');
  await expect(theirs).not.toContainText('Unwelcome words.');
  await expect(theirs).toHaveText((await body.textContent()) ?? '');
  await peer.reload();
  await expect(peer.locator(READY)).toBeVisible();
  await expect(notice).toHaveCount(0);
  expect(room.told).toHaveLength(told);
  await ctx.close();
  expectNoPageErrors(pageErrors);
});
