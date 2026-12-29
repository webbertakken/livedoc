import { beforeAll, describe, expect, it } from 'vitest';
import { BoxText } from '../box-text';
import type { PdfEngine, TextBoxEdit } from '../engine-contract';
import { TextBoxEntry } from '../text-box-entry';
import {
  lockedFontPdf,
  markFaceFiles,
  pageNamesOf,
  readerWasm,
  TYPE3_PLAIN_TEXT,
  TYPE3_TEXT,
  type3Pdf,
} from '../testing/fixtures';
import { createPdfEngine } from './index';
import { startReader } from './reader';
import type { Pdfium } from './reader-file';
import { rewriteTextBoxes } from './text-rewrite';

// editing-text.md "Missing glyphs": a font whose licence flags forbid editing is never written with; a box's characters
// in it, typed or as read, are set down the steps of Missing glyphs, and the notice says why.

const LOCKED_LINE = 'A line its licence locks';
const BOLD_LINE = 'Lora Bold sets this one';

let pdfium: Pdfium;
let stored: Uint8Array<ArrayBuffer>;

beforeAll(async () => {
  pdfium = await startReader(readerWasm());
  stored = await lockedFontPdf();
});

async function opened(): Promise<PdfEngine> {
  const engine = await createPdfEngine({ wasm: readerWasm(), faces: markFaceFiles });
  await engine.open(stored);
  return engine;
}

/** The box whose words read `text`, its words set to `words`. */
async function boxOf(engine: PdfEngine, text: string, words: string): Promise<TextBoxEdit> {
  const box = (await engine.pageTextBoxes(0))!.boxes.find((each) => each.text === text)!;
  return {
    page: 0,
    lines: box.lines,
    text: BoxText.of([{ text: words, look: box.fragments[0]! }]),
  };
}

describe('a font its licence locks', () => {
  it('sets every character of the box in the document fonts’ face of its family, saying why', async () => {
    const engine = await opened();
    const laid = await engine.layTextBox(await boxOf(engine, LOCKED_LINE, 'A line'));
    await engine.close();
    expect(laid!.missing).toBe(0);
    expect(laid!.answered).toEqual({ family: 'A line'.length });
    expect(laid!.substitutes).toEqual([{ font: 'Lora', family: 'Lora', lock: 'licence' }]);
  });

  it('writes the box in that face, never in the locked font', async () => {
    const engine = await opened();
    const edit = await boxOf(engine, LOCKED_LINE, 'A line');
    await engine.close();
    const [page] = await pageNamesOf(stored);
    const written = await rewriteTextBoxes(
      pdfium,
      stored,
      [{ page: page!, edit: TextBoxEntry.of(edit.lines, edit.text) }],
      { password: null, faces: markFaceFiles },
    );
    expect(written).toMatchObject({ count: 1, faces: ['lora/files/lora-latin-400-normal.woff2'] });
  });

  it('lists the family with no face Bold and Italic may take of the locked one', async () => {
    const engine = await opened();
    const laid = await engine.layTextBox(await boxOf(engine, LOCKED_LINE, 'A line'));
    await engine.close();
    expect(laid!.pageFonts).toEqual([
      { family: 'Lora', glyphs: expect.any(Number), faces: [{ bold: true, italic: false }] },
    ]);
  });

  it('keeps a font its licence allows as it was, saying nothing', async () => {
    const engine = await opened();
    const laid = await engine.layTextBox(await boxOf(engine, BOLD_LINE, 'Lot'));
    await engine.close();
    expect(laid!.answered).toBeUndefined();
    expect(laid!.substitutes).toBeUndefined();
  });
});

// editing-text.md "Missing glyphs": a Type 3 font draws its glyphs as pictures; it is never written with, its
// characters set as a locked font's are, and the box says it holds such text so it is asked about first.
describe('a Type 3 font', () => {
  async function type3(): Promise<PdfEngine> {
    const engine = await createPdfEngine({ wasm: readerWasm(), faces: markFaceFiles });
    await engine.open(type3Pdf());
    return engine;
  }

  it('sets its characters in the default family, saying it draws pictures, and says the box holds it', async () => {
    const engine = await type3();
    const laid = await engine.layTextBox(await boxOf(engine, TYPE3_TEXT, TYPE3_TEXT));
    await engine.close();
    expect(laid!.missing).toBe(0);
    expect(laid!.drawings).toBe(true);
    expect(laid!.substitutes).toEqual([{ font: 'its font', family: 'Arimo', lock: 'drawings' }]);
  });

  it('leaves a box in another font as it was', async () => {
    const engine = await type3();
    const laid = await engine.layTextBox(await boxOf(engine, TYPE3_PLAIN_TEXT, 'Plain'));
    await engine.close();
    expect(laid!.drawings).toBeUndefined();
    expect(laid!.substitutes).toBeUndefined();
  });

  it('writes the box in the default family', async () => {
    const engine = await type3();
    const edit = await boxOf(engine, TYPE3_TEXT, TYPE3_TEXT);
    await engine.close();
    const bytes = type3Pdf();
    const [page] = await pageNamesOf(bytes);
    const written = await rewriteTextBoxes(
      pdfium,
      bytes,
      [{ page: page!, edit: TextBoxEntry.of(edit.lines, edit.text) }],
      { password: null, faces: markFaceFiles },
    );
    expect(written).toMatchObject({
      count: 1,
      faces: ['arimo/files/arimo-latin-400-normal.woff2'],
    });
  });
});
