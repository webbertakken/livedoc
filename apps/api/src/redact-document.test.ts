// A document's ownerId is a credential, not a label — for a guest owner it IS
// the X-Owner-Id bearer value, and /api/migrate will move that owner's entire
// workspace to whoever presents it. So "who gets to see it" is a security
// rule, and it gets a suite of its own rather than living inside one route's.
import { describe, expect, it } from 'vitest';
import { redactDocumentForReader, redactDocumentForScope } from './redact-document';
import type { RouteContext, WorkbenchContext } from './routes/context';
import type { DocumentDTO } from './types';

// A guest-owned document: the owner id is the UUID that identifies that
// browser, which is exactly the value that must not travel.
const GUEST_OWNER = '0f5ca4af-9a8a-4a60-be5e-1179e5555880';
const liveDoc = {
  id: 'd1',
  ownerId: GUEST_OWNER,
  name: 'Plan',
  shareCode: 'EDITCODE',
} as DocumentDTO;

const by = (caller: string | null, told: Partial<RouteContext> = {}) => ({
  resolveOwner: () => caller,
  ...told,
});

describe('redactDocumentForReader', () => {
  it('hands the owner their own id back untouched', () => {
    // Same object, not a copy: the owner path is the hot one (every editor
    // load) and there is nothing to rewrite.
    expect(redactDocumentForReader(liveDoc, by(GUEST_OWNER))).toBe(liveDoc);
  });

  it('blanks it for a share-link visitor', () => {
    const out = redactDocumentForReader(liveDoc, by('some-other-guest'));
    expect(out.ownerId).toBe('');
    // Everything else survives — the visitor still needs the document.
    expect(out.id).toBe('d1');
    expect(out.name).toBe('Plan');
  });

  // The primary share code is the document's OLDEST link, of any role. Handing
  // it to a view-link visitor handed them an edit link.
  it('withholds the primary share code from a share-link visitor', () => {
    expect(redactDocumentForReader(liveDoc, by('some-other-guest')).shareCode).toBeNull();
    expect(redactDocumentForReader(liveDoc, by(null)).shareCode).toBeNull();
  });

  it('hands the owner their primary share code', () => {
    expect(redactDocumentForReader(liveDoc, by(GUEST_OWNER)).shareCode).toBe('EDITCODE');
  });

  it('withholds it from a caller of the owner that may only read', () => {
    const token = { id: 'tok-1', readOnly: true };
    const workbench = { level: 'view' } as WorkbenchContext;
    for (const told of [{ token }, { workbench }]) {
      const out = redactDocumentForReader(liveDoc, by(GUEST_OWNER, told));
      expect(out.shareCode).toBeNull();
      expect(out.ownerId).toBe(GUEST_OWNER);
    }
    const full = { token: { id: 'tok-1', readOnly: false } };
    expect(redactDocumentForReader(liveDoc, by(GUEST_OWNER, full)).shareCode).toBe('EDITCODE');
  });

  it('blanks it for an unidentified caller', () => {
    expect(redactDocumentForReader(liveDoc, by(null)).ownerId).toBe('');
  });

  it('never mutates the row it was handed', () => {
    redactDocumentForReader(liveDoc, by(null));
    expect(liveDoc.ownerId).toBe(GUEST_OWNER);
  });

  it('does not let an empty caller match an empty ownerId', () => {
    // Belt and braces on the `caller &&` guard: an already-blank row must not
    // read as "this caller is the owner" for a caller with no identity, which
    // a bare `caller === ownerId` would.
    const blanked = { ...liveDoc, ownerId: '' } as DocumentDTO;
    expect(redactDocumentForReader(blanked, by('')).ownerId).toBe('');
    expect(redactDocumentForReader(blanked, by(null)).ownerId).toBe('');
  });

  it('blanks a string that is merely similar', () => {
    expect(redactDocumentForReader(liveDoc, by(`${GUEST_OWNER} `)).ownerId).toBe('');
    expect(redactDocumentForReader(liveDoc, by(GUEST_OWNER.toUpperCase())).ownerId).toBe('');
  });
});

// docs/specs/013-workspace/tab-scoped-share-links.md. A scoped visitor's copy of the document keeps every
// tab in place, so the bar can draw a "Not shared" pill for it, but nothing about a
// tab outside their scope beyond its id and position.
describe('redactDocumentForScope', () => {
  const tabs = [
    {
      id: 't1',
      documentId: 'd1',
      name: 'Pricing',
      orderIndex: 0,
      updatedAt: 5,
      rev: 9,
      folder: 'Money',
    },
    { id: 't2', documentId: 'd1', name: 'Roadmap', orderIndex: 1, updatedAt: 6 },
  ];
  const full = { ...liveDoc, tabs, presentation: '{"slides":[]}' } as DocumentDTO;

  it('marks every tab outside the scope out of scope, keeping only id and position', () => {
    const out = redactDocumentForScope(full, 't2');
    expect(out.tabs[0]).toEqual({
      id: 't1',
      documentId: 'd1',
      name: '',
      orderIndex: 0,
      updatedAt: 0,
      outOfScope: true,
    });
  });

  it('leaves the scoped tab as it is', () => {
    expect(redactDocumentForScope(full, 't2').tabs[1]).toEqual(tabs[1]);
  });

  it('drops the slide deck, which spans tabs', () => {
    expect(redactDocumentForScope(full, 't2').presentation).toBeNull();
  });

  it('hands an unscoped reader the document untouched', () => {
    expect(redactDocumentForScope(full, null)).toBe(full);
  });

  // docs/specs/013-workspace/tab-scoped-share-links.md "Drawing tabs".
  it("keeps the scope tab's drawing tabs whole and another tab's drawing unlisted", () => {
    const mine = {
      id: 'd2',
      documentId: 'd1',
      name: 'Drawing 1',
      orderIndex: 2,
      updatedAt: 7,
      drawingOf: 't2',
    };
    const theirs = {
      id: 'd3',
      documentId: 'd1',
      name: 'Drawing 2',
      orderIndex: 3,
      updatedAt: 8,
      drawingOf: 't1',
    };
    const out = redactDocumentForScope({ ...full, tabs: [...tabs, mine, theirs] }, 't2');
    expect(out.tabs[2]).toEqual(mine);
    expect(out.tabs[3]).toEqual({
      id: 'd3',
      documentId: 'd1',
      name: '',
      orderIndex: 3,
      updatedAt: 0,
      outOfScope: true,
      drawingOf: 't1',
    });
  });
});
