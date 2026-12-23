// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import type { KeyboardEvent } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AddedTextBox,
  ObjectClipboard,
  PdfChange,
  PdfLiveChanges,
  PDF_PASTE_OFFSET_PT,
  PDF_TEXT_DEFAULT_FAMILY,
  type AddedName,
  type AddedTextBoxEntry,
  type CopiedTextBox,
  type PageInfo,
  type PdfEngine,
  type TextBox,
} from '@livedoc/pdf-documents';
import { PdfClipboard, type SystemClipboard } from './pdf-clipboard';
import { COPY, CUT, DUPLICATE, PASTE } from './pdf-menus';
import { pdfUndo } from './pdf-undo';
import { COPY_NOT_MADE } from './usePdfObjectClipboard';
import {
  boxCopiedInFont,
  TEXT_BOXES_NOT_PASTED,
  usePdfTextBoxClipboard,
} from './usePdfTextBoxClipboard';
import { usePdfPaste } from './usePdfPaste';
import { usePdfTextEdits } from './usePdfTextEdits';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
const toast = { info: vi.fn() };
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toast }));
const { track } = await import('@/lib/telemetry');

// editing-text.md "Boxes as objects": Copy, Cut, Paste, Duplicate, What travels, A box of the file's own.

const PAGES = [
  { name: 'p:1', width: 612, height: 792 },
  { name: 'p:2', width: 612, height: 792 },
] as unknown as PageInfo[];
const NAME = 'n:first' as AddedName;
const ENTRY: AddedTextBoxEntry = AddedTextBox.of(
  { at: { x: 100, y: 700 }, width: 200, size: 12, font: PDF_TEXT_DEFAULT_FAMILY },
  [{ text: 'Hello', look: -1, format: { bold: true } }],
  { align: 'centre' },
);
const FILE_BOX = {
  fragments: [3],
  lines: [[3]],
  corners: [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ],
  angle: 0,
  text: 'Own',
  runs: [{ text: 'Own', look: 3 }],
  readable: true,
} as unknown as TextBox;
/** What the engine makes of FILE_BOX for a copy. */
const COPIED: CopiedTextBox = {
  box: {
    entry: AddedTextBox.of({ at: { x: 40, y: 600 }, width: 90, size: 10, font: 'Tinos' }, [
      { text: 'Own', look: -1 },
    ]),
    bounds: [40, 598, 130, 608],
  },
  font: 'Tinos',
};

function clipboardOf(): SystemClipboard & { text: () => string | null } {
  let text: string | null = null;
  return {
    write: async (made) => {
      text = await made;
    },
    read: async () => text,
    text: () => text,
  };
}

/** The added boxes the live changes hold, by page, each its start. */
const addedIn = (doc: ReturnType<typeof PdfLiveChanges.load>) =>
  PdfLiveChanges.textBoxEdits(doc).flatMap(({ page, object, edit }) =>
    edit.kind === 'added' ? [{ page, object, at: edit.at, runs: edit.runs }] : [],
  );

