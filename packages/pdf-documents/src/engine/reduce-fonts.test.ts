// document-tools.md "Smallest, in the file": a TrueType face embedded whole under a Type 0 font cut to the glyphs the
// text shows, each at its id, its name tagged as a subset; the words read and draw as before; a font a field may type
// in left whole.
import { PdfArray, PdfDict, PdfRef, PdfStream, type PDF } from '@libpdf/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { pageTextsOf, readerWasm, WHOLE_FONT_TEXT, wholeFontPdf } from '../testing/fixtures';
import { pdfEngineOver } from './engine';
import { startReader, type Pdfium } from './reader';
import { reduceSize } from './reduce-size';
import { subsetFonts } from './reduce-fonts';
import { openWriter } from './writer';

let pdfium: Pdfium;
beforeAll(async () => {
  pdfium = await startReader(readerWasm());
});

/** The page drawn, as pixels. */
async function drawn(bytes: Uint8Array<ArrayBuffer>) {
  const engine = pdfEngineOver(pdfium);
  if (!(await engine.open(bytes)).ok) throw new Error('not opened');
  return (await engine.drawPage(0, 1))!.rgba;
}

const dictOf = (pdf: PDF, value: unknown) =>
  (value instanceof PdfRef ? pdf.getObject(value) : value) as PdfDict;

/** The page's one font, its descendant's name and its face. */
function fontOf(pdf: PDF) {
  const resources = dictOf(pdf, pdf.getPages()[0]!.dict.get('Resources'));
  const fonts = dictOf(pdf, resources.get('Font'));
  const ref = [...fonts][0]![1];
  const font = dictOf(pdf, ref);
  const descendant = dictOf(pdf, font.getArray('DescendantFonts')!.at(0));
  const face = dictOf(
    pdf,
    dictOf(pdf, descendant.get('FontDescriptor')).get('FontFile2'),
  ) as PdfStream;
  return { ref: ref as PdfRef, font, name: descendant.getName('BaseFont')!.value, face };
}

describe('subsetting fonts embedded whole', () => {
  it('cuts the face to the glyphs shown, its name tagged', async () => {
    const pdf = (await openWriter(await wholeFontPdf(), null))!;
    const whole = fontOf(pdf).face.getDecodedData().length;
    expect(subsetFonts(pdf)).toBe(1);
    const { name, font, face } = fontOf(pdf);
    expect(face.getDecodedData().length).toBeLessThan(whole / 2);
    expect(name).toMatch(/^[A-Z]{6}\+Lora-Regular$/);
    expect(font.getName('BaseFont')!.value).toBe(name);
  });

  it('keeps the words reading as they were in the rewrite', async () => {
    const before = await wholeFontPdf();
    const reduced = (await reduceSize(before, 'smallest', null))!;
    expect(reduced.fonts).toBe(1);
    expect(reduced.bytes.length).toBeLessThan(before.length);
    expect((await pageTextsOf(reduced.bytes))[0]).toContain(WHOLE_FONT_TEXT);
    // Drawn as before, pixel for pixel: every glyph shown kept its outline.
    expect(await drawn(reduced.bytes)).toEqual(await drawn(before));
  });

  it('leaves a font a field may type in whole', async () => {
    const pdf = (await openWriter(await wholeFontPdf(), null))!;
    const { ref } = fontOf(pdf);
    pdf.getCatalog().set(
      'AcroForm',
      PdfDict.of({
        Fields: new PdfArray([]),
        DR: PdfDict.of({ Font: PdfDict.of({ Lora: ref }) }),
      }),
    );
    expect(subsetFonts(pdf)).toBe(0);
    expect(fontOf(pdf).name).toBe('Lora-Regular');
  });

  it('leaves a subset as it is', async () => {
    const pdf = (await openWriter(await wholeFontPdf(), null))!;
    subsetFonts(pdf);
    expect(subsetFonts(pdf)).toBe(0);
  });
});
