import { describe, expect, it, vi } from 'vitest';
import {
  BoxLayout,
  PDF_TEXT_BOX_MAX_CHARS,
  type TextBox,
  type TextBoxLaidOut,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { TEXT_LIST_ITEMS } from './pdf-menus';
import { textEditKey } from './pdf-text-edit-changes';
import { listKeyOf, textListActions } from './pdf-text-list';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

// editing-text.md "Lists": Format > List sets the paragraphs the selection touches, checked where every one holds the
// choice; Enter, ⇥ and ⇧⇥ are a list's in a list item, and no list's while an input method composes.

const boxOf = (text: string): TextBox => ({
  fragments: [2],
  lines: [[2]],
  corners: [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 5 },
    { x: 0, y: 5 },
  ],
  angle: 0,
  text,
  runs: [{ text, look: 2 }],
  readable: true,
});
const SHAPE = {
  angle: 0,
  left: 0,
  width: 100,
  indent: 0,
  firstBaseline: 0,
  leading: 12,
  align: 'left' as const,
  size: 10,
};
const LAID: TextBoxLaidOut = {
  shape: SHAPE,
  layout: BoxLayout.lay('', [], SHAPE),
  missing: 0,
  sizes: {},
  fonts: {},
  styles: {},
  pageFonts: [],
};
const atOf = (box: TextBox, start: number, end = start) => ({
  page: 1,
  box,
  start,
  end,
  laid: LAID,
});

describe('Format > List on the caret’s box', () => {
  it('checks the choice the touched paragraphs hold, and sets them, the caret placed and the change counted', () => {
    const box = boxOf('one\ntwo');
    const edits = { texts: new Map(), edit: vi.fn() };
    const refocus = vi.fn();
    const actions = textListActions(edits, atOf(box, 5), refocus);
    expect(actions[TEXT_LIST_ITEMS.none]!.checked).toBe(true);
    expect(actions[TEXT_LIST_ITEMS.bulleted]!.checked).toBe(false);
    actions[TEXT_LIST_ITEMS.bulleted]!.run();
    expect(edits.edit).toHaveBeenCalledWith(1, box, [{ text: 'one\n• two', look: 2 }]);
    expect(refocus).toHaveBeenCalledWith({ value: 'one\n• two', start: 7, end: 7 });
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Text.Listed');
    expect(debugLog).toHaveBeenCalledWith('[pdf] text-list page=2 change=bulleted');
  });

  it('reads the words typed, checks nothing where they mix, and changes nothing that holds the choice', () => {
    const box = boxOf('plain');
    const typed = [{ text: '• one\ntwo', look: 2 }];
    const edits = { texts: new Map([[textEditKey(1, box), typed]]), edit: vi.fn() };
    const refocus = vi.fn();
    const mixed = textListActions(edits, atOf(box, 0, 8), refocus);
    expect(Object.values(TEXT_LIST_ITEMS).map((item) => mixed[item]!.checked)).toEqual([
      false,
      false,
      false,
    ]);
    textListActions(edits, atOf(box, 2), refocus)[TEXT_LIST_ITEMS.bulleted]!.run();
    expect(edits.edit).not.toHaveBeenCalled();
    expect(refocus).toHaveBeenCalledWith();
  });

  it('changes nothing that would pass the box’s limit', () => {
    const full = 'x'.repeat(PDF_TEXT_BOX_MAX_CHARS);
    const edits = { texts: new Map(), edit: vi.fn() };
    textListActions(edits, atOf(boxOf(full), 0), vi.fn())[TEXT_LIST_ITEMS.numbered]!.run();
    expect(edits.edit).not.toHaveBeenCalled();
  });
});

describe('listKeyOf', () => {
  const key = (over: Partial<Parameters<typeof listKeyOf>[0]> & { at?: number }) => ({
    key: 'Enter',
    shiftKey: false,
    nativeEvent: { isComposing: false },
    currentTarget: { selectionStart: over.at ?? 4, selectionEnd: over.at ?? 4 },
    ...over,
  });
  const item = [{ text: '• aa', look: 2 }];

  it('continues at Enter, indents at ⇥ and outdents at ⇧⇥ in a list item', () => {
    expect(listKeyOf(key({}), item)?.change).toBe('continued');
    expect(listKeyOf(key({ key: 'Tab' }), item)?.change).toBe('indented');
    expect(listKeyOf(key({ key: 'Tab', shiftKey: true }), item)).toMatchObject({
      change: 'outdented',
      changed: false,
    });
  });

  it('is no list’s at ⇧Enter, another key, or while an input method composes', () => {
    expect(listKeyOf(key({ shiftKey: true }), item)).toBeNull();
    expect(listKeyOf(key({ key: 'a' }), item)).toBeNull();
    expect(listKeyOf(key({ nativeEvent: { isComposing: true } }), item)).toBeNull();
  });
});
