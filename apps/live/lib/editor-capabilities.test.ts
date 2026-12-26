import { describe, expect, it } from 'vitest';
import type { Element } from '@livedoc/document';
import { contentAddBlocked, resolveEditorCapabilities } from './editor-capabilities';

// docs/specs/013-workspace/share-roles.md "What a Participant changes", as the editor renders it.
const ME = 'a'.repeat(32);
const box = { x: 0, y: 0, width: 10, height: 10 };
const sticky = (extra: Record<string, unknown> = {}) =>
  ({ id: 's', type: 'sticky', ...box, ...extra }) as Element;
const shape = (extra: Record<string, unknown> = {}) =>
  ({ id: 'h', type: 'shape', shape: 'rectangle', ...box, ...extra }) as unknown as Element;

describe('resolveEditorCapabilities', () => {
  it('gives an Editor everything', () => {
    const can = resolveEditorCapabilities({
      level: 'edit',
      adderKey: null,
      viewersCopyOut: true,
      tabLocked: false,
    });
    expect(can.takePart && can.addContent && can.planCards && can.sheetCells).toBe(true);
    // Suggestions are an Editor's alone (docs/specs/021-event-storming/suggestions.md "Share roles").
    expect(can.suggestions).toBe(true);
    // So are the kept candidate contexts' acts (docs/specs/021-event-storming/candidate-contexts.md "Share roles").
    expect(can.contexts).toBe(true);
    // And the board's structure: marking, answering and naming (board-structure.md "Share roles").
    expect(can.structure).toBe(true);
    expect(can.remove(shape()) && can.move(shape()) && can.recolour(shape())).toBe(true);
  });

  // Locks the role in as capabilities are added: every flag and every per-element check is false for a Viewer (with
  // copying out off, the one thing the sharing may give it, docs/specs/013-workspace/copy-out.md).
  it('gives a Viewer nothing at all, whatever the element', () => {
    const can = resolveEditorCapabilities({
      level: 'view',
      adderKey: ME,
      viewersCopyOut: false,
      tabLocked: false,
    });
    const els = [sticky(), sticky({ addedBy: ME }), shape(), shape({ shape: 'mind-node' })];
    for (const [key, value] of Object.entries(can)) {
      if (key === 'level') continue;
      if (typeof value === 'function') {
        for (const el of els) expect(value(el), key).toBe(false);
      } else expect(value, key).toBe(key === 'commentKey' ? null : false);
    }
  });

  it('gives a Viewer nothing', () => {
    const can = resolveEditorCapabilities({
      level: 'view',
      adderKey: ME,
      viewersCopyOut: true,
      tabLocked: false,
    });
    expect(
      can.takePart || can.addContent || can.planCards || can.sheetCells || can.suggestions,
    ).toBe(false);
    expect(
      can.writeText(sticky()) || can.move(sticky()) || can.remove(sticky({ addedBy: ME })),
    ).toBe(false);
  });

  it('lets a Participant write anywhere, move and recolour stickies, remove only its own', () => {
    const can = resolveEditorCapabilities({
      level: 'participate',
      adderKey: ME,
      viewersCopyOut: true,
      tabLocked: false,
    });
    // A Participant who moves a note changes no context (candidate-contexts.md "Share roles").
    expect(can.contexts).toBe(false);
    // Marking, answering and naming a lane each reshape the board (board-structure.md "Share roles").
    expect(can.structure).toBe(false);
    expect(can.takePart && can.addContent && can.planCards && can.sheetCells).toBe(true);
    expect(can.writeText(shape())).toBe(true);
    expect(can.writeText(shape({ locked: true }))).toBe(false);
    expect(can.writeText(shape({ shape: 'session-button', label: 'Poll' }))).toBe(false);
    expect(can.move(sticky())).toBe(true);
    expect(can.move(shape())).toBe(false);
    expect(can.move(shape({ shape: 'mind-node' }))).toBe(true);
    expect(can.resize(sticky())).toBe(true);
    expect(can.resize(shape())).toBe(false);
    expect(can.resize(shape({ addedBy: ME }))).toBe(true);
    expect(can.resize(sticky({ locked: true }))).toBe(false);
    const text = { id: 'x', type: 'text', ...box } as Element;
    expect(can.move(text) || can.resize(text)).toBe(false);
    expect(can.move({ ...text, addedBy: ME } as Element)).toBe(true);
    expect(can.recolour(sticky())).toBe(true);
    expect(can.recolour(shape())).toBe(false);
    expect(can.remove(sticky())).toBe(false);
    expect(can.remove(sticky({ addedBy: 'b'.repeat(32) }))).toBe(false);
    expect(can.remove(sticky({ addedBy: ME }))).toBe(true);
    expect(can.remove(shape({ shape: 'mind-node', addedBy: ME }))).toBe(true);
    expect(can.remove(shape({ shape: 'mind-node' }))).toBe(true);
    expect(can.remove(shape())).toBe(false);
    expect(can.remove(sticky({ addedBy: ME, locked: true }))).toBe(false);
  });

  // docs/specs/035-pdf-documents/editing-modes.md "Share roles": Reviewing's changes are `pdfReviews`, Editing's
  // `pdfEdits`. Ruling F7 gives a Participant all of Reviewing; the room checks what a Participant's update touches.
  it('gives Reviewing a PDF to a Participant, and Editing it to an Editor alone', () => {
    const can = (level: 'edit' | 'participate' | 'view') =>
      resolveEditorCapabilities({ level, adderKey: ME, viewersCopyOut: true, tabLocked: false });
    expect([can('edit').pdfReviews, can('edit').pdfEdits]).toEqual([true, true]);
    expect([can('participate').pdfReviews, can('participate').pdfEdits]).toEqual([true, false]);
    expect([can('view').pdfReviews, can('view').pdfEdits]).toEqual([false, false]);
  });

  // docs/specs/034-text-documents/review.md "Threads in the margin", Who: an Editor or a Participant comments with its key.
  it('signs comments with the adder key for an Editor and a Participant, never for a Viewer', () => {
    const key = (level: 'edit' | 'participate' | 'view', adderKey: string | null = ME) =>
      resolveEditorCapabilities({ level, adderKey, viewersCopyOut: true, tabLocked: false })
        .commentKey;
    expect([key('edit'), key('participate'), key('view')]).toEqual([ME, ME, null]);
    expect([key('edit', null), key('participate', null)]).toEqual([null, null]);
  });

  it('adds nothing before the room has handed over its adder key', () => {
    const can = resolveEditorCapabilities({
      level: 'participate',
      adderKey: null,
      viewersCopyOut: true,
      tabLocked: false,
    });
    expect(can.addContent).toBe(false);
    expect(can.remove(sticky({ addedBy: ME }))).toBe(false);
    expect(can.writeText(sticky())).toBe(true);
  });
});