function setUp({
  editing = true,
  mayCopy = true,
  copyTextBox = vi.fn<PdfEngine['copyTextBox']>(async () => COPIED),
} = {}) {
  const doc = PdfLiveChanges.load();
  PdfChange.apply(doc, PdfChange.addTextBox('p:1', NAME, ENTRY));
  const undo = pdfUndo(doc);
  const engine: Pick<PdfEngine, 'pageMatrix' | 'showTextEdits' | 'copyTextBox'> = {
    copyTextBox,
    pageMatrix: async () => [1, 0, 0, -1, 0, 792],
    showTextEdits: async (edits) => edits.map(() => null),
  };
  const live = { engine, binding: { doc }, pages: PAGES, undo };
  const clipboard = clipboardOf();
  const onProblem = vi.fn();
  const view = renderHook(
    ({ page }) => {
      const edits = usePdfTextEdits(live, true);
      const boxes = usePdfTextBoxClipboard({
        ...{ live, edits, tab: 'tab-1', page, editing, mayCopy },
        onProblem,
        clipboard,
      });
      const paste = usePdfPaste({
        landing: { objects: null, marks: null, boxes: boxes.land, fields: null },
        pagesElement: document.body,
        onProblem,
        clipboard,
      });
      return { edits, boxes, paste };
    },
    { initialProps: { page: 0 } },
  );
  const added = () => view.result.current.edits.added.get(0)?.[0];
  const select = (box: TextBox | undefined = added()) =>
    act(() => view.result.current.edits.selection.set({ page: 0, box: box! }));
  const run = async (item: string) =>
    act(async () => {
      view.result.current.boxes.actions[item]!.run();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  const paste = async () =>
    act(async () => {
      view.result.current.paste[PASTE]!.run();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  return { doc, undo, view, clipboard, onProblem, added, select, run, paste, copyTextBox };
}

afterEach(() => {
  PdfClipboard.forget();
  vi.mocked(track).mockClear();
  toast.info.mockClear();
});

describe('copying a text box', () => {
  it('puts the selected box on the clipboard as an added box holds it, counted', async () => {
    const { clipboard, select, run, added } = setUp();
    await waitFor(() => expect(added()).toBeDefined());
    select();
    await run(COPY);
    const read = ObjectClipboard.read(clipboard.text());
    expect(read?.kind === 'clip' && read.clip.boxes[0]?.entry).toEqual(ENTRY);
    expect(track).toHaveBeenCalledWith('Pdf', 'Copied', 'TextBoxes');
  });

  it('pastes on its own page a step on, a new box, selected, one step of undo', async () => {
    const { doc, undo, view, select, run, paste, added } = setUp();
    await waitFor(() => expect(added()).toBeDefined());
    select();
    await run(COPY);
    await paste();
    const boxes = addedIn(doc);
    expect(boxes).toHaveLength(2);
    const pasted = boxes.find(({ object }) => object !== NAME)!;
    expect(pasted.at).toEqual([100 + PDF_PASTE_OFFSET_PT, 700 - PDF_PASTE_OFFSET_PT]);
    expect(pasted.runs).toEqual(ENTRY.runs);
    expect(view.result.current.edits.selection.waiting()).toEqual({ page: 0, name: pasted.object });
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'TextBoxesPasted');
    act(() => undo.undo());
    expect(addedIn(doc)).toHaveLength(1);
  });

  it('pastes on another page at its source’s place', async () => {
    const { doc, view, select, run, paste, added } = setUp();
    await waitFor(() => expect(added()).toBeDefined());
    select();
    await run(COPY);
    view.rerender({ page: 1 });
    await paste();
    const other = addedIn(doc).find(({ page }) => page === 'p:2');
    expect(other?.at).toEqual([100, 700]);
  });

  it('cuts: copies, then deletes, and a paste lands at the same place', async () => {
    const { doc, view, select, run, paste, added } = setUp();
    await waitFor(() => expect(added()).toBeDefined());
    select();
    await run(CUT);
    expect(addedIn(doc)).toHaveLength(0);
    expect(view.result.current.edits.selection.get()).toBeNull();
    await paste();
    expect(addedIn(doc).map(({ at }) => at)).toEqual([[100, 700]]);
  });

  it('duplicates on its own page a step on, the clipboard untouched', async () => {
    const { doc, clipboard, select, run, added } = setUp();
    await waitFor(() => expect(added()).toBeDefined());
    select();
    await run(DUPLICATE);
    expect(addedIn(doc).map(({ at }) => at)).toContainEqual([
      100 + PDF_PASTE_OFFSET_PT,
      700 - PDF_PASTE_OFFSET_PT,
    ]);
    expect(clipboard.text()).toBeNull();
    expect(track).toHaveBeenCalledWith('Pdf', 'Duplicated', 'TextBoxes');
  });

  it('copies a box of the file’s own as the engine makes it, its font said once', async () => {
    const { doc, view, clipboard, copyTextBox, select, run, paste, added } = setUp();
    await waitFor(() => expect(added()).toBeDefined());
    select(FILE_BOX);
    await run(COPY);
    expect(copyTextBox).toHaveBeenCalledWith({ page: 0, lines: [[3]], text: FILE_BOX.runs });
    const read = ObjectClipboard.read(clipboard.text());
    expect(read?.kind === 'clip' && read.clip.boxes).toEqual([COPIED.box]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Copied', 'TextBoxes');
    expect(toast.info).toHaveBeenCalledWith(boxCopiedInFont('Tinos'));
    view.rerender({ page: 1 });
    await paste();
    expect(addedIn(doc).find(({ page }) => page === 'p:2')).toMatchObject({
      at: [40, 600],
      runs: [{ text: 'Own' }],
    });
    view.rerender({ page: 0 });
    select(FILE_BOX);
    await run(DUPLICATE);
    expect(addedIn(doc).map(({ at }) => at)).toContainEqual([
      40 + PDF_PASTE_OFFSET_PT,
      600 - PDF_PASTE_OFFSET_PT,
    ]);
    expect(toast.info).toHaveBeenCalledTimes(1);
  });

  it('says nothing of a font the copy keeps', async () => {
    const kept = setUp({ copyTextBox: vi.fn(async () => ({ ...COPIED, font: null })) });
    await waitFor(() => expect(kept.added()).toBeDefined());
    kept.select(FILE_BOX);
    await kept.run(COPY);
    expect(kept.clipboard.text()).not.toBeNull();
    expect(toast.info).not.toHaveBeenCalled();
  });

  it('cuts a box of the file’s own once it is copied, and keeps one the engine makes no copy of', async () => {
    const cut = setUp();
    await waitFor(() => expect(cut.added()).toBeDefined());
    cut.select(FILE_BOX);
    await cut.run(CUT);
    expect(PdfLiveChanges.textBoxEdits(cut.doc).map(({ object }) => object)).toContain('o:3');
    const none = setUp({ copyTextBox: vi.fn(async () => null) });
    await waitFor(() => expect(none.added()).toBeDefined());
    none.select(FILE_BOX);
    await none.run(CUT);
    expect(none.onProblem).toHaveBeenCalledWith(COPY_NOT_MADE);
    expect(PdfLiveChanges.textBoxEdits(none.doc)).toHaveLength(1);
  });

  it('dims all three where the file may not be copied from, or the box’s words are not known', async () => {
    const dimmed = async (setup: ReturnType<typeof setUp>, box: TextBox) => {
      await waitFor(() => expect(setup.added()).toBeDefined());
      setup.select(box);
      const { actions } = setup.view.result.current.boxes;
      return [COPY, CUT, DUPLICATE].map((item) => actions[item]?.disabled);
    };
    expect(await dimmed(setUp({ mayCopy: false }), FILE_BOX)).toEqual([true, true, true]);
    expect(await dimmed(setUp(), { ...FILE_BOX, readable: false })).toEqual([true, true, true]);
    expect(await dimmed(setUp(), { ...FILE_BOX, runs: [] })).toEqual([true, true, true]);
    // What was added here is the person's own to copy.
    const own = setUp({ mayCopy: false });
    await waitFor(() => expect(own.added()).toBeDefined());
    own.select();
    expect(own.view.result.current.boxes.actions[COPY]?.disabled).toBe(false);
  });

  it('offers nothing with no box selected, or outside Editing', async () => {
    expect(setUp().view.result.current.boxes.actions).toEqual({});
    const outside = setUp({ editing: false });
    await waitFor(() => expect(outside.added()).toBeDefined());
    outside.select();
    expect(outside.view.result.current.boxes.actions).toEqual({});
    expect(outside.view.result.current.boxes.land).toBeNull();
  });

  it('says a paste not written', async () => {
    const { view, onProblem, select, run, added } = setUp();
    await waitFor(() => expect(added()).toBeDefined());
    select();
    await run(COPY);
    view.rerender({ page: 7 });
    await act(async () => {
      view.result.current.paste[PASTE]!.run();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(onProblem).toHaveBeenCalledWith(TEXT_BOXES_NOT_PASTED);
  });

  it('copies with ⌘C and cuts with ⌘X on the box’s outline alone', async () => {
    const { doc, clipboard, view, select, added } = setUp();
    await waitFor(() => expect(added()).toBeDefined());
    select();
    const outline = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    outline.setAttribute('data-pdf-text-box', NAME);
    const key = (target: Element, letter: string) =>
      ({
        key: letter,
        metaKey: true,
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        target,
        preventDefault: vi.fn(),
      }) as unknown as KeyboardEvent<HTMLElement>;
    expect(view.result.current.boxes.onKey(key(document.body, 'c'))).toBe(false);
    let taken = false;
    act(() => {
      taken = view.result.current.boxes.onKey(key(outline, 'c'));
    });
    expect(taken).toBe(true);
    await waitFor(() => expect(clipboard.text()).not.toBeNull());
    act(() => void view.result.current.boxes.onKey(key(outline, 'x')));
    expect(addedIn(doc)).toHaveLength(0);
  });

  it('lets the box go as focus moves anywhere but the menus or the boxes', async () => {
    const { view, select, added } = setUp();
    await waitFor(() => expect(added()).toBeDefined());
    select();
    const elsewhere = document.createElement('button');
    document.body.append(elsewhere);
    act(() => elsewhere.focus());
    expect(view.result.current.edits.selection.get()).toBeNull();
    elsewhere.remove();
  });
});
