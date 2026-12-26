// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { webKitBrowser } from './unvisited-deletion';

// docs/specs/006-document/offline-mode.md "What WebKit deletes".
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)';
const WEBKIT = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';
const SAFARI = `${MAC} ${WEBKIT} Version/18.5 Safari/605.1.15`;
const BLINK = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0';

describe('webKitBrowser', () => {
  it.each([
    ['Safari on a Mac, or an iPad', SAFARI, 'Safari'],
    ['Safari on an iPhone', `${PHONE} ${WEBKIT} Version/18.5 Mobile/15E148 Safari/604.1`, 'Safari'],
    [
      'Chrome on an iPhone',
      `${PHONE} ${WEBKIT} CriOS/141.0 Mobile/15E148 Safari/604.1`,
      'This browser',
    ],
    [
      'Firefox on an iPhone',
      `${PHONE} ${WEBKIT} FxiOS/143.0 Mobile/15E148 Safari/605.1.15`,
      'This browser',
    ],
    [
      'Edge on an iPhone',
      `${PHONE} ${WEBKIT} Version/18.0 EdgiOS/141.0 Mobile/15E148 Safari/605.1.15`,
      'This browser',
    ],
    ['an app’s own view on an iPhone', `${PHONE} ${WEBKIT} Mobile/15E148`, 'This browser'],
    [
      'GNOME Web',
      `Mozilla/5.0 (X11; Linux x86_64) ${WEBKIT} Version/18.5 Safari/605.1.15`,
      'This browser',
    ],
    ['Chrome on a Mac', `${MAC} ${BLINK} Safari/537.36`, null],
    [
      'Edge on Windows',
      `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${BLINK} Safari/537.36 Edg/141.0`,
      null,
    ],
    ['Chrome on Android', `Mozilla/5.0 (Linux; Android 15) ${BLINK} Mobile Safari/537.36`, null],
    ['Firefox', 'Mozilla/5.0 (X11; Linux x86_64; rv:143.0) Gecko/20100101 Firefox/143.0', null],
  ])('%s', (_, userAgent, browser) => {
    expect(webKitBrowser(userAgent)).toBe(browser);
  });
});

describe('deletingBrowser', () => {
  let persisted: boolean;
  const persist = vi.fn(async () => (persisted = true));

  async function page({ userAgent = SAFARI, standalone = false, displayMode = false } = {}) {
    vi.resetModules();
    vi.stubGlobal('window', { matchMedia: () => ({ matches: displayMode }) });
    vi.stubGlobal('navigator', {
      userAgent,
      standalone,
      storage: { persisted: async () => persisted, persist },
    });
    const deletion = await import('./unvisited-deletion');
    const { askToKeepStorage } = await import('./ask-to-keep');
    return { ...deletion, askToKeepStorage };
  }

  beforeEach(() => {
    persisted = false;
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is Safari in a tab', async () => {
    expect((await page()).deletingBrowser()).toBe('Safari');
  });

  it('is none in a web app on the Home Screen or in the Dock', async () => {
    expect((await page({ standalone: true })).deletingBrowser()).toBeNull();
    expect((await page({ displayMode: true })).deletingBrowser()).toBeNull();
  });

  it('is none once the browser is known to keep this site’s storage', async () => {
    persisted = true;
    const { deletingBrowser, subscribeDeletingBrowser } = await page();
    const changed = vi.fn();
    subscribeDeletingBrowser(changed);
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    expect(deletingBrowser()).toBeNull();
  });

  it('is none from the moment the browser agrees to keep it', async () => {
    const { askToKeepStorage, deletingBrowser } = await page();
    expect(await askToKeepStorage()).toBe(true);
    await vi.waitFor(() => expect(deletingBrowser()).toBeNull());
  });
});
