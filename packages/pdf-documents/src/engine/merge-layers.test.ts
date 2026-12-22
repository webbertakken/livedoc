// document-tools.md "Flattening": Download > PDF, flattened merges the PDF layers as the person sees them: a layer off
// goes with its content, the shown ones become the pages' own, and no layer is left; a file without layers is itself.
import { PDF } from '@libpdf/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { layeredDrawingPdf, pageContentsOf, readerWasm } from '../testing/fixtures';
import { mergeLayersAsShown } from './merge-layers';
import { startReader, type Pdfium } from './reader';
import { writeBlankPdf } from './blank-pages';

let pdfium: Pdfium;

beforeAll(async () => {
  pdfium = await startReader(readerWasm());
});

// layeredDrawingPdf: "Plan" (object 5) a black square at 72, shown; "Notes" (object 6) a red one at 300, hidden.
const PLAN = /72 72 100 100 re/;
const NOTES = /300 300 100 100 re/;

async function merged(hidden: readonly string[] | null) {
  const bytes = await mergeLayersAsShown(pdfium, layeredDrawingPdf(), hidden, null);
  if (!bytes) throw new Error('not merged');
  const pdf = await PDF.load(bytes);
  return { layers: pdf.getLayers(), contents: await pageContentsOf(bytes) };
}

describe('mergeLayersAsShown', () => {
  it('merges as the file sets them: the layer off goes with its drawing, no layer is left', async () => {
    const { layers, contents } = await merged(null);
    expect(contents[0]).toMatch(PLAN);
    expect(contents[0]).not.toMatch(NOTES);
    expect(layers).toEqual([]);
  });

  it('merges as the person sees them: a layer shown for them stays, one hidden for them goes', async () => {
    const { layers, contents } = await merged(['o:5']);
    expect(contents[0]).not.toMatch(PLAN);
    expect(contents[0]).toMatch(NOTES);
    expect(layers).toEqual([]);
  });

  it('answers a file without layers as it is, and null for bytes it cannot read', async () => {
    const plain = await writeBlankPdf();
    expect(await mergeLayersAsShown(pdfium, plain, null, null)).toEqual(plain);
    expect(await mergeLayersAsShown(pdfium, new Uint8Array([1, 2]), null, null)).toBeNull();
  });
});
