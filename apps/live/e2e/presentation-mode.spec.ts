import type { Page } from '@playwright/test';
import {
  expect,
  expectNoPageErrors,
  guestSigFor,
  mintSignedGuest,
  ownerHeaders,
  test,
} from './fixtures';

// Presentation mode (docs/specs/012-collaboration/presentation-mode.md): Present frames the first slide,
// the arrow keys move the camera between slides, and leaving puts the editor's view back exactly where it
// was (docs/specs/003-system-architecture/react-state-and-effects.md: captured and restored on the
// transition, in the same commit).

const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';
const CANVAS = '[data-canvas-a11y-root]';

// A two-slide deck in a document of its own, and the page signed in as its owner.
async function openDeck(page: Page, baseURL: string) {
  const owner = await mintSignedGuest(page.request);
  const id = crypto.randomUUID();
  const tabId = crypto.randomUUID();
  const box = (bid: string, x: number, y: number) => ({
    id: bid,
    type: 'shape',
    shape: 'square',
    x,
    y,
    width: 120,
    height: 80,
    label: bid,
  });
  const deck = {
    decks: [
      {
        slides: [
          { id: 's1', tabId, elementIds: ['a'] },
          { id: 's2', tabId, elementIds: ['b'] },
        ],
      },
    ],
  };
  const seeded = await page.request.post(`${apiBase}/documents`, {
    headers: ownerHeaders(owner, { Origin: new URL(baseURL).origin }),
    data: {
      id,
      name: 'Deck',
      tabs: [{ id: tabId, name: 'Slides', elements: [box('a', 0, 0), box('b', 2000, 1500)] }],
      presentation: JSON.stringify(deck),
    },
  });
  expect(seeded.ok()).toBe(true);
  await page.addInitScript(
    ({ o, sig }) => {
      localStorage.setItem('livedoc:v2:self-id', o);
      if (sig) localStorage.setItem('livedoc:v2:self-sig', sig);
      localStorage.setItem('livedoc:v2:name-confirmed', '1');
    },
    { o: owner, sig: guestSigFor(owner) },
  );
  await page.goto(`/document/${id}`);
  await page.locator(CANVAS).waitFor();
}

async function present(page: Page) {
  await page.getByRole('button', { name: 'Selection mode' }).click();
  await page.getByText('Slide Deck', { exact: true }).first().click();
  await page.getByRole('button', { name: /^Present \d+$/ }).click();
}

test('a deck presents slide by slide and leaves the view as it was', async ({
  page,
  pageErrors,
  baseURL,
}) => {
  await openDeck(page, baseURL!);

  // The canvas camera, as its transform.
  const camera = () =>
    page.evaluate(
      () =>
        document
          .querySelector('[data-canvas-a11y-root] [style*="transform"]')
          ?.getAttribute('style')
          ?.match(/transform:[^;]+/)?.[0] ?? null,
    );
  await expect.poll(camera).not.toBeNull();
  const before = await camera();

  await present(page);
  await expect.poll(camera).not.toBe(before);
  const slideOne = await camera();

  await page.keyboard.press('ArrowRight');
  await expect.poll(camera).not.toBe(slideOne);

  await page.keyboard.press('Escape');
  await expect.poll(camera).toBe(before);
  expectNoPageErrors(pageErrors);
});

