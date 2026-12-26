import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCESS_CHANGED_CLOSE, ADMISSION_LAPSED_REASON } from '@livedoc/api-schema';
import { RENEWAL_ANSWER_MS } from './document-room/room-admissions';
import { ADMISSION_HOLD_MS } from './room-admission';
import { accessSite, wroteText, type OpenPage } from './test-access-site';

// docs/specs/015-api/api.md "Access changes end the sessions they affect" and "An admission has an end": nobody stays
// in a room longer than his access lasts, and whoever keeps his access notices nothing.

const CHANGED = [ACCESS_CHANGED_CLOSE, 'access-changed'];
const LAPSED = [ACCESS_CHANGED_CLOSE, ADMISSION_LAPSED_REASON];
const WEEK_MS = 7 * 86_400_000;

type Site = Awaited<ReturnType<typeof accessSite>>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  for (const level of ['info', 'warn', 'log'] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// Nothing the page may read reaches it, and nothing it writes reaches the others or the store.
async function isOut(site: Site, gone: OpenPage, stays: OpenPage) {
  const [heard, others, stored] = [gone.frames.length, wroteText(stays), site.updates()];
  stays.write('after');
  await site.settle();
  const own = site.updates();
  gone.write('still here');
  await site.settle();
  expect(gone.frames).toHaveLength(heard);
  expect(wroteText(stays)).toBe(others);
  expect(own).toBeGreaterThanOrEqual(stored);
  expect(site.updates()).toBe(own);
}

async function isIn(site: Site, page: OpenPage, other: OpenPage) {
  expect(page.closed()).toBeNull();
  const heard = wroteText(page);
  other.write(`for you ${heard}`);
  await site.settle();
  expect(wroteText(page)).toBe(heard + 1);
}

describe('a change the api makes ends the sessions at once', () => {
  it('a document taken out of its team lets every former member go, and keeps its owner and a link', async () => {
    const site = await accessSite();
    await site.link('EDITCODE', 'edit');
    const ann = await site.open('ann', { account: 'ann' });
    const ben = await site.open('ben', { account: 'ben' });
    const cas = await site.open('cas', { account: 'cas' });
    const guest = await site.open('guest', { code: 'EDITCODE' });

    expect(
      await site.change('PUT', '/api/documents/A/folder', { folderId: null, teamId: null }),
    ).toBe(204);

    expect([ben.closed(), cas.closed()]).toEqual([CHANGED, CHANGED]);
    expect(ann.people()).toEqual(['guest']);
    await isOut(site, ben, ann);
    await isIn(site, guest, ann);
  });

  it('a document that goes to another team lets the members of the old one go', async () => {
    const site = await accessSite();
    site.sql.exec("UPDATE team_members SET user_id = 'user_cas' WHERE id = 't2-dee'");
    const ann = await site.open('ann', { account: 'ann' });
    const ben = await site.open('ben', { account: 'ben' });
    const cas = await site.open('cas', { account: 'cas' });

    expect(
      await site.change('PUT', '/api/documents/A/folder', { folderId: null, teamId: 't2' }),
    ).toBe(204);

    expect(ben.closed()).toEqual(CHANGED);
    await isOut(site, ben, ann);
    await isIn(site, cas, ann);
  });

  it('a deleted team lets its members go from all of its documents', async () => {
    const site = await accessSite(['A', 'B']);
    const ann = await site.open('ann', { account: 'ann' });
    const ben = await site.open('ben', { account: 'ben' });
    const cas = await site.open('cas', { account: 'cas' }, 'B');

    expect(await site.change('DELETE', '/api/teams/t1')).toBe(204);

    expect([ben.closed(), cas.closed()]).toEqual([CHANGED, CHANGED]);
    expect(ann.closed()).toBeNull();
    await isOut(site, ben, ann);
  });

  it('keeps what he sent before it', async () => {
    const site = await accessSite();
    const ann = await site.open('ann', { account: 'ann' });
    const ben = await site.open('ben', { account: 'ben' });
    ben.write('my last words');
    await site.change('DELETE', '/api/teams/t1');
    expect(ben.closed()).toEqual(CHANGED);
    expect(wroteText(ann)).toBe(1);
    expect(site.updates()).toBe(1);
  });

  it('a room that slept closes them on its wake', async () => {
    const site = await accessSite();
    const ann = await site.open('ann', { account: 'ann' });
    const ben = await site.open('ben', { account: 'ben' });
    site.wake();
    await site.change('DELETE', '/api/teams/t1');
    expect(ben.closed()).toEqual(CHANGED);
    // Its page never closes its side: the next wake still knows the session is over.
    site.wake();
    await isOut(site, ben, ann);
    expect(ann.people()).toEqual([]);
  });

  it('a room that cannot be reached holds nobody past his admission', async () => {
    const site = await accessSite();
    const ann = await site.open('ann', { account: 'ann' });
    const ben = await site.open('ben', { account: 'ben' });
    site.offline.add('A');
    expect(await site.change('DELETE', '/api/teams/t1')).toBe(204);
    site.offline.delete('A');
    expect(ben.closed()).toBeNull();

    vi.advanceTimersByTime(ADMISSION_HOLD_MS);
    const heard = wroteText(ben);
    ann.write('secret');
    expect(await ann.renew()).toBe(200);
    await site.settle();
    expect(await ben.renew()).toBe(404);
    vi.advanceTimersByTime(RENEWAL_ANSWER_MS);

    expect(wroteText(ben)).toBe(heard);
    expect(ben.closed()).toEqual(LAPSED);
    expect(ann.people()).toEqual([]);
    await isOut(site, ben, ann);
  });

  it('tells the owner who lost the document to a member that he owns it no more', async () => {
    const site = await accessSite();
    site.sql.exec("UPDATE documents SET owner_id = 'user_cas'");
    const ann = await site.open('ann', { account: 'ann' });
    const cas = await site.open('cas', { account: 'cas' });
    // Ann, a member, takes it into her own files.
    await site.change('PUT', '/api/documents/A/folder', { folderId: null, teamId: null });
    expect(cas.closed()).toEqual(CHANGED);
    expect(ann.closed()).toBeNull();
  });
});

describe('an admission has an end', () => {
  it.each(['view', 'edit'] as const)('a link that ran out lets a %s listener go', async (role) => {
    const site = await accessSite();
    await site.link('SOMECODE', role);
    vi.advanceTimersByTime(WEEK_MS - 60_000);
    const ann = await site.open('ann', { account: 'ann' });
    const guest = await site.open('guest', { code: 'SOMECODE' });
    ann.say({ kind: 'op', op: { kind: 'document-meta', name: 'For all' } });
    await site.settle();
    vi.advanceTimersByTime(60_000);

    const heard = guest.heard('op').length;
    expect(heard).toBe(1);
    ann.say({ kind: 'op', op: { kind: 'document-meta', name: 'Secret' } });
    expect(guest.heard('op')).toHaveLength(heard);
    expect(guest.heard('renew')).toHaveLength(1);
    expect(await guest.renew()).toBe(404);
    vi.advanceTimersByTime(RENEWAL_ANSWER_MS);
    expect(guest.closed()).toEqual(LAPSED);
    expect(guest.heard('op')).toHaveLength(heard);
    expect(ann.people()).toEqual([]);
    expect(ann.closed()).toBeNull();
  });

  it('a link that ran out takes nothing more from one who writes', async () => {
    const site = await accessSite();
    await site.link('SOMECODE', 'edit');
    vi.advanceTimersByTime(WEEK_MS - 60_000);
    const ann = await site.open('ann', { account: 'ann' });
    const guest = await site.open('guest', { code: 'SOMECODE' });
    vi.advanceTimersByTime(60_000);
    guest.write('too late');
    await site.settle();
    expect(await guest.renew()).toBe(404);
    vi.advanceTimersByTime(RENEWAL_ANSWER_MS);
    await site.settle();
    expect(guest.closed()).toEqual(LAPSED);
    expect(wroteText(ann)).toBe(0);
    expect(site.updates()).toBe(0);
  });

  it('a page that may stay loses nothing, in either direction, and nobody sees it go', async () => {
    const site = await accessSite();
    const ann = await site.open('ann', { account: 'ann' });
    const ben = await site.open('ben', { account: 'ben' });
    vi.advanceTimersByTime(ADMISSION_HOLD_MS);
    ann.write('one');
    ben.write('two');
    await site.settle();
    expect(site.updates()).toBe(0);
    const rosters = ann.heard('presence').length;

    expect([await ann.renew(), await ben.renew()]).toEqual([200, 200]);
    await site.settle();

    expect(site.updates()).toBeGreaterThan(0);
    expect([wroteText(ann), wroteText(ben)]).toEqual([1, 1]);
    vi.advanceTimersByTime(RENEWAL_ANSWER_MS * 2);
    expect([ann.closed(), ben.closed()]).toEqual([null, null]);
    expect(ann.heard('presence')).toHaveLength(rosters);
    expect(ann.heard('renew')).toHaveLength(1);
  });

  it('asks nothing of anyone while nothing happens', async () => {
    const site = await accessSite();
    const ann = await site.open('ann', { account: 'ann' });
    const ben = await site.open('ben', { account: 'ben' });
    vi.advanceTimersByTime(8 * 3_600_000);
    expect([...ann.heard('renew'), ...ben.heard('renew')]).toEqual([]);
    expect([ann.closed(), ben.closed()]).toEqual([null, null]);
  });

  it('judges a session by its own end after the room slept', async () => {
    const site = await accessSite();
    const ann = await site.open('ann', { account: 'ann' });
    const ben = await site.open('ben', { account: 'ben' });
    vi.advanceTimersByTime(ADMISSION_HOLD_MS);
    site.wake();
    ann.write('secret');
    await ann.renew();
    await site.settle();
    expect(wroteText(ben)).toBe(0);
    expect(ben.heard('renew')).toHaveLength(1);
  });

  it('never outlasts the session token that gave it, so a device signed out elsewhere leaves', async () => {
    const site = await accessSite();
    const ann = await site.open('ann', { account: 'ann' });
    const lost = await site.open('lost', { account: 'ann', credentialEndsAt: Date.now() + 60_000 });
    vi.advanceTimersByTime(60_000);
    ann.write('secret');
    await site.settle();
    vi.advanceTimersByTime(RENEWAL_ANSWER_MS);
    expect(wroteText(lost)).toBe(0);
    expect(lost.closed()).toEqual(LAPSED);
  });

  it('lets nobody go on with more than he may now', async () => {
    const site = await accessSite();
    await site.link('SOMECODE', 'edit');
    const guest = await site.open('guest', { code: 'SOMECODE' });
    site.sql.exec("UPDATE share_links SET level = 'view'");
    vi.advanceTimersByTime(ADMISSION_HOLD_MS);
    guest.write('x');
    expect(await guest.renew()).toBe(409);
    expect(guest.closed()).toEqual(CHANGED);
  });

  it('lets a page go that lets too much wait, and what waited with it', async () => {
    const site = await accessSite();
    const ann = await site.open('ann', { account: 'ann' });
    const ben = await site.open('ben', { account: 'ben' });
    vi.advanceTimersByTime(ADMISSION_HOLD_MS);
    const name = 'x'.repeat(200 * 1024);
    for (let i = 0; i < 6; i++) ben.say({ kind: 'op', op: { kind: 'document-meta', name } });
    vi.advanceTimersByTime(1);
    expect(ben.closed()).toEqual(LAPSED);
    expect(await ben.renew()).toBe(409);
    expect(ann.heard('op')).toEqual([]);
    expect(ann.closed()).toBeNull();
  });

  it('forgets the ask of a page that closed by itself', async () => {
    const site = await accessSite();
    const ann = await site.open('ann', { account: 'ann' });
    const ben = await site.open('ben', { account: 'ben' });
    vi.advanceTimersByTime(ADMISSION_HOLD_MS);
    ben.say({ kind: 'op', op: { kind: 'document-meta', name: 'Bye' } });
    ben.leave();
    // The list without him is what she is asked for.
    expect(await ann.renew()).toBe(200);
    expect(ann.people()).toEqual([]);
    expect(await ben.renew()).toBe(409);
    vi.advanceTimersByTime(RENEWAL_ANSWER_MS);
    expect(ben.closed()).toBeNull();
    expect(ann.closed()).toBeNull();
  });

  it('answers only an ask the room put, once', async () => {
    const site = await accessSite();
    const ann = await site.open('ann', { account: 'ann' });
    expect(await ann.renew('made-up')).toBe(409);
    vi.advanceTimersByTime(ADMISSION_HOLD_MS);
    ann.write('x');
    expect([await ann.renew(), await ann.renew()]).toEqual([200, 409]);
    expect(ann.closed()).toBeNull();
  });
});