// A Participant's content-adding gestures (docs/specs/013-workspace/share-roles.md "The Participant palette"): a
// sticky dragged from its palette landed nowhere while the placement helpers took the structural guard.
describe('contentAddBlocked', () => {
  const base = {
    participating: false,
    canAddContent: false,
    blocked: false,
    structureBlocked: true,
  };
  it('opens to a Participant that may add content', () => {
    expect(contentAddBlocked({ ...base, participating: true, canAddContent: true })).toBe(false);
  });
  it('keeps a Participant shut until it holds an adder key, and on a locked tab', () => {
    expect(contentAddBlocked({ ...base, participating: true, canAddContent: false })).toBe(true);
    expect(
      contentAddBlocked({ ...base, participating: true, canAddContent: true, blocked: true }),
    ).toBe(true);
  });
  it('keeps a Viewer shut, and lets an Editor through on the structural guard', () => {
    expect(contentAddBlocked(base)).toBe(true);
    expect(contentAddBlocked({ ...base, structureBlocked: false })).toBe(false);
  });
});

// docs/specs/013-workspace/copy-out.md "Who may copy out": an Editor always; a Participant or a Viewer while the
// document's sharing leaves copying out on.
describe('copy out', () => {
  it.each([
    ['edit', true, true],
    ['edit', false, true],
    ['participate', true, true],
    ['participate', false, false],
    ['view', true, true],
    ['view', false, false],
  ] as const)('lets %s copy out with the setting %s: %s', (level, viewersCopyOut, copyOut) => {
    expect(
      resolveEditorCapabilities({ level, adderKey: 'k', viewersCopyOut, tabLocked: false }).copyOut,
    ).toBe(copyOut);
  });
});

// docs/specs/006-document/locked-tabs.md: a locked tab changes for nobody, and says so apart from the level.
describe('on a locked tab', () => {
  const on = (level: 'edit' | 'participate' | 'view') =>
    resolveEditorCapabilities({ level, adderKey: 'k', viewersCopyOut: true, tabLocked: true });

  it.each(['edit', 'participate', 'view'] as const)('changes nothing at the level %s', (level) => {
    const sticky = { id: 's', type: 'sticky', x: 0, y: 0, width: 1, height: 1, addedBy: 'k' };
    const el = sticky as unknown as Element;
    const can = on(level);
    expect(can).toMatchObject({
      level,
      tabLocked: true,
      shapesTab: false,
      addContent: false,
      planCards: false,
      sheetCells: false,
      textDocumentEdits: false,
      pdfReviews: false,
      pdfEdits: false,
    });
    for (const may of [can.writeText, can.move, can.resize, can.recolour, can.remove])
      expect(may(el)).toBe(false);
  });

  it('leaves taking part, comments and copying out as the level has them', () => {
    expect(on('participate')).toMatchObject({ takePart: true, commentKey: 'k', copyOut: true });
    expect(on('view')).toMatchObject({ takePart: false, commentKey: null });
  });
});
