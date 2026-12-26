import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./api/self', () => ({
  apiAskGuestId: vi.fn(),
  apiAskReturningGuestId: vi.fn(),
}));
vi.mock('./telemetry', () => ({ track: vi.fn() }));

import { apiAskGuestId, apiAskReturningGuestId } from './api/self';
import { ensureSignedGuestIdentity, findReturningGuest } from './guest-identity';

const mockAsk = vi.mocked(apiAskGuestId);

const mockAskReturning = vi.mocked(apiAskReturningGuestId);

const ID = 'livedoc:v2:self-id';
const SIG = 'livedoc:v2:self-sig';
const KEPT_AT = 'livedoc:v2:guest-cookie-kept-at';
const DAY = 86_400_000;

function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    length: 0,
  };
}

beforeEach(() => {
  mockAsk.mockReset();
  mockAskReturning.mockReset();
  (globalThis as unknown as { window: unknown }).window = { localStorage: fakeStorage() };
});
afterEach(() => {
  delete (globalThis as unknown as { window?: unknown }).window;
});

describe('ensureSignedGuestIdentity', () => {
  it('returns the stored identity without minting when already signed', async () => {
    window.localStorage.setItem(ID, 'id-1');
    window.localStorage.setItem(SIG, 'sig-1');
    window.localStorage.setItem(KEPT_AT, String(Date.now() - 29 * DAY));
    expect(await ensureSignedGuestIdentity()).toEqual({ id: 'id-1', sig: 'sig-1' });
    expect(mockAsk).not.toHaveBeenCalled();
  });

  it('mints a fresh signed id for a brand-new guest', async () => {
    mockAsk.mockResolvedValue({ ownerId: 'new', ownerSig: 'newsig', returning: false });
    expect(await ensureSignedGuestIdentity()).toEqual({ id: 'new', sig: 'newsig' });
    expect(window.localStorage.getItem(ID)).toBe('new');
    expect(window.localStorage.getItem(SIG)).toBe('newsig');
  });

  it('replaces an unsigned id with a signed one on a host that signs, moving nothing', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    window.localStorage.setItem(ID, 'unsigned');
    mockAsk.mockResolvedValue({ ownerId: 'signed', ownerSig: 'sig', returning: false });
    expect(await ensureSignedGuestIdentity()).toEqual({ id: 'signed', sig: 'sig' });
    expect(window.localStorage.getItem(ID)).toBe('signed');
    expect(window.localStorage.getItem(SIG)).toBe('sig');
    expect(console.warn).toHaveBeenCalledWith('[guest-identity] unsigned_id_replaced');
  });

  it('falls back to the existing unsigned id when minting fails (offline)', async () => {
    window.localStorage.setItem(ID, 'existing');
    mockAsk.mockResolvedValue(null);
    expect(await ensureSignedGuestIdentity()).toEqual({ id: 'existing', sig: null });
  });

  it('keeps the existing id when the worker has signing disabled (null sig)', async () => {
    window.localStorage.setItem(ID, 'existing');
    mockAsk.mockResolvedValue({ ownerId: 'fresh', ownerSig: null, returning: false });
    expect(await ensureSignedGuestIdentity()).toEqual({ id: 'existing', sig: null });
  });
});

