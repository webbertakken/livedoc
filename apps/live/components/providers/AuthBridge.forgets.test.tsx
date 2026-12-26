// @vitest-environment jsdom

// What a browser keeps of an account that left it (docs/specs/014-identity/what-a-browser-keeps.md), through the
// real bridge and the real preferences, against a stand-in api: signing out, deleting the account and a session that
// ended elsewhere all forget; an api that cannot be reached forgets nothing; and what one account chose never
// reaches the next.

import { act, cleanup, render, waitFor } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/explorer/recent' }));
const forgetCloud = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/lib/offline/offline-blobs', () => ({ thisBrowserBlobs: () => ({ forgetCloud }) }));

import { RECENT_DIAGRAMS_KEY } from '@livedoc/api-schema';
import { resetAuthConfigForTests } from '@/lib/auth-config';
import { registerTokenProvider } from '@/lib/api/core';
import { markBrowserAccount } from '@/lib/browser-account';
import { resetFirstSessionForTests } from '@/lib/first-session';
import { __resetPreferencesSync, PREFERENCES_UNSYNCED_KEY } from '@/lib/preferences-sync';
import {
  commitUserPreferences,
  fetchUserPreferences,
  readUserPreferences,
  STORAGE_KEY,
  writeUserPreferences,
  type UserPreferences,
} from '@/lib/user-preferences';
import { AuthBridge } from './AuthBridge';
import { useDeferredAuth, type DeferredAuthState } from './deferred-auth';

type Person = { id: string; prefs: UserPreferences };
const ADA: Person = {
  id: 'acct_ada',
  prefs: {
    pdfStampIdentity: { title: 'Notary', email: 'ada@example.com' },
    personalDictionary: { words: ['Ravenhill'] },
    notifyComments: false,
    reduceMotion: true,
    telemetryEnabled: false,
  },
};
const BAS: Person = { id: 'acct_bas', prefs: {} };
const GUEST = 'guest-1';

