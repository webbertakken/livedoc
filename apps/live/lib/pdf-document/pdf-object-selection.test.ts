import { describe, expect, it, vi } from 'vitest';
import type { PageObject } from '@livedoc/pdf-documents';
import { PdfObjectSelection } from './pdf-object-selection';

// objects.md "Selecting": Several selected. ⇧ with a press adds an object or takes it out; what is selected is on one
// page; the key object is the one selected first.

const A: PageObject = { name: 'o:1', kind: 'shape', bounds: [0, 0, 1, 1] };
const B: PageObject = { name: 'o:2', kind: 'picture', bounds: [0, 0, 1, 1] };

describe('PdfObjectSelection', () => {
  it('adds with ⇧ and takes out again, the key object first', () => {
    const one = PdfObjectSelection.toggled(null, 0, A);
    expect(one).toEqual({ page: 0, object: A });
    const two = PdfObjectSelection.toggled(one, 0, B)!;
    expect(PdfObjectSelection.all(two)).toEqual([A, B]);
    expect(PdfObjectSelection.one(two)).toBeNull();
    expect(PdfObjectSelection.toggled(two, 0, A)).toEqual({ page: 0, object: B });
    expect(PdfObjectSelection.toggled({ page: 0, object: A }, 0, A)).toBeNull();
  });

  it('selects on another page alone', () => {
    const two = PdfObjectSelection.of(0, [A, B]);
    expect(PdfObjectSelection.toggled(two, 3, A)).toEqual({ page: 3, object: A });
    expect(PdfObjectSelection.of(1, [])).toBeNull();
  });

  it('tells its listeners only when what is selected changes', () => {
    const selection = PdfObjectSelection.create();
    const heard = vi.fn();
    selection.subscribe(heard);
    selection.set(PdfObjectSelection.of(0, [A, B]));
    selection.set(PdfObjectSelection.of(0, [A, B]));
    expect(heard).toHaveBeenCalledTimes(1);
    selection.set(PdfObjectSelection.of(0, [B, A]));
    selection.set({ page: 0, object: B });
    expect(heard).toHaveBeenCalledTimes(3);
    expect(PdfObjectSelection.one(selection.get())).toEqual({ page: 0, object: B });
  });
});
