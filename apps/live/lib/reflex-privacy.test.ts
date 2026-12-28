// @vitest-environment jsdom
import { join } from 'node:path';
import { pagesOf } from '@livedoc/next-config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// docs/specs/017-telemetry/reflex.md "Never told": the address of a document or a form is a secret, and so is every word
// of an error. These read the requests that the package itself sends.

const DOCUMENT = '6f1c9a52-3f0e-4c1b-9d57-0a2b3c4d5e6f';
const FORM = 'M1SK9OVYzeEPolpJZrQQdx';
const TYPED = 'the salary of my neighbour';

const sent = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));

async function openAt(address: string) {
  history.replaceState(null, '', address);
  // A page of an earlier test hears the move as well: what it tells is not looked at.
  leave();
  sent.mockClear();
  const { beginTelling } = await import('@livedoc/telemetry-client/reflex-telling');
  return beginTelling('abc');
}

const leave = () => window.dispatchEvent(new Event('pagehide'));
const bodies = () => sent.mock.calls.map(([, init]) => init?.body as string);

beforeEach(() => {
  vi.resetModules();
  sent.mockClear();
  vi.stubGlobal('fetch', sent);
  // jsdom has no such class.
  vi.stubGlobal('PerformanceNavigationTiming', class {});
  vi.stubEnv(
    'NEXT_PUBLIC_REFLEX_PAGES',
    JSON.stringify(pagesOf(join(import.meta.dirname, '../app'))),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('what a page tells Reflex', () => {
  it.each([
    [`/document/${DOCUMENT}?s=${FORM}#t=${DOCUMENT}`, '/document/[id]', '/document'],
    [`/form/${FORM}`, '/form/[code]', '/form'],
    [`/explorer/folder?id=${DOCUMENT}`, '/explorer/folder', '/explorer'],
  ])('names %s by its pattern alone', async (address, page, part) => {
    await openAt(address);
    leave();

    const told = bodies().map((body) => JSON.parse(body) as { events: unknown[] });
    expect(told.flatMap(({ events }) => events)).toEqual([
      ['visit', 'part', part],
      ['visit', 'page', page],
    ]);
    expect(bodies().join()).not.toMatch(new RegExp(`${DOCUMENT}|${FORM}`));
  });

  it('names nothing but the part for an address that is no page', async () => {
    await openAt(`/document/${DOCUMENT}/${TYPED}`);
    leave();

    expect(bodies().join()).not.toMatch(/6f1c9a52|salary|neighbour/);
    expect(bodies().join()).toContain('["visit","part","/document"]');
  });

  it('tells of an error where it was, and no word of it', async () => {
    const telling = await openAt(`/document/${DOCUMENT}`);
    telling.error(new Error(`could not save ${TYPED} in ${DOCUMENT}`));
    leave();

    const errors = bodies().flatMap((body) => (JSON.parse(body) as { errors: object[] }).errors);
    expect(errors).toEqual([
      expect.objectContaining({ step: '/document', page: '/document/[id]' }),
    ]);
    expect(bodies().join()).not.toMatch(/6f1c9a52|salary|neighbour|could not save/);
  });

  it('asks for no cookie: a visit is told, and no visitor', async () => {
    await openAt('/explorer/home');
    leave();

    expect(bodies().join()).not.toContain('visitor');
    expect(sessionStorage.length).toBe(0);
  });
});
