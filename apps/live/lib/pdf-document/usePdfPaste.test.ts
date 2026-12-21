// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AddedTextBox,
  ObjectClipboard,
  PDF_TEXT_DEFAULT_FAMILY,
  TextBoxClipboard,
  type ClipboardTextBox,
  type AddedShapeEntry,
  type BuiltField,
  type Mark,
  type ObjectClip,
} from '@livedoc/pdf-documents';
import { PdfClipboard, type SystemClipboard } from './pdf-clipboard';
import { PASTE } from './pdf-menus';
import {
  COPY_IN_ITS_WINDOW,
  PASTE_BOXES_IN_EDITING,
  PASTE_FIELDS_IN_EDITING,
  PASTE_OBJECTS_IN_EDITING,
  usePdfPaste,
  type PdfPasteLanding,
} from './usePdfPaste';

// objects.md "Arranging": Paste, A copy too large to leave its window; marks.md "Changing a mark": Paste, A copy in
// another mode; editing-text.md "Boxes as objects": Paste; building-fields.md "Arranging fields": Copy and paste.

const LINE: AddedShapeEntry = {
  kind: 'shape',
  shape: 'line',
  points: [1, 1, 50, 50],
  closed: false,
};
const MARK = {
  id: 'm',
  page: 'p:1',
  kind: 'rectangle',
  rect: [10, 10, 50, 40],
  width: 2,
  colour: '#d93025',
  opacity: 1,
  author: '',
  createdAt: 1,
  modifiedAt: 1,
} as unknown as Mark;
const BOX: ClipboardTextBox = TextBoxClipboard.of(
  AddedTextBox.of({ at: { x: 10, y: 10 }, width: 100, size: 12, font: PDF_TEXT_DEFAULT_FAMILY }, [
    { text: 'Hi', look: -1 },
  ]),
  [
    { x: 10, y: 8 },
    { x: 110, y: 20 },
  ],
);
const FIELD: BuiltField = {
  type: 'text',
  name: 'Total',
  page: 'p:4',
  rect: [72, 600, 216, 622],
  added: 1,
};
const clipOf = (change: Partial<ObjectClip>): ObjectClip => ({
  id: 'copy',
  source: { tab: 't', page: 0 },
  cut: false,
  objects: [],
  marks: [],
  boxes: [],
  fields: [],
  pictures: new Map(),
  ...change,
});

function setUp(landing: PdfPasteLanding, text: string | null) {
  const onProblem = vi.fn();
  const clipboard: SystemClipboard = { write: async () => {}, read: async () => text };
  const view = renderHook(() =>
    usePdfPaste({ landing, pagesElement: document.body, onProblem, clipboard }),
  );
  const paste = async () =>
    act(async () => {
      view.result.current[PASTE]!.run();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  return { view, onProblem, paste };
}

afterEach(() => PdfClipboard.forget());

describe('pasting a copy of ours', () => {
  it('hands its marks to the marks and its objects to Editing', async () => {
    const objects = vi.fn(async () => {});
    const marks = vi.fn(async () => {});
    const both = clipOf({ objects: [LINE], marks: [MARK] });
    const { paste } = setUp(
      { objects, marks, boxes: null, fields: null },
      ObjectClipboard.text(both).text,
    );
    await paste();
    expect(objects).toHaveBeenCalledTimes(1);
    expect(marks).toHaveBeenCalledTimes(1);
  });

  it('says pictures and shapes paste only in Editing', async () => {
    const marks = vi.fn(async () => {});
    const { paste, onProblem } = setUp(
      { objects: null, marks, boxes: null, fields: null },
      ObjectClipboard.text(clipOf({ objects: [LINE] })).text,
    );
    await paste();
    expect(onProblem).toHaveBeenCalledWith(PASTE_OBJECTS_IN_EDITING);
    expect(marks).not.toHaveBeenCalled();
  });

  it('says another window’s copy stayed there, and pastes this window’s own', async () => {
    const marks = vi.fn(async () => {});
    const marker = JSON.stringify({
      kind: 'livedoc.pdf-content',
      version: 1,
      id: 'far',
      inWindow: true,
    });
    const far = setUp({ objects: null, marks, boxes: null, fields: null }, marker);
    await far.paste();
    expect(far.onProblem).toHaveBeenCalledWith(COPY_IN_ITS_WINDOW);
    PdfClipboard.hold('near', Promise.resolve(clipOf({ id: 'near', marks: [MARK] })));
    const near = setUp(
      { objects: null, marks, boxes: null, fields: null },
      marker.replace('far', 'near'),
    );
    await near.paste();
    expect(marks).toHaveBeenCalledTimes(1);
  });

  it('pastes the window’s own copy where the clipboard may not be read, and nothing for others’ text', async () => {
    const marks = vi.fn(async () => {});
    PdfClipboard.hold('own', Promise.resolve(clipOf({ id: 'own', marks: [MARK] })));
    await setUp({ objects: null, marks, boxes: null, fields: null }, null).paste();
    expect(marks).toHaveBeenCalledTimes(1);
    await setUp({ objects: null, marks, boxes: null, fields: null }, 'Hello').paste();
    expect(marks).toHaveBeenCalledTimes(1);
  });

  it('hands its text boxes to Editing, and says they paste only there', async () => {
    const boxes = vi.fn(async () => {});
    const text = ObjectClipboard.text(clipOf({ boxes: [BOX] })).text;
    await setUp({ objects: null, marks: null, boxes, fields: null }, text).paste();
    expect(boxes).toHaveBeenCalledTimes(1);
    const outside = setUp(
      { objects: null, marks: vi.fn(async () => {}), boxes: null, fields: null },
      text,
    );
    await outside.paste();
    expect(outside.onProblem).toHaveBeenCalledWith(PASTE_BOXES_IN_EDITING);
  });

  it('hands its fields to Editing, and says they paste only there', async () => {
    const fields = vi.fn(async () => {});
    const text = ObjectClipboard.text(clipOf({ fields: [FIELD] })).text;
    await setUp({ objects: null, marks: null, boxes: null, fields }, text).paste();
    expect(fields).toHaveBeenCalledTimes(1);
    const outside = setUp(
      { objects: null, marks: vi.fn(async () => {}), boxes: null, fields: null },
      text,
    );
    await outside.paste();
    expect(outside.onProblem).toHaveBeenCalledWith(PASTE_FIELDS_IN_EDITING);
  });

  it('offers no Paste where nothing may be pasted', () => {
    expect(
      setUp({ objects: null, marks: null, boxes: null, fields: null }, null).view.result.current,
    ).toEqual({});
  });
});
