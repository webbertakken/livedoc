import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../types';

const { visitedLinkCode } = vi.hoisted(() => ({ visitedLinkCode: vi.fn() }));
vi.mock('../db', () => ({ visitedLinkCode }));

import { visitHandle, withVisitOpened } from './read-only-caller';

const env = {} as Env;
const ask = (path: string, code?: string) =>
  new Request(`https://api.test${path}`, code ? { headers: { 'X-Share-Code': code } } : {});

beforeEach(() => {
  visitedLinkCode.mockReset().mockResolvedValue('EDITCODE');
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
});

describe('withVisitOpened', () => {
  it('puts the code of the visit where its handle was', async () => {
    const byHeader = await withVisitOpened(env, ask('/api/documents/d1', visitHandle('d1')), 'me');
    expect(byHeader.headers.get('X-Share-Code')).toBe('EDITCODE');
    const byPath = await withVisitOpened(env, ask('/api/share/visit_d1/card?x=1'), 'me');
    expect(byPath.url).toBe('https://api.test/api/share/EDITCODE/card?x=1');
    expect(visitedLinkCode).toHaveBeenCalledWith(env, 'me', 'd1');
  });

  it('leaves a handle that opens nothing as the unknown code it is', async () => {
    visitedLinkCode.mockResolvedValue(null);
    const asked = await withVisitOpened(env, ask('/api/share/visit_d1', visitHandle('d1')), 'me');
    expect(asked.url).toBe('https://api.test/api/share/visit_d1');
    expect(asked.headers.get('X-Share-Code')).toBe('visit_d1');
  });

  it.each([
    ['a share code', ask('/api/share/EDITCODE', 'EDITCODE'), 'me'],
    ['no code', ask('/api/documents/d1'), 'me'],
    ['a handle that names no document', ask('/api/share/visit_', 'visit_a b'), 'me'],
    ['a caller with no verified account', ask('/api/share/visit_d1', 'visit_d1'), null],
  ])('looks nothing up for %s', async (_name, request, account) => {
    expect(await withVisitOpened(env, request, account)).toBe(request);
    expect(visitedLinkCode).not.toHaveBeenCalled();
  });
});
