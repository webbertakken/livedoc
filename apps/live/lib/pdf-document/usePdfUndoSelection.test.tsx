// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Mark, PageName, PdfChange, PdfLiveChanges, type PageObject } from '@livedoc/pdf-documents';
import { PdfObjectSelection } from './pdf-object-selection';
import { PageSelection } from './pdf-page-selection';
import { PdfTextBoxSelection } from './pdf-text-box-selection';
import { PDF_LOCAL_ORIGIN, pdfUndo } from './pdf-undo';
import type { PdfMarksChosen } from './usePdfMarkSelection';
import { usePdfUndoSelection, type PdfSelecting } from './usePdfUndoSelection';

// docs/specs/035-pdf-documents/live-editing-and-storage.md "Undo": undoing puts the selection back where the change
// was made.

const a = PageName.ofObject(3);
const b = PageName.ofObject(9);
const named = (...names: PageName[]) => names.map((name) => ({ name }));
const highlight = (id: string) =>
  Mark.highlight({
    id,
    page: a,
    quads: [[72, 720, 172, 720, 72, 700, 172, 700]],
    text: 'The quick',
    colour: '#fdf1a9',
    opacity: 1,
    author: 'Ada',
    createdAt: 1_795_000_000_000,
  })!;
const picture = { name: 'o:4', kind: 'picture' } as unknown as PageObject;

function surface(initial: { chosen?: PdfMarksChosen | null; organiseOpen?: boolean } = {}) {
  const doc = PdfLiveChanges.load();
  const undo = pdfUndo(doc);
  const marks = { chosen: initial.chosen ?? null, putBack: vi.fn(), focus: vi.fn() };
  const objects = PdfObjectSelection.create();
  const textBox = PdfTextBoxSelection.create();
  const organise = {
    open: initial.organiseOpen ?? false,
    selection: PageSelection.empty,
    putBack: vi.fn(),
  };
  const selecting: PdfSelecting = { marks, objects, textBox, organise };
  const hook = renderHook(
    ({ pages, with: now }) => usePdfUndoSelection({ undo, pages, selecting: now }),
    { initialProps: { pages: named(a, b), with: selecting } },
  );
  const mark = (id: string) =>
    undo.step({ page: a }, () =>
      PdfChange.apply(doc, PdfChange.addMark(highlight(id)), PDF_LOCAL_ORIGIN),
    );
  return { undo, hook, selecting, marks, objects, textBox, organise, mark };
}

describe('usePdfUndoSelection', () => {
  it('puts back the marks selected as a step began, on their page where it now stands', () => {
    const { undo, hook, selecting, marks, mark } = surface({ chosen: { page: 1, ids: ['x'] } });
    mark('m');
    // The pages put in another order since: the marks' page is first now.
    hook.rerender({
      pages: named(b, a),
      with: { ...selecting, marks: { ...marks, chosen: null } },
    });
    act(() => undo.undo());
    expect(marks.putBack).toHaveBeenLastCalledWith({ page: 0, ids: ['x'] });
    expect(marks.focus).toHaveBeenLastCalledWith(0, 'x');
  });

  it('lets the marks go where none was selected as the step began', () => {
    const { undo, marks, mark } = surface();
    mark('m');
    act(() => undo.undo());
    expect(marks.putBack).toHaveBeenLastCalledWith(null);
    expect(marks.focus).not.toHaveBeenCalled();
  });

  it('puts back the pictures and shapes selected, and the text box', () => {
    const { undo, objects, textBox, mark } = surface();
    objects.set({ page: 1, object: picture });
    textBox.set({ page: 0, box: { fragments: [7] } as never });
    mark('m');
    objects.set(null);
    act(() => undo.undo());
    expect(objects.get()).toEqual({ page: 1, object: picture });
    expect(textBox.waiting()).toEqual({ page: 0, name: '7' });
  });

  it('puts back the pages selected in the organise view while it is open', () => {
    const chosen = PageSelection.only(b);
    const { undo, hook, selecting, organise, mark } = surface({ organiseOpen: true });
    hook.rerender({
      pages: named(a, b),
      with: { ...selecting, organise: { ...organise, selection: chosen } },
    });
    mark('m');
    act(() => undo.undo());
    expect(organise.putBack).toHaveBeenLastCalledWith(chosen);
  });

  it('puts back nothing once unmounted', () => {
    const { undo, hook, marks, mark } = surface();
    mark('m');
    hook.unmount();
    undo.undo();
    expect(marks.putBack).not.toHaveBeenCalled();
  });
});
