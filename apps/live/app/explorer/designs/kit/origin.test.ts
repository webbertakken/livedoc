import { describe, expect, it } from 'vitest';
import { OFFLINE_OWNER_ID } from '@/lib/offline/offline-store';
import { countOrigins, ofOrigin, originOf } from './origin';

// docs/specs/013-workspace/explorer-designs.md "Whose work it is".
const ME = 'me';
const doc = (over: object = {}) => ({ ownerId: ME, source: null, ...over }) as never;

describe('originOf', () => {
  it('counts what a tool made for the person as Generated, whichever door it came through', () => {
    for (const source of ['ai', 'mcp', 'cli'])
      expect(originOf(doc({ source }), ME)).toBe('generated');
  });

  it('counts the rest of their own as theirs, this browser’s among them', () => {
    expect(originOf(doc(), ME)).toBe('you');
    expect(originOf(doc({ ownerId: OFFLINE_OWNER_ID }), ME)).toBe('you');
  });

  it('counts anyone else’s as Others, generated or not', () => {
    expect(originOf(doc({ ownerId: 'priya' }), ME)).toBe('others');
    expect(originOf(doc({ ownerId: 'priya', source: 'mcp' }), ME)).toBe('others');
    expect(originOf(doc({ ownerId: '', shared: { role: 'edit' } }), ME)).toBe('others');
  });
});

describe('the switch', () => {
  const docs = [doc(), doc({ source: 'mcp' }), doc({ source: 'cli' }), doc({ ownerId: 'priya' })];

  it('counts every document once', () => {
    expect(countOrigins(docs, ME)).toEqual({ all: 4, you: 1, generated: 2, others: 1 });
  });

  it('keeps the list’s order in each part', () => {
    expect(ofOrigin(docs, 'generated', ME)).toEqual([docs[1], docs[2]]);
    expect(ofOrigin(docs, 'all', ME)).toEqual(docs);
  });
});
