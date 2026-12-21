import { describe, expect, it, vi } from 'vitest';
import { BoxLayout, type TextBox, type TextBoxLaidOut } from '@livedoc/pdf-documents';
import { textBoxTurns } from './pdf-text-box-turns';
import { textEditKey } from './pdf-text-edit-changes';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

// editing-text.md "Boxes as objects": Format > Rotate turns the box holding the caret a quarter, either way.

const BOX: TextBox = {
  fragments: [2],
  lines: [[2]],
  corners: [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 5 },
    { x: 0, y: 5 },
  ],
  angle: 0,
  text: 'a',
  runs: [{ text: 'a', look: 2 }],
  readable: true,
};
const shape = (angle: number) => ({
  angle,
  left: 0,
  width: 10,
  indent: 0,
  firstBaseline: 0,
  leading: 12,
  align: 'left' as const,
  size: 10,
});
const laidAt = (angle: number): TextBoxLaidOut => ({
  shape: shape(angle),
  layout: BoxLayout.lay('a', [{ advance: 5, size: 10 }], shape(angle)),
  missing: 0,
  sizes: {},
  fonts: {},
  styles: {},
  pageFonts: [],
});

describe('Format > Rotate on the caret’s box', () => {
  it('turns it a quarter clockwise or counterclockwise from where it stands, and focuses the caret again', () => {
    const edits = { texts: new Map(), formats: new Map(), restyle: vi.fn(), settle: vi.fn() };
    const refocus = vi.fn();
    const at = { page: 0, box: BOX, start: 0, end: 0, laid: laidAt(0) };
    textBoxTurns(edits, at, refocus)['rotate-clockwise']!.run();
    expect(edits.restyle).toHaveBeenLastCalledWith(0, BOX, BOX.runs, { turn: -90 });
    expect(refocus).toHaveBeenCalledOnce();
    const turned = {
      ...edits,
      formats: new Map([[textEditKey(0, BOX), { turn: 90 }]]),
    };
    textBoxTurns(turned, { ...at, laid: laidAt(90) }, refocus)['rotate-counterclockwise']!.run();
    expect(edits.restyle).toHaveBeenLastCalledWith(0, BOX, BOX.runs, { turn: 180 });
  });
});