// docs/specs/014-identity/auth-and-guest-access.md "The guest cookie".
describe('the guest cookie', () => {
  it('gives a browser that forgot its guest the same guest again', async () => {
    mockAsk.mockResolvedValue({ ownerId: 'mine', ownerSig: 'sig', returning: true });
    expect(await ensureSignedGuestIdentity()).toEqual({ id: 'mine', sig: 'sig' });
    expect(window.localStorage.getItem(ID)).toBe('mine');
  });

  it.each([
    ['never kept', null],
    ['kept 30 days ago', String(Date.now() - 30 * DAY)],
  ])('keeps a held id in it, in the background: %s', async (_, keptAt) => {
    window.localStorage.setItem(ID, 'held');
    window.localStorage.setItem(SIG, 'sig');
    if (keptAt) window.localStorage.setItem(KEPT_AT, keptAt);
    mockAsk.mockResolvedValue({ ownerId: 'held', ownerSig: 'sig', returning: true });

    await ensureSignedGuestIdentity();
    await ensureSignedGuestIdentity();

    expect(mockAsk.mock.calls).toEqual([['held']]);
    expect(Number(window.localStorage.getItem(KEPT_AT))).toBeGreaterThan(Date.now() - DAY);
  });

  it('asks again on the next load when the api did not answer, and never holds the page up', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    window.localStorage.setItem(ID, 'held');
    window.localStorage.setItem(SIG, 'sig');
    let answer: (v: null) => void = () => {};
    mockAsk.mockReturnValue(new Promise((resolve) => (answer = resolve)));

    expect(await ensureSignedGuestIdentity()).toEqual({ id: 'held', sig: 'sig' });
    answer(null);

    await vi.waitFor(() => expect(window.localStorage.getItem(KEPT_AT)).toBeNull());
    expect(console.warn).toHaveBeenCalledWith('[guest-identity] cookie_not_renewed');
  });

  it('is asked by a page that needs no guest, which makes nobody', async () => {
    mockAskReturning.mockResolvedValue(null);
    await findReturningGuest();
    expect(window.localStorage.getItem(ID)).toBeNull();

    mockAskReturning.mockResolvedValue({ ownerId: 'mine', ownerSig: 'sig', returning: true });
    await findReturningGuest();
    expect(window.localStorage.getItem(ID)).toBe('mine');
    expect(window.localStorage.getItem(SIG)).toBe('sig');

    await findReturningGuest();
    expect(mockAskReturning).toHaveBeenCalledTimes(2);
  });
});

// New Visitors (`Participant`/`Created`, docs/specs/017-telemetry/telemetry.md) must count a browser once.
// The once-per-load guard is module state, so each case loads the modules
// fresh rather than inheriting a flag an earlier test already set.
describe('Participant·Created counts once per browser', () => {
  async function fresh() {
    vi.resetModules();
    const self = await import('./api/self');
    const telemetry = await import('./telemetry');
    const guest = await import('./guest-identity');
    const local = await import('./local-identity');
    const created = () =>
      vi
        .mocked(telemetry.track)
        .mock.calls.filter(([c, a]) => c === 'Participant' && a === 'Created').length;
    return { self: vi.mocked(self), guest, local, created };
  }

  it('shares one mint between concurrent callers', async () => {
    const { self, guest, created } = await fresh();
    self.apiAskGuestId.mockResolvedValue({ ownerId: 'new', ownerSig: 'sig', returning: false });
    const [a, b] = await Promise.all([
      guest.ensureSignedGuestIdentity(),
      guest.ensureSignedGuestIdentity(),
    ]);
    expect(a).toEqual(b);
    expect(self.apiAskGuestId).toHaveBeenCalledTimes(1);
    expect(created()).toBe(1);
  });

  it('counts once when a local mint races the signed mint', async () => {
    // TeamInviteJoin / the /new fallback mint synchronously while the signed
    // mint is still waiting on the network: one browser, one count.
    const { self, guest, local, created } = await fresh();
    let release: (v: { ownerId: string; ownerSig: string; returning: boolean }) => void = () => {};
    self.apiAskGuestId.mockReturnValue(new Promise((r) => (release = r)));
    const signed = guest.ensureSignedGuestIdentity();
    local.ensureGuestSelfId();
    release({ ownerId: 'new', ownerSig: 'sig', returning: false });
    await signed;
    expect(created()).toBe(1);
  });

  it('counts once when storage is unavailable and every call re-mints', async () => {
    const { local, created } = await fresh();
    (globalThis as unknown as { window: unknown }).window = {};
    local.ensureGuestSelfId();
    local.ensureGuestSelfId();
    expect(created()).toBe(1);
  });

  it('does not count a guest the cookie brought back', async () => {
    const { self, guest, created } = await fresh();
    self.apiAskGuestId.mockResolvedValue({ ownerId: 'mine', ownerSig: 'sig', returning: true });
    await guest.ensureSignedGuestIdentity();
    expect(created()).toBe(0);
  });

  it('does not count a returning browser', async () => {
    const { local, created } = await fresh();
    window.localStorage.setItem(ID, 'existing');
    local.ensureGuestSelfId();
    expect(created()).toBe(0);
  });
});
