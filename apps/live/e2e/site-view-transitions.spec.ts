import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// The marketing site's view transitions in a real browser (docs/specs/019-marketing/marketing-site.md "Feature
// category pages"): a transition that does not run leaves no uncaught error behind. The `sites` project's, for it
// needs the marketing build, which the stack serves on its own port.

// With the back/forward cache, as visitors have it and Playwright by default has not: a page that is left is kept, and
// hears the rejection that its swap leaves behind.
test.use({
  colorScheme: 'dark',
  reducedMotion: 'no-preference',
  launchOptions: { ignoreDefaultArgs: ['--disable-back-forward-cache'] },
});

const marketing =
  process.env.E2E_MARKETING_URL ?? `http://localhost:${process.env.E2E_MARKETING_PORT ?? '3013'}`;

// What was left unclaimed on any page of this tab, kept where the next page can still read it.
const UNCLAIMED = 'e2e:unclaimed';
const SKIPPED = 'e2e:skipped';

async function watch(page: Page): Promise<void> {
  await page.addInitScript(
    ([unclaimed, skipped]) => {
      const note = (key: string, line: string) =>
        sessionStorage.setItem(key, `${sessionStorage.getItem(key) ?? ''}${line}\n`);
      // After the page's own listeners, which the inline script of its head adds first.
      addEventListener('DOMContentLoaded', () => {
        addEventListener('unhandledrejection', (event) => {
          if (!event.defaultPrevented) note(unclaimed!, String(event.reason));
        });
      });
      addEventListener('pageswap', (event) => {
        const transition = event.viewTransition;
        if (transition) note(skipped!, location.pathname);
      });
    },
    [UNCLAIMED, SKIPPED],
  );
}

const read = (page: Page, key: string) =>
  page.evaluate((at) => sessionStorage.getItem(at) ?? '', key);

async function openFaq(page: Page): Promise<void> {
  const res = await page.goto(`${marketing}/about/faq`);
  expect(
    res?.status(),
    `${marketing} did not load: build it (pnpm --filter @livedoc/marketing build)`,
  ).toBe(200);
  await page.waitForLoadState('networkidle');
}

test.describe('View transitions of the marketing site', () => {
  test('leaving for the editor leaves no error behind', async ({ page }) => {
    await watch(page);
    // The stack serves marketing alone on this port, so the editor's page is stood in for.
    await page.route('**/new?*', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Editor</title>' }),
    );
    await openFaq(page);

    await page.locator('a[href="/new?via=Faq.Header"]').click();
    await page.waitForURL('**/new?via=Faq.Header');

    expect(await read(page, SKIPPED), 'the browser started no transition').toContain('/about/faq');
    expect(await read(page, UNCLAIMED)).toBe('');
  });
});