// A slide move animates as a View Transition of the canvas (docs/specs/012-collaboration/presentation-mode.md
// "Motion"): the move lands in the transition's own commit, so the browser draws the canvas's old and new pictures.
test('a slide move animates the canvas', async ({ page, pageErrors, baseURL }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __vt: { calls: number; pictures: string[] } };
    w.__vt = { calls: 0, pictures: [] };
    const start = Document.prototype.startViewTransition;
    if (!start) return;
    Document.prototype.startViewTransition = function (this: Document, ...args) {
      w.__vt.calls++;
      const transition = start.apply(this, args as never);
      void transition.ready
        .then(() => {
          for (const a of document.getAnimations()) {
            const pseudo = (a.effect as KeyframeEffect | null)?.pseudoElement ?? '';
            if (/^::view-transition-(old|new)\(/.test(pseudo)) w.__vt.pictures.push(pseudo);
          }
        })
        .catch(() => {});
      return transition;
    } as typeof start;
  });
  await openDeck(page, baseURL!);
  await present(page);
  // The deck has opened on its first slide; the move to the next is what is measured.
  await page.waitForTimeout(1000);
  const before = await page.evaluate(
    () => (window as unknown as { __vt: { calls: number } }).__vt.calls,
  );
  await page.keyboard.press('ArrowRight');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __vt: { calls: number } }).__vt.calls))
    .toBeGreaterThan(before);
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { __vt: { pictures: string[] } }).__vt.pictures.filter(
          (p) => !p.includes('(root)'),
        ),
      ),
    )
    .not.toEqual([]);
  expectNoPageErrors(pageErrors);
});

// docs/specs/012-collaboration/presentation-mode.md "Who receives the notes": the same deck through an Editor's link
// and a Viewer's. Both present it; the notes reach the Editor alone, in no response the Viewer's browser holds.
test('a deck presents on every link, and its notes reach who may edit', async ({
  page,
  browser,
  baseURL,
}) => {
  const NOTE = 'Say this one slowly';
  const owner = await mintSignedGuest(page.request);
  const headers = ownerHeaders(owner, { Origin: new URL(baseURL!).origin });
  const id = crypto.randomUUID();
  const tabId = crypto.randomUUID();
  const box = { id: 'a', type: 'shape', shape: 'square', x: 0, y: 0, width: 120, height: 80 };
  const slides = [
    { id: 's1', tabId, elementIds: ['a'], notes: NOTE, minutes: 3 },
    { id: 's2', tabId, elementIds: ['a'], notes: NOTE, hidden: true },
  ];
  const seeded = await page.request.post(`${apiBase}/documents`, {
    headers,
    data: {
      id,
      name: 'Deck',
      tabs: [{ id: tabId, name: 'Slides', elements: [box] }],
      presentation: JSON.stringify({ decks: [{ slides }] }),
    },
  });
  expect(seeded.ok()).toBe(true);

  const visit = async (role: 'view' | 'edit') => {
    const made = await page.request.post(`${apiBase}/documents/${id}/share`, {
      headers,
      data: { role },
    });
    const { link } = (await made.json()) as { link: { code: string } };
    const context = await browser.newContext({ baseURL: baseURL! });
    const visitor = await context.newPage();
    const answers: Promise<string>[] = [];
    visitor.on('response', (res) => {
      if (res.url().includes('/api/')) answers.push(res.text().catch(() => ''));
    });
    const guest = await mintSignedGuest(page.request);
    await visitor.addInitScript(
      ({ o, sig }) => {
        localStorage.setItem('livedoc:v2:self-id', o);
        if (sig) localStorage.setItem('livedoc:v2:self-sig', sig);
        localStorage.setItem('livedoc:v2:name-confirmed', '1');
      },
      { o: guest, sig: guestSigFor(guest) },
    );
    await visitor.goto(`/document/shared?s=${link.code}`);
    await visitor.locator('[data-presentation-start="header"]').click();
    await visitor.getByRole('button', { name: 'Exit presentation' }).waitFor();
    return { visitor, received: async () => (await Promise.all(answers)).join('\n') };
  };

  const viewer = await visit('view');
  await expect(viewer.visitor.getByRole('button', { name: 'Presenter notes' })).toHaveCount(0);
  expect(await viewer.received()).toContain(tabId);
  expect(await viewer.received()).not.toContain(NOTE);

  const editor = await visit('edit');
  await editor.visitor.getByRole('button', { name: 'Presenter notes' }).click();
  await expect(editor.visitor.getByText(NOTE)).toBeVisible();
});