const server = {
  here: null as Person | null,
  reachable: true,
  savesPreferences: true,
  sent: [] as { who: string; prefs: UserPreferences }[],
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

async function api(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const url = String(input instanceof Request ? input.url : input);
  const method = init.method ?? 'GET';
  const { here } = server;
  if (!server.reachable) throw new TypeError('Failed to fetch');
  if (url.endsWith('/auth/get-session'))
    return json(
      here && {
        user: { id: here.id, name: here.id, email: `${here.id}@example.com`, emailVerified: true },
        session: { createdAt: '2026-12-01T00:00:00Z' },
      },
    );
  if (url.endsWith('/auth/token'))
    return here
      ? json({ token: `${btoa('{}')}.${btoa(JSON.stringify({ exp: 4e9 }))}.x` })
      : json({}, 401);
  if (url.endsWith('/auth/sign-out') || (url.endsWith('/account') && method === 'DELETE')) {
    server.here = null;
    return json({});
  }
  if (url.endsWith('/preferences') && method === 'PUT') {
    if (!server.savesPreferences) return json({}, 503);
    const { prefs } = JSON.parse(init.body as string) as { prefs: UserPreferences };
    server.sent.push({ who: here?.id ?? GUEST, prefs });
    return json({ ok: true });
  }
  if (url.endsWith('/preferences')) return json({ prefs: here?.prefs ?? {} });
  return json({}, 404);
}

let auth: DeferredAuthState;
// What the api bootstrap does for a signed-in page (useAccountApiBootstrap).
const releases: (() => void)[] = [];
function Probe() {
  const state = useDeferredAuth();
  useLayoutEffect(() => {
    auth = state;
  }, [state]);
  return null;
}

async function openPage(): Promise<() => void> {
  resetFirstSessionForTests();
  const page = render(
    <AuthBridge>
      <Probe />
    </AuthBridge>,
  );
  await waitFor(() => expect(auth.authLoaded).toBe(true));
  return page.unmount;
}

async function signInAs(person: Person): Promise<() => void> {
  server.here = person;
  const close = await openPage();
  await waitFor(() => expect(auth.accountId).toBe(person.id));
  releases.push(registerTokenProvider((opts) => auth.getToken(opts)));
  await fetchUserPreferences(person.id);
  return close;
}

const kept = () => JSON.stringify({ ...localStorage });
const leaveTraces = () => {
  localStorage.setItem(RECENT_DIAGRAMS_KEY, JSON.stringify([{ id: 'd1', name: 'Testament' }]));
  localStorage.setItem('livedoc:share-grant:abc', `spg_${'a'.repeat(43)}`);
  localStorage.setItem(`livedoc:v2:pdf-form-entries:${ADA.id}`, '{"iban":["NL00"]}');
  localStorage.setItem(`livedoc:v2:default-folder-names:${ADA.id}`, '{"f":{"name":"Divorce"}}');
  forgetCloud.mockClear();
};
const expectForgotten = async () => {
  for (const trace of ['Notary', 'ada@', 'Ravenhill', 'Testament', 'spg_', 'NL00', 'Divorce'])
    expect(kept()).not.toContain(trace);
  await waitFor(() => expect(forgetCloud).toHaveBeenCalled());
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  Object.assign(server, { here: null, reachable: true, savesPreferences: true, sent: [] });
  vi.stubGlobal('fetch', vi.fn(api));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  for (const release of releases.splice(0)) release();
  resetAuthConfigForTests();
  __resetPreferencesSync();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('an account that leaves this browser', () => {
  it('is forgotten when it signs out', async () => {
    await signInAs(ADA);
    leaveTraces();

    await act(async () => void (await auth.signOut()));

    await expectForgotten();
  });

  it('is forgotten when it is deleted, and its email address is not sent again as the guest’s', async () => {
    await signInAs(ADA);
    leaveTraces();

    await act(async () => void (await auth.deleteAccount!()));
    const asGuest = readUserPreferences();
    commitUserPreferences(asGuest, { ...asGuest, showMinimap: true }, GUEST);

    await expectForgotten();
    await waitFor(() => expect(server.sent).toHaveLength(1));
    expect(JSON.stringify(server.sent)).not.toContain('ada@');
  });

  it('is forgotten when the page opens and its session has ended elsewhere', async () => {
    const close = await signInAs(ADA);
    leaveTraces();
    close();

    server.here = null;
    await openPage();

    expect(auth.isSignedIn).toBe(false);
    await expectForgotten();
  });

  it('is forgotten when its session ends while the page is open', async () => {
    await signInAs(ADA);
    leaveTraces();

    server.here = null;
    await act(async () => void (await auth.getToken({ skipCache: true })));

    expect(auth.isSignedIn).toBe(false);
    await expectForgotten();
  });

  it('is kept while the api cannot be reached, a guest though the page may be', async () => {
    const close = await signInAs(ADA);
    leaveTraces();
    close();

    server.reachable = false;
    await openPage();

    expect(auth.isSignedIn).toBe(false);
    for (const trace of ['ada@', 'Testament', 'spg_', 'NL00', 'Divorce'])
      expect(kept()).toContain(trace);
    expect(forgetCloud).not.toHaveBeenCalled();
  });

  it('keeps what concerns the machine: reduced motion, and telemetry that was off', async () => {
    await signInAs(ADA);

    await act(async () => void (await auth.signOut()));

    expect(readUserPreferences()).toEqual({ reduceMotion: true, telemetryEnabled: false });
  });
});

describe('the next account in this browser', () => {
  it('takes nothing of the one before, though that session ended unseen', async () => {
    const close = await signInAs(ADA);
    close();

    await signInAs(BAS);
    const his = readUserPreferences();
    commitUserPreferences(his, { ...his, showMinimap: true }, BAS.id);

    await waitFor(() => expect(server.sent).toHaveLength(1));
    expect(his.pdfStampIdentity).toBeUndefined();
    expect(server.sent[0]!.who).toBe(BAS.id);
    expect(JSON.stringify(server.sent)).not.toMatch(/ada@|Ravenhill|notifyComments/);
  });

  it('is not given an answer that was on its way for the one before', async () => {
    await signInAs(ADA);
    const late = fetchUserPreferences(ADA.id);
    await act(async () => void (await auth.signOut()));

    expect(await late).toBeNull();
    expect(kept()).not.toContain('ada@');
  });

  it('finds its own settings again after signing out and in', async () => {
    const close = await signInAs(ADA);
    await act(async () => void (await auth.signOut()));
    close();

    await signInAs(ADA);

    expect(readUserPreferences()).toEqual(ADA.prefs);
  });

  it('keeps what a guest chose before signing up', async () => {
    const close = await openPage();
    writeUserPreferences({ pdfStampIdentity: { title: 'Baker' } }, GUEST);
    await waitFor(() => expect(server.sent).toHaveLength(1));
    close();

    await signInAs(BAS);

    expect(readUserPreferences().pdfStampIdentity).toEqual({ title: 'Baker' });
  });
});

describe('another tab left open by the account that signed out', () => {
  it('forgets its own memory too, though the browser was forgotten before it heard', async () => {
    await signInAs(ADA);
    sessionStorage.setItem('livedoc:explorer-return', '/explorer/folder?id=divorce');
    // The tab that signed out: it forgot what the tabs share, and its own memory only.
    markBrowserAccount(null);
    server.here = null;

    await act(async () => void (await auth.getToken({ skipCache: true })));

    expect(sessionStorage.getItem('livedoc:explorer-return')).toBeNull();
  });

  it('keeps a guest’s memory from page to page', async () => {
    const close = await openPage();
    sessionStorage.setItem('livedoc:explorer-return', '/explorer/offline');
    close();
    await openPage();

    expect(sessionStorage.getItem('livedoc:explorer-return')).toBe('/explorer/offline');
  });

  it('writes nothing back', async () => {
    await signInAs(ADA);
    const held = readUserPreferences();
    await act(async () => void (await auth.signOut()));

    commitUserPreferences(held, { ...held, showMinimap: true }, ADA.id);
    writeUserPreferences({ ...held, showMinimap: true }, ADA.id);

    expect(kept()).not.toContain('ada@');
    expect(server.sent).toEqual([]);
  });
});

describe('a settings change the server has not confirmed', () => {
  it('is sent before the session ends', async () => {
    await signInAs(ADA);
    server.savesPreferences = false;
    const held = readUserPreferences();
    commitUserPreferences(held, { ...held, showMinimap: true }, ADA.id);
    await waitFor(() => expect(console.warn).toHaveBeenCalled());
    server.savesPreferences = true;

    let outcome: unknown;
    await act(async () => void (outcome = await auth.signOut()));

    expect(outcome).toBe('signed-out');
    expect(server.sent.at(-1)).toMatchObject({ who: ADA.id, prefs: { showMinimap: true } });
  });

  it('holds the sign-out back when it cannot be sent, until the person lets it go', async () => {
    await signInAs(ADA);
    server.savesPreferences = false;
    const held = readUserPreferences();
    commitUserPreferences(held, { ...held, showMinimap: true }, ADA.id);

    let outcome: unknown;
    await act(async () => void (outcome = await auth.signOut()));
    expect(outcome).toBe('settings-unsent');
    expect(auth.isSignedIn).toBe(true);

    await act(async () => void (outcome = await auth.signOut({ dropUnsentSettings: true })));
    expect(outcome).toBe('signed-out');
    expect(auth.isSignedIn).toBe(false);
    expect(localStorage.getItem(PREFERENCES_UNSYNCED_KEY)).toBeNull();
  });

  it('is said to be lost when the session ended elsewhere', async () => {
    const close = await signInAs(ADA);
    server.savesPreferences = false;
    const held = readUserPreferences();
    commitUserPreferences(held, { ...held, showMinimap: true }, ADA.id);
    close();

    server.here = null;
    await openPage();

    expect(auth.settingsLost).toBe(true);
  });

  it('made while the api cannot say who is here waits for the account, never going out as a guest’s', async () => {
    const close = await signInAs(ADA);
    close();
    server.reachable = false;
    await openPage();
    server.reachable = true;

    const held = readUserPreferences();
    commitUserPreferences(held, { ...held, showMinimap: true }, GUEST);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(server.sent).toEqual([]);
    expect(localStorage.getItem(PREFERENCES_UNSYNCED_KEY)).toBe(ADA.id);
  });
});

describe('settings kept before the browser noted whose they were', () => {
  const unclaimed = { pdfStampIdentity: { title: 'Notary' }, showMinimap: true };

  it('lose who somebody is, for they may be another person’s', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(unclaimed));

    await openPage();

    expect(readUserPreferences()).toEqual({ showMinimap: true });
  });

  it('stay whole with the account that was signed in', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(unclaimed));
    localStorage.setItem('livedoc:v2:signed-in', '1');

    await signInAs(BAS);

    expect(readUserPreferences()).toEqual(unclaimed);
  });

  it('go with an account whose session had ended by then', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(unclaimed));
    localStorage.setItem('livedoc:v2:signed-in', '1');

    await openPage();

    expect(readUserPreferences()).toEqual({});
  });
});
