import { createArrow, createShape, createText, type Element, type Tab } from '@livedoc/document';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { settleContentOp } from './room-op-content';

// What an op puts in a document is held to a save's rules before anyone draws it
// (docs/specs/012-collaboration/realtime-conflict-resolution.md "Content is held to a save's rules").

const tab = (elements: unknown[]) => ({ id: 't', name: 'Tab', elements }) as Tab;
const add = (element: unknown) => ({ kind: 'el', tabId: 't', op: { kind: 'add', at: 0, element } });
const wholeTab = (value: unknown) => ({ kind: 'tab', tabId: 't', tab: value });
const elementOf = (op: unknown) => (op as { op: { element: Element } }).op.element;

const TEXT = createText(0, 0);
const ARROW = createArrow(0, 0, 90, 90);

describe('settleContentOp', () => {
  afterEach(() => vi.restoreAllMocks());

  it('hands a well-formed op back as it came', () => {
    for (const op of [
      add(TEXT),
      wholeTab(tab([TEXT, ARROW])),
      { kind: 'tab-meta', tabId: 't', patch: { name: 'New', theme: 'x' } },
      { kind: 'el', tabId: 't', op: { kind: 'remove', id: 'a' } },
      { kind: 'vote', tabId: 't' },
    ])
      expect(settleContentOp(op)).toBe(op);
  });

  it('settles a style of the wrong type, as a save does', () => {
    const element = elementOf(settleContentOp(add({ ...TEXT, fontWeight: '400', opacity: 0.5 })));

    expect(element).toEqual({ ...TEXT, opacity: 0.5 });
    expect(settleContentOp(wholeTab(tab([{ ...ARROW, strokeWidth: '2' }])))).toEqual(
      wholeTab(tab([ARROW])),
    );
  });

  it('packs a stroke in the former shape, from a browser loaded before a deploy', () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const stroke = {
      id: 'f1',
      type: 'freehand',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      closed: false,
      points: [
        { nx: 0, ny: 0 },
        { nx: 1, ny: 1 },
      ],
      pressures: [0.5, 0.5],
    };
    const packed = expect.objectContaining({ packedPoints: expect.any(String) });

    expect(elementOf(settleContentOp(add(stroke)))).toEqual(packed);
    expect(settleContentOp(wholeTab(tab([stroke])))).toEqual(wholeTab(tab([packed])));
  });

  it('keeps a chip on its host, which its own op does not carry', () => {
    const badge = { ...createShape('badge', 0, 0), attachedTo: 'host', attachAt: 'top-right' };
    const note = { ...createShape('pointer-note', 0, 0), attachedTo: 'host' };

    expect(elementOf(settleContentOp(add(badge)))).toBe(badge);
    expect(elementOf(settleContentOp(add(note)))).toBe(note);
  });

  it('refuses an element a save would refuse', () => {
    const text = { kind: 'free', x: '0', y: 0 };

    expect(settleContentOp(add({ ...ARROW, from: text }))).toBeNull();
    expect(settleContentOp(add({ ...TEXT, x: '0' }))).toBeNull();
    expect(settleContentOp(add('text'))).toBeNull();
    expect(settleContentOp({ kind: 'el', tabId: 't', op: { kind: 'update' } })).toBeNull();
  });

  it('refuses a whole tab a save would refuse, one the migrations cannot read included', () => {
    const unreadable = { ...createShape('badge', 0, 0), label: 5 };

    expect(settleContentOp(wholeTab(tab([TEXT, { ...ARROW, from: null }])))).toBeNull();
    expect(settleContentOp(wholeTab(tab([{ ...ARROW, strokeWidth: '2' }, unreadable])))).toBeNull();
    expect(settleContentOp(wholeTab(undefined))).toBeNull();
  });

  it("settles a tab's own fields and refuses a name that is no text", () => {
    const meta = (patch: unknown) => ({ kind: 'tab-meta', tabId: 't', patch });

    expect(settleContentOp(meta({ theme: 'x', backgroundColor: 3 }))).toEqual(meta({ theme: 'x' }));
    expect(settleContentOp(meta({ name: ['x'] }))).toBeNull();
  });
});
