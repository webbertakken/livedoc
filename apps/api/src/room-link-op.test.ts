import { describe, expect, it } from 'vitest';
import { isShareLinkOp, linkOpFor } from './room-link-op';

const op = { kind: 'share-rescoped', code: 'EDITCODE' } as const;

describe('linkOpFor', () => {
  it('tells the sessions the link admitted', () => {
    expect(linkOpFor(op, { shareCode: 'EDITCODE' }, false)).toEqual(op);
    expect(linkOpFor(op, { shareCode: 'EDITCODE' }, true)).toEqual(op);
  });

  it('tells nobody else the code, which stays live after a rescope', () => {
    expect(linkOpFor(op, { shareCode: 'VIEWCODE' }, true)).toBeNull();
    expect(linkOpFor(op, { shareCode: null }, false)).toBeNull();
    expect(linkOpFor(op, null, true)).toBeNull();
  });

  it('tells a workbench session at view the handle it holds, never the code', () => {
    const frame = { shareCode: 'EDITCODE', workbenchPairing: 'pair-1', documentId: 'd1' };
    expect(linkOpFor(op, frame, true)).toEqual({ kind: 'share-rescoped', code: 'visit_d1' });
    expect(linkOpFor(op, { ...frame, documentId: null }, true)).toBeNull();
    expect(linkOpFor(op, frame, false)).toEqual(op);
  });
});

describe('isShareLinkOp', () => {
  it('names the two ops that end a link’s sessions', () => {
    expect(isShareLinkOp(op)).toBe(true);
    expect(isShareLinkOp({ kind: 'share-revoked', code: 'X' })).toBe(true);
    expect(isShareLinkOp({ kind: 'share-revoked' })).toBe(false);
    expect(isShareLinkOp({ kind: 'select', code: 'X' })).toBe(false);
    expect(isShareLinkOp(null)).toBe(false);
  });
});
